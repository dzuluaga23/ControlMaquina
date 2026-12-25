import type { jsPDF as JsPdfDoc } from 'jspdf'
import { compareWorksAsc, normalizeClientName } from './calc'
import {
  formatCOP,
  formatDateLong,
  formatDateShort,
  formatHours,
  formatOdometer,
  isValidDateISO,
  round2,
  slugify,
} from './format'
import type { InvoiceIssuer, Work } from './types'

export type InvoiceInput = {
  machineName: string
  clientName: string
  clientDoc?: string
  invoiceNumber: string
  date: string
  observations?: string
  issuer: InvoiceIssuer
  works: Work[]
}

export type InvoiceTotals = {
  count: number
  hours: number
  amount: number
}

type RGB = [number, number, number]
type FontStyle = 'normal' | 'bold' | 'italic' | 'bolditalic'
type JsPdfCtor = new (options?: {
  unit?: string
  format?: string
  orientation?: string
}) => JsPdfDoc

type JsPdfModule = {
  jsPDF?: JsPdfCtor
  default?: JsPdfCtor | { jsPDF?: JsPdfCtor }
}

const PAGE_W = 612
const MARGIN = 48
const CONTENT_W = PAGE_W - MARGIN * 2
const CONTENT_BOTTOM = 716
const FOOTER_LINE_Y = 738
const FOOTER_TEXT_Y = 752

const C: Record<string, RGB> = {
  ink: [15, 23, 42],
  slate: [51, 65, 85],
  muted: [100, 116, 139],
  line: [226, 232, 240],
  soft: [248, 250, 252],
  white: [255, 255, 255],
  amber: [180, 83, 9],
  amberBright: [245, 158, 11],
  amberSoft: [255, 251, 235],
  amberLine: [253, 230, 138],
}

async function loadJsPdf(): Promise<JsPdfCtor> {
  const imported = (await import('jspdf')) as unknown as JsPdfModule
  const candidate =
    imported.jsPDF ??
    (typeof imported.default === 'function' ? imported.default : imported.default?.jsPDF)
  if (typeof candidate === 'function') return candidate
  throw new Error('No se pudo cargar el generador de PDF.')
}

/** Número consecutivo sugerido: CC-AAAAMMDD. */
export function defaultInvoiceNumber(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `CC-${year}${month}${day}`
}

export function invoiceFileName(clientName: string, dateISO: string): string {
  const slug = slugify(clientName) || 'cliente'
  const safeDate = isValidDateISO(dateISO) ? dateISO : 'sin-fecha'
  return `Cuenta-de-cobro-${slug}-${safeDate}.pdf`
}

export function invoiceTotals(works: Work[]): InvoiceTotals {
  let hours = 0
  let amount = 0
  for (const work of works) {
    hours += work.hours
    amount += work.amount
  }
  return { count: works.length, hours: round2(hours), amount }
}

/** Selección inicial: trabajos pendientes del cliente; si todos están pagados, todos. */
export function pickInvoiceWorks(works: Work[]): Work[] {
  const pending = works.filter((work) => work.status !== 'paid')
  return pending.length > 0 ? pending : works
}

/** Deja solo caracteres que las fuentes estándar de PDF (WinAnsi) pueden dibujar. */
function pdfText(value: string): string {
  return String(value ?? '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u25CF]/g, '-')
    .replace(/\u2192/g, 'a')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E\u00A1-\u00FF]/g, '')
    .trim()
}

function setFill(doc: JsPdfDoc, rgb: RGB) {
  doc.setFillColor(rgb[0], rgb[1], rgb[2])
}

function setStroke(doc: JsPdfDoc, rgb: RGB) {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2])
}

function setText(doc: JsPdfDoc, rgb: RGB) {
  doc.setTextColor(rgb[0], rgb[1], rgb[2])
}

