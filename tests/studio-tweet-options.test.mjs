import assert from 'node:assert/strict'
import { test } from 'node:test'
import './register-ts-imports.mjs'
const { parseTweetOptions } = await import('../src/lib/studio-tweet-options.ts')
const { isStudioReviewBundle } = await import('../src/lib/studio-review-bundle.ts')
const { parseTweetBundle } = await import('../src/lib/publication-plan-model.ts')
const { SYS_TWEETS, STUDIO_TWEET_COPY_RULES, TWEET_CAMPAIGN_NOTE } = await import('../src/lib/studio-reference-prompts.ts')
const { buildTweetDirectives } = await import('../src/lib/openai.ts')
const options = ['فكرة بحثية تفتح مجال جديد 🌱\nفاطمة تشارك في تطوير حفّاز. وش أكثر جانب يهمك؟\n#أول_سعودي', 'من البحث للتطبيق 🧪\nفاطمة تعمل مع فريقها على حفّاز للهيدروجين. وش تتمنى نشوف من المشروع؟\n#هيدروجين #أول_سعودي', 'خطوة في تطوير الطاقة 🌱\nمشروع فاطمة يبحث تحسين الحفّاز. وين تشوف أثر الفكرة؟\n#أول_سعودي']
const raw=options.map((v,i)=>`${i+1}.\n${v}`).join('\n\n')
test('three independent options survive parsing and remain a review bundle',()=>{
 assert.deepEqual(parseTweetOptions(raw),options)
 assert.equal(isStudioReviewBundle(raw),true)
 assert.equal(isStudioReviewBundle(options[0]),false)
 const plan=parseTweetBundle(raw,'https://www.first1saudi.net/1.html')
 assert.deepEqual(plan.hooks,options)
 assert.equal(plan.main,options[0])
 assert.equal(plan.firstReply,'', 'never invent an automatic link reply')
})
test('rejects wrong counts, duplicate options, missing questions and thread parts',()=>{
 assert.throws(()=>parseTweetOptions(options[0]))
 assert.throws(()=>parseTweetOptions(raw.replace(options[1],options[0])))
 assert.throws(()=>parseTweetOptions(raw.replace('وش أكثر جانب يهمك؟','تفصيل فقط.')))
 assert.throws(()=>parseTweetOptions(raw.replace(options[0],`1/3\n${options[0]}`)))
 assert.throws(()=>parseTweetOptions(raw+'\nرابط بعد وسم النهاية'))
})
test('all shared directives use the new policy without older output contracts',()=>{
 assert.equal(buildTweetDirectives(),STUDIO_TWEET_COPY_RULES)
 for(const text of [SYS_TWEETS,buildTweetDirectives(),TWEET_CAMPAIGN_NOTE]) assert.match(text,/ثلاث تغريدات|ثلاث تغريدات/)
 assert.doesNotMatch(SYS_TWEETS,/لا تسأل المتابعين أي سؤال|أنتج سلسلة مرقمة|3 بدائل للخطاف:/)
 assert.match(SYS_TWEETS,/لا تقارن بين الجامعات/)
 assert.match(SYS_TWEETS,/لا تختلق شعورًا أو دافعًا/)
})
