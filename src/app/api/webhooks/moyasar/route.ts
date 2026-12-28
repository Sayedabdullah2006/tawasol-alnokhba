/**
 * Moyasar Webhook Handler
 * يستقبل إشعارات من Moyasar عند تغيير حالة الدفع
 * مهم للموثوقية في حالة فشل الـ callback العادي
 */

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { createServiceRoleClient } from '@/lib/supabase-server';

export async function POST(request: NextRequest) {
  try {
    // Step 1: Verify signature FIRST — reject unauthorized requests immediately
    const raw = await request.text();
    if (raw.length > 131072) return NextResponse.json({ error: 'payload too large' }, { status: 413 });
    let payload: any;
    try { payload = JSON.parse(raw) } catch { return NextResponse.json({ error: 'invalid json' }, { status: 400 }) }
    const signature = request.headers.get('x-moyasar-signature') || (typeof payload.secret_token === 'string' ? payload.secret_token : null);
    const webhookSecret = process.env.MOYASAR_WEBHOOK_SECRET;

    if (!webhookSecret) {
      console.error('[WEBHOOK] ❌ MOYASAR_WEBHOOK_SECRET not configured');
      return NextResponse.json({ error: 'server misconfigured' }, { status: 500 });
    }

    // استخدام timingSafeEqual لمنع هجمات التوقيت (timing attacks)
    const sigBuf = Buffer.from(signature ?? '')
    const expBuf = Buffer.from(webhookSecret)
    const signatureValid = sigBuf.length === expBuf.length &&
      timingSafeEqual(sigBuf, expBuf)

    if (!signature || !signatureValid) {
      console.error('[WEBHOOK] ❌ Invalid signature — rejected');
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    // Step 2: Parse body only after signature passes
    // Payload is parsed above; no side effects occur until the shared secret is verified.
    console.log('[WEBHOOK] ✅ Signature verified, processing:', payload.type);

    const supabase = await createServiceRoleClient();
    let sandboxPartner = false;
    if (payload.data?.metadata?.resource_type === 'partner_order') {
      try {
        const { storedCheckout } = await import('@/lib/partners/checkout');
        const { uuid } = await import('@/lib/partners/auth');
        sandboxPartner = (await storedCheckout(uuid(payload.data.metadata.partner_checkout_id))).sandbox;
      } catch {
        return NextResponse.json({ error: 'retry_required' }, { status: 503 });
      }
    }

    // Step 3: Log to webhook_logs
    try {
      if (!sandboxPartner) await supabase.from('webhook_logs').insert({
        event_type: payload.type,
        payment_id: payload.data?.id,
        request_id: payload.data?.metadata?.request_id,
        raw_payload: { id: payload.id, type: payload.type, data: { id: payload.data?.id, metadata: payload.data?.metadata } },
        processed_at: new Date().toISOString(),
      });
    } catch (logError) {
      console.error('[WEBHOOK] ⚠️ Failed to log webhook:', logError);
    }

    // يدعم الصيغة القديمة والجديدة لأسماء أحداث ميسر.
    // دفعة ناجحة لم نتمكن من تسجيلها تُعاد بـ 503: ميسر يعيد الإرسال 5 مرات خلال نحو 4 ساعات ثم يتوقف.
    if ((payload.type === 'payment.paid' || payload.type === 'payment_paid') && payload.data) {
      const { id: paymentId, metadata } = payload.data;
      if (metadata?.resource_type === 'partner_order') {
        try {
          const { settlePartnerPayment } = await import('@/lib/partners/checkout');
          await settlePartnerPayment(paymentId, metadata?.partner_checkout_id);
          return NextResponse.json({ received: true });
        } catch (error) {
          console.error('[PARTNER_WEBHOOK] verification failed; provider should retry', error);
          return NextResponse.json({ error: 'retry_required' }, { status: 503 });
        }
      }

      if (metadata?.resource_type === 'company_quote') {
        try {
          const { settleQuotePayment } = await import('@/lib/company-quote/server');
          const result = await settleQuotePayment(paymentId);
          console.log('[WEBHOOK] Company quote result:', result);
        } catch (processError) {
          console.error('[WEBHOOK] Error processing company quote payment:', processError);
          return NextResponse.json({ error: 'retry_required' }, { status: 503 });
        }
        return NextResponse.json({ received: true });
      }

      if (metadata?.resource_type === 'membership_topup' && metadata?.topup_id) {
        try {
          const { verifyAndApplyMembershipTopup } = await import('@/lib/membership-topup-payment');
          const result = await verifyAndApplyMembershipTopup(paymentId, metadata.topup_id);
          console.log('[WEBHOOK] Membership topup result:', result.reason);
          if (!result.success) return NextResponse.json({ error: 'retry_required' }, { status: 503 });
        } catch (processError) {
          console.error('[WEBHOOK] Error processing membership topup:', processError);
          return NextResponse.json({ error: 'retry_required' }, { status: 503 });
        }
        return NextResponse.json({ received: true });
      }
      if (metadata?.resource_type === 'membership' && metadata?.membership_id) {
        try {
          const { verifyAndActivateMembership } = await import('@/lib/membership-payment');
          const result = await verifyAndActivateMembership(paymentId, metadata.membership_id);
          console.log('[WEBHOOK] Membership result:', result.reason);
          if (!result.success) return NextResponse.json({ error: 'retry_required' }, { status: 503 });
        } catch (processError) {
          console.error('[WEBHOOK] Error processing membership payment:', processError);
          return NextResponse.json({ error: 'retry_required' }, { status: 503 });
        }
        return NextResponse.json({ received: true });
      }
      const requestId = metadata?.request_id;

      if (!requestId) {
        console.error('[WEBHOOK] ❌ Missing request_id in metadata');
        return NextResponse.json({ received: true }); // return 200 always
      }

      try {
        const { verifyAndUpdatePayment } = await import('@/lib/moyasar-server');
        const result = await verifyAndUpdatePayment(paymentId, requestId);
        console.log('[WEBHOOK] Result:', result.reason);

        // Update webhook log with result
        try {
          await supabase.from('webhook_logs').update({
            status: result.success ? 'success' : 'failed',
            response_message: result.reason
          }).eq('payment_id', paymentId);
        } catch {} // Ignore logging errors
        if (!result.success) return NextResponse.json({ error: 'retry_required' }, { status: 503 });

      } catch (processError) {
        console.error('[WEBHOOK] ❌ Error processing payment:', processError);
        return NextResponse.json({ error: 'retry_required' }, { status: 503 });
      }
    } else if ((payload.type === 'payment.refunded' || payload.type === 'payment_refunded') && payload.data?.id) {
      try {
        const { completeProviderRefund } = await import('@/lib/refund-webhooks')
        const result = await completeProviderRefund({
          provider: 'moyasar', providerPaymentId: payload.data.id,
          providerRefundId: payload.data.refund_id ?? null, payload,
        })
        console.log('[WEBHOOK] Refund result:', result.reason)
      } catch (processError) {
        console.error('[WEBHOOK] Error processing refund:', processError)
      }
    } else {
      console.log('[WEBHOOK] ⚠️ Skipping non-payment event:', payload.type);
    }

    return NextResponse.json({ received: true });

  } catch (error) {
    console.error('[WEBHOOK] 💥 Webhook error:', error);
    return NextResponse.json({ error: 'retry_required' }, { status: 503 });
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    message: 'Moyasar webhook endpoint is running',
    timestamp: new Date().toISOString()
  });
}
