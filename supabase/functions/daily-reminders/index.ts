// Supabase Edge Function: daily-reminders
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { reminderSkipReason } from '../_shared/reminder-policy.ts'
import { serviceMailRequest } from '../_shared/customer-email-transport.ts'

interface ReminderData {
  requestId: string
  requestNumber: string
  clientName: string
  clientEmail: string
  status: string
  createdAt: string
  lastStatusChange: string
  reminderCount: number
  lastReminderSent?: string | null
  paymentStatus?: string | null
  paidAt?: string | null
  adminQuotedPrice?: number
  finalTotal?: number
  proposedContent?: string
  proposedImages?: string[]
}

function generateRequestNumber(num: number): string {
  return `ATH-${num.toString().padStart(4, '0')}`
}

Deno.serve(async (req) => {
  console.log('=== Daily Reminders Job Started ===')
  console.log('Time:', new Date().toISOString())

  // Only our own servers may start a run: it closes stale requests and emails customers.
  if (!serviceMailRequest(req, key => Deno.env.get(key))) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  try {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 })
    const input = await req.json().catch(() => ({}))
    const dryRun = input?.dryRun === true
    const runId = crypto.randomUUID()
    console.log(JSON.stringify({ event: 'reminder_run', runId, dryRun, source: String(input?.source ?? 'unknown').slice(0, 100), userAgent: req.headers.get('user-agent') }))
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    if (!supabaseUrl || !supabaseKey) throw new Error('Missing Supabase environment variables')
    const supabase = createClient(supabaseUrl, supabaseKey)

    // 0. إغلاق الطلبات المتوقفة لأكثر من 7 أيام
    // pending  → يُحسب من created_at (الطلب منتظر منذ الإنشاء)
    // quoted   → يُحسب من last_status_change (العميل منتظر منذ وصول العرض)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

    const { data: stalePending } = await supabase
      .from('publish_requests')
      .select('id, request_number, client_name, client_email')
      .eq('status', 'pending')
      .lt('created_at', sevenDaysAgo)
      .not('client_email', 'is', null)

    const { data: staleQuoted } = await supabase
      .from('publish_requests')
      .select('id, request_number, client_name, client_email')
      .eq('status', 'quoted')
      .lt('last_status_change', sevenDaysAgo)
      .not('client_email', 'is', null)

    const staleRequests = [...(stalePending ?? []), ...(staleQuoted ?? [])]

    if (!dryRun && staleRequests.length > 0) {
      console.log(`[AUTO-CLOSE] Found ${staleRequests.length} stale requests (pending: ${stalePending?.length ?? 0}, quoted: ${staleQuoted?.length ?? 0})`)

      for (const req of staleRequests) {
        try {
          const { error: updateError } = await supabase
            .from('publish_requests')
            .update({ status: 'auto_closed', updated_at: new Date().toISOString() })
            .eq('id', req.id)
            .in('status', ['pending', 'quoted'])

          if (updateError) { console.error(`[AUTO-CLOSE] Failed to close ${req.id}:`, updateError); continue }

          const requestNumber = generateRequestNumber(req.request_number)
          const emailResponse = await supabase.functions.invoke('send-enhanced-email', {
            body: {
              to: req.client_email,
              requestId:req.id,
              notificationKey:`auto-closed:${req.id}`,
              subject: `📋 تم إغلاق طلبك تلقائياً · ${requestNumber}`,
              html: createAutoClosedHTML(req.client_name, requestNumber),
              cc: 'first1saudi@gmail.com',
              options: { category: 'notification', priority: 'normal' }
            }
          })

          if (emailResponse.error || !emailResponse.data?.ok) {
            console.error(`[AUTO-CLOSE] Email failed for ${req.client_email}:`, emailResponse.error)
          } else {
            console.log(`[AUTO-CLOSE] ✅ Closed & notified: ${requestNumber} → ${req.client_email}`)
          }
        } catch (err) {
          console.error(`[AUTO-CLOSE] Error processing ${req.id}:`, err)
        }
      }
    } else {
      console.log('[AUTO-CLOSE] No stale requests found')
    }

    // 1. التذكيرات
    const { data: requests, error: requestsError } = await supabase
      .from('publish_requests')
      .select('id, request_number, client_name, client_email, status, created_at, last_status_change, last_reminder_sent, payment_status, paid_at, admin_quoted_price, final_total, proposed_content, proposed_images')
      .in('status', ['quoted', 'approved', 'content_review'])
      .not('client_email', 'is', null)

    if (requestsError) {
      console.error('Error fetching requests:', requestsError)
      return new Response(JSON.stringify({ error: 'Failed to fetch requests' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
    }

    if (!requests || requests.length === 0) {
      return new Response(JSON.stringify({ success: true, message: 'No requests need reminders', processed: 0, sent: 0 }), { headers: { 'Content-Type': 'application/json' } })
    }

    let processedCount = 0, sentCount = 0
    const results: any[] = []

    for (const request of requests) {
      try {
        processedCount++
        const { data: reminderLogs, error: historyError } = await supabase.from('email_reminder_logs').select('reminder_number, sent_at').eq('request_id', request.id).eq('reminder_type', request.status).order('sent_at', { ascending: false })
        if (historyError) throw new Error('Reminder history unavailable')
        const lastReminderSent = [reminderLogs?.[0]?.sent_at, request.last_reminder_sent].filter(Boolean).sort().at(-1) ?? null

        const reminderData: ReminderData = {
          requestId: request.id,
          requestNumber: generateRequestNumber(request.request_number),
          clientName: request.client_name,
          clientEmail: request.client_email,
          status: request.status,
          createdAt: request.created_at,
          lastStatusChange: request.last_status_change || request.created_at,
          reminderCount: Math.max(0, ...(reminderLogs ?? []).map(log => log.reminder_number)),
          lastReminderSent,
          paymentStatus: request.payment_status,
          paidAt: request.paid_at,
          adminQuotedPrice: request.admin_quoted_price,
          finalTotal: request.final_total,
          proposedContent: request.proposed_content,
          proposedImages: request.proposed_images
        }

        const reason = reminderSkipReason(reminderData)
        if (reason || dryRun) {
          results.push({ requestId: request.id, requestNumber: reminderData.requestNumber, status: request.status, action: reason ? 'skipped' : 'would_send', reason })
          continue
        }

        const reminderNumber = reminderData.reminderCount + 1
        let subject = '', htmlContent = ''

        if (request.status === 'quoted') {
          const price = request.final_total || request.admin_quoted_price || 0
          subject = `عرضك المخصص جاهز ومنتظر موافقتك 💰 · ${reminderData.requestNumber}`
          htmlContent = createQuoteReminderHTML(reminderData, reminderNumber, price)
        } else if (request.status === 'approved') {
          const amount = request.final_total || request.admin_quoted_price || 0
          subject = `طلبك معتمد! آن الأوان لإتمام الدفع 💳 · ${reminderData.requestNumber}`
          htmlContent = createPaymentReminderHTML(reminderData, reminderNumber, amount)
        } else if (request.status === 'content_review') {
          subject = `محتواك جاهز للمراجعة! 👁️ · ${reminderData.requestNumber}`
          htmlContent = createContentReminderHTML(reminderData, reminderNumber)
        } else { continue }

        const emailResponse = await supabase.functions.invoke('send-enhanced-email', {
          body: { notificationKey:`reminder:${request.id}:${request.status}:${reminderNumber}`,requestId:request.id,to: request.client_email, subject, html: htmlContent, cc: 'first1saudi@gmail.com', options: { category: 'notification', priority: 'normal', trackOpens: true, trackClicks: true } }
        })

        if (emailResponse.error || !emailResponse.data?.ok) {
          results.push({ requestId: request.id, requestNumber: reminderData.requestNumber, action: 'failed', error: emailResponse.error?.message })
          continue
        }

        const { error: logError } = await supabase.from('email_reminder_logs').insert({ request_id: request.id, client_email: request.client_email, reminder_type: request.status, reminder_number: reminderNumber, sent_at: new Date().toISOString(), email_subject: subject })
        if (logError) throw new Error('Reminder delivered but history write failed; delivery key protects retries')
        sentCount++
        results.push({ requestId: request.id, requestNumber: reminderData.requestNumber, status: request.status, action: 'sent', reminderNumber })

      } catch (error) {
        results.push({ requestId: request.id, action: 'error', error: error instanceof Error ? error.message : 'Unknown error' })
      }
    }

    console.log(`=== Done === Processed: ${processedCount}, Sent: ${sentCount}`)
    return new Response(JSON.stringify({ success: true, runId, dryRun, timestamp: new Date().toISOString(), processed: processedCount, sent: sentCount, results }), { headers: { 'Content-Type': 'application/json' } })

  } catch (error) {
    console.error('Job error:', error)
    return new Response(JSON.stringify({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
})

function createQuoteReminderHTML(data: ReminderData, reminderNum: number, price: number): string {
  const daysSince = Math.floor((Date.now() - new Date(data.lastStatusChange).getTime()) / (1000 * 60 * 60 * 24))
  const messages = [
    { emoji: '✨', title: 'عرضك المخصص جاهز', content: `عرضك منتظر موافقتك منذ ${daysSince} أيام. فريقنا جاهز للبدء فور موافقتك!` },
    { emoji: '⏰', title: 'لا تفوت الفرصة', content: `عرضك لا يزال ساري المفعول ومنتظر قرارك. فريقنا جاهز للبدء فور موافقتك!` },
    { emoji: '💬', title: 'هل تحتاج مساعدة؟', content: `إذا كانت لديك استفسارات، فريق دعم العملاء مستعد لمساعدتك.` }
  ]
  const msg = messages[Math.min(reminderNum - 1, 2)]
  return `<div style="direction:rtl;font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px"><div style="text-align:center;margin-bottom:24px"><div style="font-size:48px">${msg.emoji}</div><h2 style="color:#0E2855">${msg.title}</h2><p style="color:#6B7C99">طلب ${data.requestNumber}</p></div><div style="background:#F8FAFC;border-radius:12px;padding:20px;margin:20px 0"><p style="color:#0E2855;font-weight:bold">مرحباً ${data.clientName} 👋</p><p style="font-size:14px;line-height:1.8">${msg.content}</p></div><div style="background:#C9A961;color:white;border-radius:12px;padding:20px;margin:24px 0;text-align:center"><h3 style="color:white">العرض المخصص</h3><div style="font-size:24px;font-weight:bold">${price.toLocaleString('ar')} ر.س</div></div><div style="text-align:center;margin:32px 0"><a href="https://nukhba.media/dashboard/${data.requestId}" style="background:#059669;color:white;padding:16px 32px;text-decoration:none;border-radius:8px;font-weight:bold">✅ مراجعة العرض</a></div></div>`
}

function createPaymentReminderHTML(data: ReminderData, reminderNum: number, amount: number): string {
  const daysSince = Math.floor((Date.now() - new Date(data.lastStatusChange).getTime()) / (1000 * 60 * 60 * 24))
  const messages = [
    { emoji: '🎉', title: 'طلبك معتمد! آن الأوان للدفع', content: `تم اعتماد طلبك، لبدء تنفيذ مشروعك نحتاج فقط إتمام عملية الدفع.` },
    { emoji: '⏰', title: 'نحن منتظرون!', content: `فريقنا متحمس لبدء العمل منذ ${daysSince} أيام!` },
    { emoji: '💬', title: 'هل تحتاج مساعدة في الدفع؟', content: `إذا واجهت أي مشكلة، فريق دعم العملاء جاهز لمساعدتك.` }
  ]
  const msg = messages[Math.min(reminderNum - 1, 2)]
  return `<div style="direction:rtl;font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px"><div style="text-align:center;margin-bottom:24px"><div style="font-size:48px">${msg.emoji}</div><h2 style="color:#0E2855">${msg.title}</h2><p style="color:#6B7C99">طلب ${data.requestNumber}</p></div><div style="background:#F8FAFC;border-radius:12px;padding:20px;margin:20px 0"><p style="color:#0E2855;font-weight:bold">أهلاً ${data.clientName} 👋</p><p style="font-size:14px;line-height:1.8">${msg.content}</p></div><div style="background:#C9A961;color:white;border-radius:12px;padding:20px;margin:24px 0;text-align:center"><h3 style="color:white">المبلغ المطلوب</h3><div style="font-size:28px;font-weight:bold">${amount.toLocaleString('ar')} ر.س</div></div><div style="text-align:center;margin:32px 0"><a href="https://nukhba.media/dashboard/${data.requestId}" style="background:#059669;color:white;padding:16px 32px;text-decoration:none;border-radius:8px;font-weight:bold">💳 إتمام الدفع</a></div></div>`
}

function createAutoClosedHTML(clientName: string, requestNumber: string): string {
  return `<div style="direction:rtl;font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#fff"><div style="text-align:center;margin-bottom:24px"><div style="font-size:48px">📋</div><h2 style="color:#0E2855">تم إغلاق طلبك تلقائياً</h2><p style="color:#6B7C99">طلب ${requestNumber}</p></div><div style="background:#F8FAFC;border-radius:12px;padding:20px;margin:20px 0"><p style="color:#0E2855;font-weight:bold">مرحباً ${clientName} 👋</p><p style="font-size:14px;line-height:1.8;color:#374151">طلبك <strong>${requestNumber}</strong> كان بانتظار موافقتك لأكثر من أسبوع، لذلك أُغلق تلقائياً للحفاظ على تنظيم قائمة الطلبات.</p></div><div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:12px;padding:16px;margin:16px 0"><p style="font-size:13px;font-weight:bold;color:#92400E">📌 هل ترغب في المتابعة؟</p><p style="font-size:13px;line-height:1.8;color:#78350F">يسعدنا استقبال طلبك مجدداً — ما عليك سوى الدخول للموقع ورفع طلب جديد.</p></div><div style="text-align:center;margin:32px 0"><a href="https://nukhba.media/request" style="background:#059669;color:#fff;padding:16px 36px;text-decoration:none;border-radius:8px;font-weight:bold;font-size:15px">رفع طلب جديد</a></div><p style="text-align:center;font-size:12px;color:#6B7C99">إذا كان الإغلاق خطأً — <a href="https://nukhba.media/contact" style="color:#C9A961">تواصل معنا</a></p></div>`
}

function createContentReminderHTML(data: ReminderData, reminderNum: number): string {
  const daysSince = Math.floor((Date.now() - new Date(data.lastStatusChange).getTime()) / (1000 * 60 * 60 * 24))
  const messages = [
    { emoji: '🎨', title: 'محتواك جاهز للمراجعة', content: `فريقنا انتهى من تحضير محتواك! جاهز لمراجعتك والموافقة أو طلب تعديلات.` },
    { emoji: '⏰', title: 'في انتظار مراجعتك', content: `مرت ${daysSince} أيام على تسليم المحتوى.` },
    { emoji: '💬', title: 'هل المحتوى يحتاج تعديل؟', content: `إذا كان يحتاج تعديلات فلا تتردد في إخبارنا!` }
  ]
  const msg = messages[Math.min(reminderNum - 1, 2)]
  return `<div style="direction:rtl;font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px"><div style="text-align:center;margin-bottom:24px"><div style="font-size:48px">${msg.emoji}</div><h2 style="color:#0E2855">${msg.title}</h2><p style="color:#6B7C99">طلب ${data.requestNumber}</p></div><div style="background:#F8FAFC;border-radius:12px;padding:20px;margin:20px 0"><p style="color:#0E2855;font-weight:bold">أهلاً ${data.clientName} 👋</p><p style="font-size:14px;line-height:1.8">${msg.content}</p></div><div style="text-align:center;margin:32px 0"><a href="https://nukhba.media/dashboard/${data.requestId}" style="background:#059669;color:white;padding:16px 32px;text-decoration:none;border-radius:8px;font-weight:bold">👁️ مراجعة المحتوى</a></div></div>`
}