function wrapText(
  doc: JsPdfDoc,
  text: string,
  style: FontStyle,
  size: number,
  maxWidth: number,
  maxLines = 100,
): string[] {
  const clean = pdfText(text)
  if (!clean) return []
  doc.setFont('helvetica', style)
  doc.setFontSize(size)
  const raw = doc.splitTextToSize(clean, maxWidth) as string[]
  if (raw.length <= maxLines) return raw
  const lines = raw.slice(0, maxLines)
  let last = lines[maxLines - 1]
  while (last.length > 1 && doc.getTextWidth(`${last}...`) > maxWidth) {
    last = last.slice(0, -1)
  }
  lines[maxLines - 1] = `${last.trimEnd()}...`
  return lines
}

function wrapParagraphs(
  doc: JsPdfDoc,
  text: string,
  style: FontStyle,
  size: number,
  maxWidth: number,
): string[] {
  const lines: string[] = []
  for (const paragraph of String(text ?? '').replace(/\r/g, '').split('\n')) {
    const clean = pdfText(paragraph)
    if (!clean) continue
    lines.push(...wrapText(doc, clean, style, size, maxWidth))
  }
  return lines
}

function drawTopBar(doc: JsPdfDoc) {
  setFill(doc, C.amberBright)
  doc.rect(0, 0, PAGE_W, 7, 'F')
}

function drawRule(doc: JsPdfDoc, y: number) {
  setStroke(doc, C.line)
  doc.setLineWidth(0.8)
  doc.line(MARGIN, y, PAGE_W - MARGIN, y)
  setStroke(doc, C.amberBright)
  doc.setLineWidth(2.2)
  doc.line(MARGIN, y, MARGIN + 64, y)
}

type InfoBoxLayout = {
  height: number
  nameLines: string[]
  detailLines: string[]
}

function layoutInfoBox(
  doc: JsPdfDoc,
  title: string,
  name: string,
  details: string[],
  width: number,
): InfoBoxLayout {
  const innerW = width - 28
  const nameLines = wrapText(doc, name, 'bold', 11, innerW, 3)
  const detailLines: string[] = []
  for (const detail of details) {
    detailLines.push(...wrapText(doc, detail, 'normal', 8.6, innerW, 2))
  }
  const safeNameLines = nameLines.length ? nameLines : [title]
  const nameBottom = 32 + Math.max(safeNameLines.length - 1, 0) * 13.5
  const detailStart = nameBottom + (detailLines.length ? 14 : 0)
  const detailBottom = detailStart + Math.max(detailLines.length - 1, 0) * 11.6
  return {
    height: (detailLines.length ? detailBottom : nameBottom) + 11,
    nameLines: safeNameLines,
    detailLines,
  }
}

function drawInfoBox(
  doc: JsPdfDoc,
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  layout: InfoBoxLayout,
) {
  setFill(doc, C.soft)
  setStroke(doc, C.line)
  doc.setLineWidth(0.8)
  doc.roundedRect(x, y, width, height, 7, 7, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.4)
  setText(doc, C.amber)
  doc.text(title, x + 14, y + 16)

  let cursor = y + 32
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  setText(doc, C.ink)
  for (const line of layout.nameLines) {
    doc.text(line, x + 14, cursor)
    cursor += 13.5
  }
  cursor -= 13.5
  if (layout.detailLines.length) {
    cursor += 14
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.6)
    setText(doc, C.slate)
    for (const line of layout.detailLines) {
      doc.text(line, x + 14, cursor)
      cursor += 11.6
    }
  }
}

// Columnas de la tabla de trabajos (coordenadas dentro de la página carta)
const TABLE = {
  headerH: 22,
  dateX: MARGIN + 10,
  descX: MARGIN + 68,
  descW: 196,
  hoursRight: MARGIN + 326,
  rateRight: MARGIN + 414,
  valueRight: MARGIN + 508,
}

function drawTableHeader(doc: JsPdfDoc, y: number): number {
  setFill(doc, C.ink)
  doc.rect(MARGIN, y, CONTENT_W, TABLE.headerH, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.6)
  setText(doc, C.white)
  const baseline = y + 14.5
  doc.text('FECHA', TABLE.dateX, baseline)
  doc.text('DESCRIPCIÓN', TABLE.descX, baseline)
  doc.text('HORAS', TABLE.hoursRight, baseline, { align: 'right' })
  doc.text('TARIFA / H', TABLE.rateRight, baseline, { align: 'right' })
  doc.text('VALOR', TABLE.valueRight, baseline, { align: 'right' })
  return y + TABLE.headerH
}

