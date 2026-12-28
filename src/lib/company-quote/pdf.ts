import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { Resvg } from '@resvg/resvg-js'
import QRCode from 'qrcode'
import { BANK_INFO } from '../bank-info'
import { createServiceRoleClient } from '../supabase-server'
import { DOCUMENT_TEXT, QUOTE_SELLER as seller, lineTotal, quoteAmount, quoteDay, quoteNumberText, quotePagePath, quotePayPath, type CompanyQuote } from './model'

// Drawn on the same 794 × 1123 sheet as متابع's quote, then scaled to A4.
const WIDTH = 794, HEIGHT = 1123, LEFT = 56, RIGHT = WIDTH - LEFT, BOTTOM = 1000
const INK = '#0E2855', BLUE = '#2C5099', GOLD = '#C9A961', GOLD_TEXT = '#80601F', SOFT = '#FBF5E6', MUTED = '#4F5B70', LINE = '#D5D9E2'
const A4: [number, number] = [595.28, 841.89]

type Style = { size?: number; weight?: 400 | 600 | 700; color?: string; align?: 'left' | 'right' | 'center' }
type Link = { page: number; x: number; y: number; w: number; h: number; url: string }

const esc = (value: string) => value.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]!))
const asset = (...parts: string[]) => path.join(process.cwd(), 'public', ...parts)

function text(value: string, x: number, y: number, { size = 14, weight = 400, color = INK, align = 'right' }: Style = {}) {
  const anchor = { left: 'start', right: 'end', center: 'middle' }[align]
  // The renderer lays every line out from the left. An explicit right-to-left embedding keeps
  // dates, Latin names, brackets and full stops in their Arabic order.
  const rtl = /[\u0600-\u06ff]/.test(value)
  return `<text x="${x}" y="${y + size * 0.36}" text-anchor="${anchor}" font-family="Alexandria" font-size="${size}" font-weight="${weight}" fill="${color}">${rtl ? `\u202b${esc(value)}\u202c` : esc(value)}</text>`
}

/** Wraps without ever dropping words: a quote must show everything that was written. */
export function wrapQuoteText(value: string, width: number, size: number) {
  const max = Math.max(8, Math.floor(width / (size * 0.58)))
  return value.split('\n').flatMap(paragraph => {
    const lines: string[] = []
    let current = ''
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      if (current && current.length + 1 + word.length > max) { lines.push(current); current = '' }
      while (word.length > max) { lines.push(word.slice(0, max)); word = word.slice(max) }
      current = current ? `${current} ${word}` : word
    }
    return current ? [...lines, current] : lines
  })
}

/** The stamp lives in the database because this repository is public. */
async function companyStamp() {
  const { data, error } = await (await createServiceRoleClient()).from('private_document_assets').select('png_base64').eq('name', 'company-stamp').maybeSingle()
  // Sending without it would make a retried email differ from its first attempt.
  if (error || !data) throw new Error('The company stamp could not be read', { cause: error })
  return data.png_base64 as string
}

