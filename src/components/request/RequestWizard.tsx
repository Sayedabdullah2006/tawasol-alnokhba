'use client'
import {useIndividualCatalog} from '@/hooks/useIndividualCatalog'
import {activePackages, newsPrice, PACKAGE_IDS, startingPrice} from '@/lib/catalog/model'
import {CHANNEL_NAMES} from '@/lib/package-features'
import {campaignPackagePrice, campaignPackages} from '@/lib/catalog/campaign'

import { getIndividualPackage, includesVideoDesign, packagePrice, resolvePackageChannels, VIDEO_DESIGN } from '@/lib/individual-packages'
import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react'
import localFont from 'next/font/local'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import GoogleSignIn from '@/components/auth/GoogleSignIn'
import { REQUEST_AFTER_LOGIN } from '@/lib/portal-login'
import { createClient } from '@/lib/supabase'
import { useCategories, useSiteContent, type DBCategory, type SiteContent } from '@/lib/hooks'
import { useToast } from '@/components/ui/Toast'
import type { Influencer } from '@/components/pricing/StepInfluencer'
import type { RequestType } from './RStepRequestType'
import type { ClientType } from './RStep1ClientType'
import type { CampaignSetup } from './RStepCampaignSetup'
import RStep3Details, { type ContentDetails } from './RStep3Details'
import RStepExtras from './RStepExtras'
import RStep5Contact, { type ContactData } from './RStep5Contact'
import NewsTypeGrid from './NewsTypeGrid'
import PackagePicker, { instalment, sar } from './PackagePicker'
import styles from './RequestWizard.module.css'
import { TERMS_TEXT } from './RStep6Terms'
import RStepCampaignPosts, { type CampaignPostData, makeEmptyPost, isPostComplete } from './RStepCampaignPosts'
import SuccessScreen from './SuccessScreen'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Button from '@/components/ui/Button'
import NavGlider from '@/components/motion/NavGlider'
import RequestManageActions from '@/components/dashboard/RequestManageActions'
import { getStatusLabel } from '@/lib/status-labels'
import { COMPETITION_SUBCATEGORIES, getCompetitionPositions, CATEGORY_CONDITIONS, type RequestStatus } from '@/lib/constants'
import { CAMPAIGN_DISCOUNT_PCT } from '@/lib/auto-quote'
import MembershipBenefitPicker, { type MembershipBenefitWallet } from '@/components/memberships/MembershipBenefitPicker'
import RequestReviewsTrust from './RequestReviewsTrust'
import {
  membershipBenefitSelectionLabel,
  type MembershipBenefitSelection,
  type MembershipBenefitType,
} from '@/lib/memberships'

// خط العناوين في صفحة الطلب، مستضاف في المستودع مثل خط Cairo ويُحمَّل هنا فقط.
const displayArabic = localFont({
  src: '../../app/fonts/alexandria-arabic-wght-normal.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-alexandria-arabic',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0600-06FF,U+0750-077F,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FEFC' }],
})
const displayLatin = localFont({
  src: '../../app/fonts/alexandria-latin-wght-normal.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-alexandria-latin',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+2000-200B,U+2012-206F,U+20AC' }],
})

// القيم الافتراضية لمحتوى الموقع (تُستخدم حتى يصل المحتوى المعدَّل من القاعدة)
// الشروط العامة محذوفة — يُكتفى بشروط القبول بحسب الفئة.
const SITE_CONTENT_FALLBACK: SiteContent = {
  terms_text: TERMS_TEXT,
  news_conditions_general: [],
  news_conditions_footer: '',
  category_conditions: CATEGORY_CONDITIONS,
}

// ─── خيارات القوائم المنسدلة ───────────────────────────────────────
const REQUEST_TYPE_OPTIONS: { id: RequestType; label: string }[] = [
  { id: 'single',   label: 'خبر واحد' },
  { id: 'campaign', label: 'حملة من عدة أخبار' },
]

const CLIENT_TYPE_OPTIONS: { id: ClientType; label: string }[] = [
  { id: 'individual', label: 'باسمي' },
  { id: 'business',   label: 'شركة أو مؤسسة' },
  { id: 'government', label: 'جهة حكومية' },
]

type PaymentMethod = 'online' | 'tamara' | 'bank'

const DURATION_OPTIONS = [
  { id: 'week_1',  label: 'أسبوع' },
  { id: 'week_2',  label: 'أسبوعان' },
  { id: 'month_1', label: 'شهر' },
  { id: 'month_2', label: 'شهران' },
  { id: 'month_3', label: '3 أشهر' },
  { id: 'month_6', label: '6 أشهر' },
  { id: 'open',    label: 'مفتوح' },
]

// مفتاح حفظ المسودة محلياً + مدة صلاحيتها (7 أيام)
const DRAFT_KEY = 'tn_request_draft_v1'
const GUEST_SELECTION_KEY = 'tn_request_guest_selection'
const GUEST_DRAFT_KEY = 'tn_request_guest_draft'
const RECOVERY_TOKEN_KEY = 'tn_request_recovery_token_v1'
const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000

function savedStep(value: unknown, max: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null
}

type RecoveryOffer = {
  code: string
  discountPct: number
  maxDiscountAmount: number
  expiresAt: string
}

type PendingQuote = Record<string, unknown> & {
  id: string
  status: RequestStatus
}

type MembershipCreditWallet = {
  total_credits: number
  reserved_credits: number
  used_credits: number
}

type MembershipDetailsResponse = {
  membership?: { plan_id?: string | null } | null
  wallet?: MembershipCreditWallet | null
  benefitWallets?: MembershipBenefitWallet[]
}

function resizeCampaignPosts(posts: CampaignPostData[], postCount: number): CampaignPostData[] {
  if (posts.length === postCount) return posts
  if (posts.length < postCount) {
    return [...posts, ...Array.from({ length: postCount - posts.length }, makeEmptyPost)]
  }
  return posts.slice(0, postCount)
}

// أنماط مشتركة للحقول
const selectCls = 'w-full rounded-xl border-2 border-border bg-white px-3 py-3 text-sm text-dark focus:outline-none focus:border-green transition-colors'
const fieldLabel = 'block text-sm font-bold text-dark mb-1.5'

function StepSection({ index, title, hint, children }: {
  index: number
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section id={`request-section-${index}`} aria-labelledby={`request-heading-${index}`} className={styles.step}>
      <header className={styles.stepHeader}>
        <h1 id={`request-heading-${index}`} tabIndex={-1}>{title}</h1>
        {hint && <p>{hint}</p>}
      </header>
      {children}
    </section>
  )
}