function continuationHeader(
  doc: JsPdfDoc,
  clientName: string,
  invoiceNumber: string,
  withTableHeader: boolean,
): number {
  doc.addPage('letter', 'portrait')
  drawTopBar(doc)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  setText(doc, C.ink)
  doc.text(pdfText(`CUENTA DE COBRO  |  ${clientName}`), MARGIN, 46)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  setText(doc, C.muted)
  doc.text(pdfText(`No. ${invoiceNumber} (continuación)`), PAGE_W - MARGIN, 46, {
    align: 'right',
  })
  drawRule(doc, 58)
  if (!withTableHeader) return 86
  return drawTableHeader(doc, 74)
}

type RowLayout = {
  height: number
  descLines: string[]
  subline: string
}

function layoutWorkRow(doc: JsPdfDoc, work: Work): RowLayout {
  const description = work.note?.trim() ? work.note : 'Servicio de horas de máquina'
  const descLines = wrapText(doc, description, 'normal', 9.2, TABLE.descW, 4)
  const safeLines = descLines.length ? descLines : ['Servicio de horas de máquina']
  const subline = pdfText(
    `Odómetro: ${formatOdometer(work.odometerStart)} a ${formatOdometer(work.odometerEnd)}`,
  )
  const height = 7 + safeLines.length * 11.4 + 2 + 9.6 + 7
  return { height, descLines: safeLines, subline }
}

function drawWorkRow(
  doc: JsPdfDoc,
  work: Work,
  layout: RowLayout,
  y: number,
  index: number,
) {
  if (index % 2 === 1) {
    setFill(doc, C.soft)
    doc.rect(MARGIN, y, CONTENT_W, layout.height, 'F')
  }

  const baseline = y + 16
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.8)
  setText(doc, C.slate)
  doc.text(pdfText(formatDateShort(work.date)), TABLE.dateX, baseline)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.2)
  setText(doc, C.ink)
  layout.descLines.forEach((line, lineIndex) => {
    doc.text(line, TABLE.descX, baseline + lineIndex * 11.4)
  })

  const subBaseline = baseline + (layout.descLines.length - 1) * 11.4 + 13.2
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7.8)
  setText(doc, C.muted)
  doc.text(layout.subline, TABLE.descX, subBaseline)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  setText(doc, C.ink)
  doc.text(formatHours(work.hours), TABLE.hoursRight, baseline, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.8)
  setText(doc, C.slate)
  doc.text(formatCOP(work.rate), TABLE.rateRight, baseline, { align: 'right' })

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.2)
  setText(doc, C.ink)
  doc.text(formatCOP(work.amount), TABLE.valueRight, baseline, { align: 'right' })

  setStroke(doc, C.line)
  doc.setLineWidth(0.6)
  doc.line(MARGIN, y + layout.height, PAGE_W - MARGIN, y + layout.height)
}

function drawTextBlock(
  doc: JsPdfDoc,
  y: number,
  title: string,
  lines: string[],
  textColor: RGB,
): number {
  const labelBaseline = y + 17
  const firstBaseline = y + 32
  const lineH = 12
  const height = 31 + lines.length * lineH
  setFill(doc, C.soft)
  setStroke(doc, C.line)
  doc.setLineWidth(0.8)
  doc.roundedRect(MARGIN, y, CONTENT_W, height, 7, 7, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.4)
  setText(doc, C.amber)
  doc.text(title, MARGIN + 14, labelBaseline)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  setText(doc, textColor)
  lines.forEach((line, index) => {
    doc.text(line, MARGIN + 14, firstBaseline + index * lineH)
  })
  return y + height
}

