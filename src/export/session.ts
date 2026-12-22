/**
 * Sesión de captura del PDF: para cada imagen abre una solicitud con id único, aplica el estado, espera la
 * confirmación de la escena, vuelve a verificar al capturar, valida la imagen (vacía, congelada, duplicada) y
 * deja un registro técnico. Un fallo se reintenta una vez con un id nuevo; si persiste, la captura queda como
 * error explícito (nunca se sustituye por la imagen anterior).
 *
 * Módulo sin DOM: la aplicación se controla a través de `CaptureHost` (ver driver.ts); las pruebas usan una
 * escena simulada.
 */
import { CaptureAbort, CaptureFatal, type RequestChannel } from './channel.ts'
import { readinessProblems, type CameraPose, type SceneReport, type VisualState } from './protocol.ts'
import { emptinessProblem, judgeDuplicate, visualKey, type CaptureFingerprint, type ImageStats } from './validate.ts'

export interface Img {
  url: string
  width: number
  height: number
  /** Identidad del contenido (misma clave = misma imagen), para no incrustarla dos veces en el PDF. */
  key: string
}

export interface GrabResult {
  /** Imagen tal como salió del renderizador (sin cotas dibujadas encima). */
  rawUrl: string
  /** Imagen final para el PDF (con las cotas, si se pidieron). */
  finalUrl: string
  width: number
  height: number
  /** Informe de la escena en el instante exacto de la captura. */
  report: SceneReport
  labelsDrawn: number
  labelsDropped: number
}

export interface Analysis {
  stats: ImageStats
  sha256: string
}

export interface CaptureHost {
  channel: RequestChannel<VisualState, SceneReport>
  /** Instancia montada de la aplicación: si cambia durante la exportación, se aborta. */
  epoch(): number
  /** Aplica el estado solicitado en la aplicación, en un solo render, junto con el id de la solicitud. */
  write(state: VisualState, requestId: string, extra?: Record<string, unknown>): void
  grab(view: '2d' | '3d', requestId: string): Promise<GrabResult>
  analyze(rawUrl: string): Promise<Analysis>
  now(): number
}

export interface SessionOptions {
  /** Plazo de seguridad por intento: si vence, el intento falla (no se captura igual). */
  timeoutMs: number
  /** Intentos por captura (1 + reintentos). */
  maxAttempts: number
  signal?: AbortSignal
}

export interface AttemptLog {
  requestId: string
  problems: string[]
  prepMs: number
}

export type CaptureResult = 'correcta' | 'reutilizada' | 'error'

export interface CaptureRecord {
  requestId: string
  section: string
  label: string
  scenarioId: string
  view: '2d' | '3d'
  cameraRequested: string | null
  cameraExpected: CameraPose | null
  cameraEffective: CameraPose | null
  expectedState: VisualState
  effectiveState: VisualState | null
  resolution: string | null
  /** Desde la solicitud hasta la confirmación de la escena (último intento). */
  prepMs: number
  /** Captura, composición de cotas y análisis de la imagen. */
  captureMs: number
  result: CaptureResult
  attempts: AttemptLog[]
  problems: string[]
  warnings: string[]
  sha256: string | null
  phash: string | null
  labelsDrawn: number
  labelsDropped: number
  reusedFrom: string | null
}

