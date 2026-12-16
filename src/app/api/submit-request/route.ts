import {getPublishedCatalog} from '@/lib/catalog/server'
import {activePackages, newsPrice, CatalogError} from '@/lib/catalog/model'
import { campaignPackagePrice, campaignPackages } from '@/lib/catalog/campaign'
import { validateNews } from '@/lib/individual-news'
import { getIndividualPackage, includesVideoDesign, priceIndividualPackage, resolvePackageChannels, VIDEO_DESIGN, type IndividualPackage } from '@/lib/individual-packages'
import { NextResponse } from 'next/server'
import {validSsoOrigin} from '@/lib/sso'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase-server'
import { generateRequestNumber } from '@/lib/utils'
import { notifyRequestReceivedToClient } from '@/lib/email'
import { CATEGORIES, packageHasSponsoredCampaign } from '@/lib/constants'
import { calculateAutoQuote, calculateCampaignQuote, CAMPAIGN_DISCOUNT_PCT, parseSubOption } from '@/lib/auto-quote'
import { normalizeImageUrls, normalizeSupportingDocuments } from '@/lib/request-attachments'
import { normalizeRecoveryEmail, parseRecoveryToken, verifyLocalRecoverySecret } from '@/lib/request-recovery'

// الحالات التي تُعدّ «طلباً قائماً» يمنع رفع طلب جديد (قبل الدفع/الاكتمال).
// بعد الدفع (paid وما بعده) أو الإغلاق (مرفوض/مغلق/مكتمل) يُسمح بطلب جديد.
const OPEN_BLOCKING_STATUSES = [
  'pending', 'quoted', 'negotiation', 'approved', 'payment_review', 'info_requested',
] as const

async function resolvePublisherChannels(
  db: Awaited<ReturnType<typeof createServiceRoleClient>>,
  publisherId: string,
  pkg: IndividualPackage,
  channels: string[],
) {
  const { data: publisher, error } = await db.from('influencers')
    .select('x_followers, ig_followers, li_followers, tk_followers')
    .eq('id', publisherId).eq('is_active', true).maybeSingle()
  if (error || !publisher) return null
  const available = [
    publisher.x_followers ? 'x' : '',
    publisher.ig_followers ? 'ig' : '',
    publisher.li_followers ? 'li' : '',
    publisher.tk_followers ? 'tk' : '',
  ].filter(Boolean)
  try { return resolvePackageChannels(pkg, channels, available) } catch { return null }
}

