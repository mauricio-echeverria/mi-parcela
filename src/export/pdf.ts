import type { Growth } from '../logic/orchard'
import { jsPDF } from 'jspdf'
import type { DistributionId, ProjectState, ScenarioId, ViewMode } from '../types'
import type { CameraPreset, FloorView } from '../components/three/Scene'
import type { QuinchoMode } from '../logic/quincho'
import type { RainLevelId } from '../logic/drainage'
import type { Quality, Season } from '../logic/vegetation'
import { EXPORT_SECTIONS, PLANNED_ELEMENTS, DISTRIBUTION_LABEL, STATUS_LABEL, type CaptureSpec, type ExportSection, type SectionStatus, type SectionFacts } from './sections'
import { downscale } from './capture'
import { CaptureAbort } from './channel'
import { visualOf, type ExportDriver } from './driver'
import { runWithRestore } from './orchestrate'
import type { VisualState } from './protocol'
import type { CaptureRecord, CaptureSession, Img } from './session'

/**
 * Generador del dossier PDF (A4 horizontal). Las capturas pasan por la sesión de captura (session.ts): cada una
 * es una solicitud con id único que la escena confirma antes de leer el lienzo; los fallos se reintentan una vez
 * y, si persisten, quedan marcados en el PDF. El estado del usuario se restaura siempre (try/finally).
 */

export type ExportScope = 'A' | 'B' | 'both'

/** Estado de la aplicación que la exportación necesita controlar. */
export interface ExportState {
  scenarioId: ScenarioId
  view: ViewMode
  preset: CameraPreset
  night: boolean
  selected: string | null
  showMeasures: boolean
  showInfo: boolean
  quinchoMode: QuinchoMode
  rainLevel: RainLevelId
  rainDepth: number
  rainImproved: boolean
  rainLayer: boolean
  rainFlow: boolean
  rainStage: number
  rainPanelOpen: boolean
  /** Planta visible del segundo piso y ocultar cubierta (opciones de visualización). */
  floorView: FloorView
  hideRoof: boolean
  /** Estación y calidad gráfica (se mantienen las del usuario y quedan registradas). */
  season: Season
  quality: Quality
  /** Quitasoles de la terraza de descanso (la lluvia intensa los cierra). */
  umbrellaOpen: boolean[]
  /** Distribución activa (solo lectura: la exportación no la cambia). */
  distribution: DistributionId
  /** Huerto: etapa de crecimiento representada y visibilidad del riego (sesión del usuario). */
  orchardGrowth: Growth
  showIrrigation: boolean
}

export interface ExportOptions {
  /** Dibujar las cotas sobre las imágenes 3D y en el plano. */
  measures: boolean
  /** Descargar también el registro técnico de capturas (JSON). */
  log: boolean
}

export interface ExportProgress {
  value: number
  message: string
}

export interface ExportTotals {
  captures: number
  correct: number
  reused: number
  failed: number
  retries: number
  staleConfirmations: number
  durationMs: number
  bytes: number
  images: number
}

export interface ExportLog {
  generatedAt: string
  scope: ExportScope
  options: ExportOptions
  fileName: string
  pages: number
  totals: ExportTotals
  restoreWarnings: string[]
  records: CaptureRecord[]
}

export interface ExportResult {
  fileName: string
  pages: number
  errors: string[]
  warnings: string[]
  totals: ExportTotals
  log: ExportLog
}

/** Resolución de las miniaturas impresas (la imagen principal conserva la resolución completa). */
const THUMB_DPI = 200

const W = 297
const M = 12
const CONTENT_TOP = 30
const FOOTER_Y = 201
const RIGHT_X = 200
const RIGHT_W = W - M - RIGHT_X
const LEFT_W = 176
const INK: [number, number, number] = [30, 41, 59]
const MUTED: [number, number, number] = [100, 116, 139]
const ACCENT: [number, number, number] = [15, 23, 42]
const STATUS_COLOR: Record<SectionStatus, [number, number, number]> = {
  confirmada: [22, 101, 52],
  provisional: [146, 64, 14],
  pendiente: [127, 29, 29],
}

