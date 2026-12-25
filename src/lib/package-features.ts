import type { IndividualPackage } from './individual-packages'

export type PackageFeature = { id: string; label: string; value: string | null }

export const CHANNEL_NAMES: Record<string, string> = { x: 'X', li: 'LinkedIn', ig: 'Instagram', tk: 'TikTok' }

// Reword known catalog text for the customer. Anything revised in the admin page displays verbatim.
const LABELS = new Map([
  ['القنوات المشمولة', 'النشر في'],
  ['كتابة النص وتصميم الخبر', 'كتابة النص وتصميم الخبر'],
  ['الإشارة إلى حساب العميل', 'الإشارة إلى حسابك'],
  ['عدد جولات التعديل قبل الاعتماد', 'التعديل قبل الاعتماد'],
  ['فيديو أنا من أكون يسجله العميل وينشر', 'فيديو «أنا من أكون» تسجّله وننشره'],
  ['فيديو أنا من أكون يسجله العميل وينشر في تيك توك ويوتيوب والموقع', 'فيديو «أنا من أكون» تسجّله وننشره'],
  ['فيديو من صور ومقاطع العميل', 'فيديو من صورك ومقاطعك'],
  ['إعداد حكاية في الموقع', 'حكاية في الموقع'],
  ['إعداد صفحة شخصية', 'صفحة شخصية'],
  ['منشور صور كاروسيل', 'منشور كاروسيل'],
  ['إبراز الخبر في غلاف الموقع', 'إبراز الخبر على غلاف الموقع'],
  ['إبراز الشخصية في مكتبة الحكايات على الغلاف', 'إبراز شخصيتك في مكتبة الحكايات على الغلاف'],
  ['ميزانية الإعلان الممول المشمولة', 'إعلان ممول ضمن السعر'],
  ['جلسة جمع المعلومات المهنية', 'جلسة لجمع معلوماتك المهنية'],
  ['إعداد السيرة الذاتية ATS', 'سيرة ذاتية ATS'],
])
const VALUES = new Map([
  ['قناة يختارها العميل', 'قناة واحدة تختارها'],
  ['قناتان يختارهما العميل', 'قناتين تختارهما'],
  ['صفحة شخصية وتحديث مرتين خلال 6 شهور', 'مع تحديثين خلال 6 أشهر'],
  ['صفحة شخصية وتحديث واحد خلال أول 60 يوم', 'مع تحديث خلال أول 60 يوماً'],
  ['حتى 20 دقيقة؛ عبر تيك توك أو مساحة إكس', 'حتى 20 دقيقة'],
  ['12 ساعة بدل 6 ساعات', '12 ساعة'],
  ['مرة واحدة بعد 24 إلى 48 ساعة', 'مرة بعد 24 إلى 48 ساعة'],
  ['14 يوم', '14 يوماً'],
  ['28 يوم', '28 يوماً'],
  ['لغة واحدة؛ تسليم وورد وبي دي إف', 'بلغة واحدة، ملف Word وPDF'],
  ['كتابة النصوص والإرشادات؛ العميل يحدّث حسابه', 'نكتب النصوص والإرشادات، وأنت تحدّث حسابك'],
])

/** Every benefit the package includes, in catalog order. Nothing is summarised or dropped. */
export function packageFeatures(pkg: IndividualPackage): PackageFeature[] {
  return pkg.benefits
    .filter(benefit => benefit.included && benefit.id !== 'purpose')
    .map(benefit => ({
      id: benefit.id,
      label: LABELS.get(benefit.label) ?? benefit.label,
      value: benefit.id === 'channels' && pkg.channels
        ? pkg.channels.map(channel => CHANNEL_NAMES[channel] ?? channel).join('، ')
        : benefit.value === 'مشمول' ? null : VALUES.get(benefit.value) ?? benefit.value,
    }))
}