async function drawPages(quote: CompanyQuote) {
  const logo = (await readFile(asset('logo.png'))).toString('base64')
  const words = DOCUMENT_TEXT[quote.kind], invoice = quote.kind === 'invoice', paid = quote.status === 'paid' && quote.paid_at
  const stamp = await companyStamp()
  const payUrl = seller.site + quotePayPath(quote.token), pageUrl = seller.site + quotePagePath(quote.token)
  const pages: string[][] = [[]]
  const links: Link[] = []
  let y = 0
  const put = (...parts: string[]) => pages[pages.length - 1].push(...parts)
  const fit = (height: number) => {
    if (y + height <= BOTTOM) return false
    pages.push([])
    put(text(`${seller.brand} | ${words.name}`, RIGHT, 50, { size: 13, weight: 600 }), text(quote.number, LEFT, 50, { size: 13, weight: 600, align: 'left' }), `<rect x="${LEFT}" y="70" width="${RIGHT - LEFT}" height="2" fill="${GOLD}"/>`)
    y = 96
    return true
  }

  put(
    `<image href="data:image/png;base64,${logo}" x="${RIGHT - 118}" y="40" width="118" height="131" preserveAspectRatio="xMidYMid meet"/>`,
    `<rect x="${RIGHT - 139}" y="70" width="2" height="71" fill="${GOLD}"/>`,
    text(seller.name, RIGHT - 158, 83, { size: 18, weight: 700 }),
    text(seller.address, RIGHT - 158, 109, { size: 13, color: MUTED }),
    text(`الرقم الوطني الموحد ${seller.unifiedNumber}`, RIGHT - 158, 130, { size: 13, color: MUTED }),
    text(words.name, RIGHT, 222, { size: 42, weight: 700 }),
  )
  const facts = [[words.number, quote.number], [words.issued, quoteDay(quote.issued_at)], paid ? ['تاريخ السداد', quoteDay(paid)] : [words.until, quoteDay(quote.valid_until)]]
  facts.forEach(([label, value], index) => put(
    text(label, 356, 206 + index * 28, { color: MUTED }), text(value, LEFT, 206 + index * 28, { weight: 600, align: 'left' })))
  y = 268
  for (const row of wrapQuoteText(quote.title, 370, 15)) { put(text(row, RIGHT, y, { size: 15, color: MUTED })); y += 24 }

  // Parties
  y = Math.max(308, y + 14)
  const top = y
  const party = (x: number, width: number, label: string, title: string, lines: (string | undefined)[]) => {
    let at = top
    put(text(label, x, at, { size: 13, weight: 600, color: GOLD_TEXT }))
    at += 25
    for (const row of wrapQuoteText(title, width, 16)) { put(text(row, x, at, { size: 16, weight: 700 })); at += 25 }
    for (const value of lines) if (value) for (const row of wrapQuoteText(value, width, 14)) { put(text(row, x, at)); at += 22 }
    return at
  }
  const { buyer } = quote
  y = Math.max(
    party(RIGHT, 330, words.buyer, buyer.company, [buyer.unifiedNumber && `الرقم الموحد / السجل ${buyer.unifiedNumber}`, buyer.vatNumber && `الرقم الضريبي ${buyer.vatNumber}`, buyer.address]),
    party(381, 325, 'عناية', buyer.contact || 'المسؤول المختص', [buyer.email, buyer.phone]),
  ) + 14

  // Items
  const columns = [RIGHT - 14, 410, 328, 185]
  const heading = () => {
    put(`<rect x="${LEFT}" y="${y}" width="${RIGHT - LEFT}" height="45" fill="${INK}"/><rect x="${LEFT}" y="${y + 45}" width="${RIGHT - LEFT}" height="3" fill="${GOLD}"/>`)
    ;['الوصف', 'الكمية', 'سعر الوحدة', 'الإجمالي'].forEach((label, index) => put(text(label, columns[index], y + 22, { size: 13, weight: 600, color: '#FFFFFF' })))
    y += 48
  }
  heading()
  for (const item of quote.items) {
    const title = wrapQuoteText(item.description, 285, 14), detail = wrapQuoteText(item.detail, 285, 12)
    const height = 26 + title.length * 22 + detail.length * 19
    if (fit(height)) heading()
    let at = y + 24
    for (const row of title) { put(text(row, columns[0], at, { weight: 600 })); at += 22 }
    for (const row of detail) { put(text(row, columns[0], at, { size: 12, color: MUTED })); at += 19 }
    ;[String(item.quantity), quoteNumberText(item.unitPrice), quoteNumberText(lineTotal(item))].forEach((value, index) => put(text(value, columns[index + 1], y + 24)))
    y += height
    put(`<rect x="${LEFT}" y="${y}" width="${RIGHT - LEFT}" height="1" fill="${LINE}"/>`)
  }

  // Totals
  fit(130)
  // As on متابع's quote the stamp sits under the payment box; when that would push it to another page it moves beside the totals.
  const stampBelow = y + 428 <= BOTTOM
  const drawStamp = (x: number, top: number) => put(`<image href="data:image/png;base64,${stamp}" x="${x}" y="${top}" width="118" height="114" preserveAspectRatio="xMinYMin meet"/>`)
  if (!stampBelow) drawStamp(536, y + 14)
  y += 28
  put(text('المجموع الفرعي', 432, y), text(quoteAmount(quote.total), LEFT + 14, y, { align: 'left' }))
  put(text('ضريبة القيمة المضافة', 432, y + 26, { color: MUTED }), text('غير مطبقة', LEFT + 14, y + 26, { align: 'left', color: MUTED }))
  put(`<rect x="${LEFT}" y="${y + 46}" width="390" height="52" rx="6" fill="${SOFT}"/>`,
    text(paid ? 'الإجمالي المدفوع' : 'الإجمالي المستحق', 432, y + 72, { size: 18, weight: 700 }), text(quoteAmount(quote.total), LEFT + 14, y + 72, { size: 18, weight: 700, align: 'left' }))
  y += 122

  // Online payment and bank transfer, or proof of payment once it is settled
  fit(150)
  if (paid) {
    put(`<rect x="${LEFT}" y="${y}" width="${RIGHT - LEFT}" height="146" rx="8" fill="none" stroke="${LINE}"/>`,
      text('مسددة بالكامل', RIGHT - 24, y + 42, { size: 20, weight: 700 }),
      text(`وسيلة السداد: ${quote.payment_method ?? ''}`, RIGHT - 24, y + 78), text(`تاريخ السداد: ${quoteDay(paid)}`, RIGHT - 24, y + 104))
  } else {
  const qr = QRCode.create(payUrl, { errorCorrectionLevel: 'M' }).modules
  const cell = 100 / qr.size
  let modules = ''
  for (let row = 0; row < qr.size; row++) for (let column = 0; column < qr.size; column++) {
    if (qr.get(row, column)) modules += `M${(609 + column * cell).toFixed(2)} ${(y + 23 + row * cell).toFixed(2)}h${(cell + 0.1).toFixed(2)}v${(cell + 0.1).toFixed(2)}h-${(cell + 0.1).toFixed(2)}z`
  }
  put(`<rect x="${LEFT}" y="${y}" width="${RIGHT - LEFT}" height="146" rx="8" fill="none" stroke="${LINE}"/><rect x="396" y="${y}" width="1" height="146" fill="${LINE}"/><path d="${modules}" fill="${INK}"/>`,
    text('السداد أون لاين', 589, y + 45, { size: 16, weight: 600 }),
    `<rect x="418" y="${y + 66}" width="171" height="43" rx="6" fill="${BLUE}"/>`,
    text(`ادفع ${quoteAmount(quote.total)}`, 503.5, y + 87, { weight: 600, color: '#FFFFFF', align: 'center' }),
    text('أو بالتحويل البنكي', 376, y + 26, { size: 16, weight: 600 }),
    text(BANK_INFO.bankName, 376, y + 51), text(BANK_INFO.accountName, 376, y + 73),
    text(BANK_INFO.iban.replace(/(.{4})(?=.)/g, '$1 '), 376, y + 95, { weight: 600 }),
    ...(invoice ? [] : [text('اعتمد العرض دون دفع من هنا', 376, y + 120, { size: 13, weight: 600, color: BLUE }), `<rect x="184" y="${y + 129}" width="192" height="0.7" fill="${BLUE}"/>`]))
  const page = pages.length - 1
  links.push({ page, x: 418, y: y + 66, w: 171, h: 43, url: payUrl }, { page, x: 609, y: y + 23, w: 100, h: 100, url: payUrl }, ...(invoice ? [] : [{ page, x: 184, y: y + 110, w: 192, h: 20, url: pageUrl }]))
  }
  y += 164

  if (stampBelow) drawStamp(LEFT, y)
  y += 28
  if (quote.notes || (stampBelow && !paid)) {
    fit(60)
    put(text('ملاحظات', RIGHT, y, { weight: 700 }))
    y += 26
    if (!paid) { put(text('امسح الباركود لفتح صفحة الدفع مباشرة.', RIGHT, y, { size: 13, color: MUTED })); y += 26 }
    for (const row of wrapQuoteText(quote.notes, RIGHT - LEFT - 140, 13)) { fit(22); put(text(row, RIGHT, y, { size: 13, color: MUTED })); y += 22 }
  }

  const svgs = pages.map((parts, index) => `<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg"><rect width="${WIDTH}" height="${HEIGHT}" fill="#fff"/>${parts.join('')}
<path d="M0 1022C200 1094 520 1072 ${WIDTH} 1037V${HEIGHT}H0Z" fill="${GOLD}"/><path d="M0 1032C200 1100 520 1080 ${WIDTH} 1047V${HEIGHT}H0Z" fill="${INK}"/>
${text(seller.name, RIGHT, 1100, { size: 12, color: '#fff' })}${text(seller.email, 390, 1100, { size: 12, color: '#fff', align: 'center' })}${text(seller.phone, 225, 1100, { size: 12, color: '#fff', align: 'center' })}${text(`صفحة ${index + 1} من ${pages.length}`, LEFT, 1100, { size: 12, color: '#fff', align: 'left' })}</svg>`)
  return { svgs, links }
}

