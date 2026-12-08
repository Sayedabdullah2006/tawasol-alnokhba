/**
 * النشر الفعلي عبر Post-Pulse: يرفع التصميم ثم ينشر النص + التصميم إلى الحسابات
 * المربوطة (كلها افتراضياً). أدمن فقط.
 * body: { content, imageUrl, mediaType?: 'video', accountIds?, requestId?, postIndex? }
 */
import { NextResponse } from 'next/server'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase-server'
import { uploadMediaFromUrl, publishNow } from '@/lib/postpulse'
import { isStudioReviewBundle, STUDIO_REVIEW_BUNDLE_ERROR } from '@/lib/studio-review-bundle'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function POST(req: Request) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'غير مصرح' }, { status: 403 })

  let body: { content?: string; imageUrl?: string; imageUrls?: string[]; mediaType?: 'video'; accountIds?: number[]; requestId?: string; postIndex?: number }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 }) }

  const content = (body.content ?? '').trim()
  if (isStudioReviewBundle(content)) return NextResponse.json({ error: STUDIO_REVIEW_BUNDLE_ERROR }, { status: 400 })
  const imageUrls = Array.isArray(body.imageUrls) ? body.imageUrls.filter((url): url is string => typeof url === 'string' && !!url.trim()).slice(0, 2) : []
  const imageUrl = (imageUrls.at(-1) ?? body.imageUrl ?? '').trim()
  if (!content && !imageUrl) {
    return NextResponse.json({ error: 'النص أو التصميم مطلوب' }, { status: 400 })
  }

  if (body.requestId) {
    const service = await createServiceRoleClient()
    const { data: requestRow } = await service
      .from('publish_requests')
      .select('billing_source, membership_credit_status')
      .eq('id', body.requestId)
      .maybeSingle()
    if (requestRow?.billing_source === 'membership' && requestRow.membership_credit_status === 'reserved') {
      return NextResponse.json({ error: 'طلب العضوية ما زال تحت المراجعة؛ يجب قبوله قبل النشر' }, { status: 409 })
    }
  }

  try {
    // 1) رفع التصميم (إن وُجد) للحصول على مسار الوسائط
    const attachmentPaths: string[] = []
    const xAttachmentPaths: string[] = []
    const imageUrlsToUpload = imageUrls.length ? imageUrls : imageUrl ? [imageUrl] : []
    for (const url of imageUrlsToUpload) {
      const media = await uploadMediaFromUrl(url, { preserveDimensions: imageUrls.length === 2 })
      if (media.path) xAttachmentPaths.push(media.path)
    }
    if (imageUrl) {
      if (imageUrls.length === 2) attachmentPaths.push((await uploadMediaFromUrl(imageUrl)).path)
      else attachmentPaths.push(xAttachmentPaths.at(-1) ?? (await uploadMediaFromUrl(imageUrl)).path)
    }

    // 2) النشر الفوري لكل الحسابات (أو المحددة)
    const { result, accountIds, scheduleId } = await publishNow({
      content: content || ' ',
      attachmentPaths,
      xAttachmentPaths: imageUrls.length === 2 ? xAttachmentPaths : undefined,
      accountIds: Array.isArray(body.accountIds) && body.accountIds.length ? body.accountIds : undefined,
      mediaType: body.mediaType === 'video' ? 'video' : undefined,
    })

    // 3) تسجيل المنشور لتتبّع حالته عبر الـ webhook
    try {
      const sc = await createServiceRoleClient()
      await sc.from('postpulse_posts').insert({
        schedule_id: scheduleId,
        request_id: body.requestId ?? null,
        post_index: typeof body.postIndex === 'number' ? body.postIndex : null,
        content,
        design_url: imageUrl || null,
        accounts: accountIds,
        status: 'published',
        scheduled_for: new Date().toISOString(),
        event_raw: result as object,
      })
    } catch { /* تجاهل أخطاء التسجيل */ }

    return NextResponse.json({ ok: true, accountIds, result })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'فشل النشر' }, { status: 502 })
  }
}
