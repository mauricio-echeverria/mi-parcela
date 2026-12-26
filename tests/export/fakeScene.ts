/**
 * Escena simulada para probar la sincronización sin navegador ni GPU. Reproduce la cadena real
 * aplicación → React → árbol del Canvas → efectos de cámara → cuadros:
 *  - `write` no aplica el estado al momento: se aplica tras un retraso aleatorio (render lento), y una orden más
 *    nueva reemplaza a la pendiente (las órdenes intermedias nunca llegan a la escena, como en React);
 *  - la cámara llega al preset varios cuadros después de aplicado el estado (controles que aún no existen);
 *  - el nivel día/noche se anima cuadro a cuadro;
 *  - los cuadros tienen duración variable, con cuadros muy largos ocasionales.
 * La escena confirma con la misma regla que CaptureSync (readinessProblems + cuadros seguidos).
 */
import { RequestChannel } from '../../src/export/channel.ts'
import { readinessProblems, SETTLED_FRAMES, type CameraPose, type SceneReport, type VisualState } from '../../src/export/protocol.ts'
import type { CaptureHost, GrabResult } from '../../src/export/session.ts'
import type { ImageStats } from '../../src/export/validate.ts'

export interface FakeOptions {
  /** Retraso entre `write` y la aplicación del estado (ms). */
  commitDelay: () => number
  /** Duración de cada cuadro (ms). */
  frameMs: () => number
  /** Cuadros que tarda la cámara en llegar al preset tras aplicarse el estado. */
  cameraFrames: number
  /** La escena ignora estas solicitudes (nunca las aplica): simula una orden perdida. */
  dropRequests?: Set<number>
  /** Imagen siempre igual (renderizador roto): para probar la detección de imágenes congeladas. */
  frozenRenderer?: boolean
  /** Imagen negra uniforme en estas solicitudes. */
  blackRequests?: Set<number>
  /** Confirma también su propia solicitud aunque ya no esté activa (para contar confirmaciones antiguas). */
  carelessConfirm?: boolean
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0
  return h
}

/** Cámara de un preset: valores deterministas por preset y terreno. */
export function presetPose(preset: string, scenario: string): CameraPose {
  const h = hashString(preset + scenario)
  const x = (h % 100) - 50
  const z = ((h >> 8) % 100) - 50
  return { pos: [x, 10 + (h % 7), z], target: [x / 2, 1, z / 2], up: [0, 1, 0] }
}

/** Huella perceptual simulada: depende solo del contenido de la imagen. */
function phashOf(content: string): string {
  let out = ''
  let h = hashString(content)
  for (let i = 0; i < 144; i++) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0
    out += (h & 15).toString(16)
  }
  return out
}

export class FakeScene {
  readonly channel = new RequestChannel<VisualState, SceneReport>()
  epochValue = 1
  /** Estado aplicado en la escena (lo que se dibuja) y su solicitud. */
  applied: { id: string; state: VisualState } | null = null
  camera: CameraPose = { pos: [0, 50, 0], target: [0, 0, 0], up: [0, 1, 0] }
  nightLevel = 0
  writes = 0
  grabs: { requestId: string; content: string }[] = []
  private pending: ReturnType<typeof setTimeout> | null = null
  private cameraCountdown = 0
  private settled = 0
  private running = true
  private readonly opts: FakeOptions

  constructor(opts: FakeOptions) {
    this.opts = opts
    void this.loop()
  }

  stop() {
    this.running = false
    if (this.pending) clearTimeout(this.pending)
  }

  private async loop() {
    while (this.running) {
      await new Promise((r) => setTimeout(r, this.opts.frameMs()))
      this.frame()
    }
  }

  private frame() {
    const a = this.applied
    if (!a) return
    if (a.state.view === '3d' && a.state.preset) {
      if (this.cameraCountdown > 0) this.cameraCountdown--
      else this.camera = presetPose(a.state.preset, a.state.scenarioId)
      const goal = a.state.night ? 1 : 0
      const d = goal - this.nightLevel
      this.nightLevel = Math.abs(d) < 0.001 ? goal : this.nightLevel + d * 0.5
    }
    const cur = this.channel.current
    if (this.opts.carelessConfirm && (!cur || cur.id !== a.id)) {
      this.channel.confirm(this.report())
      return
    }
    if (!cur || cur.id !== a.id) {
      this.settled = 0
      return
    }
    const problems = readinessProblems(cur.expected, cur.id, this.report())
    this.channel.progress(cur.id, problems)
    this.settled = problems.length ? 0 : this.settled + 1
    if (this.settled >= SETTLED_FRAMES) this.channel.confirm({ ...this.report(), framesSettled: this.settled })
  }

