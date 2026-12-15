import { STUDIO_BRAND_RULES, STUDIO_LOGO_RESERVATION, FACE_LOCK, STUDIO_EXCLUDED_EMBLEM_RULE, PRINT_BOUNDARY as APPROVED_PRINT_BOUNDARY } from './studio-design-guidelines'
import https from 'https'
import { STORY_STYLE, STORY_PALETTE } from './studio-image-prompt'
import { OPENAI_MODEL } from './studio-model'
import sharp from 'sharp'
import { designImageProvider, generateImageWithGemini } from './gemini-image-generation'

export interface RefImage {
  mimeType: string
  data: string // base64 without data: prefix
}

interface OpenAIImageOptions {
  aspectRatio?: string
  size?: string
  quality?: 'low' | 'medium' | 'high' | 'auto'
  timeoutMs?: number
  retries?: number
  allowSafetyFallback?: boolean
  safetyFallbackPrompt?: string
  /** Disable only for non-design utility transforms such as faithful colorization. */
  applyEditorialBaseline?: boolean
}

interface OpenAIImageResponse {
  output?: Array<{ type: string; result?: string; status?: string }>
  data?: Array<{ b64_json?: string }>
  error?: { message?: string }
}

// The main model directs the image tool. Utility transforms keep the direct Images API.
const OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2'
const OPENAI_IMAGE_QUALITY = (process.env.OPENAI_IMAGE_QUALITY || 'medium') as OpenAIImageOptions['quality']
const OA_AGENT = new https.Agent({ keepAlive: false })

const PROFESSIONAL_EDITORIAL_BASELINE_MARKER = '=== PROFESSIONAL EDITORIAL AUTHENTICITY BASELINE ==='

/**
 * Shared art-direction baseline for every image-generation surface.
 * Route-specific prompts still control the subject, identity, format, and campaign details.
 */
export const PROFESSIONAL_EDITORIAL_DESIGN_BASELINE = [
  PROFESSIONAL_EDITORIAL_BASELINE_MARKER,
  STUDIO_BRAND_RULES,
  FACE_LOCK,
  STUDIO_EXCLUDED_EMBLEM_RULE,
  'FULL-BLEED COMPOSITION: extend the actual designed background to all canvas edges. No blurred, mirrored, duplicated or solid side padding to fake the target aspect ratio. Never stretch the photograph; adapt the composition to the requested ratio with safe insets for faces and complete text.',
  'Use the route-specific dimensions and content structure. Keep copy outside faces, hands and important clothing; never blend bodies or invent anatomy. Integrate the supplied photo within the complete generated composition, preserving the actual person.',
  'For reports and newsletters preserve route-specific dimensions, exact copy, image/name pairing and video-space requirements. Keep the reserved footer empty for original digital logo and social branding.',
].join('\n')

export function withProfessionalEditorialBaseline(promptText: string): string {
  const prompt = promptText.trim()
  if (prompt.includes(PROFESSIONAL_EDITORIAL_BASELINE_MARKER)) return prompt
  const baseline = prompt.includes(STORY_STYLE)
    ? PROFESSIONAL_EDITORIAL_DESIGN_BASELINE.replace(STUDIO_BRAND_RULES, STORY_PALETTE).replace(' Keep the reserved footer empty for original digital logo and social branding.', '')
    : PROFESSIONAL_EDITORIAL_DESIGN_BASELINE
  return `${baseline}\n\n=== ROUTE-SPECIFIC CREATIVE BRIEF ===\n${prompt}`
}
// Shared print boundary for studio, requests, newsletters, and campaign imagery.
// Directional metadata belongs to the prompt, never to the artwork itself.
const PRINT_BOUNDARY = '\n\n' + APPROVED_PRINT_BOUNDARY

function imageSizeFor(opts: OpenAIImageOptions): string {
  if (opts.size) return opts.size
  switch (opts.aspectRatio) {
    case '16:9':
      return '1536x1024'
    case '9:16':
      return '1088x1920'
    case '1:1':
      return '1024x1024'
    case '4:5':
    default:
      return '1024x1280'
  }
}