const dateLabel = () => new Date().toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' })

/** Fuera del modelo: el contenido se identifica como anteproyecto conceptual en todas las páginas. */
const DISCLAIMER = 'Anteproyecto conceptual. No es un plano constructivo certificado.'

interface Entry {
  title: string
  page: number
  scenario: ScenarioId
  group: 'cover' | 'section' | 'separator'
}

/** Miniaturas ya reducidas, por imagen y ancho en píxeles (una misma miniatura se incrusta una sola vez). */
type ThumbCache = Map<string, { url: string; width: number; height: number }>

/**
 * Ajusta una imagen dentro de un recuadro conservando la proporción. Devuelve el tamaño usado.
 * Con `thumb`, la imagen se reduce a la resolución que necesita su tamaño impreso (THUMB_DPI). El alias hace que
 * jsPDF incruste una sola vez la misma imagen aunque aparezca en varias páginas.
 */
async function placeImage(doc: jsPDF, img: Img, x: number, y: number, maxW: number, maxH: number, thumb?: ThumbCache): Promise<{ w: number; h: number }> {
  const ar = img.width / img.height
  let w = maxW
  let h = w / ar
  if (h > maxH) {
    h = maxH
    w = h * ar
  }
  if (thumb) {
    const px = Math.ceil((w / 25.4) * THUMB_DPI)
    const alias = `${img.key}@${px}`
    let small = thumb.get(alias)
    if (!small) {
      small = await downscale(img.url, img.width, img.height, px)
      thumb.set(alias, small)
    }
    doc.addImage(small.url, 'JPEG', x, y, w, h, alias, 'FAST')
  } else {
    doc.addImage(img.url, 'JPEG', x, y, w, h, img.key, 'FAST')
  }
  return { w, h }
}

function placeholder(doc: jsPDF, x: number, y: number, w: number, h: number, message: string) {
  doc.setFillColor(241, 245, 249)
  doc.rect(x, y, w, h, 'F')
  doc.setTextColor(...MUTED)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9)
  const lines = doc.splitTextToSize(message, w - 10)
  doc.text(lines, x + w / 2, y + h / 2 - (lines.length - 1) * 1.6, { align: 'center', baseline: 'middle' })
}

function textBlock(doc: jsPDF, text: string, x: number, y: number, width: number, size: number, style: 'normal' | 'bold' | 'italic', color: [number, number, number]): number {
  doc.setFont('helvetica', style)
  doc.setFontSize(size)
  doc.setTextColor(...color)
  const lines = doc.splitTextToSize(text, width)
  doc.text(lines, x, y)
  return lines.length * size * 0.3528 * 1.28
}

function drawHeader(doc: jsPDF, title: string, kicker: string, status?: SectionStatus) {
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...MUTED)
  doc.text(kicker.toUpperCase(), M, 14)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...ACCENT)
  doc.text(title, M, 24)
  if (status) {
    const label = STATUS_LABEL[status]
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    const tw = doc.getTextWidth(label) + 8
    const c = STATUS_COLOR[status]
    doc.setFillColor(c[0], c[1], c[2])
    doc.setDrawColor(c[0], c[1], c[2])
    doc.roundedRect(W - M - tw, 11, tw, 6.5, 1.5, 1.5, 'F')
    doc.setTextColor(255, 255, 255)
    doc.text(label, W - M - tw / 2, 15.3, { align: 'center' })
  }
  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.2)
  doc.line(M, 27, W - M, 27)
}

