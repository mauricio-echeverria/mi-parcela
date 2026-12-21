/**
 * Puente de captura: permite a la exportación pedir un fotograma de alta resolución de la escena 3D
 * y del plano 2D sin depender de la interfaz (botones, fichas y puntos «i» quedan fuera del canvas).
 */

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
}

/** Cámara de la escena 3D: posición, objetivo y 'arriba' (para restaurar la vista del usuario). */
export interface CameraState {
  pos: number[]
  target: number[]
  up: number[]
}

/** Funciones registradas por la escena (dentro del Canvas) mientras está montada. */
export const captureBridge: {
  grab: ((scale: number) => SceneGrab | null) | null
  camera: { get: () => CameraState; set: (s: CameraState) => void } | null
} = { grab: null, camera: null }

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