const toPng = (svg: string) => new Resvg(svg, {
  fitTo: { mode: 'width', value: WIDTH * 2 },
  textRendering: 2,
  font: { fontFiles: ['Regular', 'SemiBold', 'Bold'].map(weight => asset('fonts', `Alexandria-${weight}.ttf`)), loadSystemFonts: false, defaultFontFamily: 'Alexandria' },
}).render().asPng()

export const renderQuotePdf = async (quote: CompanyQuote) => (await renderQuoteDocument(quote)).pdf

/** Same quote, same bytes: a retried email must match its first attempt. The page images are the ones inside the PDF. */
export async function renderQuoteDocument(quote: CompanyQuote) {
  const { svgs, links } = await drawPages(quote)
  const images = svgs.map(toPng)
  const pdf = await PDFDocument.create({ updateMetadata: false })
  for (const png of images) {
    pdf.addPage(A4).drawImage(await pdf.embedPng(png), { x: 0, y: 0, width: A4[0], height: A4[1] })
  }
  const scale = A4[0] / WIDTH, scaleY = A4[1] / HEIGHT
  for (const link of links) {
    pdf.getPage(link.page).node.addAnnot(pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
      Rect: [link.x * scale, A4[1] - (link.y + link.h) * scaleY, (link.x + link.w) * scale, A4[1] - link.y * scaleY],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(link.url) },
    })))
  }
  pdf.catalog.set(PDFName.of('Lang'), PDFString.of('ar'))
  pdf.setTitle(`${quote.kind === 'invoice' ? 'Invoice' : 'Quotation'} ${quote.number}`)
  pdf.setAuthor('Tawasol Alnokhba Advertising Company')
  pdf.setCreationDate(new Date(quote.issued_at))
  pdf.setModificationDate(new Date(quote.issued_at))
  return { pdf: Buffer.from(await pdf.save()), images }
}
