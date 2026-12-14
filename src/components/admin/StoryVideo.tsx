'use client'

import { useEffect, useRef, useState } from 'react'
import type { Scene, StoryFormat } from '@/lib/story-video'

type Props = {
  source: string; images: string[]; analysis: unknown; direction: string
  concepts: { title?: string; brief?: string }[]
}
type Film = { video: string; cover: string; format: StoryFormat }
type Recording = { blob: Blob; url: string; times: number[] }
const field = 'w-full rounded-lg border border-[var(--hairline)] bg-white p-2 text-sm text-[var(--dark)]'
const action = 'rounded-lg bg-[#004736] px-4 py-2 text-sm font-bold text-white disabled:opacity-50'
const secondary = 'rounded-lg border border-[#91b5a8] bg-white px-3 py-2 text-sm font-bold text-[#004736] disabled:opacity-50'

async function request(body: object, signal: AbortSignal) {
  const result = await fetch('/api/admin/ai-studio/video', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  })
  const data = await result.json().catch(() => null)
  if (!result.ok || !data) throw Error(data?.error || 'تعذّر تنفيذ الطلب')
  return data
}

function release(film: Film) {
  URL.revokeObjectURL(film.video)
  URL.revokeObjectURL(film.cover)
}

export default function StoryVideo({ source, images, analysis, direction, concepts }: Props) {
  const [scenes, setScenes] = useState<Scene[]>([])
  const [choice, setChoice] = useState('')
  const [format, setFormat] = useState<StoryFormat | 'both'>('X')
  const [recording, setRecording] = useState<Recording>()
  const [clips, setClips] = useState<Record<number, File>>({})
  const [music, setMusic] = useState(true)
  const [films, setFilms] = useState<Film[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(true)
  const controller = useRef<AbortController | null>(null)
  const assets = useRef<Film[]>([])
  const photos = images.slice(0, 12)
  useEffect(() => {
    const saved = assets.current
    return () => { controller.current?.abort(); saved.forEach(release) }
  }, [])
  useEffect(() => () => { if (recording) URL.revokeObjectURL(recording.url) }, [recording])

  const clearFilms = () => { assets.current.splice(0).forEach(release); setFilms([]) }
  function sound(blob?: Blob, times: number[] = []) {
    clearFilms()
    setRecording(blob ? { blob, times, url: URL.createObjectURL(blob) } : undefined)
  }
  async function run(label: string, fn: (signal: AbortSignal) => Promise<void>) {
    if (controller.current) return
    const abort = new AbortController()
    controller.current = abort
    setBusy(label); setError('')
    try { await fn(abort.signal) }
    catch (e) { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'تعذّر توليد الفيديو') }
    finally { setBusy(''); controller.current = null }
  }
  const plan = () => run('تحضير المشاهد…', async signal => {
    const data = await request({ step: 'story', photos: photos.length, direction: choice || direction,
      source: JSON.stringify({ news: source.slice(0, 16000), analysis }, (key, value) => key === 'studioInputs' ? undefined : value).slice(0, 32000) }, signal)
    sound(); setClips({}); setScenes(data.scenes); setReady(data.voiceReady)
  })
  const voice = () => run('تسجيل التعليق بصوت نوف…', async signal => {
    const data = await request({ step: 'voice', scenes }, signal)
    const bytes = Uint8Array.from(atob(data.mp3), c => c.charCodeAt(0))
    sound(new Blob([bytes], { type: 'audio/mpeg' }), data.times)
  })
  const render = () => run('تجهيز التصدير…', async signal => {
    const { renderStory } = await import('@/lib/story-render')
    const formats: StoryFormat[] = format === 'both' ? ['X', 'TikTok'] : [format]
    for (const target of formats) {
      const result = await renderStory({ format: target, scenes, images: photos, clips, voice: recording?.blob,
        times: recording?.times ?? [], music, signal, progress: p => setBusy('تصدير ' + target + ' · ' + p + '%') })
      signal.throwIfAborted()
      const film = { format: target, video: URL.createObjectURL(result.video), cover: URL.createObjectURL(result.cover) }
      const previous = assets.current.findIndex(f => f.format === target)
      if (previous >= 0) release(assets.current.splice(previous, 1)[0])
      assets.current.push(film); setFilms([...assets.current])
    }
  })
  const edit = (i: number, patch: Partial<Scene>) => {
    if (patch.narration !== undefined) sound()
    else clearFilms()
    setScenes(old => old.map((s, k) => k === i ? { ...s, ...patch } : s))
  }

  return <details className="mb-4 rounded-xl border border-[#b3d4c7] bg-[#f1f8f5] p-4 text-[var(--dark)]" dir="rtl">
    <summary className="cursor-pointer font-bold text-[#004736]">توليد فيديو أول سعودي</summary>
    <p className="my-3 text-xs leading-6">راجع الغلاف والمشاهد والتعليق قبل التصدير. ينتهي الفيديو برسم شعار أول سعودي وحسابات التواصل. حمّل الملفات قبل مغادرة الصفحة، فلا تُنشر تلقائيًا.</p>
    <fieldset disabled={!!busy} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grow text-xs">الاتجاه البصري
          <select className={field} value={choice} onChange={e => { setChoice(e.target.value); setScenes([]); sound() }}>
            <option value="">{direction ? 'الاتجاه المعتمد في الاستديو' : 'من تحليل الخبر'}</option>
            {concepts.map((c, i) => <option key={i} value={c.brief || c.title}>{c.title || 'الاتجاه ' + (i + 1)}</option>)}
          </select>
        </label>
        <button type="button" className={action} disabled={!analysis} onClick={plan}>{scenes.length ? 'إعادة كتابة المشاهد' : 'اقتراح المشاهد والغلاف'}</button>
      </div>
      {!analysis && <p className="text-xs">حلّل الخبر أولًا لربط الفيديو بالمادة والصور المختارة.</p>}
      {scenes.length > 0 && <>
        <p className="text-xs">تأكّد من الحقائق ونطق الأسماء. تعديل التعليق يتطلّب تسجيله من جديد. أول مشهد هو الغلاف.</p>
        {photos.length > 0 && <div className="flex gap-2 overflow-x-auto">{photos.map((url, i) =>
          <figure key={i} className="shrink-0 text-center text-xs"><img src={url} alt="" className="h-16 w-20 rounded-md object-contain" /><figcaption>صورة {i + 1}</figcaption></figure>)}</div>}
        {scenes.map((s, i) => <details key={i} className="space-y-2 rounded-lg border border-[#d5e6df] bg-white p-3">
          <summary className="cursor-pointer text-sm font-bold">{!i ? 'الغلاف' : 'مشهد ' + (i + 1)} · {s.headline}</summary>
          <label className="block text-xs">العنوان<input className={field} maxLength={52} value={s.headline} onChange={e => edit(i, { headline: e.target.value })}/></label>
          <label className="block text-xs">النص الظاهر<input className={field} maxLength={90} value={s.caption} onChange={e => edit(i, { caption: e.target.value })}/></label>
          <label className="block text-xs">التعليق الصوتي<textarea className={field} maxLength={240} value={s.narration} onChange={e => edit(i, { narration: e.target.value })}/></label>
          <label className="block text-xs">خلفية المشهد<select className={field} value={s.photo} onChange={e => edit(i, { photo: Number(e.target.value) })}>
            <option value={0}>نص ورسوم متحركة</option>{photos.map((_, j) => <option key={j} value={j + 1}>صورة {j + 1}</option>)}
          </select></label>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className={secondary}>إرفاق مقطع توضيحي
              <input type="file" accept="video/mp4" className="sr-only" onChange={e => {
                const file = e.target.files?.[0]
                if (file) { clearFilms(); setClips(old => ({ ...old, [i]: file })) }
                e.target.value = ''
              }}/>
            </label>
            {clips[i] && <button type="button" onClick={() => {
              clearFilms(); setClips(old => { const next = { ...old }; delete next[i]; return next })
            }}>حذف المقطع · {clips[i].name}</button>}
            <span>يحلّ المقطع محل الصورة دون صوته وتظهر عبارة «مشاهد توضيحية».</span>
          </div>
        </details>)}
        <div className="flex flex-wrap items-center gap-2">
          <button className={secondary} type="button" onClick={voice}>توليد صوت نوف · ElevenLabs</button>
          <button className={secondary} type="button" onClick={() => navigator.clipboard.writeText(scenes.map(s => s.narration).join("\n")).then(() => setError("تم نسخ نص التعليق"), () => setError("تعذّر النسخ. انسخ النص من المشاهد."))}>نسخ نص التعليق</button>
          <label className={secondary}>رفع تسجيل<input className="sr-only" type="file" accept="audio/*" onChange={e => {
            const file = e.target.files?.[0]
            if (file) sound(file)
            e.target.value = ''
          }}/></label>
          {recording && <button type="button" className={secondary} onClick={() => sound()}>إزالة التسجيل</button>}
        </div>
        {!ready && <p className="text-xs">مفتاح ElevenLabs غير مهيّأ على الخادم.</p>}
        <p className="text-xs">توليد نوف يتطلب وصولًا مدفوعًا لأصوات المكتبة. يمكنك نسخ النص وتسجيله خارج الاستديو ورفع الملف هنا.</p>
        {recording && <audio className="w-full" controls src={recording.url} />}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={music} onChange={e => { clearFilms(); setMusic(e.target.checked) }}/>موسيقى الحكاية ومؤثرات الخاتمة</label>
        <select className={field} aria-label="مقاس الفيديو" value={format} onChange={e => setFormat(e.target.value as typeof format)}>
          <option value="X">X · 1080 × 1350</option><option value="TikTok">تيك توك وريلز · 1080 × 1920</option><option value="both">تصدير المقاسين</option>
        </select>
        <button type="button" className={action} disabled={scenes.some(s => !s.headline.trim() || !s.caption.trim() || !s.narration.trim())} onClick={render}>تصدير MP4 {recording ? 'مع التعليق' : 'بدون تعليق صوتي'}</button>
      </>}
    </fieldset>
    {busy && <div className="mt-3 flex items-center gap-3 text-sm" role="status">{busy}<button type="button" className={secondary} onClick={() => controller.current?.abort()}>إيقاف</button></div>}
    {error && <p className="mt-3 text-sm text-[var(--dark)]" role="alert">{error}</p>}
    <div className="flex flex-wrap gap-4">{films.map(f => <div key={f.format} className="mt-4 space-y-2">
      <video controls playsInline src={f.video} poster={f.cover} className="max-h-96 w-full max-w-xs rounded-lg"/>
      <div className="flex gap-2"><a className={secondary} href={f.video} download={'First1Saudi-' + f.format + '.mp4'}>تحميل {f.format}</a>
        <a className={secondary} href={f.cover} download={'Cover-' + f.format + '.jpg'}>تحميل الغلاف</a></div>
    </div>)}</div></details>
}
