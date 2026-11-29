/** Review headings, alternate hooks and link replies must never become one public post. */
export function isStudioReviewBundle(content: string): boolean {
  if ((content.match(/^\s*(?:التغريدة\s*|الخيار\s*)?[1-3١-٣][.)\-:：]\s*$/gm) ?? []).length >= 2) return true
  return /(?:^|\n)\s*(?:#{1,3}\s*|\*\*)?التغريدة الرئيسية\s*[:：]/u.test(content)
    && /(?:الرد الأول|بدائل للخطاف|الحسابات المقترح ذكرها)\s*(?:\([^\n]*\))?\s*[:：]/u.test(content)
}

export const STUDIO_REVIEW_BUNDLE_ERROR = 'هذه خيارات متعددة للمراجعة؛ اختر تغريدة واحدة فقط قبل النشر أو الجدولة.'