export async function buildInvoicePdfBlob(input: InvoiceInput): Promise<Blob> {
  const works = [...input.works].sort(compareWorksAsc)
  if (works.length === 0) {
    throw new Error('Selecciona al menos un trabajo para la cuenta de cobro.')
  }
  const clientName = normalizeClientName(input.clientName)
  if (!clientName) throw new Error('Falta el nombre del cliente.')
  const invoiceNumber = input.invoiceNumber.trim()
  if (!invoiceNumber) throw new Error('Escribe el número de la cuenta de cobro.')
  if (!isValidDateISO(input.date)) throw new Error('Elige una fecha válida para la cuenta de cobro.')

  const machineName = normalizeClientName(input.machineName) || 'Mi máquina'
  const issuerName = normalizeClientName(input.issuer.name) || machineName
  const JsPdf = await loadJsPdf()
  const doc = new JsPdf({ unit: 'pt', format: 'letter', orientation: 'portrait' })

  doc.setProperties({
    title: pdfText(`Cuenta de cobro ${invoiceNumber} - ${clientName}`),
    subject: 'Cuenta de cobro',
    author: pdfText(issuerName),
    creator: 'Mi Máquina',
  })

  // Encabezado principal
  drawTopBar(doc)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(23)
  setText(doc, C.ink)
  doc.text('CUENTA DE COBRO', MARGIN, 58)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  setText(doc, C.ink)
  doc.text(pdfText(`No. ${invoiceNumber}`), PAGE_W - MARGIN, 48, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  setText(doc, C.muted)
  doc.text(pdfText(`Fecha: ${formatDateLong(input.date)}`), PAGE_W - MARGIN, 63, {
    align: 'right',
  })
  drawRule(doc, 78)

  // Datos del emisor y del cliente
  const issuerDetails: string[] = []
  if (input.issuer.idNumber.trim()) issuerDetails.push(`CC / NIT: ${input.issuer.idNumber.trim()}`)
  if (input.issuer.phone.trim()) issuerDetails.push(`Tel.: ${input.issuer.phone.trim()}`)
  const clientDetails: string[] = []
  if (input.clientDoc?.trim()) clientDetails.push(`CC / NIT: ${input.clientDoc.trim()}`)

  const boxGap = 16
  const boxW = (CONTENT_W - boxGap) / 2
  const issuerLayout = layoutInfoBox(doc, 'DE', issuerName, issuerDetails, boxW)
  const clientLayout = layoutInfoBox(doc, 'CLIENTE', clientName, clientDetails, boxW)
  const boxH = Math.max(issuerLayout.height, clientLayout.height)
  const boxY = 94
  drawInfoBox(doc, MARGIN, boxY, boxW, boxH, 'DE', issuerLayout)
  drawInfoBox(doc, MARGIN + boxW + boxGap, boxY, boxW, boxH, 'CLIENTE', clientLayout)

  let y = boxY + boxH + 24

  // Tabla de trabajos
  const totals = invoiceTotals(works)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.6)
  setText(doc, C.amber)
  doc.text('DETALLE DE TRABAJOS', MARGIN, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.6)
  setText(doc, C.muted)
  doc.text(
    pdfText(
      `${totals.count} trabajo${totals.count === 1 ? '' : 's'} · ${formatHours(totals.hours)}`,
    ),
    PAGE_W - MARGIN,
    y,
    { align: 'right' },
  )
  y += 8
  y = drawTableHeader(doc, y)

  works.forEach((work, index) => {
    const layout = layoutWorkRow(doc, work)
    if (y + layout.height > CONTENT_BOTTOM) {
      y = continuationHeader(doc, clientName, invoiceNumber, true)
    }
    drawWorkRow(doc, work, layout, y, index)
    y += layout.height
  })

  // Totales
  const totalsW = 244
  const totalsH = 62
  const totalsX = PAGE_W - MARGIN - totalsW
  y += 16
  if (y + totalsH > CONTENT_BOTTOM) {
    y = continuationHeader(doc, clientName, invoiceNumber, false)
    y += 12
  }
  setFill(doc, C.amberSoft)
  setStroke(doc, C.amberLine)
  doc.setLineWidth(0.9)
  doc.roundedRect(totalsX, y, totalsW, totalsH, 7, 7, 'FD')

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.8)
  setText(doc, C.slate)
  const hoursLabel = `Total horas (${totals.count} trabajo${totals.count === 1 ? '' : 's'})`
  doc.text(pdfText(hoursLabel), totalsX + 14, y + 20)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.2)
  setText(doc, C.ink)
  doc.text(formatHours(totals.hours), totalsX + totalsW - 14, y + 20, { align: 'right' })

  setStroke(doc, C.amberLine)
  doc.setLineWidth(0.7)
  doc.line(totalsX + 14, y + 29, totalsX + totalsW - 14, y + 29)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.2)
  setText(doc, C.amber)
  doc.text('TOTAL A PAGAR', totalsX + 14, y + 47)
  doc.setFontSize(14.5)
  setText(doc, C.ink)
  doc.text(formatCOP(totals.amount), totalsX + totalsW - 14, y + 48, { align: 'right' })
  y += totalsH + 18

  // Datos de pago
  const paymentInfo = input.issuer.paymentInfo.trim()
  if (paymentInfo) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    const paymentLines = wrapParagraphs(doc, paymentInfo, 'normal', 9, CONTENT_W - 28)
    if (paymentLines.length) {
      const height = 31 + paymentLines.length * 12
      if (y + height > CONTENT_BOTTOM) {
        y = continuationHeader(doc, clientName, invoiceNumber, false) + 4
      }
      y = drawTextBlock(doc, y, 'DATOS DE PAGO', paymentLines, C.slate) + 14
    }
  }

  // Observaciones
  const observations = input.observations?.trim()
  if (observations) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    const obsLines = wrapParagraphs(doc, observations, 'normal', 9, CONTENT_W - 28)
    if (obsLines.length) {
      const height = 31 + obsLines.length * 12
      if (y + height > CONTENT_BOTTOM) {
        y = continuationHeader(doc, clientName, invoiceNumber, false) + 4
      }
      y = drawTextBlock(doc, y, 'OBSERVACIONES', obsLines, C.slate) + 14
    }
  }

  // Firmas
  let sigTop = y + 24
  if (sigTop + 32 > CONTENT_BOTTOM) {
    sigTop = continuationHeader(doc, clientName, invoiceNumber, false) + 18
  }
  const sigW = 220
  const sigLeftX = MARGIN
  const sigRightX = PAGE_W - MARGIN - sigW
  setStroke(doc, C.slate)
  doc.setLineWidth(0.8)
  doc.line(sigLeftX, sigTop, sigLeftX + sigW, sigTop)
  doc.line(sigRightX, sigTop, sigRightX + sigW, sigTop)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  setText(doc, C.muted)
  doc.text('Firma de quien presta el servicio', sigLeftX, sigTop + 12)
  doc.text('Recibido / aprobado por', sigRightX, sigTop + 12)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  setText(doc, C.ink)
  doc.text(pdfText(issuerName), sigLeftX, sigTop + 25)
  doc.text(pdfText(clientName), sigRightX, sigTop + 25)

  // Pie de página en todas las páginas
  const pageCount = doc.getNumberOfPages()
  const footerLeft = pdfText(`${machineName} | Cuenta de cobro No. ${invoiceNumber}`)
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    setStroke(doc, C.line)
    doc.setLineWidth(0.6)
    doc.line(MARGIN, FOOTER_LINE_Y, PAGE_W - MARGIN, FOOTER_LINE_Y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    setText(doc, C.muted)
    doc.text(footerLeft, MARGIN, FOOTER_TEXT_Y)
    doc.text(`Página ${page} de ${pageCount}`, PAGE_W - MARGIN, FOOTER_TEXT_Y, {
      align: 'right',
    })
  }

  const raw = doc.output('blob') as Blob
  return raw.type === 'application/pdf' ? raw : new Blob([raw], { type: 'application/pdf' })
}
