import { useEffect, useId } from 'react'

/**
 * Registro de animaciones en curso dentro de la escena 3D (puertas, quitasoles, reposeras, lluvia sobre el
 * agua). Cada componente animado informa, cuadro a cuadro, cuánto le falta para llegar a su objetivo. La
 * exportación PDF no confirma una captura mientras quede alguna en curso.
 */
const EPS = 1e-3
const moving = new Map<string, string>()

/** Informa el resto pendiente de una animación (0 o casi 0 = detenida). */
export function reportMotion(id: string, label: string, remaining: number) {
  if (Math.abs(remaining) > EPS) moving.set(id, label)
  else moving.delete(id)
}

/** Animaciones en curso, por nombre (sin repetir). */
export function busyMotions(): string[] {
  return [...new Set(moving.values())]
}

/** Id estable para `reportMotion`; al desmontar, la animación deja de contar. */
export function useMotionId(): string {
  const id = useId()
  useEffect(() => () => void moving.delete(id), [id])
  return id
}
