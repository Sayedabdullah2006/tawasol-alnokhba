import './register-ts-imports.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const { buildCompactImagePrompt } = await import('../src/lib/studio-image-prompt.ts')
const { planStoryDirections, readStoryPlans } = await import('../src/lib/story-layouts.ts')
const { finishStoryPoster } = await import('../src/lib/story-artwork.ts')
const { withProfessionalEditorialBaseline } = await import('../src/lib/image-generation.ts')
const { SYS_CONCEPTS, buildConceptDirectives } = await import('../src/lib/openai.ts')
const analysis = { name: 'سارة', poster_headline: 'تصدر دليلًا مصوّرًا', standout_metric: 'طبعة 2026' }
const entries = [
  {title:'المدار',medium:'حفر',integration:'يتصل المدار المحفور في الفضاء بانحناء حروف الاسم', idea:'امتداد المدار حول الغلاف', brief:'قوس مستوحى من المدار', focus:[26,62,44], copy:[71,27,50]},
  {title:'المنظار',medium:'انكسار',integration:'ينكسر ضوء الكوكب عند أطراف الحروف ليشكل عمقا', idea:'دائرة الضوء حول الكوكب', brief:'وهج يتبع المنظار', focus:[50,28,32],copy:[50,75,78]},
  {title:'الجاذبية',medium:'طي الورق',integration:'تنحني الصفحات الممتدة من المصدر بتأثير الجاذبية حول العنوان', idea:'انحناء المسار حول العنوان', brief:'خط ينعطف مع مسار الكوكب', focus:[72,60,43],copy:[28,46,42]},
]
const result = JSON.stringify({ concepts: entries })
test('accepts source-driven coordinates in any order and preserves the selected idea on retry', () => {
  const guide = SYS_CONCEPTS + buildConceptDirectives({exclude:['فكرة سابقة']})
  assert.doesNotMatch(guide, /60%|لا تغيّر هذا التسلسل|الصورة الأصلية بالأعلى/)
  assert.match(guide, /فكرة سابقة/)
  const plans = readStoryPlans(result)
  assert.deepEqual(readStoryPlans(JSON.stringify([...entries].reverse())),[...plans].reverse())
  for (const [i, plan] of plans.entries()) {
    for (const chosenConcept of [plan.brief, plan.title+'\n'+plan.brief]) {
      const prompt = withProfessionalEditorialBaseline(buildCompactImagePrompt({
        analysis, chosenConcept, storyStyle: true, sourceImageCount: 1, note: 'حافظ على الغلاف',
      }))
      assert.ok(prompt.includes(entries[i].idea))
      assert.ok(prompt.includes(entries[i].integration))
      assert.match(prompt, /Never mount the image in a frame/)
      assert.match(prompt, /dominant full-bleed artwork/)
      assert.ok(prompt.includes(entries[i].focus.join(', ')))
      assert.ok(prompt.includes(entries[i].copy.join(', ')))
      assert.equal(entries.filter(item => prompt.includes(item.brief)).length, 1)
      assert.doesNotMatch(prompt, /upper 60%|at least 60%|lower third|y=1175|bottom 145px|1080×1350|TOP FULL NAME/)
      for (const text of [...Object.values(analysis), 'حافظ على الغلاف', '1024×1152']) assert.ok(prompt.includes(text))
    }
  }
})

test('different words and minimal shifts cannot pass the composition check', async () => {
  const repeated = JSON.stringify(entries.map((item,i)=>({...item, focus:[50+i,30,38+i],copy:[52,76-i,70]})))
  const calls = []
  const plans = await planStoryDirections(async feedback => {
    calls.push(feedback)
    return feedback ? result : repeated
  })
  assert.equal(calls.length,2)
  assert.match(calls[1], /يتشابه اتجاه/)
  assert.deepEqual(plans,readStoryPlans(result))
  assert.throws(()=>readStoryPlans(JSON.stringify(entries.map(item=>({...item,idea:'ذات الفكرة'})))))
  assert.throws(()=>readStoryPlans(JSON.stringify(entries.slice(0,2))))
  assert.throws(()=>readStoryPlans(JSON.stringify(entries.map(item=>({...item,focus:[-20,0,200]})))))
  assert.throws(()=>readStoryPlans(JSON.stringify(entries.map(item=>({...item,medium:'تكرار'})))))
  assert.throws(()=>readStoryPlans(JSON.stringify(entries.map(item=>({...item,integration:'إطار'})))))
  let attempts=0
  await assert.rejects(planStoryDirections(async()=>{ attempts++;return repeated }),/ثلاثة اتجاهات/)
  assert.equal(attempts,3)
})

test('manual and text-only briefs survive; video keeps its own composition', () => {
  const manual = buildCompactImagePrompt({analysis, chosenConcept:'ترتيب يدوي', sourceImageCount:0, storyStyle:true})
  assert.match(manual, /ترتيب يدوي/)
  assert.match(manual, /ACTUAL SOURCE PHOTO COUNT: 0/)
  const video = buildCompactImagePrompt({analysis, chosenConcept:'تغطية', sourceImageCount:1, storyStyle:true, hasVideo:true})
  assert.match(video, /VIDEO LAYOUT/)
  assert.doesNotMatch(video, /1024×1152/)
})

test('even the last row of model content stays above the appended 145px footer',async()=>{
  for (const [width,height] of [[1024,1152],[1024,1280],[1080,1205]]) {
    const sentinel = await sharp({create:{width:90,height:10,channels:3,background:'#f00'}}).png().toBuffer()
    const src = await sharp({create:{width,height,channels:3,background:'#00241e'}})
      .composite([{input:sentinel,gravity:'south'}]).png().toBuffer()
    const {buffer} = await finishStoryPoster(src)
    const {data,info} = await sharp(buffer).removeAlpha().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([info.width,info.height],[1080,1350])
    const pixel = y => [...data.subarray((y*1080+540)*3,(y*1080+541)*3)]
    assert.deepEqual(pixel(1204),[255,0,0])
    assert.deepEqual(pixel(1205),[83,117,105])
  }
})
