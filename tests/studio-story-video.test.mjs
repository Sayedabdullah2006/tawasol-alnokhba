import './register-ts-imports.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const { readScenes, sceneTimes, sceneFrames, storyHeight, framesPerSecond, outroFrames } = await import('../src/lib/story-video.ts')
const { finishStoryPoster } = await import('../src/lib/story-artwork.ts')
const { OPENAI_MODEL } = await import('../src/lib/studio-model.ts')
const { buildCompactImagePrompt } = await import('../src/lib/studio-image-prompt.ts')
const { withProfessionalEditorialBaseline } = await import('../src/lib/image-generation.ts')
const scenes = [1, 0, 7].map((photo, i) => ({ photo, headline: 'عنوان ' + i, caption: 'عبارة', narration: 'حكاية ' + i }))

test('video plan validates scenes and resolves photos only within the selection', () => {
  assert.equal(OPENAI_MODEL, 'gpt-6.3-astra')
  assert.deepEqual(readScenes(scenes, 2).map(s => s.photo), [1,0,1])
  assert.deepEqual(readScenes(scenes, 0).map(s => s.photo), [0,0,0])
  assert.throws(() => readScenes([], 2))
  assert.throws(() => readScenes([...scenes, { ...scenes[0], narration: ' ' }], 2))
})

test('use actual voice alignment when available and proportional timing for an upload', () => {
  const lines = ['هنا', 'بدأنا', 'اليوم']
  const characters = Array.from(lines.join('\n'))
  const starts = sceneTimes(lines, { characters, character_start_times_seconds: characters.map((_, i) => i / 2) })
  assert.deepEqual(starts,[0,2,5])
  assert.deepEqual(sceneFrames(scenes, 9, starts),[0,50,125,225])
  assert.deepEqual(sceneFrames(scenes, 9, [0,1,1]),[0,75,150,225])
  assert.equal(outroFrames / framesPerSecond, 5.48)
  assert.equal(storyHeight('X'),1350)
  assert.equal(storyHeight('TikTok'),1920)
})

test('selected direction, instructions, visible copy, photo lock and story palette reach image generation together', () => {
  const prompt = withProfessionalEditorialBaseline(buildCompactImagePrompt({
    analysis: { name: 'سارة', poster_headline: 'تفوز بجائزة الابتكار', subtitle: 'لا يطبع هذا الحقل' },
    chosenConcept: 'تدرج الضوء', note: 'أظهر الدرع', extra: 'حافظ على خلفية الحفل',
    sourceImageCount: 2, storyStyle: true,
  }))
  for (const text of ['سارة','تفوز بجائزة الابتكار','أظهر الدرع','تدرج الضوء','حافظ على خلفية الحفل','ACTUAL SOURCE PHOTO COUNT: 2','FACE AND EYES ARE IMMUTABLE','#00241E','#D4FB67']) assert.ok(prompt.includes(text),text)
  assert.doesNotMatch(prompt,/لا يطبع هذا الحقل|Generate a flat ivory/)
})

test('story poster is 4:5 and has the dark footer without altering the main artwork', async () => {
  const src = await sharp({ create: { width:1080, height:1350, channels:3, background:'#446644' } }).png().toBuffer()
  const result = await finishStoryPoster(src)
  const {data,info} = await sharp(result.buffer).removeAlpha().raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height],[1080,1350])
  assert.deepEqual([...data.subarray(0,3)],[68,102,68])
  assert.deepEqual([...data.subarray(-3)],[0,36,30])
  assert.ok(data.subarray(1206*1080*3).some(c=>c>235))
})
