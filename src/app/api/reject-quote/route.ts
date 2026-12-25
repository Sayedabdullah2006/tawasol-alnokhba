import { NextResponse } from 'next/server'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase-server'
import { notifyQuoteRejectionToClient } from '@/lib/email'
import { validateRequestId, validateRejectionReason, ValidationException, formatValidationErrors } from '@/lib/validation'

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

    const body = await request.json()
    const { requestId, rejectionReason } = body

    // Validate input data
    try {
      validateRequestId(requestId)
      validateRejectionReason(rejectionReason)
    } catch (error) {
      if (error instanceof ValidationException) {
        return NextResponse.json({ error: formatValidationErrors(error.errors) }, { status: 400 })
      }
      return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 })
    }

    // Get request details
    const { data: existingRequest } = await supabase
      .from('publish_requests')
      .select('*')
      .eq('id', requestId)
      .single()

    if (!existingRequest) {
      return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 })
    }

    // Verify the user owns this request
    if (existingRequest.user_id !== user.id) {
      return NextResponse.json({ error: 'غير مصرح' }, { status: 403 })
    }

    if (existingRequest.status !== 'quoted') {
      return NextResponse.json({ error: 'لا يمكن رفض العرض في هذه المرحلة' }, { status: 400 })
    }

    // Update request status to client_rejected
    // Customers have no direct write access to requests; ownership was verified above.
    const service = await createServiceRoleClient()
    const { data: updated, error } = await service
      .from('publish_requests')
      .update({
        status: 'client_rejected',
        client_rejection_reason: rejectionReason.trim(),
        rejected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .eq('user_id', user.id)
      .eq('status', 'quoted')
      .select('id')

    if (error) {
      console.error('Database error:', error)
      return NextResponse.json({ error: 'فشل رفض العرض' }, { status: 500 })
    }
    if (!updated?.length) {
      return NextResponse.json({ error: 'تغيّرت حالة الطلب، حدّث الصفحة وحاول مجدداً' }, { status: 409 })
    }

    // Send notifications
    const requestNumber = `ATH-${String(existingRequest.request_number).padStart(4, '0')}`

    // Notify client (confirmation)
    if (existingRequest.client_email) {
      notifyQuoteRejectionToClient({
        email: existingRequest.client_email,
        requestNumber,
        clientName: existingRequest.client_name ?? 'عزيزنا العميل',
      }).catch(e => console.error('Client rejection confirmation failed:', e))
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('Reject quote error:', err)
    return NextResponse.json({ error: 'حدث خطأ في الخادم' }, { status: 500 })
  }
}