/** Columna de datos: descripción, estado y bloques de filas. Pasa a una página de continuación si hace falta. */
function writeFacts(doc: jsPDF, facts: SectionFacts, title: string, kicker: string, onNewPage: () => void, startY: number) {
  let y = startY
  const need = (h: number) => {
    if (y + h > FOOTER_Y - 6) {
      onNewPage()
      drawHeader(doc, title, `${kicker} · continuación`)
      y = CONTENT_TOP
    }
  }
  if (facts.description) {
    const h = textBlock(doc, facts.description, RIGHT_X, y, RIGHT_W, 9, 'normal', INK)
    y += h + 2
  }
  need(10)
  const statusNote = `${STATUS_LABEL[facts.status]}: ${facts.statusNote}`
  const sh = textBlock(doc, statusNote, RIGHT_X, y, RIGHT_W, 7.5, 'italic', STATUS_COLOR[facts.status])
  y += sh + 3
  for (const block of facts.blocks) {
    if (!block.rows.length) continue
    need(12)
    doc.setDrawColor(226, 232, 240)
    doc.line(RIGHT_X, y, RIGHT_X + RIGHT_W, y)
    y += 4
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...ACCENT)
    const titleLines = doc.splitTextToSize(block.title.toUpperCase(), RIGHT_W)
    doc.text(titleLines, RIGHT_X, y)
    y += 4 * titleLines.length
    for (const row of block.rows) {
      const labelW = RIGHT_W * 0.5
      const valueW = RIGHT_W * 0.5
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.8)
      const labelLines = doc.splitTextToSize(row.label, labelW - 2)
      const valueLines = doc.splitTextToSize(row.value, valueW)
      const lines = Math.max(labelLines.length, valueLines.length)
      const h = lines * 7.8 * 0.3528 * 1.25 + 1.2
      const before = y
      need(h)
      // Un salto de página deja la fuente del encabezado (18 pt): se restaura la del cuerpo.
      if (y !== before) {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7.8)
      }
      doc.setTextColor(...MUTED)
      doc.text(labelLines, RIGHT_X, y)
      doc.setTextColor(...INK)
      doc.text(valueLines, RIGHT_X + labelW, y)
      y += h
    }
    y += 2
  }
  const extras: [string, string[]][] = [
    ['Materiales', facts.materials],
    ['Equipamiento', facts.equipment],
  ]
  for (const [name, items] of extras) {
    if (!items.length) continue
    need(10)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...ACCENT)
    doc.text(name.toUpperCase(), RIGHT_X, y)
    y += 4
    y += textBlock(doc, items.join(' · '), RIGHT_X, y, RIGHT_W, 7.8, 'normal', INK) + 2
  }
  for (const note of facts.notes) {
    need(8)
    y += textBlock(doc, note, RIGHT_X, y, RIGHT_W, 7.2, 'italic', MUTED) + 1
  }
  return y
}

/** Genera el dossier, lo guarda como archivo y restaura el estado de la aplicación (siempre, en `finally`). */
export async function runPdfExport(params: {
  state: ProjectState
  scope: ExportScope
  driver: ExportDriver
  options: ExportOptions
  onProgress: (p: ExportProgress) => void
  signal?: AbortSignal
}): Promise<ExportResult> {
  // Finalización, cancelación, error de captura, plazo vencido o error del PDF: el estado del usuario vuelve
  // siempre (try/finally en runWithRestore).
  return runWithRestore(
    params.driver,
    params.signal,
    (original, session) => buildDossier({ ...params, original, session }),
    (result, restoreWarnings) => {
      if (!result) return
      result.warnings.push(...restoreWarnings)
      result.log.restoreWarnings = restoreWarnings
    },
  )
}

