import { AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, MP4, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny'
import { framesPerSecond as fps, outroFrames, sceneFrames, storyHeight, type Scene, type StoryFormat } from './story-video'

type Options = {
  format: StoryFormat; clips?: Record<number, File>; scenes: Scene[]; images: string[]; voice?: Blob; times: number[]; music: boolean
  progress: (percent: number) => void; signal: AbortSignal
}
const root = '/brands/story/'
const lime = '#d4fb67'
const green = '#00241e'
const ivory = '#fcfaf3'
const ease = (x: number) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 4
type Ctx = CanvasRenderingContext2D

async function resource(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal })
  if (!r.ok) throw Error('تعذّر تحميل أحد ملفات الفيديو أو الصور المحددة')
  return r.blob()
}

async function picture(url: string, signal: AbortSignal) {
  const img = new Image()
  const src = URL.createObjectURL(await resource(url, signal))
  try { img.src = src; await img.decode(); return img }
  finally { URL.revokeObjectURL(src) }
}

function titleLines(ctx: Ctx, text: string, y: number, size: number, color: string) {
  let lines: string[]
  do {
    ctx.font = '700 ' + size + 'px FirstStory'
    lines = ['']
    for (const word of text.split(/\s+/)) {
      const next = (lines[lines.length - 1] + ' ' + word).trim()
      if (ctx.measureText(next).width > 922 && lines[lines.length - 1]) lines.push(word)
      else lines[lines.length - 1] = next
    }
    if (lines.length <= 2 && lines.every(l => ctx.measureText(l).width < 936)) break
    size -= 3
  } while (size >= 27)
  ctx.fillStyle = color
  lines.forEach((line, i) => ctx.fillText(line, 540, y + (i - (lines.length - 1) / 2) * size * 1.24, 940))
}

function draw(ctx: Ctx, scene: Scene, img: HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | undefined, mark: HTMLImageElement, t: number, fraction: number, index: number, total: number) {
  const h = ctx.canvas.height
  const vertical = h === 1920
  const y = vertical ? 1190 : 810
  const glow = ctx.createRadialGradient(220, h * .24, 40, 450, h * .35, 940)
  glow.addColorStop(0, '#16674b'); glow.addColorStop(1, green)
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 1080, h)
  if (img) {
    // Fit the entire source; motion belongs to the camera, never to the face.
    const iw = 'naturalWidth' in img ? img.naturalWidth : img.width
    const ih = 'naturalHeight' in img ? img.naturalHeight : img.height
    const fit = Math.min(1080 / iw, y / ih)
    const zoom = .965 + .035 * (index % 2 ? 1 - fraction : fraction)
    const w = iw * fit * zoom, height = ih * fit * zoom
    const top = (y - height) / 2
    ctx.save()
    ctx.shadowColor = '#001a1b88'; ctx.shadowBlur = 54
    ctx.drawImage(img, (1080 - w) / 2, top, w, height)
    ctx.restore()
    const fade = ctx.createLinearGradient(0, top + height * .82, 0, y)
    fade.addColorStop(0, '#00241e00'); fade.addColorStop(1, green)
    ctx.fillStyle = fade; ctx.fillRect(0, top + height * .82, 1080, h)
  } else {
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = i === 0 ? lime : '#d4fb6740'
      ctx.lineWidth = i ? 2 : 7
      ctx.beginPath()
      const a = -Math.PI / 2 + i * .56 + t * .18
      ctx.arc(540, y * .55, 222 + 32 * i, a, a + 5.2 * ease((t + .24) / 1.4))
      ctx.stroke()
    }
  }
  if (!img) {
    const shadow = ctx.createLinearGradient(0, y * .55 - 165, 0, y * .55 + 165)
    shadow.addColorStop(0, '#00241e00'); shadow.addColorStop(.35, '#00241efa'); shadow.addColorStop(.65, '#00241efa'); shadow.addColorStop(1, '#00241e00')
    ctx.fillStyle = shadow; ctx.fillRect(0, y * .55 - 165, 1080, 330)
  }
  ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.save()
  ctx.globalAlpha = index ? ease(t / .42) : 1
  const shift = 30 * (1 - ctx.globalAlpha)
  titleLines(ctx, scene.headline, (img ? y + (vertical ? 60 : 48) : y * .55) + shift, img ? 79 : 94, lime)
  titleLines(ctx, scene.caption, y + (vertical ? 248 : 205) + shift, 49, ivory)
  ctx.restore()
  const bottom = vertical ? 1702 : 1220
  ctx.drawImage(mark, 72, bottom - 39, 81, 78)
  if (img && !('naturalWidth' in img)) {
    ctx.font = '700 24px FirstStory'
    ctx.fillStyle = '#cae0da'
    ctx.fillText('مشاهد توضيحية', 884, bottom - 45)
  }
  const segment = 781 / total
  for (let i = 0; i < total; i++) {
    const x = 974 - i * segment
    ctx.fillStyle = '#ffffff38'; ctx.fillRect(x - segment + 8, bottom, segment - 8, 4)
    ctx.fillStyle = lime; ctx.fillRect(x, bottom, -(segment - 8) * (i < index ? 1 : i === index ? fraction : 0), 4)
  }
}