export async function POST(request: Request) {
  if(!validSsoOrigin(request))return NextResponse.json({error:'طلب غير مسموح'},{status:403})
  try {
    const userClient=await createServerSupabaseClient(),{data:{user},error:identityError}=await userClient.auth.getUser()
    if(identityError&&(identityError.status??0)>=500)return NextResponse.json({error:'تعذر التحقق من جلستك مؤقتًا. أعد المحاولة.'},{status:503})
    if(!user)return NextResponse.json({error:'سجّل الدخول لإرسال طلبك.',code:'LOGIN_REQUIRED'},{status:401})
    const userId=user.id

    const body = await request.json()
    const isCampaign = body.request_type === 'campaign'
    const isIndividual = (body.client_type ?? 'individual') === 'individual'
    const needsManualQuote = !isIndividual || (!isCampaign && body.category === 'Others')
    const catalog = needsManualQuote ? null : await getPublishedCatalog()
    const individualPackages = catalog ? (isCampaign ? campaignPackages(catalog) : activePackages(catalog)) : []
    const pkg = getIndividualPackage(body.selected_package ?? '', individualPackages)
    if (catalog && body.catalog_version !== catalog.version) return NextResponse.json({code:'CATALOG_CHANGED',error:'تحدثت الباقات والأسعار. أعد تحميلها وراجع الإجمالي قبل المتابعة.'},{status:409})
    if ((catalog || body.selected_package) && !pkg) {
      return NextResponse.json({ error: 'اختر باقة متاحة' }, { status: 400 })
    }
    if (catalog && !isCampaign) {
      try { validateNews(body.category, body.sub_option) } catch { return NextResponse.json({ error: 'نوع الخبر أو الخيار الفرعي غير صالح' }, { status: 400 }) }
      if (body.selected_package === 'v2_career') {
        const career = body.career
        if (body.category !== 'cv' || !career || !['ar','en'].includes(career.language) ||
            ['goal','experience','education'].some(key => typeof career[key] !== 'string' || !career[key].trim() || career[key].length > 6000)) {
          return NextResponse.json({ error: 'أكمل بيانات الحضور المهني' }, { status: 400 })
        }
        body.content = `${body.content ?? ''}\n\n${JSON.stringify({ language: career.language, goal: career.goal, experience: career.experience, education: career.education })}`
      }
    }
    const serviceClient = await createServiceRoleClient()

    // Ownership follows the verified session, never a contact email.

    // ── منع تقديم طلب جديد ما دام للعميل طلب قائم لم يُدفع ولم يكتمل ──────
    // لا يحق للعميل رفع أكثر من طلب واحد في الحالات التالية (قبل الدفع/الاكتمال).
    if (userId) {
      const { data: openReq } = await serviceClient
        .from('publish_requests')
        .select('id, status')
        .eq('user_id', userId)
        .in('status', OPEN_BLOCKING_STATUSES)
        .limit(1)
      if (openReq && openReq.length > 0) {
        return NextResponse.json({
          error: 'لديك طلب قائم لم يكتمل بعد. يُرجى إكمال دفعه أو انتظار اكتماله قبل تقديم طلب جديد.',
          code: 'OPEN_REQUEST_EXISTS',
        }, { status: 409 })
      }
    }

    const submittedExtras = Array.isArray(body.selected_extras) ? [...new Set<string>(body.selected_extras)] : []
    const selectedExtras = pkg && includesVideoDesign(pkg.id) ? submittedExtras.filter(id => id !== VIDEO_DESIGN.id) : submittedExtras
    const videoSelected = selectedExtras.includes(VIDEO_DESIGN.id)
    if (videoSelected && !pkg) return NextResponse.json({ error: 'تصميم الفيديو يتطلب اختيار باقة' }, { status: 400 })
    const channels: string[]       = Array.isArray(body.channels) ? body.channels : []
    const now   = new Date().toISOString()

    // ── تحقق من كود الخصم (إن وُجد) ─────────────────────────────
    let discountRow: {
      id: string
      code: string
      discount_pct: number
      expires_at: string
      is_active: boolean
      max_uses: number | null
      used_count: number
      max_discount_amount: number | null
      recovery_draft_id: string | null
    } | null = null
    if (body.discount_code) {
      const { data: dc } = await serviceClient
        .from('discount_codes')
        .select('*')
        .eq('code', String(body.discount_code).trim().toUpperCase())
        .single()
      let recoveryOfferValid = !dc?.recovery_draft_id
      if (dc?.recovery_draft_id && body.recovery_token) {
        const parsedToken = parseRecoveryToken(String(body.recovery_token))
        if (parsedToken && parsedToken.id === dc.recovery_draft_id) {
          const authorizedToken = parsedToken
          const { data: recoveryDraft } = await serviceClient
            .from('request_recovery_drafts')
            .select('id, access_token_hash, client_email, selected_package, status, offer_code, offer_expires_at')
            .eq('id', dc.recovery_draft_id)
            .maybeSingle()
          const tokenValid = !!recoveryDraft && (
            authorizedToken.emailSigned
            || (!!authorizedToken.localSecret && verifyLocalRecoverySecret(authorizedToken.localSecret, recoveryDraft.access_token_hash))
          )
          recoveryOfferValid = !!recoveryDraft
            && tokenValid
            && recoveryDraft.status === 'active'
            && recoveryDraft.offer_code === dc.code
            && !!recoveryDraft.offer_expires_at
            && new Date(recoveryDraft.offer_expires_at) > new Date()
            && normalizeRecoveryEmail(recoveryDraft.client_email) === normalizeRecoveryEmail(String(body.client_email ?? ''))
            && recoveryDraft.selected_package === String(body.selected_package ?? '')
        }
      }
      if (
        dc && dc.is_active &&
        new Date(dc.expires_at) > new Date() &&
        (dc.max_uses === null || dc.used_count < dc.max_uses) &&
        recoveryOfferValid
      ) {
        discountRow = dc
      }
      if (!discountRow) {
        return NextResponse.json({ error: 'كود الخصم غير صالح لهذا الطلب أو انتهت صلاحيته' }, { status: 400 })
      }
    }

    // ── مسار الحملة ──────────────────────────────────────────────
    if (isCampaign) {
      const campaignPostsRaw: Array<{
        category: string
        sub_option: string | null
        title: string
        content: string
        preferred_date?: string | null
        images?: string[]
        supporting_documents?: unknown
        link?: string | null
        hashtags?: string | null
      }> = Array.isArray(body.campaign_posts) ? body.campaign_posts : []

      if (campaignPostsRaw.length < 2 || campaignPostsRaw.length > 10) {
        return NextResponse.json({ error: 'اختر من منشورين إلى عشرة منشورات للحملة' }, { status: 400 })
      }

      const campaignPosts = campaignPostsRaw.map(post => ({
        ...post,
        images: normalizeImageUrls(post.images),
        supporting_documents: normalizeSupportingDocuments(post.supporting_documents),
      }))

      const campaignChannels = pkg
        ? await resolvePublisherChannels(serviceClient, body.influencer_id, pkg, channels)
        : channels
      if (!campaignChannels) {
        return NextResponse.json({ error: 'اختر القنوات المطلوبة والمتاحة للباقة' }, { status: 400 })
      }
      const campaignScope = campaignChannels.length > 1 ? 'all' : 'single'

      const pricingPosts = campaignPosts.map(post => ({ category: post.category, subOption: parseSubOption(post.sub_option) }))
      let pricing: ReturnType<typeof campaignPackagePrice> | null = null
      if (pkg && catalog) {
        try {
          pricing = campaignPackagePrice(catalog, pkg, pricingPosts)
        } catch {
          return NextResponse.json({ error: 'راجع فئات منشورات الحملة وخياراتها الفرعية' }, { status: 400 })
        }
      }
      const manualEstimate = pricing ? null : calculateCampaignQuote(
        pricingPosts.map(post => ({ ...post, clientType: body.client_type })),
        selectedExtras,
        CAMPAIGN_DISCOUNT_PCT,
        channels.length,
      )
      // The design is billed once after the multi-post discount, before any coupon.
      const videoHalalas = videoSelected ? VIDEO_DESIGN.price * 100 : 0
      const campaignBaseTotal = pricing ? pricing.subtotal / 100 : manualEstimate!.total
      const subtotal = (pricing?.subtotal ?? 0) + videoHalalas
      const campaignSubtotalDisplay = pricing ? pricing.beforeCampaignDiscount / 100 : manualEstimate!.postsSubtotal
      const campaignExtrasTotal = manualEstimate?.extrasTotal ?? videoHalalas / 100
      const campaignUserExtras = pkg ? [...pkg.includedExtras, ...(videoSelected ? [VIDEO_DESIGN.id] : [])] : selectedExtras
      const couponPct = Number(discountRow?.discount_pct ?? 0)
      const couponDiscount = pricing
        ? Math.min(Math.round((subtotal - pricing.advertising) * couponPct / 100),
            discountRow?.max_discount_amount == null ? Infinity : Math.round(discountRow.max_discount_amount * 100))
        : 0
      const campaignFinalPrice = pricing ? (subtotal - couponDiscount) / 100 : campaignBaseTotal
      const packageSnapshot = catalog && pkg && pricing ? {
        version: catalog.version,
        package: pkg,
        pricing: { ...pricing, subtotal, currency: 'SAR', unit: 'halala', extras: videoSelected ? [{ ...VIDEO_DESIGN, price: videoHalalas }] : [], vat: 0,
          discount_pct: couponPct, discount: couponDiscount, total: subtotal - couponDiscount },
      } : null

      // استخدم بيانات أول منشور لحقول title/content/category الإلزامية في الجدول
      const firstPost = campaignPosts[0]

      const { data, error } = await serviceClient
        .from('publish_requests')
        .insert({
          user_id:          userId,
          influencer_id:    body.influencer_id,
          client_type:      body.client_type,
          org_name:           body.org_name ?? null,
          org_representative: body.org_representative ?? null,
          org_license:        body.org_license ?? null,

          // حقول إلزامية في الجدول — نملؤها ببيانات أول منشور
          category:         'campaign',
          title:            firstPost.title,
          content:          firstPost.content,
          scope:            campaignScope,
          images:           'one',

          // حقول الحملة
          request_type:         'campaign',
          campaign_post_count:  campaignPosts.length,
          campaign_duration:    body.campaign_duration ?? null,
          campaign_posts:       campaignPosts,
          campaign_subtotal:    campaignSubtotalDisplay,
          campaign_discount_pct: CAMPAIGN_DISCOUNT_PCT,

          channels:         campaignChannels,
          extras:           campaignUserExtras,
          num_posts:        campaignPosts.length,

          link:             firstPost.link ?? null,
          hashtags:         firstPost.hashtags ?? null,
          preferred_date:   firstPost.preferred_date ?? null,
          content_images:   normalizeImageUrls(firstPost.images),
          supporting_documents: normalizeSupportingDocuments(firstPost.supporting_documents),

          client_name:      body.client_name,
          client_phone:     body.client_phone,
          client_email:     body.client_email,
          client_city:      body.client_city,
          x_handle:         body.x_handle,

          ...(packageSnapshot ? { package_snapshot: packageSnapshot, source_site: 'nukhba' } : {}),

          // تسعير (admin_quoted_price / final_total تُضبط حسب نوع العميل بالأسفل)
          base_price:            campaignBaseTotal,
          extras_total:          campaignExtrasTotal,
          vat_amount:            0,
          total_amount:          pricing ? subtotal / 100 : campaignBaseTotal,
          admin_offered_extras:  [],
          user_selected_extras:  campaignUserExtras,
          extras_selected_total: 0,
          estimated_reach:       0,

          // كود الخصم
          discount_code:         discountRow ? discountRow.code : null,
          discount_code_id:      discountRow ? discountRow.id   : null,
          discount_pct:          discountRow ? Number(discountRow.discount_pct) : null,
          discount_amount:       couponDiscount > 0 ? couponDiscount / 100 : null,

          // الأفراد: الحملة معتمدة مباشرةً للدفع (بلا عرض/تفاوض). الجهات: تسعير يدوي.
          ...(isIndividual
            ? {
                admin_quoted_price: campaignFinalPrice,
                final_total:        campaignFinalPrice,
                status:             'approved',
                quoted_at:          now,
                approved_at:        now,
                auto_quoted_at:     now,
                auto_quote_note:    `حملة ${campaignPosts.length} منشورات — باقة: ${pkg?.name} — خصم ${CAMPAIGN_DISCOUNT_PCT}%`,
              }
            : {
                admin_quoted_price: null,
                final_total:        null,
                status:             'pending',
                quoted_at:          null,
                quote_expires_at:   null,
                auto_quoted_at:     null,
                auto_quote_note:    `بانتظار تسعير الإدارة — حملة ${campaignPostsRaw.length} منشورات (نوع عميل: ${body.client_type})`,
              }),
          last_status_change: now,
          auto_quote_tier:   pkg?.id ?? null,
          updated_at:        now,
        })
        .select('request_number, id')
        .single()

      if (error) {
        console.error('Campaign insert error:', error)
        return NextResponse.json({ error: 'فشل حفظ الطلب' }, { status: 500 })
      }

      if (discountRow) {
        await serviceClient.from('discount_codes').update({ used_count: discountRow.used_count + 1 }).eq('id', discountRow.id)
        if (discountRow.recovery_draft_id) {
          await serviceClient.from('request_recovery_drafts').update({
            status: 'recovered',
            recovered_request_id: data.id,
            completed_at: now,
            updated_at: now,
          }).eq('id', discountRow.recovery_draft_id)
        }
      }

      const requestNumber = generateRequestNumber(data.request_number)

      // الأفراد: لا إيميل قبل الدفع (الأدمن يُنبَّه بعد الدفع عبر CC تأكيد الدفع). الجهات تُراجَع.
      if (!isIndividual) {
        if (body.client_email) {
          notifyRequestReceivedToClient({
            clientEmail: body.client_email,
            requestNumber,
            clientName:  body.client_name ?? 'عزيزنا',
            category:    `حملة (${campaignPostsRaw.length} منشورات)`,
            title:       firstPost.title,
            content:     firstPost.content,
            channels,
            requestId:   data.id,
          }).catch(e => console.error('Campaign received email failed:', e))
        }
      }

      return NextResponse.json({
        requestNumber,
        id: data.id,
        quotedTotal: isIndividual ? campaignFinalPrice : null,
        readyForPayment: isIndividual,
      })
    }

    // ── مسار المنشور الواحد ───────────────────────────────────────
    const subOptionForCalc = body.sub_option &&
      typeof body.sub_option === 'object' &&
      'subcategory' in body.sub_option
        ? body.sub_option
        : (typeof body.sub_option === 'string' ? body.sub_option : null)

    const selectedPackage = pkg?.id ?? null
    const effectiveChannels = pkg
      ? await resolvePublisherChannels(serviceClient, body.influencer_id, pkg, channels)
      : channels
    if (!effectiveChannels) {
      return NextResponse.json({ error: 'اختر القنوات المطلوبة والمتاحة للباقة' }, { status: 400 })
    }
    const effectiveScope = effectiveChannels.length > 1 ? 'all' : 'single'

    // الإضافات المضمَّنة في الباقة (مدمجة في السعر الثابت — لا تُضاف فوقه)
    const effectivePkg = pkg
    const availableExtras = [...(catalog?.extras ?? []).filter(e => e.enabled && (e.id !== 'infographic' || body.category === 'cv')), VIDEO_DESIGN]
    if (pkg && selectedExtras.some(id => !availableExtras.some(e => e.id === id))) return NextResponse.json({ error: 'إضافة غير صالحة' }, { status: 400 })
    const packageIncludedExtras: string[] = effectivePkg ? effectivePkg.includedExtras : []

    const priceCalc = calculateAutoQuote({
      category:       body.category ?? '',
      subOption:      subOptionForCalc,
      clientType:     body.client_type ?? 'individual',
      selectedExtras,
      channelCount:   effectiveChannels.length,
    })

    // سعر الباقة = سعر الباقة الأساسية (الديناميكي حسب نوع الخبر) × معامل الباقة
    //  - الأساسية: المعامل 1.0  → السعر التلقائي للخبر
    //  - الاحتراف: ×1.46 ، التميز: ×1.60
    const v2Price = effectivePkg ? priceIndividualPackage(newsPrice(catalog!,body.category,subOptionForCalc), effectivePkg, availableExtras.filter(e => selectedExtras.includes(e.id)), discountRow ? Number(discountRow.discount_pct) : 0, body.category) : null
    const packagePrice = v2Price ? v2Price.subtotal / 100 : priceCalc.total

    // تطبيق كود الخصم على سعر الباقة النهائي
    const singleDiscountAmt = Math.min(v2Price ? v2Price.discount / 100 : discountRow ? Math.round(packagePrice * Number(discountRow.discount_pct) / 100) : 0, discountRow?.max_discount_amount == null ? Number.POSITIVE_INFINITY : Number(discountRow.max_discount_amount))
    if (v2Price) { v2Price.discount = Math.round(singleDiscountAmt * 100); v2Price.total = v2Price.subtotal - v2Price.discount }
    const singleFinalPrice = Math.round((packagePrice - singleDiscountAmt)*100)/100

    // Store the package and paid add-ons separately while preserving the approved total.
    const extrasHalalas = v2Price?.extras.reduce((sum, extra) => sum + extra.price, 0) ?? 0
    const storedBasePrice = v2Price ? (v2Price.subtotal - extrasHalalas) / 100 : priceCalc.basePrice
    const storedExtrasTotal = v2Price ? extrasHalalas / 100 : priceCalc.extrasTotal
    const storedTotalAmount = packagePrice
    const recordedExtras = [...new Set([...packageIncludedExtras, ...(v2Price?.extras ?? []).map(extra => extra.id)])]

    const { data, error } = await serviceClient
      .from('publish_requests')
      .insert({
        user_id:          userId,
        influencer_id:    body.influencer_id,
        client_type:      body.client_type,
        org_name:           body.org_name ?? null,
        org_representative: body.org_representative ?? null,
        org_license:        body.org_license ?? null,
        category:         body.category,
        sub_option:       body.sub_option
          ? (typeof body.sub_option === 'object'
              ? JSON.stringify(body.sub_option)
              : body.sub_option)
          : null,
        channels:         effectiveChannels,
        scope:            effectiveScope,
        images:           'one',
        extras:           selectedExtras,
        num_posts:        1,
        title:            body.title,
        content:          body.content,
        link:             body.link,
        hashtags:         body.hashtags,
        preferred_date:   body.preferred_date,
        content_images:   normalizeImageUrls(body.content_images),
        supporting_documents: normalizeSupportingDocuments(body.supporting_documents),
        client_name:      body.client_name,
        client_phone:     body.client_phone,
        client_email:     body.client_email,
        client_city:      body.client_city,
        x_handle:         body.x_handle,

        request_type:     'single',
        ...(pkg && v2Price ? { package_snapshot: { version: catalog!.version, package: effectivePkg, pricing: v2Price }, source_site: 'nukhba' } : {}),

        base_price:            storedBasePrice,
        extras_total:          storedExtrasTotal,
        vat_amount:            0,
        total_amount:          storedTotalAmount,
        admin_offered_extras:  [],
        user_selected_extras:  recordedExtras,
        extras_selected_total: 0,
        estimated_reach:       0,

        // كود الخصم
        discount_code:    discountRow ? discountRow.code : null,
        discount_code_id: discountRow ? discountRow.id   : null,
        discount_pct:     discountRow ? Number(discountRow.discount_pct) : null,
        discount_amount:  !needsManualQuote && singleDiscountAmt > 0 ? singleDiscountAmt : null,

        // الأفراد: اعتماد مباشر للدفع (بلا عرض/تفاوض). الجهات و«أخرى»: بانتظار تسعير الإدارة يدوياً.
        ...(!needsManualQuote
          ? {
              admin_quoted_price: singleFinalPrice,
              final_total:        singleFinalPrice,
              status:             'approved',
              quoted_at:          now,
              approved_at:        now,
              auto_quote_tier:    selectedPackage,
              auto_quoted_at:     now,
              auto_quote_note:    pkg
                ? `باقة: ${pkg.name} — فئة: ${body.category}${packageHasSponsoredCampaign(pkg, singleFinalPrice) ? ' — حملة ممولة' : ''}`
                : `تسعير تلقائي — فئة: ${body.category}، إضافات: ${selectedExtras.length}`,
            }
          : {
              admin_quoted_price: null,
              final_total:        null,
              status:             'pending',
              quoted_at:          null,
              quote_expires_at:   null,
              auto_quote_tier:    null,
              auto_quoted_at:     null,
              auto_quote_note:    `بانتظار تسعير الإدارة — فئة: ${body.category} (نوع عميل: ${body.client_type})`,
            }),
        last_status_change: now,
        updated_at:        now,
      })
      .select('request_number, id')
      .single()

    if (error) {
      console.error('Insert error:', error)
      return NextResponse.json({ error: 'فشل حفظ الطلب' }, { status: 500 })
    }


    if (discountRow) {
      await serviceClient.from('discount_codes').update({ used_count: discountRow.used_count + 1 }).eq('id', discountRow.id)
      if (discountRow.recovery_draft_id) {
        await serviceClient.from('request_recovery_drafts').update({
          status: 'recovered',
          recovered_request_id: data.id,
          completed_at: now,
          updated_at: now,
        }).eq('id', discountRow.recovery_draft_id)
      }
    }

    const requestNumber = generateRequestNumber(data.request_number)

    const cat       = CATEGORIES.find(c => c.id === body.category)
    const catNameAr = cat?.nameAr ?? body.category

    // الأفراد (تسعير فوري → دفع): لا نُرسل أي إيميل قبل الدفع — لا للأدمن ولا للعميل.
    // الأدمن يُنبَّه بعد الدفع عبر نسخة (CC) من إيميل تأكيد الدفع. الجهات و«أخرى» تُراجَع يدوياً.
    if (needsManualQuote) {
      if (body.client_email) {
        notifyRequestReceivedToClient({
          clientEmail: body.client_email,
          requestNumber,
          clientName:  body.client_name ?? 'عزيزنا',
          category:    catNameAr,
          title:       body.title,
          content:     body.content,
          channels:    effectiveChannels,
          requestId:   data.id,
        }).catch(e => console.error('Received email failed:', e))
      }
    }

    return NextResponse.json({
      requestNumber,
      id: data.id,
      quotedTotal: needsManualQuote ? null : singleFinalPrice,
      readyForPayment: !needsManualQuote,
    })

  } catch (err) {
    if(err instanceof CatalogError) return NextResponse.json({error:err.code},{status:err.status})
    console.error('Submit error:', err)
    return NextResponse.json({ error: 'حدث خطأ في الخادم' }, { status: 500 })
  }
}