/** Plazo de seguridad de la restauración final. */
export const RESTORE_TIMEOUT_MS = 30_000

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export class CaptureSession {
  readonly records: CaptureRecord[] = []
  private readonly host: CaptureHost
  private readonly opts: SessionOptions
  private readonly epoch0: number
  private readonly prefix: string
  private seq = 0
  private fingerprints: CaptureFingerprint[] = []
  private cache = new Map<string, { img: Img; requestId: string }>()

  constructor(host: CaptureHost, opts: SessionOptions) {
    this.host = host
    this.opts = opts
    this.epoch0 = host.epoch()
    this.prefix = Math.random().toString(36).slice(2, 8)
  }

  nextId() {
    this.seq++
    return `${this.prefix}-${this.seq}`
  }

  get staleConfirmations() {
    return this.host.channel.staleConfirmations
  }

  /** Cancela o aborta si el usuario canceló o si la aplicación se volvió a montar. */
  checkAlive() {
    if (this.opts.signal?.aborted) throw new CaptureAbort()
    if (this.host.epoch() !== this.epoch0) throw new CaptureFatal('La aplicación se reinició durante la exportación (por ejemplo, una recarga del código). Se canceló la exportación.')
  }

  /** Aplica un estado y espera la confirmación de la escena. Devuelve el informe o lanza el error del intento. */
  private async prepare(expected: VisualState, id: string): Promise<SceneReport> {
    this.host.channel.open(id, expected)
    this.host.write(expected, id)
    try {
      return await this.host.channel.wait(id, this.opts.timeoutMs, this.opts.signal)
    } catch (e) {
      // Un desmontaje de la aplicación también rechaza la espera: se distingue para no reintentar.
      this.checkAlive()
      throw e
    }
  }

  async capture(section: string, label: string, expected: VisualState): Promise<{ img: Img | null; record: CaptureRecord }> {
    this.checkAlive()
    const key = visualKey(expected)
    const base = {
      section,
      label,
      scenarioId: expected.scenarioId,
      view: expected.view,
      cameraRequested: expected.view === '3d' ? expected.preset : null,
      expectedState: expected,
    }
    const cached = this.cache.get(key)
    if (cached) {
      const src = this.records.find((r) => r.requestId === cached.requestId)!
      const record: CaptureRecord = {
        ...base,
        requestId: this.nextId(),
        cameraExpected: src.cameraExpected,
        cameraEffective: src.cameraEffective,
        effectiveState: src.effectiveState,
        resolution: src.resolution,
        prepMs: 0,
        captureMs: 0,
        result: 'reutilizada',
        attempts: [],
        problems: [],
        warnings: [`misma solicitud que «${src.section} · ${src.label}»: se reutiliza la imagen ${src.requestId}`],
        sha256: src.sha256,
        phash: src.phash,
        labelsDrawn: src.labelsDrawn,
        labelsDropped: src.labelsDropped,
        reusedFrom: src.requestId,
      }
      this.records.push(record)
      return { img: cached.img, record }
    }

    const attempts: AttemptLog[] = []
    let last: Partial<CaptureRecord> = {}
    for (let attempt = 1; attempt <= this.opts.maxAttempts; attempt++) {
      const id = this.nextId()
      const t0 = this.host.now()
      let report: SceneReport
      try {
        report = await this.prepare(expected, id)
      } catch (e) {
        if (e instanceof CaptureAbort || e instanceof CaptureFatal) throw e
        attempts.push({ requestId: id, problems: [errText(e)], prepMs: this.host.now() - t0 })
        continue
      }
      const prepMs = this.host.now() - t0
      this.checkAlive()
      const t1 = this.host.now()
      const problems: string[] = []
      const warnings: string[] = []
      let grab: GrabResult | null = null
      let analysis: Analysis | null = null
      try {
        grab = await this.host.grab(expected.view, id)
        // Segunda verificación, en el instante de la captura: el estado no cambió desde la confirmación.
        problems.push(...readinessProblems(expected, id, grab.report).map((p) => `al capturar: ${p}`))
        analysis = await this.host.analyze(grab.rawUrl)
        const empty = emptinessProblem(analysis.stats, expected.view === '3d' && expected.night)
        if (empty) problems.push(`imagen vacía: ${empty}`)
      } catch (e) {
        problems.push(`captura: ${errText(e)}`)
      }
      const pose = grab?.report.camera?.effective ?? null
      const fp: CaptureFingerprint | null = analysis ? { requestId: id, label: `${section} · ${label}`, state: expected, pose, phash: analysis.stats.phash, color: analysis.stats.color ?? null } : null
      if (fp) {
        const verdict = judgeDuplicate(fp, this.fingerprints)
        if (verdict.kind === 'unexpected') {
          problems.push(`${verdict.frozen ? 'imagen congelada' : 'duplicado inesperado'}: igual a «${verdict.against.label}» (${verdict.distance} bits) aunque cambia ${verdict.differences.join(', ')}`)
        } else if (verdict.kind === 'intentional') {
          warnings.push(`duplicado intencional de «${verdict.against.label}» (mismo estado)`)
        } else if (verdict.kind === 'minor') {
          warnings.push(`sin diferencia visible con «${verdict.against.label}»: el cambio solicitado es sutil (${verdict.distance} bits)`)
        }
      }
      const captureMs = this.host.now() - t1
      attempts.push({ requestId: id, problems, prepMs })
      last = {
        requestId: id,
        cameraExpected: grab?.report.camera?.expected ?? null,
        cameraEffective: pose,
        effectiveState: grab?.report.state ?? report.state,
        resolution: grab ? `${grab.width}×${grab.height}` : null,
        prepMs,
        captureMs,
        problems,
        warnings,
        sha256: analysis?.sha256 ?? null,
        phash: analysis?.stats.phash ?? null,
        labelsDrawn: grab?.labelsDrawn ?? 0,
        labelsDropped: grab?.labelsDropped ?? 0,
      }
      if (!problems.length && grab && fp) {
        if (attempts.length > 1) warnings.push(`correcta tras ${attempts.length - 1} reintento(s)`)
        const img: Img = { url: grab.finalUrl, width: grab.width, height: grab.height, key: id }
        this.fingerprints.push(fp)
        this.cache.set(key, { img, requestId: id })
        const record: CaptureRecord = { ...base, ...(last as CaptureRecord), result: 'correcta', attempts, reusedFrom: null }
        this.records.push(record)
        return { img, record }
      }
    }
    const lastProblems = attempts.length ? attempts[attempts.length - 1].problems : ['sin intentos']
    const record: CaptureRecord = {
      ...base,
      requestId: last.requestId ?? attempts[attempts.length - 1]?.requestId ?? '',
      cameraExpected: last.cameraExpected ?? null,
      cameraEffective: last.cameraEffective ?? null,
      effectiveState: last.effectiveState ?? null,
      resolution: last.resolution ?? null,
      prepMs: last.prepMs ?? attempts[attempts.length - 1]?.prepMs ?? 0,
      captureMs: last.captureMs ?? 0,
      result: 'error',
      attempts,
      problems: lastProblems,
      warnings: last.warnings ?? [],
      sha256: last.sha256 ?? null,
      phash: last.phash ?? null,
      labelsDrawn: last.labelsDrawn ?? 0,
      labelsDropped: last.labelsDropped ?? 0,
      reusedFrom: null,
    }
    this.records.push(record)
    return { img: null, record }
  }

  /**
   * Vuelve al estado del usuario y espera la confirmación (sin capturar). No lanza: devuelve los problemas,
   * porque la restauración se ejecuta también tras errores y cancelaciones.
   */
  async restore(expected: VisualState, extra?: Record<string, unknown>): Promise<string[]> {
    const id = this.nextId()
    try {
      if (this.host.epoch() !== this.epoch0) return ['la aplicación se reinició: el estado inicial lo fija la nueva instancia']
      this.host.channel.open(id, expected)
      this.host.write(expected, id, extra)
      // La restauración no se cancela con la exportación: siempre se espera a la escena, con un plazo menor
      // (la interfaz está bloqueada mientras tanto).
      await this.host.channel.wait(id, Math.min(this.opts.timeoutMs, RESTORE_TIMEOUT_MS))
      return []
    } catch (e) {
      return [`restauración: ${errText(e)}`]
    } finally {
      this.host.channel.current = null
    }
  }
}
