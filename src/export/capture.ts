/**
 * Puente de captura entre la exportación PDF y la escena 3D / plano 2D (ver AGENTS.md, «Arquitectura de
 * captura del PDF»). La exportación abre una solicitud en `channel`; la escena la confirma desde dentro del
 * Canvas cuando el estado solicitado está aplicado y dibujado; recién entonces se llama a `grab`.
 */
import { RequestChannel } from './channel.ts'
import { HASH_H, HASH_W, colorSignature, statsFromGray, type ImageStats } from './validate.ts'
import type { SceneReport, VisualState } from './protocol'

export interface LabelPx {
  text: string
  x: number
  y: number
}

export interface SceneGrab {
  url: string
  width: number
  height: number
  /** Cotas en píxeles de la imagen (las etiquetas de cota son HTML en la escena y se dibujan aparte). */
  labels: LabelPx[]
  /** Cotas descartadas: fuera de cuadro, detrás de la cámara o demasiado lejanas para la vista. */
  dropped: number
  /** Informe de la escena en el instante de la captura. */
  report: SceneReport
}

/** Cámara de la escena 3D: posición, objetivo y 'arriba' (para restaurar la vista del usuario). */
export type CameraState = { pos: number[]; target: number[]; up: number[] }

/** Funciones registradas por la escena (dentro del Canvas) mientras está montada. */
export const captureBridge: {
  channel: RequestChannel<VisualState, SceneReport>
  grab: ((scale: number, requestId: string) => SceneGrab | null) | null
  camera: { get: () => CameraState; set: (s: CameraState) => void } | null
} = { channel: new RequestChannel<VisualState, SceneReport>(), grab: null, camera: null }

/** Instancias montadas de la aplicación: si cambia durante una exportación, la exportación se aborta. */
export const appLifecycle = { epoch: 0 }

/** Dibuja las cotas sobre la imagen con el mismo estilo que la etiqueta HTML de la escena. */
export function drawLabels(ctx: CanvasRenderingContext2D, labels: LabelPx[], scale: number) {
  ctx.font = `600 ${Math.round(11 * scale)}px Helvetica, Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const l of labels) {
    const w = ctx.measureText(l.text).width + 10 * scale
    const h = 18 * scale
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    ctx.beginPath()
    ctx.roundRect(l.x - w / 2, l.y - h / 2, w, h, 4 * scale)
    ctx.fill()
    ctx.fillStyle = '#1e293b'
    ctx.fillText(l.text, l.x, l.y)
  }
}

/** Rasteriza un SVG (plano 2D) a JPEG con la escala indicada. */
export function rasterizeSvg(svg: SVGSVGElement, scale: number): Promise<{ url: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const rect = svg.getBoundingClientRect()
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(rect.width))
    clone.setAttribute('height', String(rect.height))
    const xml = new XMLSerializer().serializeToString(clone)
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(rect.width * scale)
      canvas.height = Math.round(rect.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('No se pudo crear el lienzo del plano.'))
        return
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve({ url: canvas.toDataURL('image/jpeg', 0.92), width: canvas.width, height: canvas.height })
    }
    img.onerror = () => reject(new Error('El plano 2D no pudo rasterizarse.'))
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
  })
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}

/** Huella SHA-256 del archivo de imagen (o FNV-1a si el navegador no ofrece `crypto.subtle`). */
async function digest(url: string): Promise<string> {
  const bytes = new TextEncoder().encode(url)
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', bytes)
    return 'sha256:' + [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  let h = 0x811c9dc5
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return 'fnv1a:' + h.toString(16).padStart(8, '0')
}

/** Estadísticas de la imagen (reducida a 32 × 18 en grises) y su huella. */
export async function analyzeImage(url: string): Promise<{ stats: ImageStats; sha256: string }> {
  const img = await loadImage(url)
  const canvas = document.createElement('canvas')
  canvas.width = HASH_W
  canvas.height = HASH_H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No se pudo analizar la imagen.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, HASH_W, HASH_H)
  const px = ctx.getImageData(0, 0, HASH_W, HASH_H).data
  const gray = new Float64Array(HASH_W * HASH_H)
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]
  return { stats: { ...statsFromGray(gray), color: colorSignature(px, HASH_W, HASH_H) }, sha256: await digest(url) }
}

/** Dibuja las cotas sobre la captura 3D y devuelve la imagen final. */
export async function composeLabels(grab: SceneGrab, scale: number): Promise<string> {
  if (!grab.labels.length) return grab.url
  const img = await loadImage(grab.url)
  const canvas = document.createElement('canvas')
  canvas.width = grab.width
  canvas.height = grab.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return grab.url
  ctx.drawImage(img, 0, 0)
  drawLabels(ctx, grab.labels, scale)
  return canvas.toDataURL('image/jpeg', 0.9)
}

/**
 * Reduce una imagen a `maxWidth` píxeles de ancho (miniaturas del PDF: la resolución se ajusta al tamaño
 * impreso). Si ya es más pequeña, la devuelve sin cambios.
 */
export async function downscale(url: string, width: number, height: number, maxWidth: number): Promise<{ url: string; width: number; height: number }> {
  if (width <= maxWidth) return { url, width, height }
  const img = await loadImage(url)
  const w = Math.round(maxWidth)
  const h = Math.round((height * w) / width)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return { url, width, height }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  return { url: canvas.toDataURL('image/jpeg', 0.88), width: w, height: h }
}

/**
 * Informe del plano 2D a partir de los atributos `data-*` de su SVG (los escribe Plan2D en el mismo render que
 * el dibujo). El plano solo representa terreno, distribución y cotas; el resto del estado no aplica en 2D.
 */
export function inspectPlanSvg(svg: SVGSVGElement, expected: VisualState): SceneReport {
  const d = svg.dataset
  return {
    requestId: d.captureRequest ?? '',
    kind: '2d',
    state: { ...expected, view: '2d', scenarioId: d.scenario ?? '', distribution: d.distribution ?? '', showMeasures: d.showMeasures === '1' },
    busy: [],
    measureLabels: svg.querySelectorAll('[data-capture="cota"]').length,
    measuresExpected: Number(d.measuresExpected ?? 0),
    infoPoints: 0,
    framesSettled: 1,
  }
}

/** SVG del plano 2D que tiene aplicada la solicitud `requestId` (o null). */
export function planSvgFor(root: ParentNode | null, requestId: string): SVGSVGElement | null {
  return (root?.querySelector(`svg[data-capture-request="${CSS.escape(requestId)}"]`) as SVGSVGElement | null) ?? null
}