function isTransient(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  const status = (err as { status?: number })?.status ?? 0
  return (
    /premature close|terminated|ECONNRESET|socket hang up|network|fetch failed|invalid response body|other side closed|timeout|aborted|EPIPE|ETIMEDOUT|ECONNREFUSED/i.test(msg) ||
    status === 408 || status === 409 || status === 429 || status >= 500
  )
}

async function fetchImageAsBase64(url: string): Promise<RefImage> {
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`تعذّر تحميل الصورة المرجعية: ${url}`)
  const buf = Buffer.from(await resp.arrayBuffer())
  try {
    // بعض هواتف iPhone تحفظ امتداد JPEG لكن محتوى MPO متعدد الصور. نموذج OpenAI
    // يرفض MPO مباشرة، لذلك نعيد ترميز كل مرجع إلى صيغة PNG/JPEG قياسية بلا تغيير بصري.
    const source = sharp(buf, { failOn: 'none' }).rotate()
    const metadata = await source.metadata()
    const normalized = metadata.hasAlpha
      ? await source.png({ compressionLevel: 9 }).toBuffer()
      : await source.jpeg({ quality: 92, mozjpeg: true }).toBuffer()
    return {
      mimeType: metadata.hasAlpha ? 'image/png' : 'image/jpeg',
      data: normalized.toString('base64'),
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'صيغة غير مقروءة'
    throw new Error(`تعذّر تجهيز الصورة المرجعية بصيغة مدعومة: ${reason}`)
  }
}

function postJsonOnce(
  apiKey: string,
  path: string,
  bodyPayload: unknown,
  timeoutMs: number,
): Promise<OpenAIImageResponse> {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify(bodyPayload), 'utf8')
    const baseURL = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
    const url = new URL(`${baseURL}${path}`)
    const org = process.env.OPENAI_ORG_ID || process.env.OPENAI_ORGANIZATION
    const project = process.env.OPENAI_PROJECT_ID
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Content-Length': String(body.length),
      Authorization: `Bearer ${apiKey}`,
    }
    if (org) headers['OpenAI-Organization'] = org
    if (project) headers['OpenAI-Project'] = project

    const req = https.request(
      {
        method: 'POST',
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        agent: OA_AGENT,
        headers,
        timeout: timeoutMs,
      },
      res => {
        const chunks: Buffer[] = []
        res.on('data', c => chunks.push(c as Buffer))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          const status = res.statusCode ?? 0
          if (status < 200 || status >= 300) {
            const e = new Error(`OpenAI Images ${status}: ${text.slice(0, 500)}`) as Error & { status?: number }
            e.status = status
            return reject(e)
          }
          try {
            resolve(JSON.parse(text) as OpenAIImageResponse)
          } catch {
            reject(new Error('invalid response body from OpenAI Images (JSON parse failed)'))
          }
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('OpenAI Images request timeout')))
    req.write(body)
    req.end()
  })
}

function isModerationBlocked(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err)
  return /moderation_blocked|rejected by the safety system/i.test(message)
}

const SAFE_EDITORIAL_FALLBACK_PROMPT = [
  'Create a polished vertical 4:5 editorial social-media graphic about learning, scientific curiosity, global collaboration, and achievement.',
  'Use honest abstract, non-documentary graphic motifs with the approved forest/citron/ivory identity; never invent a person or setting.',
    STUDIO_BRAND_RULES,
    STUDIO_LOGO_RESERVATION,
    'No approved copy is provided in this generic retry: leave text empty rather than inventing a headline, name or facts.',
    FACE_LOCK,
  'Do not include logos, brand names, flags, weapons, dangerous materials, medical imagery, politics, military content, or violence.',
].join(' ')

const SAFE_EDITORIAL_REFERENCE_FALLBACK_PROMPT = [
  'Create a polished vertical 4:5 editorial social-media graphic about learning, innovation, and achievement.',
  'Integrate the actual supplied source inside the complete composition, preserving face, clothing and pose. No portrait frame or person pasted afterward.',
    STUDIO_BRAND_RULES,
    STUDIO_LOGO_RESERVATION,
    'No approved copy is provided in this generic retry: leave text empty rather than inventing a headline, name or facts.',
    FACE_LOCK,
  'Keep the artwork full-bleed and neutral, with no logos, flags, weapons, danger symbols, politics, military content, or violence.',
].join(' ')

