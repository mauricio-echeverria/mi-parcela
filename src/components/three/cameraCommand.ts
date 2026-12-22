/**
 * Decisión de cámara de la escena 3D (CameraRig). Módulo puro para poder probarlo.
 *
 * Una orden de cámara es el par (preset, nonce): elegir una cámara en la interfaz o pedirla desde la
 * exportación incrementa el nonce. Reglas:
 *  - Sin controles de órbita todavía (primer render tras montar la escena), no se hace nada ni se consume la
 *    orden: se aplicará cuando existan los controles.
 *  - Una orden nueva (distinta de la última aplicada) SIEMPRE coloca la cámara del preset, aunque haya una
 *    cámara guardada para el terreno. Esto incluye el paso de 2D a 3D y las capturas del PDF.
 *  - La misma orden ya aplicada (cambio solo de terreno, o la escena se vuelve a montar sin orden nueva)
 *    restaura la última cámara de ese terreno si existe; si no existe, aplica el preset.
 * La última orden aplicada se guarda fuera del componente, para sobrevivir al desmontaje de la escena.
 */
export interface CameraCommand {
  preset: string
  nonce: number
}

export type CameraAction = 'wait' | 'preset' | 'restore'

export function decideCamera(lastApplied: CameraCommand | null, incoming: CameraCommand, hasControls: boolean, hasSaved: boolean): CameraAction {
  if (!hasControls) return 'wait'
  const same = lastApplied !== null && lastApplied.preset === incoming.preset && lastApplied.nonce === incoming.nonce
  return same && hasSaved ? 'restore' : 'preset'
}

type Vec3 = [number, number, number]
export interface SavedPose {
  pos: Vec3
  target: Vec3
  up: Vec3
}

/**
 * Memoria de cámara de la escena, fuera de los componentes: última orden aplicada y última cámara de cada
 * terreno. La exportación PDF la respalda al empezar y la restaura al terminar.
 */
export const cameraMemory: { lastApplied: CameraCommand | null; saved: Record<string, SavedPose> } = { lastApplied: null, saved: {} }

export function snapshotCameraMemory() {
  const saved: Record<string, SavedPose> = {}
  for (const [k, v] of Object.entries(cameraMemory.saved)) saved[k] = { pos: [...v.pos], target: [...v.target], up: [...v.up] }
  return { lastApplied: cameraMemory.lastApplied ? { ...cameraMemory.lastApplied } : null, saved }
}

export function restoreSavedCameras(saved: Record<string, SavedPose>) {
  for (const k of Object.keys(cameraMemory.saved)) delete cameraMemory.saved[k]
  Object.assign(cameraMemory.saved, saved)
}

/** Límites de los controles de órbita de la escena (los mismos que recibe <OrbitControls>). */
export interface OrbitLimits {
  minPolar: number
  maxPolar: number
  minDistance: number
  maxDistance: number
}

export function orbitLimits(maxSide: number): OrbitLimits {
  return { minPolar: 0, maxPolar: Math.PI / 2 - 0.02, minDistance: 0.6, maxDistance: maxSide * 2.2 }
}

/**
 * Cámara que resulta de colocar `pose` con OrbitControls: el ángulo polar se mide respecto del vector «arriba» de
 * la cámara y se limita a [minPolar, maxPolar]; la distancia al objetivo, a [minDistance, maxDistance]; el giro
 * horizontal no cambia. Ejemplo: en la vista cenital el «arriba» es el norte, el ángulo queda en el límite y la
 * cámara se inclina 0,02 rad respecto de la vertical. La exportación compara la cámara efectiva con esta.
 */
export function constrainToOrbit(pose: SavedPose, lim: OrbitLimits): SavedPose {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
  const len = (a: Vec3) => Math.sqrt(dot(a, a))
  const ul = len(pose.up) || 1
  const up = scale(pose.up, 1 / ul)
  const offset = sub(pose.pos, pose.target)
  const r = len(offset)
  if (r < 1e-9) return pose
  const radius = Math.min(lim.maxDistance, Math.max(lim.minDistance, r))
  const along = dot(offset, up)
  const perpV = sub(offset, scale(up, along))
  const perpLen = len(perpV)
  const phi = Math.acos(Math.max(-1, Math.min(1, along / r)))
  const phiC = Math.max(lim.minPolar, Math.min(lim.maxPolar, phi))
  let dir: Vec3
  if (perpLen < 1e-12) dir = scale(up, Math.sign(along) || 1)
  else {
    const perp = scale(perpV, 1 / perpLen)
    dir = [
      up[0] * Math.cos(phiC) + perp[0] * Math.sin(phiC),
      up[1] * Math.cos(phiC) + perp[1] * Math.sin(phiC),
      up[2] * Math.cos(phiC) + perp[2] * Math.sin(phiC),
    ]
  }
  const pos: Vec3 = [pose.target[0] + dir[0] * radius, pose.target[1] + dir[1] * radius, pose.target[2] + dir[2] * radius]
  return { pos, target: [...pose.target], up: [...pose.up] }
}