function ChoiceChips<T extends string>({ legend, name, options, value, onChange }: {
  legend: string
  name: string
  options: { id: T; label: string }[]
  value: string | null | undefined
  onChange: (id: T) => void
}) {
  return (
    <fieldset className={styles.chips}>
      <legend>{legend}</legend>
      <div>
        {options.map(option => (
          <label key={option.id} data-selected={value === option.id}>
            <input type="radio" name={name} value={option.id} checked={value === option.id} onChange={() => onChange(option.id)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default function RequestWizard() {
  const {catalog,error:catalogError,refresh:refreshCatalog}=useIndividualCatalog()
  const singlePackages=useMemo(()=>catalog?activePackages(catalog):[],[catalog])
  const appliedPackageLink=useRef<string|null>(null)
  const router = useRouter()
  const searchParams = useSearchParams()
  const membershipId = searchParams.get('membership')
  const resumeTokenParam = searchParams.get('resume')
  const requestedPackage = searchParams.get('package')
  const continueAfterLogin = searchParams.get('continue') === 'details'
  const membershipMode = !!membershipId
  const { showToast } = useToast()
  const { categories, loading: catsLoading } = useCategories()
  // محتوى الموقع القابل للتعديل من لوحة الأدمن (الشروط + شروط قبول الخبر)
  const siteContent = useSiteContent(SITE_CONTENT_FALLBACK)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [requestNumber, setRequestNumber] = useState('')
  const [membershipResult, setMembershipResult] = useState<{ membershipBalance: number | null; benefitBalances: { type: MembershipBenefitType; remaining: number }[] } | null>(null)
  const [influencers, setInfluencers] = useState<Influencer[]>([])
  const [loading, setLoading] = useState(true)
  const [hydrated, setHydrated] = useState(false)
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null)
  const [recoveryOffer, setRecoveryOffer] = useState<RecoveryOffer | null>(null)
  // طلب قائم (قبل الدفع/الاكتمال) — يمنع تقديم طلب جديد. نحمل الصف كاملاً لإتاحة التعديل/الإلغاء.
  const [pendingQuote, setPendingQuote] = useState<PendingQuote | null>(null)
  const [membershipBenefits, setMembershipBenefits] = useState<MembershipBenefitWallet[]>([])
  const [membershipWallet, setMembershipWallet] = useState<MembershipCreditWallet | null>(null)
  const [membershipPlanId, setMembershipPlanId] = useState<string | null>(null)
  const [selectedMembershipBenefits, setSelectedMembershipBenefits] = useState<MembershipBenefitSelection[]>([])

  useEffect(() => {
    if (!membershipId) return
    fetch(`/api/memberships/${membershipId}`).then(async response => {
      if (!response.ok) return
      const data = await response.json().catch(() => ({})) as MembershipDetailsResponse
      const planId = typeof data.membership?.plan_id === 'string' ? data.membership.plan_id : null
      setMembershipPlanId(planId)
      setMembershipWallet(data.wallet ?? null)
      setMembershipBenefits(Array.isArray(data.benefitWallets) ? data.benefitWallets : [])
    }).catch(() => undefined)
  }, [membershipId])

  // القسم المفتوح حالياً (أكورديون أحادي الفتح)
  const [direction, setDirection] = useState<'forward' | 'back'>()
  const [openSection, setOpenSection] = useState(0)

  // ── بيانات الطلب ───────────────────────────────────────────────
  const [selectedInfluencer, setSelectedInfluencer] = useState<string | null>(null)
  const [requestType, setRequestType]   = useState<RequestType | null>('single')
  // الفرد هو الحالة الأغلب — نجعله الصفة الافتراضية فلا يبدأ المستخدم على خطوة شبه فارغة.
  const [clientType, setClientType]     = useState<ClientType | null>('individual')
  const [category, setCategory]         = useState<string | null>(null)
  const [subOption, setSubOption]       = useState<string | null>(null)
  const [competitionSelection, setCompetitionSelection] =
    useState<{ subcategory: string; position: string } | null>(null)
  const [details, setDetails] = useState<ContentDetails>({
    title: '', content: '', link: '', hashtags: '', preferredDate: '', images: [], supportingDocuments: [],
  })
  const [selectedExtras, setSelectedExtras] = useState<string[]>([])
  const [discountCode, setDiscountCode] = useState('')
  const [contact, setContact]           = useState<ContactData>({ fullName: '', phone: '', email: '', city: '', xHandle: '' })
  const [userId, setUserId] = useState<string | null>()
  const isLoggedIn = !!userId
  const accountDraftKey = userId ? `${DRAFT_KEY}:${userId}:${membershipId ?? 'publication'}` : null
  const [showAccountOptions, setShowAccountOptions] = useState(false)
  const [guestSubtotal, setGuestSubtotal] = useState<number | null>(null)
  const guestSelectionRestored = useRef(false)
  const localProgressRestored = useRef(false)
  const legacyDraftRestored = useRef(false)
  const focusResumedStep = useRef(false)
  const [orgInfo, setOrgInfo]           = useState({ name: '', representative: '', license: '' })
  // الموافقة على الشروط ضمنية بالضغط على «إرسال الطلب» — مع رابط لعرضها في نافذة منبثقة
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [termsMissing, setTermsMissing] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('online')
  // خيارات الجهات والحملات مطوية افتراضياً، لأن أغلب الطلبات خبر واحد باسم فرد.
  const [showOrderOptions, setShowOrderOptions] = useState(false)
  // الباقة المختارة (للأفراد + المنشور الواحد فقط)
  const [selectedPackage, setSelectedPackage] = useState<string | null>(null)
  // قناة النشر للباقة الأساسية (قناة واحدة يحددها المستخدم)
  const [basicChannel, setBasicChannel] = useState<string | null>(null)
  const [reachChannels, setReachChannels] = useState<string[]>([])
  const [career, setCareer] = useState({ language: 'ar', goal: '', experience: '', education: '' })

  // ── بيانات الحملة ──────────────────────────────────────────────
  const [campaignSetup, setCampaignSetup] = useState<CampaignSetup>({ postCount: 2, duration: '' })
  const [campaignPosts, setCampaignPosts] = useState<CampaignPostData[]>([makeEmptyPost(), makeEmptyPost()])

  // مزامنة طول مصفوفة المنشورات مع عدد المنشورات
  const selectedCat: DBCategory | null = categories.find(c => c.id === category) ?? null
  const needsSubOption = !!(selectedCat?.has_sub_option && selectedCat?.sub_options?.length)
  const isCompetitionCategory = category === 'competitions'
  // الوكالة ترى نفس فئات الأفراد (كل أنواع الأخبار)
  const membershipClientType: ClientType | null = membershipPlanId
    ? membershipPlanId === 'corporate' ? 'business' : 'individual'
    : null
  const effectiveClientType = membershipMode
    ? membershipClientType
    : clientType === 'agency' ? 'individual' : clientType
  const availableCategories = effectiveClientType
    ? categories.filter(c => !c.client_types || c.client_types.includes(effectiveClientType))
    : categories
  const selectedInf = influencers.find(i => i.id === selectedInfluencer) ?? null

  // قنوات الحساب المتاحة (لاختيار قناة الباقة الأساسية)
  const availableChannels = useMemo(() => selectedInf
    ? [
        selectedInf.x_followers  ? 'x'  : null,
        selectedInf.ig_followers ? 'ig' : null,
        selectedInf.li_followers ? 'li' : null,
        selectedInf.tk_followers ? 'tk' : null,
      ].filter((channel): channel is string => channel !== null)
    : [], [selectedInf])
  const channels = availableChannels

  // ── تحميل البيانات ──────────────────────────────────────────────
  useEffect(() => {
    const supabase = createClient()
    supabase.from('influencers').select('*').eq('is_active', true).then(({ data }) => {
      const list = (data as Influencer[]) ?? []
      setInfluencers(list)
      // حساب النشر مثبّت تلقائياً على الحساب النشط الوحيد (أول سعودي) — لا يُختار يدوياً
      if (list.length > 0) setSelectedInfluencer(prev => prev ?? list[0].id!)
      setLoading(false)
    })
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id ?? null)
      if (user) {
        setContact(prev => ({ ...prev, email: user.email || prev.email }))
        supabase.from('profiles').select('*').eq('id', user.id).single().then(({ data: profile }) => {
          if (profile) {
            setContact(prev => ({
              fullName: profile.full_name || prev.fullName,
              phone:    profile.phone    || prev.phone,
              email:    user.email       || prev.email,
              city:     profile.city     || prev.city,
              xHandle:  profile.x_handle || prev.xHandle,
            }))
          }
        })
        // فحص وجود طلب قائم (أي حالة تمنع طلباً جديداً) — لعرض خيارات المراجعة/التعديل/الإلغاء
        supabase
          .from('publish_requests')
          .select('*')
          .eq('user_id', user.id)
          .in('status', ['pending', 'quoted', 'negotiation', 'approved', 'payment_review', 'info_requested'])
          .order('created_at', { ascending: false })
          .limit(1)
          .then(({ data }) => {
            if (data && data.length > 0) setPendingQuote(data[0] as PendingQuote)
          })
      }
    }).catch(() => setUserId(null))
  }, [])

  // ── استرجاع مسودة غير مكتملة (مرة واحدة عند الفتح) ──────────────
  useEffect(() => {
    if (userId === undefined || hydrated) return
    let cancelled = false
    const restoreDraft = () => {
      if (cancelled) return
      try {
        const guestRaw = !membershipMode && (!userId || continueAfterLogin)
          ? (userId ? null : localStorage.getItem(GUEST_DRAFT_KEY)) ?? sessionStorage.getItem(GUEST_SELECTION_KEY)
          : null
        let guest = null
        if (guestRaw) {
          try {
            const parsed = JSON.parse(guestRaw)
            if (typeof parsed?.savedAt === 'number' && Date.now() - parsed.savedAt < DRAFT_TTL_MS) guest = parsed
          } catch { /* A damaged guest draft should not block the signed-in draft. */ }
        }
        const authHandoff = !!(userId && continueAfterLogin && guest && guest.resumeAfterLogin !== false)
        let d = guest
        if (accountDraftKey && !authHandoff) {
          const saved = localStorage.getItem(accountDraftKey)
          d = saved ? JSON.parse(saved) : null
          if (!d) {
            const legacy = localStorage.getItem(DRAFT_KEY)
            const previous = legacy ? JSON.parse(legacy) : null
            if (previous?.userId === userId && (previous.membershipId ?? null) === membershipId) {
              d = previous
              legacyDraftRestored.current = true
            }
          }
        }
        if (d && typeof d.savedAt === 'number' && Date.now() - d.savedAt < DRAFT_TTL_MS &&
            (!d.userId || d.userId === userId)) {
          const priorStep = (d.membershipId ?? null) === membershipId ? savedStep(d.openSection, userId ? 4 : 2) : null
          if (requestedPackage && !membershipMode && d.packageLink === requestedPackage) {
            appliedPackageLink.current = requestedPackage
          }
          if (authHandoff) {
            guestSelectionRestored.current = true
            setOpenSection(3)
            focusResumedStep.current = true
            if (typeof d.subtotal === 'number') setGuestSubtotal(d.subtotal)
          } else if (priorStep != null) {
            setOpenSection(priorStep)
            localProgressRestored.current = !!userId
            if (!userId) setShowAccountOptions(d.showAccountOptions === true)
            if (userId && typeof d.guestSubtotal === 'number') setGuestSubtotal(d.guestSubtotal)
          } else if (continueAfterLogin && d.userId === userId && userId) {
            setOpenSection(3)
            focusResumedStep.current = true
            if (typeof d.guestSubtotal === 'number') setGuestSubtotal(d.guestSubtotal)
          } else if (!userId && d.resumeAfterLogin !== false) {
            setOpenSection(d.selectedPackage ? 2 : 1)
          }
          if (d.selectedInfluencer)   setSelectedInfluencer(d.selectedInfluencer)
          if (d.requestType)          setRequestType(d.requestType)
          if (d.clientType)           setClientType(d.clientType)
          if (d.category)             setCategory(d.category)
          if (d.subOption)            setSubOption(d.subOption)
          if (d.competitionSelection) setCompetitionSelection(d.competitionSelection)
          if (d.details) {
            setDetails({
              ...d.details,
              images: Array.isArray(d.details.images) ? d.details.images : [],
              supportingDocuments: Array.isArray(d.details.supportingDocuments) ? d.details.supportingDocuments : [],
            })
          }
          if (d.orgInfo)              setOrgInfo(d.orgInfo)
          if (d.campaignSetup)        setCampaignSetup(d.campaignSetup)
          if (Array.isArray(d.selectedExtras)) {
            setSelectedExtras(d.selectedExtras.filter((id: unknown) => typeof id === 'string' && (id === VIDEO_DESIGN.id || d.selectedPackage === 'v2_basic')))
          }
          if (typeof d.discountCode === 'string') setDiscountCode(d.discountCode)
          if (PACKAGE_IDS.includes(d.selectedPackage)) {
            setSelectedPackage(d.selectedPackage)
          }
          if (d.career && typeof d.career === 'object') setCareer(d.career)
          if (Array.isArray(d.reachChannels)) setReachChannels(d.reachChannels)
          if (d.basicChannel)         setBasicChannel(d.basicChannel)
          if (Array.isArray(d.campaignPosts) && d.campaignPosts.length) {
            setCampaignPosts(d.campaignPosts.map((post: CampaignPostData) => ({
              ...post,
              images: Array.isArray(post.images) ? post.images : [],
              supportingDocuments: Array.isArray(post.supportingDocuments) ? post.supportingDocuments : [],
            })))
          }
          showToast('تم استرجاع طلبك غير المكتمل ✨', 'info')
        }
      } catch { /* Ignore corrupt drafts. */ }
      setHydrated(true)
    }
    queueMicrotask(restoreDraft)
    return () => { cancelled = true }
  }, [accountDraftKey, continueAfterLogin, hydrated, membershipId, membershipMode, requestedPackage, showToast, userId])

  // Restore a server-side draft from a signed email link. Local drafts still work as before.
  useEffect(() => {
    if (!hydrated || !userId || (guestSelectionRestored.current && !resumeTokenParam)) return
    const resumeToken = resumeTokenParam
    const storedToken = (() => {
      try { return localStorage.getItem(RECOVERY_TOKEN_KEY) } catch { return null }
    })()
    const token = resumeToken || storedToken
    if (!token || membershipMode) return

    let cancelled = false
    fetch(`/api/request-drafts?token=${encodeURIComponent(token)}`)
      .then(async response => {
        if (!response.ok) return null
        return response.json() as Promise<{
          payload?: Record<string, unknown>
          offer?: RecoveryOffer | null
          selectedPackage?: string
        }>
      })
      .then(result => {
        if (!result || cancelled) return
        if (resumeToken || !localProgressRestored.current) {
          const d = result.payload ?? {}
          const step = savedStep(d.openSection, 4)
          if (step != null) setOpenSection(step)
          if (typeof d.discountCode === 'string') setDiscountCode(d.discountCode)
          if (d.career && typeof d.career === 'object') setCareer(d.career as typeof career)
          if (typeof d.selectedInfluencer === 'string') setSelectedInfluencer(d.selectedInfluencer)
          if (d.requestType === 'single' || d.requestType === 'campaign') setRequestType(d.requestType)
          if (typeof d.clientType === 'string') setClientType(d.clientType as ClientType)
          if (typeof d.category === 'string') setCategory(d.category)
          if (typeof d.subOption === 'string') setSubOption(d.subOption)
          if (d.competitionSelection && typeof d.competitionSelection === 'object') {
            setCompetitionSelection(d.competitionSelection as { subcategory: string; position: string })
          }
          if (d.details && typeof d.details === 'object') {
            const restored = d.details as ContentDetails
            setDetails({
              ...restored,
              images: Array.isArray(restored.images) ? restored.images : [],
              supportingDocuments: Array.isArray(restored.supportingDocuments) ? restored.supportingDocuments : [],
            })
          }
          if (d.contact && typeof d.contact === 'object') setContact(d.contact as ContactData)
          if (d.orgInfo && typeof d.orgInfo === 'object') {
            setOrgInfo(d.orgInfo as { name: string; representative: string; license: string })
          }
          if (d.campaignSetup && typeof d.campaignSetup === 'object') setCampaignSetup(d.campaignSetup as CampaignSetup)
          if (Array.isArray(d.campaignPosts)) setCampaignPosts(d.campaignPosts as CampaignPostData[])
          if (PACKAGE_IDS.some(id => id === d.selectedPackage)) {
            setSelectedPackage(d.selectedPackage as string)
          }
          if (typeof d.basicChannel === 'string') setBasicChannel(d.basicChannel)
          if (Array.isArray(d.reachChannels)) setReachChannels(d.reachChannels.filter((item): item is string => typeof item === 'string'))
          if (Array.isArray(d.selectedExtras)) setSelectedExtras(d.selectedExtras.filter((item): item is string => typeof item === 'string'))
        }
        setRecoveryToken(token)
        try { localStorage.setItem(RECOVERY_TOKEN_KEY, token) } catch { /* Storage is optional. */ }
        if (result.offer && !PACKAGE_IDS.some(id => id === result.selectedPackage)) {
          setDiscountCode(current => current === result.offer?.code ? '' : current)
        } else if (result.offer) {
          setRecoveryOffer(result.offer)
          setDiscountCode(result.offer.code)
          showToast('تم تفعيل عرض استكمال الطلب على مسودتك', 'success')
        } else if (resumeToken) {
          showToast('تم استرجاع طلبك المحفوظ، أكمل من حيث توقفت', 'info')
        }
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [hydrated, membershipMode, resumeTokenParam, showToast, userId])

  // ── عند اختيار الحساب: النشر تلقائياً على كل قنواته المتاحة ───
  // السعر موحّد لكل القنوات، فلا حاجة لاختيار القناة يدوياً
  // ── حفظ المسودة تلقائياً بعد أي تغيير ───────────────────────────
  useEffect(() => {
    if (!hydrated || !accountDraftKey || success) return
    try {
      localStorage.setItem(accountDraftKey, JSON.stringify({
        userId,
        membershipId,
        openSection,
        packageLink: appliedPackageLink.current,
        guestSubtotal,
        savedAt: Date.now(),
        selectedInfluencer, requestType, clientType, category, subOption,
        competitionSelection, details, channels, contact, orgInfo,
        campaignSetup, campaignPosts, selectedPackage, basicChannel, reachChannels, career, selectedExtras, discountCode,
      }))
      if (legacyDraftRestored.current) {
        localStorage.removeItem(DRAFT_KEY)
        legacyDraftRestored.current = false
      }
      if (guestSelectionRestored.current) {
        localStorage.removeItem(GUEST_DRAFT_KEY)
        localStorage.removeItem(RECOVERY_TOKEN_KEY)
        sessionStorage.removeItem(GUEST_SELECTION_KEY)
        guestSelectionRestored.current = false
      }
    } catch { /* تجاوز سعة التخزين — نتجاهل بهدوء */ }
  }, [
    hydrated, userId, accountDraftKey, membershipId, openSection, guestSubtotal, success, selectedInfluencer, requestType, clientType, category, subOption,
    competitionSelection, details, channels, contact, orgInfo,
    campaignSetup, campaignPosts, selectedPackage, basicChannel, reachChannels, career, selectedExtras, discountCode,
  ])

  const guestDraft = useMemo(() => ({
    openSection,
    showAccountOptions,
    selectedInfluencer, requestType, clientType, category, subOption, competitionSelection,
    orgInfo, campaignSetup, selectedPackage, basicChannel, reachChannels, selectedExtras, discountCode,
  }), [
    openSection, showAccountOptions, selectedInfluencer, requestType, clientType, category,
    subOption, competitionSelection, orgInfo, campaignSetup, selectedPackage, basicChannel,
    reachChannels, selectedExtras, discountCode,
  ])

  useEffect(() => {
    if (!hydrated || userId || membershipMode || !guestDraft.clientType) return
    try {
      localStorage.setItem(GUEST_DRAFT_KEY, JSON.stringify({
        ...guestDraft,
        packageLink: appliedPackageLink.current,
        savedAt: Date.now(),
        resumeAfterLogin: false,
      }))
    } catch { /* Browser storage may be unavailable. */ }
  }, [guestDraft, hydrated, membershipMode, userId])

  useEffect(() => {
    const pkg = getIndividualPackage(requestedPackage ?? '',singlePackages)
    if (!hydrated || membershipMode || !pkg || appliedPackageLink.current===requestedPackage) return
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      appliedPackageLink.current=requestedPackage
      setRequestType('single')
      setClientType('individual')
      setSelectedPackage(pkg.id)
      setSelectedExtras([])
      if (pkg.requiredCategory) { setCategory(pkg.requiredCategory); setSubOption(null); setCompetitionSelection(null) }
      setOpenSection(0)
    })
    return () => { cancelled = true }
  }, [hydrated, membershipMode, requestedPackage, singlePackages])

  // ملاحظة: بيانات التواصل تُحمَّل تلقائياً من بروفايل الحساب وتُرسَل مع الطلب،
  // دون عرض حقول إدخال — لأنها مُسجّلة مسبقاً عند إنشاء الحساب.

  // ── اكتمال الأقسام ──────────────────────────────────────────────
  const subOptionSatisfied =
    isCompetitionCategory
      ? !!competitionSelection?.subcategory && !!competitionSelection?.position
      : needsSubOption ? !!subOption : true

  const identityComplete = !!selectedInfluencer && !!effectiveClientType && (effectiveClientType === 'individual' || orgInfo.name.trim() !== '')
  const aboutComplete =
    identityComplete && !!requestType && (
      requestType === 'campaign'
        ? campaignSetup.postCount >= 2
        : (!!category && subOptionSatisfied)
    )

  const baseContentComplete =
    requestType === 'campaign'
      ? campaignPosts.length > 0 && campaignPosts.every(isPostComplete)
      : requestType === 'single'
        ? details.title.trim() !== '' && details.content.trim() !== ''
        : false


  // ── الباقات تُعرض للأفراد (المنشور الواحد + الحملة)، ولا تُعرض لفئة «أخرى» ──
  // فئة «أخرى» تُعامَل كالجهات: عرض مالي يدوي من الأدمن (بلا باقات ولا تسعير تلقائي).
  const isOtherCategory = category === 'Others'
  const namesPerson = effectiveClientType === 'individual'
  const showPackages = !membershipMode && clientType === 'individual' && !isOtherCategory
  const isCampaign = requestType === 'campaign'
  const offeredPackages = isCampaign
    ? (catalog ? campaignPackages(catalog) : [])
    : singlePackages.filter(pkg => !pkg.requiredCategory || pkg.requiredCategory === category)
  const chosenV2 = getIndividualPackage(selectedPackage ?? '', offeredPackages)
  const basicNeedsChannel = !!chosenV2 && !chosenV2.channels && chosenV2.channelCount === 1
  const chosenChannels = chosenV2?.channels ? [...chosenV2.channels] : basicNeedsChannel ? (basicChannel ? [basicChannel] : []) : reachChannels
  let validV2Channels = true
  if (chosenV2) { try { resolvePackageChannels(chosenV2, chosenChannels, availableChannels) } catch { validV2Channels = false } }
  const careerComplete = !showPackages || chosenV2?.id !== 'v2_career' || [career.goal, career.experience, career.education].every(v => v.trim().length > 0)
  const packagesComplete = !showPackages || (!!catalog && !catalogError && !!chosenV2 && validV2Channels)

  // السعر الديناميكي للباقة الأساسية = سعر التسعير التلقائي حسب نوع الخبر
  const basicDynamicPrice: number | null = (() => {
    if (!showPackages || requestType !== 'single' || !category || !subOptionSatisfied) return null
    try {
      const subOptionForCalc = isCompetitionCategory ? competitionSelection : subOption
      return catalog ? newsPrice(catalog,category,subOptionForCalc) : null
    } catch {
      return null
    }
  })()

  const campaignPrices = new Map(offeredPackages.map(pkg => {
    try {
      const pricing = isCampaign && catalog ? campaignPackagePrice(catalog, pkg, campaignPosts) : null
      return [pkg.id, pricing] as const
    } catch {
      return [pkg.id, null] as const
    }
  }))
  const selectedCampaignPrice = chosenV2 ? campaignPrices.get(chosenV2.id) : null
  const videoSelected = showPackages && selectedExtras.includes(VIDEO_DESIGN.id)
  const videoIncluded = !!chosenV2 && includesVideoDesign(chosenV2.id)
  const videoFee = videoSelected && !videoIncluded ? VIDEO_DESIGN.price : 0
  const prices = Object.fromEntries(offeredPackages.map(pkg => {
    const campaignPrice = campaignPrices.get(pkg.id)
    const price = isCampaign ? (campaignPrice ? campaignPrice.subtotal / 100 : null)
      : basicDynamicPrice == null ? null : packagePrice(basicDynamicPrice, pkg, category)
    return [pkg.id, price == null ? null : price + (videoSelected && !includesVideoDesign(pkg.id) ? VIDEO_DESIGN.price : 0)]
  }))
  // سعر كل باقة وحدها في القائمة؛ الفيديو يُضاف في الإجمالي فقط.
  const packageOnlyPrices = Object.fromEntries(offeredPackages.map(pkg => {
    const price = prices[pkg.id]
    return [pkg.id, price == null ? null : price - (videoSelected && !includesVideoDesign(pkg.id) ? VIDEO_DESIGN.price : 0)]
  }))
  const catalogExtras = chosenV2 && !isCampaign ? catalog?.extras.filter(extra => extra.enabled && (extra.id !== 'infographic' || category === 'cv')) : undefined
  const effectiveExtras = [...new Set(selectedExtras)].filter(id => catalogExtras?.some(extra => extra.id === id))
  const requestExtras = videoFee ? [...effectiveExtras, VIDEO_DESIGN.id] : effectiveExtras
  const extrasTotal = effectiveExtras
    .filter(id => !chosenV2?.includedExtras.includes(id))
    .reduce((total, id) => total + (catalogExtras?.find(extra => extra.id === id)?.price ?? 0), 0)
  const estimatedTotal = showPackages && chosenV2 ? prices[chosenV2.id] : null
  const contentComplete = baseContentComplete && careerComplete && (!isCampaign || !showPackages || !!selectedCampaignPrice)

  // بيانات تواصل الضيف (الزائر غير المسجَّل) — إلزامية لإنشاء حسابه ومتابعة طلبه.
  const emailValid = /^\S+@\S+\.\S+$/.test(contact.email.trim())
  const checkoutSubtotal = estimatedTotal != null ? estimatedTotal + extrasTotal : null
  // The saved guest price is only checked when resuming at the content step.
  const priceChanged = openSection === 3 && guestSubtotal != null && checkoutSubtotal != null && checkoutSubtotal !== guestSubtotal
  const activeSection = !identityComplete ? 0
    : openSection > 1 && !aboutComplete ? 1
    : openSection >= 3 && showPackages && (!packagesComplete || priceChanged) ? 2
    : openSection
  const recoveryDiscountAmount = recoveryOffer && checkoutSubtotal != null && discountCode === recoveryOffer.code
    ? Math.min(Math.round(Math.max(0, checkoutSubtotal - (isCampaign ? (selectedCampaignPrice?.advertising ?? 0) / 100 : chosenV2?.sponsoredCampaignBudget ?? 0)) * recoveryOffer.discountPct) / 100, recoveryOffer.maxDiscountAmount)
    : 0
  const checkoutTotalAfterRecovery = checkoutSubtotal == null ? null : checkoutSubtotal - recoveryDiscountAmount
  const contactComplete = isLoggedIn || (
    contact.fullName.trim().length >= 3 &&
    contact.phone.trim().replace(/\D/g, '').length >= 9 &&
    emailValid
  )

  // Persist only viable package selections. The debounce prevents a request on every keystroke.
  useEffect(() => {
    if (!hydrated || !userId || membershipMode || !packagesComplete || !selectedPackage || !emailValid || success) return
    const timeout = window.setTimeout(async () => {
      const payload = {
        openSection, selectedInfluencer, requestType, clientType, category, subOption,
        competitionSelection, details, contact, orgInfo, campaignSetup, campaignPosts,
        selectedPackage, basicChannel, reachChannels, selectedExtras, career, discountCode,
      }
      try {
        const response = await fetch('/api/request-drafts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: recoveryToken,
            clientEmail: contact.email,
            clientName: contact.fullName,
            clientPhone: contact.phone,
            selectedPackage,
            estimatedTotal: estimatedTotal != null ? estimatedTotal + extrasTotal : null,
            payload,
          }),
        })
        if (!response.ok) return
        const result = await response.json() as { token?: string }
        if (result.token && result.token !== recoveryToken) {
          setRecoveryToken(result.token)
          localStorage.setItem(RECOVERY_TOKEN_KEY, result.token)
        }
      } catch { /* Recovery must never interrupt checkout. */ }
    }, 1200)
    return () => window.clearTimeout(timeout)
  }, [
    hydrated, userId, membershipMode, packagesComplete, selectedPackage, emailValid, success, recoveryToken, openSection,
    selectedInfluencer, requestType, clientType, category, subOption, competitionSelection,
    details, contact, orgInfo, campaignSetup, campaignPosts, basicChannel, reachChannels, selectedExtras, career, discountCode,
    estimatedTotal, extrasTotal,
  ])

  const sectionComplete = [identityComplete, aboutComplete, packagesComplete, contentComplete, contactComplete]
  const canSubmit = isLoggedIn && sectionComplete.every(Boolean)

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      let body: Record<string, unknown>

      if (requestType === 'campaign') {
        body = {
          request_type:     'campaign',
          influencer_id:    selectedInfluencer,
          client_type:      effectiveClientType,
          org_name:           effectiveClientType !== 'individual' ? (orgInfo.name.trim() || null) : null,
          org_representative: effectiveClientType !== 'individual' ? (orgInfo.representative.trim() || null) : null,
          org_license:        effectiveClientType !== 'individual' ? (orgInfo.license.trim() || null) : null,
          channels:         showPackages ? chosenChannels : channels,
          catalog_version:  catalog?.version,
          selected_extras:  showPackages ? requestExtras : selectedExtras.filter(id => id !== VIDEO_DESIGN.id),
          discount_code:    discountCode.trim() || null,
          recovery_token:   recoveryToken,
          // باقة واحدة للحملة كلها (للأفراد)
          selected_package: showPackages ? selectedPackage : null,

          client_name:      contact.fullName,
          client_phone:     contact.phone,
          client_email:     contact.email,
          client_city:      contact.city   || null,
          x_handle:         contact.xHandle || null,
          campaign_post_count: campaignSetup.postCount,
          campaign_duration:   campaignSetup.duration || null,
          campaign_posts: campaignPosts.map(p => ({
            category:       p.category,
            sub_option:     p.subOption
              ? (typeof p.subOption === 'object' ? JSON.stringify(p.subOption) : p.subOption)
              : null,
            title:          p.title,
            content:        p.content,
            preferred_date: p.preferredDate || null,
            images:         p.images,
            supporting_documents: p.supportingDocuments,
            link:           p.link || null,
            hashtags:       p.hashtags || null,
          })),
        }
      } else {
        const subOptionData = isCompetitionCategory ? competitionSelection : subOption
        body = {
          request_type:    'single',
          influencer_id:   selectedInfluencer,
          client_type:     effectiveClientType,
          org_name:           effectiveClientType !== 'individual' ? (orgInfo.name.trim() || null) : null,
          org_representative: effectiveClientType !== 'individual' ? (orgInfo.representative.trim() || null) : null,
          org_license:        effectiveClientType !== 'individual' ? (orgInfo.license.trim() || null) : null,
          category,
          sub_option:      subOptionData,
          // الفرد يكتب اسمه فقط، فنضيف نوع الخبر ليكون عنوان الطلب واضحاً للفريق.
          title:           namesPerson && selectedCat && !isOtherCategory ? `${selectedCat.name_ar}: ${details.title.trim()}` : details.title,
          content:         details.content,
          link:            details.link || null,
          hashtags:        details.hashtags || null,
          preferred_date:  details.preferredDate || null,
          content_images:  details.images,
          supporting_documents: details.supportingDocuments,
          client_name:     contact.fullName,
          client_phone:    contact.phone,
          client_email:    contact.email,
          client_city:     contact.city   || null,
          x_handle:        contact.xHandle || null,
          channels,
          selected_extras: requestExtras,
          discount_code: discountCode.trim() || null,
          recovery_token: recoveryToken,
          selected_package: showPackages ? selectedPackage : null,
          catalog_version: catalog?.version,
          ...(showPackages && requestType === 'single' && chosenV2 ? { channels: chosenChannels, ...(chosenV2.id === 'v2_career' ? { career } : {}) } : {}),
          basic_channel: showPackages && (selectedPackage === 'basic' || selectedPackage === 'v2_basic') ? basicChannel : null,
        }
      }

      if (membershipMode) {
        body.membership_id = membershipId
        body.membership_benefits = selectedMembershipBenefits
      }
      const res = await fetch(membershipMode ? '/api/memberships/submit-request' : '/api/submit-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      const data = await res.json()
      if(data.code==='CATALOG_CHANGED') void refreshCatalog()
      if (!res.ok) throw new Error(data.error ?? 'حدث خطأ')

      try { if (accountDraftKey) localStorage.removeItem(accountDraftKey) } catch { /* تجاهل */ }
      if (recoveryToken) {
        fetch('/api/request-drafts', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: recoveryToken, requestId: data.id }),
        }).catch(() => undefined)
        try { localStorage.removeItem(RECOVERY_TOKEN_KEY) } catch { /* Storage is optional. */ }
      }

      if (membershipMode) {
        setRequestNumber(data.requestNumber)
        setMembershipResult({ membershipBalance: data.membershipBalance ?? null, benefitBalances: data.benefitBalances ?? [] })
        setSuccess(true)
        showToast(`تم إرسال الطلب وحجز الرصيد${data.membershipBalance != null ? ` · المتبقي ${data.membershipBalance}` : ''}`)
        return
      }

      // The server only accepts authenticated orders and derives ownership there.
      if(data.readyForPayment&&data.id){
        showToast('تم إنشاء طلبك — أكمل الدفع')
        router.push(`/payment/${data.id}?method=${paymentMethod}`)
        return
      }

      setRequestNumber(data.requestNumber)
      setSuccess(true)
      showToast('تم إرسال طلبك بنجاح!')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء إرسال الطلب'
      showToast(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (!focusResumedStep.current || loading || catsLoading || pendingQuote || (activeSection !== 3 && !priceChanged)) return
    focusResumedStep.current = false
    document.getElementById(`request-heading-${activeSection}`)?.focus()
  }, [activeSection, catsLoading, loading, pendingQuote, priceChanged])

  function goToStep(index: number) {
    if (submitting) return
    if (index === 3 && !isLoggedIn) {
      setShowAccountOptions(true)
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0 })
        document.getElementById('request-account-heading')?.focus({ preventScroll: true })
      })
      return
    }
    if (index >= 3) setGuestSubtotal(null)
    setShowAccountOptions(false)
    setTermsAccepted(false)
    setTermsMissing(false)
    setDirection(index < currentStep.id ? 'back' : 'forward')
    setOpenSection(index)
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 })
      document.getElementById(`request-heading-${index}`)?.focus({ preventScroll: true })
    })
  }

  function preserveGuestSelection() {
    try {
      sessionStorage.setItem(GUEST_SELECTION_KEY, JSON.stringify({
        ...guestDraft,
        packageLink: appliedPackageLink.current,
        savedAt: Date.now(),
        resumeAfterLogin: true,
        subtotal: checkoutSubtotal,
      }))
      return true
    } catch {
      showToast('تعذّر حفظ اختيارك. اسمح بتخزين بيانات الموقع ثم حاول مرة أخرى.', 'error')
      return false
    }
  }

  if (loading || catsLoading || !hydrated) return <LoadingSpinner size="lg" />
  if (success) return <SuccessScreen requestNumber={requestNumber} membershipBalance={membershipResult?.membershipBalance} benefitBalances={membershipResult?.benefitBalances} />

  // طلب قائم بانتظار الموافقة — يُمنع تقديم طلب جديد حتى اتخاذ إجراء
  if (pendingQuote && !membershipMode) {
    const statusInfo = getStatusLabel(pendingQuote.status, 'client')
    return (
      <div className="min-h-screen px-4 py-12 flex items-center justify-center">
        <div className="max-w-md w-full space-y-4">
          <div className="bg-card rounded-2xl border-2 border-amber-200 p-7 text-center shadow-sm">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-amber-50 flex items-center justify-center text-3xl">
              ⏳
            </div>
            <h2 className="text-xl font-black text-dark mb-2">لديك طلب قائم</h2>
            <p className="text-sm text-muted leading-relaxed mb-1">
              لا يمكنك تقديم طلب جديد قبل إنهاء طلبك الحالي
              {' '}(الحالة: <span className="font-bold text-dark">{statusInfo.label}</span>).
            </p>
            <p className="text-sm text-muted leading-relaxed mb-6">
              راجع طلبك واتخذ الإجراء المناسب — أو <span className="font-bold text-dark">عدّله</span> أو <span className="font-bold text-dark">ألغِه</span> لتتمكن من تقديم طلب جديد.
            </p>
            <div className="flex flex-col gap-3">
              <Button onClick={() => router.push(`/dashboard/${pendingQuote.id}`)} className="w-full" size="lg">
                مراجعة الطلب القائم
              </Button>
              <Button variant="outline" onClick={() => router.push('/dashboard')} className="w-full">
                الذهاب إلى لوحة التحكم
              </Button>
            </div>
          </div>

          {/* تعديل/إلغاء — يظهر للطلبات غير المدفوعة فقط، ويحرّر العميل لتقديم طلب جديد */}
          <RequestManageActions request={pendingQuote} onCancelled={() => setPendingQuote(null)} />
        </div>
      </div>
    )
  }

  function renderReview() {
    const canSelectExtras = showPackages && requestType === 'single' && selectedPackage === 'v2_basic' && estimatedTotal != null
    const paymentOptions: { id: PaymentMethod; label: string; hint: string; amount: string }[] = checkoutTotalAfterRecovery == null ? [] : [
      { id: 'online', label: 'Apple Pay أو مدى أو بطاقة ائتمانية', hint: 'الدفع كاملاً الآن', amount: sar(checkoutTotalAfterRecovery) },
      { id: 'tamara', label: 'تمارا', hint: '3 دفعات بدون فوائد', amount: `3 × ${sar(Math.ceil(checkoutTotalAfterRecovery / 3))}` },
      { id: 'bank', label: 'تحويل بنكي', hint: 'ترفع الإيصال ونتحقق منه', amount: sar(checkoutTotalAfterRecovery) },
    ]

    return (
      <>
        <dl className={styles.review}>
          {summaryRows.map(row => (
            <div key={row.label} className={styles.phoneOnly}>
              <dt>{row.label}</dt><dd>{row.value}</dd>
              <button type="button" onClick={() => goToStep(row.step)} aria-label={`تعديل ${row.label}`}>تعديل</button>
            </div>
          ))}
          {requestType === 'campaign' ? (
            <div>
              <dt>الأخبار</dt>
              <dd>{campaignPosts.map(post => post.title).join('، ')}</dd>
              <button type="button" onClick={() => goToStep(3)} aria-label="تعديل الأخبار">تعديل</button>
            </div>
          ) : (
            <>
              <div>
                <dt>{namesPerson ? 'الاسم' : 'العنوان'}</dt><dd>{details.title}</dd>
                <button type="button" onClick={() => goToStep(3)} aria-label={namesPerson ? 'تعديل الاسم' : 'تعديل العنوان'}>تعديل</button>
              </div>
              <div>
                <dt>التفاصيل</dt><dd className={styles.longText}>{details.content}</dd>
                <button type="button" onClick={() => goToStep(3)} aria-label="تعديل التفاصيل">تعديل</button>
              </div>
              <div>
                <dt>المرفقات</dt>
                <dd>{details.images.length || details.supportingDocuments?.length ? `صور للتصميم: ${details.images.length}، ملفات للإثبات: ${details.supportingDocuments?.length ?? 0}` : 'لم تضف مرفقات'}</dd>
                <button type="button" onClick={() => goToStep(3)} aria-label="تعديل المرفقات">تعديل</button>
              </div>
            </>
          )}
          <div>
            <dt>نتواصل معك</dt>
            <dd>{[contact.fullName, contact.email, contact.phone].filter(Boolean).map(item => <bdi key={item}>{item}</bdi>)}</dd>
          </div>
          {membershipMode && selectedMembershipBenefits.map(selection => (
            <div key={selection.type}><dt>من مزاياك</dt><dd>{membershipBenefitSelectionLabel(selection)}، تُخصم وحدة واحدة</dd></div>
          ))}
        </dl>

        {canSelectExtras && (
          <details className={styles.more}>
            <summary>إضافات اختيارية</summary>
            <RStepExtras
              selected={effectiveExtras}
              onChange={extras => setSelectedExtras(videoSelected ? [...extras, VIDEO_DESIGN.id] : extras)}
              basePrice={estimatedTotal}
              baseLabel={videoSelected ? 'الباقة الأساسية مع تصميم فيديو' : 'سعر الباقة الأساسية'}
              included={chosenV2?.includedExtras}
              options={catalogExtras}
            />
          </details>
        )}

        {paymentOptions.length > 0 && (
          <fieldset className={styles.payment}>
            <legend>كيف تدفع؟</legend>
            {paymentOptions.map(option => (
              <label key={option.id} data-selected={paymentMethod === option.id}>
                <input type="radio" name="request-payment" value={option.id} checked={paymentMethod === option.id} onChange={() => setPaymentMethod(option.id)} />
                <span><strong>{option.label}</strong><small>{option.hint}</small></span>
                <b>{option.amount}</b>
              </label>
            ))}
          </fieldset>
        )}

        {!membershipMode && clientType === 'individual' && estimatedTotal != null && (
          <details className={styles.more} open={!!discountCode || undefined}>
            <summary>عندي كود خصم</summary>
            {recoveryOffer && (
              <p>عرض الاستكمال مفعّل: خصم {recoveryOffer.discountPct}% بحد أقصى {sar(recoveryOffer.maxDiscountAmount)}، ويُثبت عند إرسال الطلب.</p>
            )}
            <label className={fieldLabel} htmlFor="request-discount">كود الخصم</label>
            <input id="request-discount"
              type="text"
              dir="ltr"
              value={discountCode}
              onChange={(event) => {
                setDiscountCode(event.target.value.toUpperCase())
                if (recoveryOffer && event.target.value.toUpperCase() !== recoveryOffer.code) setRecoveryOffer(null)
              }}
              className={selectCls}
              autoCapitalize="characters"
            />
            <p>نطبّق الخصم بعد التحقق من الكود، قبل أن تدفع.</p>
          </details>
        )}

        <h2>{paymentOptions.length > 0 ? 'بعد الدفع' : 'بعد الإرسال'}</h2>
        <ol className={styles.after}>
          {!membershipMode && paymentOptions.length === 0 && <li>نراجع الطلب ونرسل لك عرض السعر قبل الدفع.</li>}
          <li>نكتب النص ونصمم الخبر.</li>
          <li>تراجعهما وتطلب تعديلاتك.</li>
          <li>ننشر بعد موافقتك، ونرسل لك الرابط.</li>
        </ol>

        <details className={styles.more}>
          <summary>الشروط والأحكام وسياسة الخصوصية</summary>
          <p className="whitespace-pre-line">{siteContent.terms_text}</p>
        </details>
        <label className={styles.terms} data-missing={termsMissing && !termsAccepted}>
          <input id="request-terms" type="checkbox" checked={termsAccepted} aria-describedby="request-terms-note" onChange={event => { setTermsAccepted(event.target.checked); setTermsMissing(false) }} />
          <strong>أوافق على الشروط وأقرّ بصحة ما أرسلته</strong>
        </label>
        {termsMissing && !termsAccepted && <p className={styles.error} role="alert">ضع علامة الموافقة على الشروط لإكمال الطلب.</p>}
        <p id="request-terms-note" className={styles.disclaimer}>
          <strong>إقرار وإخلاء مسؤولية:</strong> بإرسال الطلب، يقر مقدم الطلب بأن جميع البيانات والمعلومات والمستندات والصور المقدمة صحيحة ودقيقة ومصرح له باستخدامها ونشرها، ويتحمل وحده كامل المسؤولية القانونية عن صحتها ومشروعيتها وعدم مخالفتها لحقوق الغير. ولا تتحمل شركة تواصل النخبة للدعاية والإعلان أو حساب «أول سعودي» أي مسؤولية قانونية أو تعويضية ناشئة عن عدم صحة أو دقة أو اكتمال البيانات المقدمة.
        </p>
      </>
    )
  }

  const competitionPositions = competitionSelection?.subcategory
    ? getCompetitionPositions(competitionSelection.subcategory)
    : []

  // اختيار نوع الطلب / الصفة عبر البطاقات — بنفس آثار القوائم المنسدلة السابقة
  const selectRequestType = (v: RequestType) => {
    setRequestType(v)
    setSelectedPackage(null); setBasicChannel(null); setReachChannels([])
    if (v === 'campaign') {
      setCategory(null); setSubOption(null); setCompetitionSelection(null)
      setSelectedExtras(prev => prev.filter(id => id === VIDEO_DESIGN.id))
    }
  }
  const selectClientType = (v: ClientType) => {
    if (clientType !== v) {
      setCategory(null); setSubOption(null); setCompetitionSelection(null)
      setSelectedPackage(null); setBasicChannel(null); setReachChannels([])
      setCampaignPosts(prev => prev.map(p => ({ ...p, category: '', subOption: null })))
    }
    if (v !== 'individual') {
      setSelectedExtras([])
      setDiscountCode('')
    }
    setClientType(v)
  }

  // خبرك ← الباقة ← التفاصيل (بعد تسجيل الدخول) ← الدفع. الأرقام هي دلالة openSection
  // المحفوظة في المسودّات، فلا تُغيَّر. خطوة الباقة تختفي حين يكون السعر يدوياً أو من العضوية.
  const steps = [
    { id: 0, label: 'خبرك', ready: true },
    ...(showPackages ? [{ id: 2, label: 'الباقة', ready: aboutComplete }] : []),
    { id: 3, label: 'التفاصيل', ready: identityComplete && aboutComplete && packagesComplete },
    { id: 4, label: showPackages ? 'الدفع' : 'المراجعة', ready: canSubmit },
  ]
  const currentIndex = Math.max(0, steps.findLastIndex(step => step.id <= activeSection && step.ready))
  const currentStep = steps[currentIndex]
  const previousStep = steps[currentIndex - 1]
  const nextStep = steps[currentIndex + 1]
  // الزائر يختار خبره وباقته أولاً، ثم يسجّل الدخول قبل كتابة التفاصيل.
  const atAccountGate = showAccountOptions && !isLoggedIn && nextStep?.id === 3 && nextStep.ready
  const orderOptionsOpen = !membershipMode && (showOrderOptions || clientType !== 'individual' || isCampaign)

  const summaryRows = [
    { label: 'الخبر', step: 0, value: isCampaign ? `حملة من ${campaignSetup.postCount} أخبار` : selectedCat?.name_ar ?? 'لم تختره بعد' },
    ...(showPackages && currentStep.id >= 2 ? [
      { label: 'الباقة', step: 2, value: chosenV2 ? `${chosenV2.name}${videoFee ? ' مع فيديو' : ''}` : 'لم تخترها بعد' },
      { label: 'القنوات', step: 2, value: chosenChannels.map(channel => CHANNEL_NAMES[channel] ?? channel).join('، ') || 'لم تخترها بعد' },
    ] : []),
  ]

  const categoryStart = catalog && category && showPackages ? startingPrice(catalog, category) : null
  const total: { amount: string; note: string } = membershipMode
    ? { amount: 'رصيد واحد', note: 'يُحجز عند الإرسال ويُخصم عند بدء التنفيذ' }
    : checkoutTotalAfterRecovery != null && currentStep.id >= 2
      ? { amount: sar(checkoutTotalAfterRecovery), note: recoveryDiscountAmount > 0 ? `بعد خصم ${sar(recoveryDiscountAmount)}` : discountCode.trim() ? 'قبل خصم الكود' : instalment(checkoutTotalAfterRecovery) }
      : !showPackages
        ? { amount: 'عرض سعر', note: 'نرسله لك بعد المراجعة وقبل الدفع' }
        : isCampaign
          ? { amount: 'سعر الحملة', note: 'يظهر بعد تحديد نوع كل خبر' }
          : categoryStart != null
            ? { amount: `من ${sar(categoryStart)}`, note: 'حسب الباقة' }
            : { amount: 'السعر', note: 'يظهر بعد اختيار نوع الخبر' }

  const nextLabel = (() => {
    if (currentStep.id === 0) {
      if (!identityComplete) return 'اكتب اسم الجهة'
      if (!isCampaign && !category) return 'اختر نوع الخبر'
      if (!aboutComplete) return 'أجب عن السؤال'
      return showPackages ? 'اختر الباقة' : 'أكمل التفاصيل'
    }
    if (currentStep.id === 2) return !chosenV2 ? 'اختر باقة' : !validV2Channels ? 'اختر القنوات' : 'أكمل التفاصيل'
    if (currentStep.id === 3) return nextStep?.ready ? 'راجع الطلب' : 'أكمل الحقول المطلوبة'
    return membershipMode ? 'أرسل الطلب' : !showPackages ? 'أرسل الطلب للمراجعة' : paymentMethod === 'tamara' ? 'أكمل عبر تمارا' : paymentMethod === 'bank' ? 'أكمل بالتحويل' : 'أكمل إلى الدفع'
  })()

  function advance() {
    if (nextStep) { goToStep(nextStep.id); return }
    if (!termsAccepted) {
      setTermsMissing(true)
      document.getElementById('request-terms')?.focus()
      return
    }
    void handleSubmit()
  }

  const nextButton = (
    <button type="button" className={styles.next} disabled={submitting || (nextStep ? !nextStep.ready : !canSubmit)} aria-busy={submitting} onClick={advance}>
      {submitting ? 'جارٍ الإرسال…' : nextLabel}
    </button>
  )

  const membershipAvailable = membershipWallet
    ? membershipWallet.total_credits - membershipWallet.reserved_credits - membershipWallet.used_credits
    : null

  // ── العرض ───────────────────────────────────────────────────────
  return (
    <div className={`request-screen ${styles.screen} ${displayArabic.variable} ${displayLatin.variable}`}>
      <div className={styles.sheet}>
        <nav className={styles.steps} aria-label="خطوات الطلب">
          <NavGlider active='[aria-current="step"]' />
          <ol>
            {steps.map((step, index) => (
              <li key={step.id}>
                <button
                  type="button"
                  aria-current={index === currentIndex ? 'step' : undefined}
                  disabled={!step.ready || (index === currentIndex && !atAccountGate) || submitting}
                  onClick={() => goToStep(step.id)}
                >
                  {step.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className={styles.split}>
          <div className={styles.main} data-direction={direction} key={atAccountGate ? 'account' : currentStep.id}>
          {atAccountGate ? (
            <section className={styles.step} aria-labelledby="request-account-heading">
              <header className={styles.stepHeader}>
                <h1 id="request-account-heading" tabIndex={-1}>أكمل طلبك بحسابك</h1>
                <p>سجّل الدخول أو أنشئ حساباً لتضيف تفاصيل خبرك. حفظنا اختيارك، وستعود إليه مباشرة.</p>
              </header>
              <div className={styles.account}>
                <GoogleSignIn next={REQUEST_AFTER_LOGIN} beforeSignIn={preserveGuestSelection} />
                <Link href={`/auth/register?next=${encodeURIComponent(REQUEST_AFTER_LOGIN)}`} onClick={event => { if (!preserveGuestSelection()) event.preventDefault() }}>إنشاء حساب</Link>
                <Link href={`/auth/login?next=${encodeURIComponent(REQUEST_AFTER_LOGIN)}`} onClick={event => { if (!preserveGuestSelection()) event.preventDefault() }}>تسجيل الدخول</Link>
                <button type="button" onClick={() => goToStep(currentStep.id)}>رجوع إلى {currentStep.label === 'خبرك' ? 'الخبر' : currentStep.label}</button>
              </div>
            </section>
          ) : currentStep.id === 0 ? (
            <StepSection index={0} title="ما الخبر الذي تريد نشره؟"
              hint={membershipMode ? 'اختر الأقرب لخبرك. يُنشر من رصيد عضويتك دون دفع.'
                : showPackages || isOtherCategory ? 'اختر الأقرب لإنجازك. السعر الظاهر يشمل كتابة النص والتصميم والنشر.'
                : 'اختر الأقرب لخبرك. نراجع الطلب ونرسل لك عرض السعر قبل الدفع.'}>
              {orderOptionsOpen && (
                <div id="request-order-options" tabIndex={-1} className={`${styles.orderOptions} motion-reveal`}>
                  <ChoiceChips legend="باسم من تقدّم الطلب؟" name="request-client-type" options={CLIENT_TYPE_OPTIONS} value={clientType} onChange={selectClientType} />
                  <p>الصفة غير الصحيحة قد تؤثر على قبول الطلب وأهلية الاسترداد.</p>
                  {clientType !== 'individual' && (
                    <div className={styles.fields}>
                      <label>اسم الجهة
                        <input type="text" className={selectCls} value={orgInfo.name} required placeholder="الاسم الرسمي" onChange={e => setOrgInfo({ ...orgInfo, name: e.target.value })} />
                      </label>
                      <label>اسم ممثل الجهة (اختياري)
                        <input type="text" className={selectCls} value={orgInfo.representative} onChange={e => setOrgInfo({ ...orgInfo, representative: e.target.value })} />
                      </label>
                      <label>السجل أو الترخيص (اختياري)
                        <input type="text" className={selectCls} value={orgInfo.license} onChange={e => setOrgInfo({ ...orgInfo, license: e.target.value })} />
                      </label>
                    </div>
                  )}
                  <ChoiceChips legend="كم خبراً تريد نشره؟" name="request-type" options={REQUEST_TYPE_OPTIONS} value={requestType} onChange={selectRequestType} />
                  {isCampaign && (
                    <>
                      <p>{showPackages ? `خصم الحملة ${CAMPAIGN_DISCOUNT_PCT}% على الخدمة. تحدد نوع كل خبر في خطوة التفاصيل.` : 'تحدد نوع كل خبر في خطوة التفاصيل.'}</p>
                      <div className={styles.fields}>
                        <label>عدد الأخبار
                          <select
                            value={campaignSetup.postCount}
                            onChange={e => {
                              const postCount = Number(e.target.value)
                              setCampaignSetup({ ...campaignSetup, postCount })
                              setCampaignPosts(prev => resizeCampaignPosts(prev, postCount))
                            }}
                            className={selectCls}
                          >
                            {Array.from({ length: 9 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </label>
                        <label>مدة الحملة (اختياري)
                          <select value={campaignSetup.duration} onChange={e => setCampaignSetup({ ...campaignSetup, duration: e.target.value })} className={selectCls}>
                            <option value="">غير محددة</option>
                            {DURATION_OPTIONS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
                          </select>
                        </label>
                      </div>
                    </>
                  )}
                </div>
              )}

              {!isCampaign && (
                <NewsTypeGrid
                  categories={availableCategories}
                  selected={category}
                  note={item => {
                    if (membershipMode) return null
                    if (clientType !== 'individual' || item.id === 'Others') return 'نرسل لك السعر'
                    const price = catalog ? startingPrice(catalog, item.id) : null
                    return price == null ? null : `من ${sar(price)}`
                  }}
                  onSelect={id => {
                    setCategory(id)
                    if (!requestType) setRequestType('single')
                    if (selectedPackage === 'v2_career' && id !== 'cv') setSelectedPackage(null)
                    setSubOption(null)
                    setCompetitionSelection(null)
                  }}
                />
              )}

              {!isCampaign && isCompetitionCategory && (
                <div className="motion-reveal">
                  <ChoiceChips legend="ما نوع المسابقة؟" name="request-competition" value={competitionSelection?.subcategory}
                    options={COMPETITION_SUBCATEGORIES.map(item => ({ id: item.id, label: item.nameAr }))}
                    onChange={subcategory => setCompetitionSelection({ subcategory, position: '' })} />
                  {competitionSelection?.subcategory && (
                    <ChoiceChips legend="ما المركز الذي حققته؟" name="request-position" value={competitionSelection.position}
                      options={competitionPositions.map(item => ({ id: item.id, label: item.nameAr }))}
                      onChange={position => setCompetitionSelection({ subcategory: competitionSelection.subcategory, position })} />
                  )}
                </div>
              )}
              {!isCampaign && !isCompetitionCategory && needsSubOption && selectedCat?.sub_options && (
                <div className="motion-reveal">
                  <ChoiceChips legend={selectedCat.sub_option_title ?? 'اختر ما يناسبك'} name="request-sub-option" value={subOption} options={selectedCat.sub_options} onChange={setSubOption} />
                </div>
              )}

              {!membershipMode && !orderOptionsOpen && (
                <p className={styles.otherPath}>
                  تقدّم باسم شركة أو جهة حكومية، أو عندك أكثر من خبر؟{' '}
                  <button type="button" onClick={() => {
                    setShowOrderOptions(true)
                    requestAnimationFrame(() => {
                      window.scrollTo({ top: 0 })
                      document.getElementById('request-order-options')?.focus({ preventScroll: true })
                    })
                  }}>اختر من هنا</button>
                </p>
              )}
            </StepSection>
          ) : currentStep.id === 2 ? (
            <StepSection index={2} title="إلى أين يصل خبرك؟"
              hint={isCampaign ? `الباقة لكل أخبار الحملة، مع خصم ${CAMPAIGN_DISCOUNT_PCT}% على الخدمة. يظهر الإجمالي بعد تحديد نوع كل خبر.` : 'كل مزايا كل باقة أمامك. وفي كلها تراجع النص والتصميم قبل النشر.'}>
              {priceChanged && <p className={styles.notice} role="status">تغيّر السعر منذ حفظ اختيارك. راجع السعر الحالي قبل المتابعة.</p>}
              {(!catalog || catalogError) && <p className={styles.notice} role="status">
                {catalogError ? 'تعذر تحديث الباقات. حدّثها قبل المتابعة.' : 'جارٍ تحميل الباقات الحالية…'}{' '}
                <button type="button" onClick={() => refreshCatalog()}>تحديث الباقات</button>
              </p>}
              {catalog && !catalogError && (
                <PackagePicker
                  packages={offeredPackages}
                  selected={selectedPackage}
                  prices={packageOnlyPrices}
                  videoSelected={videoSelected}
                  campaign={isCampaign}
                  availableChannels={availableChannels}
                  onSelect={id => {
                    setSelectedPackage(id)
                    if (id !== 'v2_basic') setSelectedExtras(prev => prev.filter(extra => extra === VIDEO_DESIGN.id))
                  }}
                >
                  {chosenV2 && !chosenV2.channels && (
                    <fieldset className={`${styles.chips} ${styles.channels} motion-reveal`}>
                      <legend>{basicNeedsChannel ? 'اختر القناة' : chosenV2.channelCount === 2 ? 'اختر القناتين' : `اختر ${chosenV2.channelCount} قنوات`}</legend>
                      <div>
                        {availableChannels.map(channel => {
                          const checked = chosenChannels.includes(channel)
                          return (
                            <label key={channel} data-selected={checked}>
                              <input
                                type={basicNeedsChannel ? 'radio' : 'checkbox'}
                                name="request-channel"
                                value={channel}
                                checked={checked}
                                onChange={() => {
                                  if (basicNeedsChannel) setBasicChannel(channel)
                                  // عند اكتمال العدد تحل القناة الجديدة محل الأقدم.
                                  else setReachChannels(current => checked ? current.filter(item => item !== channel) : [...current, channel].slice(-chosenV2.channelCount))
                                }}
                              />
                              {CHANNEL_NAMES[channel] ?? channel}
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>
                  )}
                </PackagePicker>
              )}
              <label className={styles.video} data-selected={videoIncluded || videoSelected}>
                <input type="checkbox" checked={videoIncluded || videoSelected} disabled={videoIncluded} onChange={event => {
                  const checked = event.currentTarget.checked
                  setSelectedExtras(prev => checked ? [...prev, VIDEO_DESIGN.id] : prev.filter(id => id !== VIDEO_DESIGN.id))
                }} />
                <span><strong>أضف فيديو لخبرك</strong><small>{videoIncluded ? 'ضمن باقة النخبة' : 'نصممه من صورك ومقاطعك. فيديو واحد للطلب'}</small></span>
                <b>{videoIncluded ? 'مشمول' : `+${sar(VIDEO_DESIGN.price)}`}</b>
              </label>
            </StepSection>
          ) : currentStep.id === 3 ? (
            <StepSection index={3} title={isCampaign ? 'أخبار الحملة' : 'أرسل ما لديك، ونحن نكتب الخبر'}
              hint={isCampaign ? 'أضف نوع كل خبر وتفاصيله.' : 'سطران بأسلوبك يكفيان. نصوغ النص ونرسله لك لتعتمده قبل النشر.'}>
            {/* شروط قبول الخبر — شرط الفئة (للمنشور المفرد) + أي بنود عامة إن وُجدت — تُدار من لوحة الأدمن */}
            {(() => {
              const singleCondition =
                requestType === 'single' && category ? siteContent.category_conditions[category] : ''
              const hasContent =
                siteContent.news_conditions_general.length > 0 ||
                !!singleCondition ||
                !!siteContent.news_conditions_footer
              if (!hasContent) return null
              return (
                <details className={styles.guidance}>
                  <summary>متطلبات قبول الخبر</summary>
                  <ul className="list-disc pr-4 space-y-0.5">
                    {siteContent.news_conditions_general.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                    {singleCondition && (
                      <li><span className="font-bold">حسب الفئة:</span> {singleCondition}</li>
                    )}
                  </ul>
                  {siteContent.news_conditions_footer && (
                    <p className="font-bold mt-1">{siteContent.news_conditions_footer}</p>
                  )}
                </details>
              )
            })()}
              {isCampaign ? (
                <RStepCampaignPosts
                  posts={campaignPosts}
                  onChange={setCampaignPosts}
                  clientType={effectiveClientType}
                  categories={categories}
                  categoryConditions={siteContent.category_conditions}
                />
              ) : (
                <>
                  <RStep3Details
                    data={details}
                    onChange={setDetails}
                    person={namesPerson}
                    contact={!isLoggedIn ? <RStep5Contact data={contact} onChange={setContact} /> : null}
                  />
                  {membershipMode && membershipBenefits.length > 0 && (
                    <MembershipBenefitPicker wallets={membershipBenefits} value={selectedMembershipBenefits} onChange={setSelectedMembershipBenefits} />
                  )}
                </>
              )}
              {showPackages && chosenV2?.id === 'v2_career' && <fieldset className="mt-4 border border-border rounded-xl p-4 space-y-4"><legend className="font-bold">البيانات المهنية المطلوبة</legend>
                <p className="text-xs leading-6 text-muted">أكمل بياناتك المهنية وفق المزايا المعروضة للباقة. لا تتضمن الخدمة ضمان التوظيف.</p>
                <label className="block text-sm">لغة السيرة<select value={career.language} onChange={e => setCareer(v => ({ ...v, language: e.target.value }))} className="block w-full border border-border rounded-lg p-3 mt-2"><option value="ar">العربية</option><option value="en">الإنجليزية</option></select></label>
                {([['goal','الهدف المهني'],['experience','الخبرات أو الأنشطة والمشاريع'],['education','المؤهلات والتعليم']] as const).map(([key,label]) => <label className="block text-sm" key={key}>{label} *<textarea maxLength={6000} value={career[key]} onChange={e => setCareer(v => ({ ...v, [key]: e.target.value }))} className="block w-full border border-border rounded-lg p-3 mt-2" /></label>)}
              </fieldset>}
              {isCampaign && !isLoggedIn && (
                <section className="mt-6 border-t border-border pt-5"><RStep5Contact data={contact} onChange={setContact} /></section>
              )}
            </StepSection>
          ) : (
            <StepSection index={4} title={showPackages ? 'راجع وادفع' : 'راجع طلبك'}>
              {renderReview()}
            </StepSection>
          )}
          </div>

          <aside className={styles.aside} aria-label="ملخص الطلب">
            <div className={styles.sticky}>
              <div className={styles.summary}>
                <h2>طلبك</h2>
                <dl>
                  {summaryRows.map(row => (
                    <div key={row.label}>
                      <dt>{row.label}</dt><dd>{row.value}</dd>
                      {row.step < currentStep.id && <button type="button" onClick={() => goToStep(row.step)} aria-label={`تعديل ${row.label}`}>تعديل</button>}
                    </div>
                  ))}
                  {membershipAvailable != null && <div><dt>رصيدك</dt><dd>{membershipAvailable}، ويبقى {Math.max(0, membershipAvailable - 1)} بعد الطلب</dd></div>}
                </dl>
                <p className={styles.total}><strong>{total.amount}</strong><span>{total.note}</span></p>
                {!atAccountGate && nextButton}
                {previousStep && !atAccountGate && <button type="button" className={styles.back} disabled={submitting} onClick={() => goToStep(previousStep.id)}>رجوع</button>}
              </div>
              <div className={styles.promise}>
                <h2>في كل طلب</h2>
                <ul>
                  {['نكتب نص الخبر', 'نصمم الخبر', 'تراجع وتوافق قبل النشر', 'ننشره في حساب أول سعودي'].map(item => (
                    <li key={item}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
                      {item}
                    </li>
                  ))}
                </ul>
                <RequestReviewsTrust />
              </div>
            </div>
          </aside>
        </div>

        {!atAccountGate && (
          <div className={styles.bar}>
            {previousStep && <button type="button" className={styles.back} disabled={submitting} onClick={() => goToStep(previousStep.id)} aria-label="رجوع إلى الخطوة السابقة">رجوع</button>}
            <p className={styles.total}><strong>{total.amount}</strong><span>{total.note}</span></p>
            {nextButton}
          </div>
        )}
      </div>
    </div>
  )
}
