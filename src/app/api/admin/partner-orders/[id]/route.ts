import { partnerAdmin } from '@/lib/partners/admin'
import { PartnerError, text, uuid } from '@/lib/partners/auth'

import { isPartnerStudioImage, partnerStudioImageRef } from '@/lib/partners/studio-media'

async function handle(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const db = await partnerAdmin(); const { id } = await ctx.params; uuid(id)
    const { data: order } = await db.from('publish_requests').select('id,partner_id,source_site,external_customer_id,package_snapshot,partner_deliverables').eq('id', id).single()
    if (!order) throw new PartnerError('ORDER_NOT_FOUND', 404)
    if (request.method === 'POST') {
      const body = await request.json()
      if (!Array.isArray(body.deliverables) || body.deliverables.length > 40) throw new PartnerError('INVALID_DELIVERABLES')
      const deliverables = body.deliverables.map((item: Record<string, unknown>) => {
        const label = text(item.label, 160); const status = text(item.status, 20); const url = text(item.url, 2048, false)
        if (!['pending','in_progress','completed'].includes(status)) throw new PartnerError('INVALID_STATUS')
        if (url && new URL(url).protocol !== 'https:') throw new PartnerError('INVALID_URL')
        return { label, status, url }
      })
      const { error } = await db.from('publish_requests').update({ partner_deliverables: deliverables, updated_at: new Date().toISOString() }).eq('id', id)
      if (error) throw new PartnerError('UPDATE_FAILED', 503)
      return Response.json({ success: true })
    }
    const { data: files, error: filesError } = await db.from('partner_files').select('id,name,mime_type,size').eq('request_id', id).eq('completed', true)
    if (new URL(request.url).searchParams.get('studio') === '1') {
      if (filesError) throw new PartnerError('FILE_UNAVAILABLE', 503)
      const images = (files ?? []).filter(isPartnerStudioImage).map(file => partnerStudioImageRef(file.id))
      return Response.json({ images }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    const { data: payments } = await db.from('partner_checkout_sessions').select('id,status,amount,provider_payment_id,created_at').eq('request_id', id).order('created_at', { ascending: false })
    const { data: receipts } = await db.from('partner_payment_receipts').select('payment_id,status,amount,created_at').eq('request_id', id)
    return Response.json({ ...order, files: files ?? [], payments: [...(payments ?? []), ...(receipts ?? []).map(r => ({ ...r, id: r.payment_id }))] }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return Response.json({ error: error instanceof PartnerError ? error.code : 'ADMIN_ERROR' }, { status: error instanceof PartnerError ? error.status : 500 })
  }
}
export { handle as GET, handle as POST }