async function buildDossier(params: {
  state: ProjectState
  scope: ExportScope
  options: ExportOptions
  onProgress: (p: ExportProgress) => void
  signal?: AbortSignal
  original: ExportState
  session: CaptureSession
}): Promise<ExportResult> {
  const { state, scope, options, onProgress, original, session } = params
  const t0 = performance.now()
  const scenarios: ScenarioId[] = scope === 'both' ? ['A', 'B'] : [scope]
  const errors: string[] = []
  const entries: Entry[] = []
  /** Terreno de cada página (índice = número de página - 1); null en portada e índice. */
  const pageScenario: (ScenarioId | null)[] = []
  const thumbs: ThumbCache = new Map()
  const checkCancel = () => {
    if (params.signal?.aborted) throw new CaptureAbort()
  }

  // Secciones aplicables por terreno, y número total de capturas para la barra de progreso.
  const plan: { scenario: ScenarioId; section: ExportSection }[] = []
  for (const sc of scenarios) {
    for (const section of EXPORT_SECTIONS) {
      if (section.appliesTo({ state, scenarioId: sc })) plan.push({ scenario: sc, section })
    }
  }
  const totalCaptures = 1 + plan.reduce((n, p) => n + p.section.captures({ state, scenarioId: p.scenario }).length, 0)
  let done = 0
  const step = (message: string) => onProgress({ value: Math.min(0.97, done / totalCaptures), message })

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  let currentScenario: ScenarioId = scenarios[0]
  const newPage = () => {
    doc.addPage('a4', 'landscape')
    pageScenario.push(currentScenario)
  }
  pageScenario.push(null) // portada

  /** Estado visual que pide una captura: lo indicado por la sección; el resto, como lo tenía el usuario. */
  const expectedFor = (spec: CaptureSpec, scenarioId: ScenarioId): VisualState => {
    const rainLevel = spec.rain?.level ?? 'none'
    return {
      ...visualOf(original),
      scenarioId,
      view: spec.view,
      preset: spec.view === '3d' ? (spec.preset ?? 'complex') : null,
      night: spec.night ?? false,
      floorView: spec.floor ?? 'all',
      hideRoof: spec.hideRoof ?? false,
      quinchoMode: spec.quinchoMode ?? 'reunion',
      rainLevel,
      rainDepth: 60,
      rainImproved: spec.rain?.improved ?? false,
      rainLayer: spec.rain?.layer ?? false,
      rainFlow: true,
      rainStage: 5,
      showMeasures: options.measures,
      // Los puntos «i» son de la interfaz: nunca van en las imágenes del PDF.
      showInfo: false,
      // Con lluvia intensa los quitasoles se cierran solos (temporal simulado).
      umbrellaOpen: rainLevel === 'intense' ? original.umbrellaOpen.map(() => false) : [...original.umbrellaOpen],
      // Estación y etapa del huerto: las de la sección, o las del usuario. El riego solo aparece donde la sección lo pide.
      season: spec.season ?? original.season,
      orchardGrowth: spec.orchardGrowth ?? original.orchardGrowth,
      irrigation: spec.irrigation ?? false,
    }
  }

  const captureOne = async (spec: CaptureSpec, scenarioId: ScenarioId, section: string): Promise<Img | string> => {
    checkCancel()
    const { img, record } = await session.capture(section, spec.label, expectedFor(spec, scenarioId))
    if (img) return img
    const msg = record.problems.join('; ')
    errors.push(`${section} · ${spec.label}: ${msg}`)
    return `Captura no disponible: ${msg}`
  }

  // Portada: vista aérea del primer terreno
  step('Generando portada')
  const cover = await captureOne({ label: 'Portada', view: '3d', preset: 'aerial' }, scenarios[0], 'Portada')
  done++
  doc.setTextColor(...ACCENT)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(30)
  doc.text('Mi Parcela', M, 48)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(14)
  doc.setTextColor(...INK)
  doc.text('Dossier de anteproyecto conceptual', M, 60)
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text(scenarios.map((s) => `${state.scenarios[s].name} (${s})`).join('  ·  '), M, 72)
  doc.text(`Distribución ${DISTRIBUTION_LABEL[state.distribution]}`, M, 79)
  doc.text(`Generado el ${dateLabel()}`, M, 86)
  textBlock(doc, `${DISCLAIMER} Las dimensiones y la información corresponden al estado actual del proyecto y pueden cambiar.`, M, 104, 100, 9, 'italic', STATUS_COLOR.pendiente)
  if (typeof cover === 'string') placeholder(doc, 120, 36, 165, 110, cover)
  else await placeImage(doc, cover, 120, 36, 165, 120)

  let index = 0
  for (const sc of scenarios) {
    const sceneInfo = state.scenarios[sc]
    // Separador del terreno
    currentScenario = sc
    newPage()
    entries.push({ title: `${sceneInfo.name} (${sc})`, page: doc.getNumberOfPages(), scenario: sc, group: 'separator' })
    drawHeader(doc, sceneInfo.name, `Terreno ${sc}`)
    textBlock(doc, `Dimensiones del terreno: ${sceneInfo.width} × ${sceneInfo.depth} m. Distribución ${DISTRIBUTION_LABEL[state.distribution]}. Las secciones siguientes corresponden a este terreno y a su distribución propia.`, M, 42, 170, 11, 'normal', INK)
    textBlock(doc, `Sin elemento en el proyecto actual: ${PLANNED_ELEMENTS.map((p) => `${p.title} (${p.reason})`).join(' ')}`, M, 72, 170, 8.5, 'italic', MUTED)

    for (const item of plan.filter((p) => p.scenario === sc)) {
      index++
      const { section } = item
      const captures = section.captures({ state, scenarioId: sc })
      currentScenario = sc
      newPage()
      entries.push({ title: section.title, page: doc.getNumberOfPages(), scenario: sc, group: 'section' })
      let facts: SectionFacts
      try {
        facts = section.facts({ state, scenarioId: sc })
      } catch (e) {
        facts = { description: '', status: 'pendiente', statusNote: 'Información no disponible.', blocks: [], materials: [], equipment: [], notes: [] }
        errors.push(`${section.title} (${sc}): ${e instanceof Error ? e.message : String(e)}`)
      }
      const kicker = `${sceneInfo.name} (${sc}) · ${index}`
      drawHeader(doc, section.title, kicker, facts.status)

      // Capturas: la principal grande y las demás en fila
      const images: (Img | string)[] = []
      for (const spec of captures) {
        step(`${sceneInfo.name} · ${section.title}: ${spec.label}`)
        images.push(await captureOne(spec, sc, `${section.title} (${sc})`))
        done++
      }
      if (images.length) {
        const main = images[0]
        let imgBottom = CONTENT_TOP + 90
        if (typeof main === 'string') placeholder(doc, M, CONTENT_TOP, LEFT_W, 90, main)
        else imgBottom = CONTENT_TOP + (await placeImage(doc, main, M, CONTENT_TOP, LEFT_W, 104)).h
        const rest = images.slice(1)
        if (rest.length) {
          const gap = 4
          const y0 = imgBottom + 5
          const maxH = Math.max(20, FOOTER_Y - 12 - y0)
          const cellW = (LEFT_W - gap * (rest.length - 1)) / rest.length
          for (let i = 0; i < rest.length; i++) {
            const im = rest[i]
            const x = M + i * (cellW + gap)
            if (typeof im === 'string') placeholder(doc, x, y0, cellW, Math.min(maxH, 40), im)
            else await placeImage(doc, im, x, y0, cellW, maxH, thumbs)
          }
        }
        doc.setFont('helvetica', 'italic')
        doc.setFontSize(7)
        doc.setTextColor(...MUTED)
        doc.text(captures.map((c) => c.label).join('  ·  '), M, FOOTER_Y - 4)
      }
      writeFacts(doc, facts, section.title, kicker, newPage, CONTENT_TOP)
    }
  }
  checkCancel()

  // Índice: se insertan páginas tras la portada; el contenido se desplaza y las páginas se corrigen.
  step('Armando índice y pie de página')
  const indexEntries = entries.filter((e) => e.group === 'section' || scenarios.length > 1)
  const lineH = (e: Entry) => (e.group === 'separator' ? 7 : 5.5)
  const LIMIT_Y = FOOTER_Y - 10
  // Se simula el mismo avance vertical que el dibujo para saber cuántas páginas de índice hacen falta.
  let indexPages = 1
  {
    let yy = CONTENT_TOP
    for (const e of indexEntries) {
      if (yy + lineH(e) > LIMIT_Y) {
        indexPages++
        yy = CONTENT_TOP
      }
      yy += lineH(e)
    }
  }
  for (let i = 0; i < indexPages; i++) {
    doc.insertPage(2 + i)
    pageScenario.splice(1 + i, 0, null)
  }
  for (const e of entries) e.page += indexPages
  let page = 2
  let y = CONTENT_TOP
  const startIndexPage = () => {
    doc.setPage(page)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(...ACCENT)
    doc.text('Índice', M, 24)
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.2)
    doc.line(M, 27, W - M, 27)
    y = CONTENT_TOP
  }
  startIndexPage()
  for (const e of indexEntries) {
    if (y + lineH(e) > LIMIT_Y) {
      page++
      startIndexPage()
    }
    const isSep = e.group === 'separator'
    const label = e.title
    doc.setFont('helvetica', isSep ? 'bold' : 'normal')
    doc.setFontSize(isSep ? 9.5 : 8.5)
    doc.setTextColor(...(isSep ? ACCENT : INK))
    const x0 = M + (isSep ? 0 : 4)
    doc.text(label, x0, y)
    const numText = String(e.page)
    const endX = W - M
    doc.text(numText, endX, y, { align: 'right' })
    doc.setTextColor(...MUTED)
    doc.setFont('helvetica', 'normal')
    let x = x0 + doc.getTextWidth(label) + 2
    const limit = endX - doc.getTextWidth(numText) - 2
    const dot = doc.getTextWidth('.')
    while (x < limit) {
      doc.text('.', x, y)
      x += dot * 2
    }
    y += lineH(e)
  }

  // Pie de página en todas las páginas
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    const sc = pageScenario[p - 1]
    const who = sc ? `${state.scenarios[sc].name} (${sc})` : scenarios.length > 1 ? 'Ambos terrenos' : state.scenarios[scenarios[0]].name
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.2)
    doc.line(M, FOOTER_Y, W - M, FOOTER_Y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)
    doc.text(`${DISCLAIMER}  ${who}  ·  Distribución ${state.distribution}  ·  ${dateLabel()}`, M, FOOTER_Y + 4.5)
    doc.text(`${p} / ${total}`, W - M, FOOTER_Y + 4.5, { align: 'right' })
  }

  onProgress({ value: 1, message: 'Guardando archivo' })
  const scopeLabel = scope === 'both' ? 'ambos-terrenos' : scope === 'A' ? 'media-hectarea' : 'una-hectarea'
  const baseName = `mi-parcela-${scopeLabel}-${new Date().toISOString().slice(0, 10)}`
  const fileName = `${baseName}.pdf`
  const blob = doc.output('blob')
  download(blob, fileName)

  const records = session.records
  const totals: ExportTotals = {
    captures: records.length,
    correct: records.filter((r) => r.result === 'correcta').length,
    reused: records.filter((r) => r.result === 'reutilizada').length,
    failed: records.filter((r) => r.result === 'error').length,
    retries: records.reduce((n, r) => n + Math.max(0, r.attempts.length - 1), 0),
    staleConfirmations: session.staleConfirmations,
    durationMs: Math.round(performance.now() - t0),
    bytes: blob.size,
    images: new Set(records.filter((r) => r.result !== 'error').map((r) => r.reusedFrom ?? r.requestId)).size,
  }
  const log: ExportLog = { generatedAt: new Date().toISOString(), scope, options, fileName, pages: total, totals, restoreWarnings: [], records }
  if (options.log) download(new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' }), `${baseName}-registro-capturas.json`)
  const warnings = records.flatMap((r) => r.warnings.filter((w) => w.startsWith('correcta tras')).map((w) => `${r.section} · ${r.label}: ${w}`))
  return { fileName, pages: total, errors, warnings, totals, log }
}

/** Descarga un archivo generado en el navegador. */
function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