export async function renderStory(opts: Options) {
  const { format, scenes, signal } = opts
  const height = storyHeight(format)
  if (!(await canEncodeVideo('avc', { width: 1080, height }))) throw Error('تصدير MP4 يحتاج متصفح Chrome أو Edge محدثًا مع دعم H.264.')
  if (!(await canEncodeAudio('aac', { sampleRate: 48000, numberOfChannels: 2, bitrate: 224000 }))) (await import('@mediabunny/aac-encoder')).registerAacEncoder()
  const font = new FontFace('FirstStory', 'url(/fonts/first1-almarai-bold.woff2)', { weight: '700' })
  const [outro, bed, mark, photos] = await Promise.all([
    resource(root + 'outro-' + format + '.mp4', signal),
    opts.music ? resource(root + 'bed.m4a', signal) : undefined,
    picture(root + 'mark.svg', signal),
    Promise.all(opts.images.map((url, i) => scenes.some(s => s.photo === i + 1) ? picture(url, signal) : undefined)),
    font.load(),
  ])
  const rate = 48000
  const decoder = new OfflineAudioContext(2, 1, rate)
  const narration = opts.voice ? await decoder.decodeAudioData(await opts.voice.arrayBuffer()) : null
  const duration = narration ? narration.duration + .35 : scenes.reduce((sum, s) => sum + Math.max(3.8, s.narration.split(/\s+/).length / 2.6), 0)
  if (duration > 150 || duration < 2) throw Error('اختر تعليقًا بين ثانيتين ودقيقتين ونصف.')
  const cuts = sceneFrames(scenes, duration, opts.times)
  const end = cuts[scenes.length]
  const mix = new OfflineAudioContext(2, Math.round((end + outroFrames) / fps * rate), rate)
  const play = (buffer: AudioBuffer, start: number, music = false) => {
    const src = mix.createBufferSource(), gain = mix.createGain()
    src.buffer = buffer; src.loop = music
    if (music) {
      gain.gain.value = narration ? .69 : 1
      gain.gain.setValueAtTime(gain.gain.value, end / fps - .8)
      gain.gain.linearRampToValueAtTime(0, end / fps)
    }
    src.connect(gain).connect(mix.destination); src.start(start)
  }
  if (bed) play(await decoder.decodeAudioData(await bed.arrayBuffer()), 0, true)
  if (narration) play(narration, 0)
  if (opts.music) play(await decoder.decodeAudioData(await outro.arrayBuffer()), end / fps)
  const audio = await mix.startRendering()
  const canvas = document.createElement('canvas')
  canvas.width = 1080; canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
  const clipInputs: Input[] = []
  const input = new Input({ formats: [MP4], source: new BlobSource(outro) })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const video = new CanvasSource(canvas, { codec: 'avc', hardwareAcceleration: 'prefer-software', bitrate: 7000000, keyFrameInterval: 2 })
  const sound = new AudioBufferSource({ codec: 'aac', bitrate: 224000 })
  output.addVideoTrack(video, { frameRate: fps }); output.addAudioTrack(sound)
  document.fonts.add(font)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw Error('تعذّر فتح خاتمة الشعار')
    const frames = new CanvasSink(track, { poolSize: 2 })
    let cover: Blob | null = null
    await output.start()
    await sound.add(audio); sound.close()
    const write = async (i: number) => {
      signal.throwIfAborted()
      await video.add(i / fps, 1 / fps)
      if (i % 10 === 0) opts.progress(Math.floor(i * 100 / (end + outroFrames)))
    }
    for (const [index, scene] of scenes.entries()) {
      const clip = opts.clips?.[index]
      const length = cuts[index + 1] - cuts[index]
      let clipFrames
      if (clip) {
        const source = new Input({ formats: [MP4], source: new BlobSource(clip) })
        clipInputs.push(source)
        const clipTrack = await source.getPrimaryVideoTrack()
        if (!clipTrack) throw Error('تعذّر فتح المقطع التوضيحي في المشهد ' + (index + 1))
        const duration = await clipTrack.computeDuration()
        const timestamps = Array.from({ length }, (_, k) => k * Math.min(duration / length, 1 / fps))
        clipFrames = new CanvasSink(clipTrack, { poolSize: 2 }).canvasesAtTimestamps(timestamps)
      }
      for (let i = cuts[index]; i < cuts[index + 1]; i++) {
        const local = i - cuts[index]
        const frame = await clipFrames?.next()
        if (clipFrames && !frame?.value) throw Error('تعذّر قراءة المقطع في المشهد ' + (index + 1))
        draw(ctx, scene, frame?.value?.canvas ?? photos[scene.photo - 1], mark, local / fps, local / (cuts[index + 1] - cuts[index]), index, scenes.length)
        if (!i) cover = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .97))
        const fade = Math.min((end - i) / 9, index ? (local + 1) / 5 : 1, (cuts[index + 1] - i) / 5)
        if (fade < 1) { ctx.fillStyle = green; ctx.globalAlpha = 1 - fade; ctx.fillRect(0, 0, 1080, height); ctx.globalAlpha = 1 }
        await write(i)
      }
      await clipFrames?.return()
    }
    let n = 0
    for await (const frame of frames.canvases()) {
      ctx.drawImage(frame.canvas, 0, 0)
      await write(end + n++)
    }
    if (n !== outroFrames) throw Error('لم تكتمل إطارات الخاتمة')
    video.close(); await output.finalize()
    if (!cover || !output.target.buffer) throw Error('تعذّر حفظ الفيديو')
    return { cover, video: new Blob([output.target.buffer], { type: 'video/mp4' }) }
  } catch (e) {
    if (output.state === 'started') await output.cancel()
    throw e
  } finally { clipInputs.forEach(c => c.dispose()); input.dispose(); document.fonts.delete(font) }
}
