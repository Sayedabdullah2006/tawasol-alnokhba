/** Original digital branding only. Main photos and Arabic are integrated by the image model. */
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { studioFooterHeight } from './studio-design-guidelines'

export const POSTER_WIDTH = 1080
export const POSTER_HEIGHT = 1350

/** Proportional contain/pad: never stretch a face, garment, document or name. */
export async function resizeToPoster(img: Buffer, width = POSTER_WIDTH, height = POSTER_HEIGHT): Promise<Buffer> {
  const meta = await sharp(img).metadata()
  if (meta.width && meta.height) {
    // Models can return a taller canvas than requested. Locate their blank ivory footer
    // so proportional normalization does not place the last fact underneath the real footer.
    const { data, info } = await sharp(img).resize({ width: Math.min(160, meta.width) }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
    let row = info.height - 1
    for (; row >= Math.floor(info.height * 0.75); row--) {
      let nonIvory = 0
      for (let x = 0; x < info.width; x++) {
        const i = (row * info.width + x) * 3, r = data[i], g = data[i + 1], b = data[i + 2]
        if (r < 235 || g < 232 || b < 222 || Math.max(r, g, b) - Math.min(r, g, b) > 35) nonIvory++
      }
      if (nonIvory > info.width * 0.01) break
    }
    const blankRatio = (info.height - row - 1) / info.height
    if (blankRatio >= 0.04 && blankRatio < 0.24) {
      const contentBottom = (row + 1) * meta.height / info.height
      const scale = Math.min(width / meta.width, height / meta.height, (height - studioFooterHeight(width, height) - Math.round(20 * width / POSTER_WIDTH)) / contentBottom)
      const resized = await sharp(img).resize({ width: Math.max(1, Math.floor(meta.width * scale)) }).png().toBuffer()
      const m = await sharp(resized).metadata()
      return sharp({ create: { width, height, channels: 3, background: '#FCFAF3' } })
        .composite([{ input: resized, left: Math.floor((width - (m.width ?? width)) / 2), top: 0 }]).png().toBuffer()
    }
  }
  return sharp(img).resize(width, height, { fit: 'contain', background: '#FCFAF3' }).png().toBuffer()
}

/** Fill the X canvas edge-to-edge; the digitally added footer sits over the artwork. */
export async function resizeXPairArtwork(img: Buffer, width = 1200, height = 1600): Promise<Buffer> {
  const meta = await sharp(img).metadata()
  if (!meta.width || !meta.height) throw new Error('تعذّر قراءة أبعاد لوحة X')
  const scan = await sharp(img).resize({ width: Math.min(160, meta.width) }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  let row = scan.info.height - 1
  for (; row >= Math.floor(scan.info.height * 0.75); row--) {
    let nonIvory = 0
    for (let x = 0; x < scan.info.width; x++) {
      const i = (row * scan.info.width + x) * 3, r = scan.data[i], g = scan.data[i + 1], b = scan.data[i + 2]
      if (r < 235 || g < 232 || b < 222 || Math.max(r, g, b) - Math.min(r, g, b) > 35) nonIvory++
    }
    if (nonIvory > scan.info.width * 0.01) break
  }
  const blankRatio = (scan.info.height - row - 1) / scan.info.height
  const detectedBottom = Math.ceil((row + 1) * meta.height / scan.info.height)
  const cropHeight = blankRatio >= 0.02 && blankRatio < 0.24
      ? Math.min(meta.height, Math.max(1, detectedBottom))
    : meta.height
  const cropped = await sharp(img).extract({ left: 0, top: 0, width: meta.width, height: cropHeight }).png().toBuffer()
  const footerHeight = studioFooterHeight(width, height)
  const artHeight = height - footerHeight
    // Only rounding-level trimming inside the safe inset; no stretching or fake side columns.
    const ratioError = Math.abs((meta.width / cropHeight) / (width / artHeight) - 1)
    if (ratioError > 0.025) {
      throw new Error('نسبة لوحة X المولّدة لا تطابق المقاس المطلوب. أعد التوليد من الصورة الأصلية بمقاس 1200×1600 وتذييل فارغ 120 بكسل؛ لن تُضاف هوامش مموّهة أو يُقص الوجه والنص لتغطية الاختلاف.')
    }
    const art = await sharp(cropped).resize(width, artHeight, { fit: 'cover', position: 'centre' }).png().toBuffer()
    return sharp({ create: { width, height, channels: 3, background: '#FCFAF3' } })
      .composite([{ input: art, left: 0, top: 0 }]).png().toBuffer()
}

interface OverlayOptions { widthRatio?: number; rightMarginRatio?: number; bottomMarginRatio?: number }
const originalLogoPath = () => path.join(process.cwd(), 'public', 'brands', 'first1saudi-identity.svg')
let socialLockup: Promise<Buffer> | undefined

/** Verified platform set and unified handle approved in reference v3. */
function socialAssets(): Promise<Buffer> {
  socialLockup ??= (async () => {
    const icons = ['instagram', 'x', 'linkedin', 'facebook', 'tiktok']
    const layers = await Promise.all(icons.map(async (name, i) => ({
      input: await sharp(await readFile(path.join(process.cwd(), 'public', 'brands', 'first1saudi-social', `${name}.svg`))).resize(30, 30).png().toBuffer(),
      left: i * 46, top: 10,
    })))
    const handle = await sharp({ text: {
      text: '<span font_family="Almarai Bold" weight="normal" foreground="#15432F">First1Saudi</span>',
      font: 'Almarai Bold 35', fontfile: path.join(process.cwd(), 'public', 'fonts', 'almarai-bold.ttf'), rgba: true, dpi: 72,
    } }).png().toBuffer()
    const handleMeta = await sharp(handle).metadata()
    layers.push({ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="40"><rect width="1" height="40" fill="#15432F"/></svg>'), left: 244, top: 5 })
    layers.push({ input: handle, left: 273, top: 10 })
    return sharp({ create: { width: 273 + (handleMeta.width ?? 200), height: Math.max(50, (handleMeta.height ?? 40) + 15), channels: 4, background: '#FCFAF3' } }).composite(layers).png().toBuffer()
  })().catch(error => { socialLockup = undefined; throw error })
  return socialLockup
}

async function originalLogo(logoUrl: string): Promise<Buffer> {
  if (!logoUrl) return readFile(originalLogoPath())
  const response = await fetch(logoUrl)
  if (!response.ok) throw new Error(`تعذّر تحميل الشعار الأصلي: ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

async function brandFooter(baseImage: Buffer, logos: Array<{ input: Buffer; widthRatio: number }>, opts: OverlayOptions = {}): Promise<Buffer> {
  const meta = await sharp(baseImage).metadata()
  const W = meta.width ?? POSTER_WIDTH, H = meta.height ?? POSTER_HEIGHT
  const scale = W / POSTER_WIDTH, footerH = studioFooterHeight(W, H), footerTop = H - footerH
  const padding = Math.max(8, Math.round(22 * scale)), margin = Math.round(W * (opts.rightMarginRatio ?? 56 / POSTER_WIDTH)), gap = Math.round(20 * scale)
  const rendered = await Promise.all(logos.map(async logo => sharp(logo.input).resize({ width: Math.max(1, Math.round(W * logo.widthRatio)), height: Math.max(1, footerH - padding * 2), fit: 'inside' }).png().toBuffer()))
  const layers: Array<{ input: Buffer; left: number; top: number }> = [{ input: await sharp({ create: { width: W, height: footerH, channels: 4, background: '#FCFAF3' } }).png().toBuffer(), left: 0, top: footerTop }]
  let cursor = W - margin
  for (const input of rendered) {
    const m = await sharp(input).metadata()
    cursor -= m.width ?? 1
    if (cursor < 0) throw new Error('لا تتسع مساحة التذييل للشعارات الأصلية')
    layers.push({ input, left: cursor, top: footerTop + Math.round((footerH - (m.height ?? 1)) / 2) })
    cursor -= gap
  }
  const socialLeft = Math.round(64 * scale), available = cursor - socialLeft
  if (available < 1) throw new Error('لا تتسع مساحة التذييل لحسابات التواصل')
  const social = await socialAssets(), sm = await sharp(social).metadata()
  const sizedSocial = await sharp(social).resize({ width: Math.min(available, Math.round((sm.width ?? 450) * scale)), height: footerH - padding * 2, fit: 'inside' }).png().toBuffer()
  const socialMeta = await sharp(sizedSocial).metadata()
  layers.push({ input: sizedSocial, left: socialLeft, top: footerTop + Math.round((footerH - (socialMeta.height ?? 50)) / 2) })
  return sharp(baseImage).composite(layers).png().toBuffer()
}

/** Includes the mandatory footer; branding failures must not be silently published. */
export async function compositeLogoBottomRight(baseImage: Buffer, logoUrl: string, opts: OverlayOptions = {}): Promise<{ buffer: Buffer; mimeType: string }> {
  return { buffer: await brandFooter(baseImage, [{ input: await originalLogo(logoUrl), widthRatio: opts.widthRatio ?? 235 / POSTER_WIDTH }], opts), mimeType: 'image/png' }
}

/** Original campaign marks retain their files, colors and proportions beside the shared social lockup. */
export async function compositeCampaignLogos(baseImage: Buffer, logos: Array<{ input: Buffer; widthRatio: number }>): Promise<Buffer> {
  return brandFooter(baseImage, logos.length ? logos : [{ input: await originalLogo(''), widthRatio: 235 / POSTER_WIDTH }])
}

function compactXStripPhrase(headline: string): string {
  const text = headline.replace(/\s+/g, ' ').trim()
  if (/نهائي|النهائي/.test(text)) return 'نهائي الجائزة الكبرى'
  if (/ميدال/.test(text)) return 'ميداليات دولية'
  if (/براءة|اختراع/.test(text)) return 'ابتكار وبراءة'
  if (/جائزة|جوائز/.test(text)) return 'جائزة دولية'
  const words = text.split(' ').slice(0, 4)
  return words.join(' ')
}

function compactXStripName(name: string): string {
  const words = name.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const honorifics = new Set(['د.', 'د', 'الدكتور', 'الدكتورة', 'الأستاذ', 'الأستاذة', 'المهندس', 'المهندسة'])
  const personWords = words.filter(word => !honorifics.has(word))
  if (personWords.length <= 2) return personWords.join(' ')
  return `${personWords[0]} ${personWords[personWords.length - 1]}`
}

/** Companion strip for X: refined identity pattern, symbol-only mark, vertical copy and footer matched to the unchanged poster. */
export async function createXNewsStrip(name: string, headline: string, logoUrl = ''): Promise<Buffer> {
  const width = 240, height = 1600, footerHeight = 120, safe = 22
  const shortName = compactXStripName(name) || headline.split(/\s+(?:أول|يبلغ|تبلغ|تأهل|تأهلت|وصل|وصلت)\s+/u)[0].trim()
  const shortPhrase = compactXStripPhrase(headline)
  const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  const singleLine = `<span font_family="Almarai Bold" weight="bold" foreground="#FCFAF3" size="52000">${escapeText(shortName)}</span><span font_family="Almarai Bold" weight="bold" foreground="#D2D869" size="36000"> — ${escapeText(shortPhrase)}</span>`
  const nameLayer = await sharp({ text: {
    text: singleLine, font: 'Almarai Bold 50',
    fontfile: path.join(process.cwd(), 'public', 'fonts', 'almarai-bold.ttf'),
    width: 1120, height: 126, align: 'center', rgba: true,
  } }).png().toBuffer()
  const verticalText = await sharp(nameLayer).rotate(270).png().toBuffer()
  const textMeta = await sharp(verticalText).metadata()
  const symbolPath = path.join(process.cwd(), 'public', 'brands', 'first1saudi-symbol-light.svg')
  const logo = await sharp(await readFile(symbolPath))
    .resize({ width: 150, height: 150, fit: 'contain', background: '#00000000' }).png().toBuffer()
  const logoMeta = await sharp(logo).metadata()
  const account = await sharp({ text: {
    text: '<span font_family="Almarai Bold" weight="bold" foreground="#15432F">First1Saudi</span>',
    font: 'Almarai Bold 24', fontfile: path.join(process.cwd(), 'public', 'fonts', 'almarai-bold.ttf'), rgba: true,
  } }).png().toBuffer()
  const accountMeta = await sharp(account).metadata()
  const footerTop = height - footerHeight
  const textHeight = textMeta.height ?? 1120
  const textAreaTop = 240
  const textAreaBottom = footerTop - 24
  const textTop = textAreaTop + Math.max(0, Math.round((textAreaBottom - textAreaTop - textHeight) / 2))
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <pattern id="woven-diamonds" width="52" height="52" patternUnits="userSpaceOnUse">
        <path d="M26 2 50 26 26 50 2 26Z" fill="none" stroke="#D2D869" stroke-opacity=".105" stroke-width="1.15"/>
        <path d="M26 11 41 26 26 41 11 26Z" fill="none" stroke="#FCFAF3" stroke-opacity=".055" stroke-width="1"/>
        <circle cx="26" cy="26" r="2" fill="#D2D869" fill-opacity=".22"/>
      </pattern>
      <linearGradient id="depth" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#174b37"/><stop offset=".52" stop-color="#103d2e"/><stop offset="1" stop-color="#0d3428"/></linearGradient>
      <linearGradient id="side-glow" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#FCFAF3" stop-opacity=".02"/><stop offset=".5" stop-color="#D2D869" stop-opacity=".04"/><stop offset="1" stop-color="#FCFAF3" stop-opacity=".02"/></linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#depth)"/>
    <rect width="${width}" height="${footerTop}" fill="url(#woven-diamonds)"/>
    <rect width="${width}" height="${footerTop}" fill="url(#side-glow)"/>
    <path d="M8 232V${footerTop - 28}M232 232V${footerTop - 28}" stroke="#D2D869" stroke-opacity=".25" stroke-width="1"/>
    <path d="M18 234H30M210 234H222" stroke="#D2D869" stroke-opacity=".65" stroke-width="2"/>
    <path d="M0 ${footerTop}H${width}" stroke="#15432F" stroke-opacity=".14" stroke-width="2"/>
    <rect x="0" y="${footerTop}" width="${width}" height="${footerHeight}" fill="#FCFAF3"/>
  </svg>`)
  const strip = await sharp(base).composite([
    { input: verticalText, left: Math.round((width - (textMeta.width ?? 100)) / 2), top: textTop },
    { input: logo, left: Math.round((width - (logoMeta.width ?? 104)) / 2), top: safe },
    { input: account, left: Math.round((width - (accountMeta.width ?? 170)) / 2), top: footerTop + Math.round((footerHeight - (accountMeta.height ?? 30)) / 2) },
  ]).png().toBuffer()
  return strip
}
