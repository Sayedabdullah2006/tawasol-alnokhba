import { splitSuggestedTweets } from './studio-story-schedule'

/** Three alternatives for review, never one combined public post. */
export function validateTweetOptions(options: string[]): string[] {
  if (options.length !== 3 || new Set(options.map(s => s.trim())).size !== 3) {
    throw new Error('يلزم ثلاثة خيارات تغريدات كاملة ومختلفة للمراجعة')
  }
  for (const option of options) {
    if (!option.trim().endsWith('#أول_سعودي') || !/[؟?]/u.test(option)) {
      throw new Error('كل تغريدة تحتاج سؤالًا سهلًا وتنتهي بـ #أول_سعودي')
    }
    if (/^\s*\d+\/\d+/mu.test(option)) throw new Error('المطلوب تغريدات مستقلة، بدون ثريدات')
  }
  return options.map(s => s.trim())
}

export function parseTweetOptions(raw: string): string[] {
  return validateTweetOptions(splitSuggestedTweets(raw))
}
