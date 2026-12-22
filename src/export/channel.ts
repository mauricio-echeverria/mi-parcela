/**
 * Canal de solicitudes de captura: una sola solicitud activa a la vez, identificada por un id único.
 * La escena confirma con el id que tiene aplicado; las confirmaciones de solicitudes anteriores se rechazan
 * (y se cuentan). El plazo máximo no sirve para «capturar igual»: si vence, la solicitud falla.
 * Módulo puro: sin DOM ni Three.js.
 */

export class CaptureAbort extends Error {
  constructor(message = 'Exportación cancelada.') {
    super(message)
    this.name = 'CaptureAbort'
  }
}

export class CaptureTimeout extends Error {
  readonly lastProblems: string[]
  constructor(ms: number, lastProblems: string[]) {
    super(`la escena no confirmó la solicitud en ${ms < 10_000 ? (ms / 1000).toFixed(1) : Math.round(ms / 1000)} s${lastProblems.length ? ` (${lastProblems.join('; ')})` : ''}`)
    this.name = 'CaptureTimeout'
    this.lastProblems = lastProblems
  }
}

/** La aplicación se desmontó o se recargó durante la exportación: no tiene sentido reintentar. */
export class CaptureFatal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CaptureFatal'
  }
}

interface Waiter<R> {
  resolve: (r: R) => void
  reject: (e: Error) => void
}

export class RequestChannel<E, R extends { requestId: string }> {
  /** Solicitud activa: la escena la lee para saber qué comprobar. */
  current: { id: string; expected: E } | null = null
  /** Confirmaciones recibidas para solicitudes que ya no están activas. */
  staleConfirmations = 0
  /** Últimos motivos por los que la escena aún no confirma (para el informe de error). */
  lastProblems: string[] = []
  private waiter: Waiter<R> | null = null
  private confirmed: R | null = null

  open(id: string, expected: E) {
    this.current = { id, expected }
    this.confirmed = null
    this.lastProblems = []
  }

  /** La escena informa por qué todavía no puede confirmar. */
  progress(id: string, problems: string[]) {
    if (this.current?.id === id) this.lastProblems = problems
  }

  /** Confirmación de la escena. Devuelve false si corresponde a otra solicitud (se ignora). */
  confirm(report: R): boolean {
    if (!this.current || report.requestId !== this.current.id) {
      this.staleConfirmations++
      return false
    }
    if (this.confirmed) return true
    this.confirmed = report
    const w = this.waiter
    this.waiter = null
    w?.resolve(report)
    return true
  }

  /** Espera la confirmación de `id`. Rechaza por plazo vencido, cancelación o fallo del canal. */
  wait(id: string, timeoutMs: number, signal?: AbortSignal): Promise<R> {
    if (signal?.aborted) return Promise.reject(new CaptureAbort())
    if (this.current?.id !== id) return Promise.reject(new Error(`la solicitud ${id} no está activa`))
    if (this.confirmed) return Promise.resolve(this.confirmed)
    return new Promise<R>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        if (this.waiter === waiter) this.waiter = null
      }
      const waiter: Waiter<R> = {
        resolve: (r) => {
          cleanup()
          resolve(r)
        },
        reject: (e) => {
          cleanup()
          reject(e)
        },
      }
      const onAbort = () => waiter.reject(new CaptureAbort())
      const timer = setTimeout(() => waiter.reject(new CaptureTimeout(timeoutMs, this.lastProblems)), timeoutMs)
      signal?.addEventListener('abort', onAbort)
      this.waiter = waiter
    })
  }

  /** Rechaza la espera en curso (por ejemplo, la aplicación se desmontó). */
  fail(error: Error) {
    const w = this.waiter
    this.waiter = null
    w?.reject(error)
  }

  close() {
    this.current = null
    this.confirmed = null
    this.fail(new CaptureAbort('Canal de captura cerrado.'))
  }
}
