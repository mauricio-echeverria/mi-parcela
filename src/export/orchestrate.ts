/**
 * Orquestación de una exportación: entra en modo exportación, ejecuta el cuerpo y restaura SIEMPRE el estado del
 * usuario (finalización correcta, cancelación, error de captura, plazo vencido, error del PDF o remontaje).
 * Módulo puro, probado con `npm test`.
 */
export interface RestoringDriver<S, Session> {
  snapshot(): S
  start(signal?: AbortSignal): Session
  finish(original: S, session: Session): Promise<string[]>
}

export async function runWithRestore<S, Session, T>(
  driver: RestoringDriver<S, Session>,
  signal: AbortSignal | undefined,
  body: (original: S, session: Session) => Promise<T>,
  onRestored?: (result: T | null, warnings: string[]) => void,
): Promise<T> {
  const original = driver.snapshot()
  const session = driver.start(signal)
  let result: T | null = null
  try {
    result = await body(original, session)
    return result
  } finally {
    const warnings = await driver.finish(original, session)
    onRestored?.(result, warnings)
  }
}
