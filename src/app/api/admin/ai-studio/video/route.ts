import { createServerSupabaseClient } from '@/lib/supabase-server'
import { chatComplete, getOpenAI, OPENAI_MODEL } from '@/lib/openai'
import { readScenes, sceneTimes, storyPrompt } from '@/lib/story-video'

export const maxDuration = 180
const nouf = 'VjxKp6w1MCufETfW5zFM'
const error = (message: string, status = 400) => Response.json({ error: message }, { status })

export async function POST(req: Request) {
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return error('يلزم تسجيل الدخول', 401)
  const { data } = await db.from('profiles').select('role').eq('id', user.id).single()
  if (data?.role !== 'admin') return error('غير مصرح', 403)
  const body = await req.json().catch(() => null)
  if (!body || JSON.stringify(body).length > 42000) return error('المادة غير صالحة أو طويلة جدًا')
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (body.step === 'story' && typeof body.source === 'string' && body.source.trim()) {
    const photos = Math.max(0, Math.min(12, Math.floor(Number(body.photos) || 0)))
    try {
      const result = await chatComplete(getOpenAI(), {
        model: OPENAI_MODEL, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: storyPrompt },
          { role: 'user', content: JSON.stringify({ source: body.source, direction: body.direction, photos }) },
        ],
      }, { retries: 1, timeoutMs: 75000 })
      const scenes = readScenes(JSON.parse(result.choices[0].message.content || '{}').scenes, photos)
      return Response.json({ scenes, voiceReady: Boolean(key) })
    } catch { return error('تعذّر تحضير المشاهد. أعد المحاولة أو اختصر الخبر.', 502) }
  }
  if (body.step !== 'voice') return error('اختر خطوة صحيحة')
  if (!key) return error('لم يضف المسؤول مفتاح ElevenLabs بعد. يمكنك رفع تسجيل أو التصدير دون تعليق.', 503)
  let lines: string[]
  try { lines = readScenes(body.scenes, 0).map(s => s.narration) }
  catch { return error('راجع نصوص المشاهد قبل تسجيل الصوت') }
  try {
    const result = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + nouf + '/with-timestamps?output_format=mp3_44100_128', {
      method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model_id: 'eleven_v4', text: lines.join('\n'), language_code: 'ar' }),
      signal: AbortSignal.timeout(120000), cache: 'no-store',
    })
    if (result.status === 402) return error('صوت نوف من مكتبة ElevenLabs يحتاج خطة مدفوعة تدعم أصوات المكتبة. ارفع تسجيلًا أو صدّر بدون تعليق.', 402)
    if (!result.ok) return error('تعذّر تسجيل نوف. راجع صلاحية المفتاح وإتاحة الصوت والرصيد في ElevenLabs (' + result.status + ').', 502)
    const audio = await result.json()
    if (!audio.audio_base64) throw Error('empty audio')
    return Response.json({ mp3: audio.audio_base64, times: sceneTimes(lines, audio.alignment) },
      { headers: { 'Cache-Control': 'private, no-store' } })
  } catch { return error('لم يكتمل تسجيل الصوت. أعد المحاولة.', 502) }
}