export function imageGenerationErrorMessage(error: unknown): string {
  if (isModerationBlocked(error)) {
    return 'تعذّر توليد التصميم بعد محاولة آمنة تحفظ الصور المرجعية. أعد المحاولة بتوجيه بصري أبسط أو بصورة مرجعية مختلفة.'
  }
  return error instanceof Error ? error.message : 'تعذّر إكمال توليد التصميم'
}

function buildMultipartBody(fields: Record<string, string>, files: RefImage[]): { body: Buffer; contentType: string } {
  const boundary = `----openai-image-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const chunks: Buffer[] = []

  for (const [name, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\n`))
    chunks.push(Buffer.from(`Content-Disposition: form-data; name="${name}"\r\n\r\n`))
    chunks.push(Buffer.from(`${value}\r\n`))
  }

  files.forEach((file, index) => {
    const ext = file.mimeType.includes('jpeg') || file.mimeType.includes('jpg') ? 'jpg' : file.mimeType.includes('webp') ? 'webp' : 'png'
    chunks.push(Buffer.from(`--${boundary}\r\n`))
    chunks.push(Buffer.from(`Content-Disposition: form-data; name="image[]"; filename="reference-${index + 1}.${ext}"\r\n`))
    chunks.push(Buffer.from(`Content-Type: ${file.mimeType}\r\n\r\n`))
    chunks.push(Buffer.from(file.data, 'base64'))
    chunks.push(Buffer.from('\r\n'))
  })

  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` }
}

function postMultipartOnce(
  apiKey: string,
  path: string,
  fields: Record<string, string>,
  files: RefImage[],
  timeoutMs: number,
): Promise<OpenAIImageResponse> {
  return new Promise((resolve, reject) => {
    const { body, contentType } = buildMultipartBody(fields, files)
    const baseURL = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
    const url = new URL(`${baseURL}${path}`)
    const org = process.env.OPENAI_ORG_ID || process.env.OPENAI_ORGANIZATION
    const project = process.env.OPENAI_PROJECT_ID
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Content-Length': String(body.length),
      Authorization: `Bearer ${apiKey}`,
    }
    if (org) headers['OpenAI-Organization'] = org
    if (project) headers['OpenAI-Project'] = project

    const req = https.request(
      {
        method: 'POST',
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        agent: OA_AGENT,
        headers,
        timeout: timeoutMs,
      },
      res => {
        const chunks: Buffer[] = []
        res.on('data', c => chunks.push(c as Buffer))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          const status = res.statusCode ?? 0
          if (status < 200 || status >= 300) {
            const e = new Error(`OpenAI Images ${status}: ${text.slice(0, 500)}`) as Error & { status?: number }
            e.status = status
            return reject(e)
          }
          try {
            resolve(JSON.parse(text) as OpenAIImageResponse)
          } catch {
            reject(new Error('invalid response body from OpenAI Images (JSON parse failed)'))
          }
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('OpenAI Images request timeout')))
    req.write(body)
    req.end()
  })
}

function designRequest(fields: Record<string, string>, refs: RefImage[]) {
  return {
    model: OPENAI_MODEL,
    store: false,
    reasoning: { effort: 'low' },
    instructions: 'Produce one final design with the image tool. Preserve all approved text verbatim, layout constraints, source identities, and reference order. Never print production instructions.',
    input: [{
      role: 'user',
      content: [
        { type: 'input_text', text: fields.prompt },
        ...refs.map(ref => ({ type: 'input_image', image_url: `data:${ref.mimeType};base64,${ref.data}` })),
      ],
    }],
    tools: [{
      type: 'image_generation', model: fields.model, size: fields.size, quality: fields.quality,
      output_format: 'png', action: refs.length ? 'edit' : 'generate',
    }],
    tool_choice: { type: 'image_generation' },
    parallel_tool_calls: false,
  }
}

async function createOpenAIImage(
  promptText: string,
  refs: RefImage[],
  opts: OpenAIImageOptions,
): Promise<{ b64: string; mimeType: string }> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error('مفتاح OpenAI غير مهيّأ — أضِف OPENAI_API_KEY في إعدادات الخادم')
  }

  const commonFields: Record<string, string> = {
    model: OPENAI_IMAGE_MODEL,
    prompt: `${opts.applyEditorialBaseline === false ? promptText : withProfessionalEditorialBaseline(promptText)}${PRINT_BOUNDARY}`,
    size: promptText.includes(STORY_STYLE) ? '1024x1152' : imageSizeFor(opts),
    quality: opts.quality ?? OPENAI_IMAGE_QUALITY ?? 'medium',
  }

  const retries = opts.retries ?? 3
  const timeoutMs = opts.timeoutMs ?? 180_000
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const design = opts.applyEditorialBaseline !== false
      const json = design
        ? await postJsonOnce(apiKey, '/responses', designRequest(commonFields, refs), timeoutMs)
        : refs.length
          ? await postMultipartOnce(apiKey, '/images/edits', commonFields, refs, timeoutMs)
          : await postJsonOnce(apiKey, '/images/generations', commonFields, timeoutMs)
      const imageBase64 = design
        ? json.output?.find(item => item.type === 'image_generation_call' && item.status === 'completed' && item.result)?.result
        : json.data?.find(item => item.b64_json)?.b64_json
      if (imageBase64) return { b64: imageBase64, mimeType: 'image/png' }

      const message = json.error?.message || 'لم يُرجِع OpenAI صورة'
      throw new Error(message)
    } catch (err) {
      lastErr = err
      if (attempt === retries || !isTransient(err)) break
      const waitMs = Math.min(1000 * 2 ** attempt, 8000) + Math.floor(Math.random() * 400)
      await new Promise(r => setTimeout(r, waitMs))
    }
  }
  // A safety rejection can be triggered by a complex prompt or a reference image.
  // Retry once with a benign, text-free editorial composition instead of leaving the user with a raw provider error.
  if (isModerationBlocked(lastErr) && opts.allowSafetyFallback !== false) {
    console.warn('[OpenAI Images] moderation blocked the requested output; using a safe editorial fallback.', {
      model: OPENAI_IMAGE_MODEL,
      referenceImageCount: refs.length,
      promptLength: promptText.length,
      providerMessage: lastErr instanceof Error ? lastErr.message.slice(0, 500) : String(lastErr).slice(0, 500),
    })
    try {
      return await createOpenAIImage(
        opts.safetyFallbackPrompt?.trim() || (refs.length ? SAFE_EDITORIAL_REFERENCE_FALLBACK_PROMPT : SAFE_EDITORIAL_FALLBACK_PROMPT),
        refs,
        { ...opts, retries: 0, allowSafetyFallback: false, safetyFallbackPrompt: undefined },
      )
    } catch (fallbackError) {
      if (isModerationBlocked(fallbackError)) throw new Error(imageGenerationErrorMessage(fallbackError))
      throw fallbackError
    }
  }
  if (isModerationBlocked(lastErr)) throw new Error(imageGenerationErrorMessage(lastErr))
  throw lastErr
}

export async function generateImageWithOpenAI(
  promptText: string,
  referenceImageUrls: string[],
  opts: OpenAIImageOptions = {},
): Promise<{ b64: string; mimeType: string }> {
  const refs: RefImage[] = []
  for (const url of referenceImageUrls) {
    if (!url) continue
    refs.push(await fetchImageAsBase64(url))
  }
  return generateImageFromPartsWithOpenAI(promptText, refs, opts)
}

export async function generateImageFromPartsWithOpenAI(
  promptText: string,
  refs: RefImage[],
  opts: OpenAIImageOptions = {},
): Promise<{ b64: string; mimeType: string }> {
  if (opts.applyEditorialBaseline !== false && designImageProvider() === 'gemini') {
    return generateImageWithGemini(`${withProfessionalEditorialBaseline(promptText)}${PRINT_BOUNDARY}`, refs, opts)
  }
  return createOpenAIImage(promptText, refs, opts)
}