  report(): SceneReport {
    const a = this.applied
    const state = a?.state as VisualState
    const expected = a?.state.view === '3d' && a.state.preset ? presetPose(a.state.preset, a.state.scenarioId) : null
    const look = [this.camera.target[0] - this.camera.pos[0], this.camera.target[1] - this.camera.pos[1], this.camera.target[2] - this.camera.pos[2]]
    const len = Math.hypot(...look) || 1
    return {
      requestId: a?.id ?? '',
      kind: state?.view === '2d' ? '2d' : '3d',
      state,
      camera: { expected, effective: this.camera, forward: [look[0] / len, look[1] / len, look[2] / len] },
      nightLevel: this.nightLevel,
      busy: [],
      measureLabels: state?.showMeasures ? 5 : 0,
      measuresExpected: state?.showMeasures ? 5 : 0,
      infoPoints: 0,
      framesSettled: this.settled,
    }
  }

  host(): CaptureHost {
    return {
      channel: this.channel,
      epoch: () => this.epochValue,
      write: (state, id) => {
        this.writes++
        const n = this.writes
        if (this.opts.dropRequests?.has(n)) return
        // Una orden nueva reemplaza a la pendiente: la intermedia nunca se aplica.
        if (this.pending) clearTimeout(this.pending)
        this.pending = setTimeout(() => {
          this.pending = null
          const viewChanged = this.applied?.state.view !== state.view
          this.applied = { id, state: structuredClone(state) }
          this.cameraCountdown = viewChanged ? this.opts.cameraFrames * 2 : this.opts.cameraFrames
        }, this.opts.commitDelay())
      },
      grab: async (view, requestId): Promise<GrabResult> => {
        const a = this.applied
        if (!a || a.id !== requestId) throw new Error('la escena no tiene aplicada la solicitud')
        const s = a.state
        // El contenido de la imagen depende de lo que realmente está dibujado: cámara efectiva, noche y vista.
        const content = this.opts.frozenRenderer
          ? 'siempre-igual'
          : view === '2d'
            ? `2d:${s.scenarioId}:${s.showMeasures}`
            : `3d:${s.scenarioId}:${this.camera.pos.join(',')}:${this.nightLevel}:${s.rainLayer}:${s.floorView}`
        this.grabs.push({ requestId, content })
        return { rawUrl: content, finalUrl: content, width: 100, height: 60, report: this.report(), labelsDrawn: 0, labelsDropped: 0 }
      },
      analyze: async (rawUrl) => {
        const black = this.opts.blackRequests?.has(this.writes)
        const stats: ImageStats = black ? { mean: 0, std: 0, brightFraction: 0, phash: '0'.repeat(144) } : { mean: 110, std: 40, brightFraction: 0.5, phash: phashOf(rawUrl) }
        return { stats, sha256: `fake:${hashString(rawUrl).toString(16)}` }
      },
      now: () => performance.now(),
    }
  }
}

/** Estado visual de base para las pruebas. */
export function visual(over: Partial<VisualState> = {}): VisualState {
  return {
    scenarioId: 'A',
    distribution: 'V2',
    view: '3d',
    preset: 'complex',
    floorView: 'all',
    hideRoof: false,
    night: false,
    rainLevel: 'none',
    rainDepth: 60,
    rainImproved: false,
    rainLayer: false,
    rainFlow: true,
    rainStage: 5,
    season: 'verano',
    quality: 'medio',
    showMeasures: true,
    showInfo: false,
    quinchoMode: 'reunion',
    umbrellaOpen: [true, true],
    orchardGrowth: 'adultos',
    irrigation: false,
    ...over,
  }
}

/** Generador pseudoaleatorio determinista (las pruebas son reproducibles). */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) >>> 0
    s = (s + 0x6d2b79f5) >>> 0
    return (s % 10000) / 10000
  }
}
