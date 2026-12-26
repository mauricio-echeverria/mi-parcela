/**
 * Protocolo de captura del PDF: estado visual que la exportación solicita y el informe con el que la escena
 * (o el plano 2D) confirma lo que realmente está dibujando. Módulo puro (sin DOM ni Three.js): se prueba con
 * `npm test`.
 *
 * Regla: una solicitud solo se da por lista cuando el informe de la escena corresponde a SU identificador y
 * todas las comprobaciones de este archivo pasan durante varios cuadros seguidos. Nunca por tiempo transcurrido.
 */

export type V3 = [number, number, number]

/** Estado visual de una captura. Los textos son los identificadores de la aplicación (terreno, cámara, etc.). */
export interface VisualState {
  scenarioId: string
  /** Versión de distribución activa (V1 o V2). */
  distribution: string
  view: '2d' | '3d'
  /** Cámara solicitada (solo 3D). */
  preset: string | null
  floorView: string
  hideRoof: boolean
  night: boolean
  rainLevel: string
  rainDepth: number
  rainImproved: boolean
  rainLayer: boolean
  rainFlow: boolean
  rainStage: number
  season: string
  quality: string
  showMeasures: boolean
  showInfo: boolean
  quinchoMode: string
  umbrellaOpen: boolean[]
  /** Huerto: etapa de crecimiento representada y visibilidad del riego (solo V2). */
  orchardGrowth: string
  irrigation: boolean
}

/** Campos que el plano 2D representa; el resto no aplica en 2D (no hay noche, lluvia ni cámara). */
export const KEYS_2D: (keyof VisualState)[] = ['scenarioId', 'distribution', 'view', 'showMeasures']
export const KEYS_3D: (keyof VisualState)[] = [
  'scenarioId', 'distribution', 'view', 'preset', 'floorView', 'hideRoof', 'night', 'rainLevel', 'rainDepth',
  'rainImproved', 'rainLayer', 'rainFlow', 'rainStage', 'season', 'quality', 'showMeasures', 'showInfo', 'quinchoMode', 'umbrellaOpen',
  'orchardGrowth', 'irrigation',
]

export interface CameraPose {
  pos: V3
  target: V3
  up: V3
}

/** Cámara esperada (según el preset) y efectiva (la que usará el renderizador). */
export interface CameraCheck {
  expected: CameraPose | null
  effective: CameraPose
  /** Dirección de la mirada de la cámara (matriz de mundo actual). */
  forward: V3
}

/** Informe de la escena: lo que está aplicado y dibujado para una solicitud. */
export interface SceneReport {
  requestId: string
  kind: '2d' | '3d'
  /** Estado tal como lo recibió la escena en el render que contiene la solicitud. */
  state: VisualState
  camera?: CameraCheck
  /** Nivel día/noche animado (0 = día, 1 = noche). */
  nightLevel?: number
  /** Animaciones todavía en curso (puertas, quitasoles, transición día/noche, lluvia sobre el agua…). */
  busy: string[]
  /**
   * Cotas dibujadas en el SVG del plano (2D) o etiquetas HTML de cota presentes en la interfaz (3D, solo informativo:
   * no entran en el lienzo), y cotas que la escena tiene para dibujar.
   */
  measureLabels: number
  measuresExpected: number
  /** Puntos «i» presentes en la interfaz 3D (informativo: son HTML y no entran en el lienzo). */
  infoPoints: number
  /** Cuadros consecutivos dibujados con todas las comprobaciones cumplidas. */
  framesSettled: number
}

/** Tolerancias de cámara: posición y objetivo en metros, ángulo en grados. */
export const CAMERA_TOLERANCE = { target: 0.02, posAbs: 0.02, posRel: 0.002, angleDeg: 0.5, up: 1e-3 }

/** Cuadros dibujados seguidos con el estado correcto antes de confirmar. */
export const SETTLED_FRAMES = 3

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i]))
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9
  return a === b
}

