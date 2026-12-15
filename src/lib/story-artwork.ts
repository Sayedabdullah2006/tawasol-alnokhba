import path from 'node:path'
import sharp from 'sharp'

const asset = (name: string) => path.join(process.cwd(), 'public', 'brands', 'story', name)

async function composeFooter() {
  const fontfile = path.join(process.cwd(), 'public', 'fonts', 'almarai-bold.ttf')
  const text = (label: string, size: number) => sharp({ text: {
    text: '<span foreground="#FCFAF3">' + label + '</span>', font: 'Almarai Bold ' + size, fontfile, rgba: true,
  } }).png().toBuffer()
  const logo = await sharp(asset('logo.svg')).resize(239).png().toBuffer()
  const icons = await Promise.all([1, 0, 4, 2, 3].map(async (id, i) => ({
    input: await sharp(asset('social-' + id + '.svg')).resize(38, 38).png().toBuffer(), left: 73 + 50 * i, top: 34,
  })))
  const website = await text('www.first1saudi.net', 26)
  const handle = await text('@First1Saudi', 28)
  const centered = async (input: Buffer, x: number, top: number) => ({
    input, left: Math.round(x - ((await sharp(input).metadata()).width || 0) / 2), top,
  })
  return sharp({ create: { width: 1080, height: 145, channels: 3, background: '#00241e' } }).composite([
    { input: Buffer.from('<svg width="934" height="2"><rect width="934" height="2" fill="#537569"/></svg>'), left: 73, top: 0 },
    { input: logo, left: 768, top: 22 }, ...icons,
    await centered(website, 540, 60), await centered(handle, 192, 85),
  ]).png().toBuffer()
}

let footer: Promise<Buffer> | undefined
export async function finishStoryPoster(image: Buffer) {
  // Fit every pixel, including the last line, above the independently rendered brand strip.
  const { data, info } = await sharp(image).rotate().resize(1080, 1205, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true })
  const left = Math.floor((1080 - info.width) / 2)
  const top = Math.floor((1205 - info.height) / 2)
  const poster = await sharp(data).extend({
    left, right: 1080 - info.width - left, top, bottom: 1205 - info.height - top, extendWith: 'copy',
  }).png().toBuffer()
  footer ??= composeFooter().catch(error => { footer = undefined; throw error })
  const buffer = await sharp(poster).extend({ bottom: 145 }).composite([{ input: await footer, left: 0, top: 1205 }]).png().toBuffer()
  return { buffer, mimeType: 'image/png' }
}
