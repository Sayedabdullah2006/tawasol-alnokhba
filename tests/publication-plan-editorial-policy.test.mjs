import assert from 'node:assert/strict'
import {test} from 'node:test'
import './register-ts-imports.mjs'
const {editorialKind,storyOpeningError,proposePlanTime,validateScheduleTime,planPostContent,planPublications,isScheduleReserved,eligibleNarrative,remoteDeliveryState}=await import('../src/lib/publication-plan-editorial-policy.ts')
test('partial or pending publishing is never reported as completed',()=>{
 assert.equal(remoteDeliveryState('COMPLETED'),'completed')
 assert.equal(remoteDeliveryState('PARTIALLY_COMPLETED'),'uncertain')
 assert.equal(remoteDeliveryState('FAILED'),'failed')
 assert.equal(remoteDeliveryState('SCHEDULED'),'scheduled')
 assert.equal(remoteDeliveryState('IN_PROGRESS'),'scheduled')
})
test('a documented personal innovation is eligible without a recent prize or invented metric',()=>{
 const analysis={name:'مبتكر',has_real_photo:true,news_strength:'B',key_facts:['المشكلة','الفكرة','طريقة العمل']}
 assert.equal(eligibleNarrative(analysis,{mode:'evergreen'}),true)
 assert.equal(eligibleNarrative({...analysis,name:''},{mode:'evergreen'}),false)
 assert.equal(eligibleNarrative({...analysis,has_real_photo:false},{mode:'evergreen'}),false)
 assert.equal(eligibleNarrative({...analysis,key_facts:['خبر جائزة قديمة فقط']},{mode:'evergreen'}),false)
 assert.equal(eligibleNarrative(analysis,{mode:'unsuitable'}),false)
})
test('old publication dates do not disqualify a useful story; old awards cannot lead it',()=>{
 const angle={mode:'evergreen',historicalAwards:true}
 assert.equal(storyOpeningError('9 مواد أعادتها قبل أن تواصل طريق الكيمياء.\nدلال العزي بنت مسيرتها بالبحث والتعلم.\n🔹 زمالة وردت في حكايتها المنشورة عام 2022.',angle),null)
 assert.match(storyOpeningError('دلال العزي تنال جائزة دولية\nتفاصيل الإنجاز',angle),/تكريم قديم/)
 assert.equal(storyOpeningError('شخصية وقصة', {mode:'unsuitable'}),'المادة لا تملك زاوية حكاية مفيدة؛ اختر مادة أخرى')
})
test('story and personality slots alternate across days without changing planned formats',()=>{
 assert.deepEqual([editorialKind('2026-11-10',0),editorialKind('2026-11-10',1)],['story','profile'])
 assert.deepEqual([editorialKind('2026-11-11',0),editorialKind('2026-11-11',1)],['profile','story'])
})
test('automatic times stay in same Riyadh day and avoid a real one-hour conflict',()=>{
 const now=new Date('2026-11-10T05:00:00Z'),preferred='2026-11-10T17:30:00Z'
 assert.equal(proposePlanTime('2026-11-10',preferred,[],now),new Date(preferred).toISOString())
 const selected=proposePlanTime('2026-11-10',preferred,[preferred],now)
 assert.ok(Math.abs(Date.parse(selected)-Date.parse(preferred))>=3600000)
 assert.throws(()=>proposePlanTime('2026-11-10',preferred,[],new Date('2026-11-10T20:30:00Z')),/لا يوجد موعد/)
 assert.throws(()=>validateScheduleTime('2026-11-10T04:00:00Z',now),/مستقبلي/)
 assert.throws(()=>validateScheduleTime('2026-11-10T16:30:00Z',now),/بين 8 و11/)
})
test('long text, image and legacy link go in one post per selected account',()=>{
 const main='أ'.repeat(5000),legacyLink='الحكاية: https://www.first1saudi.net/16631.html'
 const content=planPostContent(main,legacyLink)
 assert.equal(content,`${main}\n\n${legacyLink}`)
 assert.equal(planPostContent(main,''),main)
 const args={content,attachments:['approved-image-key'],title:'حكاية',accounts:[
  {id:123,platform:'X_TWITTER'},{id:456,platform:'INSTAGRAM'},{id:789,platform:'TELEGRAM',chatId:'-100123'},
 ]}
 const publications=planPublications(args)
 assert.deepEqual(publications.map(pub=>pub.socialMediaAccountId),[123,456,789])
 for(const publication of publications){
  assert.equal(publication.posts.length,1)
  assert.equal(publication.posts[0].content,content)
  assert.deepEqual(publication.posts[0].attachmentPaths,args.attachments)
 }
 assert.deepEqual(publications[1].platformSettings,{type:'INSTAGRAM',publicationType:'FEED'})
 assert.equal(publications[2].posts[0].chatId,'-100123')
 assert.equal(planPublications({...args,content:main})[0].posts[0].content,main)
 assert.throws(()=>planPublications({...args,attachments:[]}),/أكمل/)
 assert.equal(isScheduleReserved('pending'),true);assert.equal(isScheduleReserved('uncertain'),true);assert.equal(isScheduleReserved('failed'),false)
})