/** Diferencias entre el estado solicitado y el aplicado, en los campos que la vista representa. */
export function stateMismatches(expected: VisualState, got: VisualState): string[] {
  const keys = expected.view === '2d' ? KEYS_2D : KEYS_3D
  const out: string[] = []
  for (const k of keys) {
    if (!sameValue(expected[k], got[k])) out.push(`${k}: se pidió ${JSON.stringify(expected[k])}, la escena tiene ${JSON.stringify(got[k])}`)
  }
  return out
}

/** Errores de la cámara respecto del preset: posición, objetivo, orientación (mirada) y vector «arriba». */
export function cameraErrors(c: CameraCheck): { pos: number; target: number; angleDeg: number; up: number } | null {
  if (!c.expected) return null
  const e = c.expected
  const f = c.effective
  const look: V3 = [f.target[0] - f.pos[0], f.target[1] - f.pos[1], f.target[2] - f.pos[2]]
  const len = Math.hypot(...look) || 1
  const dot = (look[0] * c.forward[0] + look[1] * c.forward[1] + look[2] * c.forward[2]) / len
  return {
    pos: dist(e.pos, f.pos),
    target: dist(e.target, f.target),
    angleDeg: (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI,
    up: dist(e.up, f.up),
  }
}

export function cameraProblem(c: CameraCheck | undefined, preset: string | null): string | null {
  if (!preset) return null
  if (!c) return 'la escena no informó la cámara'
  // Cámara libre (solo al restaurar la vista del usuario): no hay preset con el que comparar.
  if (!c.expected) return preset === 'free' ? null : `la cámara «${preset}» no tiene posición definida en este terreno`
  const err = cameraErrors(c)!
  const reach = dist(c.expected.pos, c.expected.target)
  const t = CAMERA_TOLERANCE
  if (err.target > t.target) return `objetivo de cámara a ${err.target.toFixed(3)} m del solicitado`
  if (err.pos > Math.max(t.posAbs, t.posRel * reach)) return `posición de cámara a ${err.pos.toFixed(3)} m de la solicitada`
  if (err.angleDeg > t.angleDeg) return `orientación de cámara desviada ${err.angleDeg.toFixed(2)}°`
  if (err.up > t.up) return 'vector vertical de la cámara distinto del solicitado'
  return null
}

/**
 * Lista de motivos por los que la solicitud todavía no está lista (vacía = lista).
 * No considera `framesSettled`: eso lo cuenta quien llama, cuadro a cuadro.
 */
export function readinessProblems(expected: VisualState, requestId: string, report: SceneReport): string[] {
  if (report.requestId !== requestId) return [`la escena muestra la solicitud ${report.requestId || 'ninguna'}, no ${requestId}`]
  const out = stateMismatches(expected, report.state)
  if (expected.view === '3d') {
    const cam = cameraProblem(report.camera, expected.preset)
    if (cam) out.push(cam)
    const goal = expected.night ? 1 : 0
    if (report.nightLevel === undefined || report.nightLevel !== goal) out.push(`transición día/noche en curso (${(report.nightLevel ?? -1).toFixed(3)})`)
    if (report.busy.length) out.push(`animaciones en curso: ${report.busy.join(', ')}`)
    // Las cotas de la imagen 3D se dibujan desde la lista que tiene la escena (no desde las etiquetas HTML, que
    // son de la interfaz y no entran en el lienzo): esa lista debe estar vacía sin cotas y completa con cotas.
    if (expected.showMeasures ? report.measuresExpected === 0 : report.measuresExpected > 0) {
      out.push(`cotas: la escena tiene ${report.measuresExpected} para dibujar y se pidieron ${expected.showMeasures ? 'con' : 'sin'} cotas`)
    }
  } else if (expected.showMeasures ? report.measureLabels !== report.measuresExpected : report.measureLabels > 0) {
    // En el plano 2D las cotas son parte del SVG que se rasteriza: se cuentan en el dibujo.
    out.push(`cotas del plano: ${report.measureLabels} de ${expected.showMeasures ? report.measuresExpected : 0}`)
  }
  return out
}
