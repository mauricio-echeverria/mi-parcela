/**
 * Validación de capturas: imagen vacía, imagen congelada y duplicados inesperados. Módulo puro: recibe la
 * imagen reducida (32 × 18, en escala de grises y en color) y el estado solicitado; no usa DOM.
 */
import type { CameraPose, VisualState } from './protocol'

export const HASH_W = 32
export const HASH_H = 18
/** Distancia de Hamming (sobre 576 bits) a partir de la cual dos capturas se consideran la misma imagen. */
export const DUPLICATE_BITS = 3
/** Retícula de la firma de color (bloques de 4 × 3 píxeles sobre la imagen de 32 × 18). */
export const COLOR_W = 8
export const COLOR_H = 6
/**
 * Diferencia máxima de un canal (0–255) en algún bloque a partir de la cual dos imágenes con la misma huella de
 * luminancia se consideran distintas. Una capa de color sobre un fondo de luminancia parecida (mapa de
 * acumulación verde sobre el césped) cambia el color sin cambiar la luminancia; una imagen congelada no cambia nada.
 */
export const COLOR_TOLERANCE = 8

export interface ImageStats {
  mean: number
  std: number
  /** Fracción de píxeles claros (luminancia > 60): luces de una escena nocturna. */
  brightFraction: number
  /** Huella perceptual (promedio), 576 bits en hexadecimal. */
  phash: string
  /** Firma de color: RGB medio de cada bloque de la retícula COLOR_W × COLOR_H, en hexadecimal. */
  color?: string
}

/** Firma de color de una imagen RGBA de `w` × `h` píxeles (normalmente 32 × 18). */
export function colorSignature(rgba: ArrayLike<number>, w: number, h: number): string {
  let hex = ''
  for (let by = 0; by < COLOR_H; by++) {
    for (let bx = 0; bx < COLOR_W; bx++) {
      const x0 = Math.floor((bx * w) / COLOR_W)
      const x1 = Math.floor(((bx + 1) * w) / COLOR_W)
      const y0 = Math.floor((by * h) / COLOR_H)
      const y1 = Math.floor(((by + 1) * h) / COLOR_H)
      const sum = [0, 0, 0]
      let n = 0
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = (y * w + x) * 4
          for (let c = 0; c < 3; c++) sum[c] += rgba[p + c]
          n++
        }
      }
      for (let c = 0; c < 3; c++) hex += Math.round(n ? sum[c] / n : 0).toString(16).padStart(2, '0')
    }
  }
  return hex
}

/** Mayor diferencia de un canal entre dos firmas de color (0–255); infinita si no son comparables. */
export function colorDistance(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY
  let max = 0
  for (let i = 0; i < a.length; i += 2) max = Math.max(max, Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)))
  return max
}

export function statsFromGray(gray: ArrayLike<number>): ImageStats {
  const n = gray.length
  let sum = 0
  let bright = 0
  for (let i = 0; i < n; i++) {
    sum += gray[i]
    if (gray[i] > 60) bright++
  }
  const mean = sum / n
  let varSum = 0
  for (let i = 0; i < n; i++) varSum += (gray[i] - mean) ** 2
  let hex = ''
  for (let i = 0; i < n; i += 4) {
    let nibble = 0
    for (let k = 0; k < 4; k++) nibble = (nibble << 1) | (i + k < n && gray[i + k] > mean ? 1 : 0)
    hex += nibble.toString(16)
  }
  return { mean, std: Math.sqrt(varSum / n), brightFraction: bright / n, phash: hex }
}

export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY
  let d = 0
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (x) {
      d += x & 1
      x >>= 1
    }
  }
  return d
}

/**
 * Imagen vacía o defectuosa. De noche una escena oscura es correcta si tiene luces o contraste;
 * lo defectuoso es una imagen uniforme (lienzo sin dibujar, negro total o color plano).
 */
export function emptinessProblem(s: ImageStats, night: boolean): string | null {
  if (night) {
    if (s.std < 2 && s.brightFraction < 0.0005) return `imagen nocturna uniforme, sin luces (media ${s.mean.toFixed(1)}, desviación ${s.std.toFixed(1)})`
    return null
  }
  if (s.std < 3) return `imagen uniforme (media ${s.mean.toFixed(1)}, desviación ${s.std.toFixed(1)})`
  if (s.mean < 15) return `imagen diurna casi negra (media ${s.mean.toFixed(1)})`
  return null
}

/** Clave de contenido: dos solicitudes con la misma clave deben producir la misma imagen (reutilizable). */
export function visualKey(s: VisualState): string {
  return JSON.stringify(s)
}

const far = (a: number[], b: number[], tol: number) => Math.hypot(...a.map((v, i) => v - b[i])) > tol

/**
 * Diferencias que obligan a que la imagen cambie: otra cámara, otro terreno, otra vista, día/noche o la capa
 * de acumulación. Cambios sutiles (mejoras de drenaje, intensidad de lluvia vista desde lejos, modo del
 * quincho) pueden producir la misma huella y no se tratan como duplicado inesperado.
 *
 * La misma cámara 3D en el otro terreno no obliga a que la imagen cambie: las vistas interiores de la vivienda
 * (por ejemplo, el walking closet, sin ventanas) son iguales en A y en B, aunque la posición de la cámara en el
 * mundo sea otra. Esas coincidencias se informan como diferencia sutil.
 */
export function strongDifferences(a: VisualState, aPose: CameraPose | null, b: VisualState, bPose: CameraPose | null): string[] {
  const out: string[] = []
  const sameShotOtherTerrain = a.scenarioId !== b.scenarioId && a.view === '3d' && b.view === '3d' && a.preset === b.preset
  if (a.scenarioId !== b.scenarioId && !sameShotOtherTerrain) out.push('terreno')
  if (a.view !== b.view) out.push('vista')
  if (a.view === '3d' && b.view === '3d') {
    if (a.night !== b.night) out.push('día/noche')
    if (a.rainLayer !== b.rainLayer) out.push('capa de acumulación')
    if (sameShotOtherTerrain) {
      // La pose en el mundo cambia con el terreno; la cámara pedida es la misma.
    } else if (aPose && bPose && (far(aPose.pos, bPose.pos, 0.5) || far(aPose.target, bPose.target, 0.5))) out.push('cámara')
    else if (!aPose || !bPose) {
      if (a.preset !== b.preset) out.push('cámara')
    }
  }
  return out
}

export interface CaptureFingerprint {
  requestId: string
  label: string
  state: VisualState
  pose: CameraPose | null
  phash: string
  /** Firma de color (`colorSignature`); sin ella solo se compara la luminancia. */
  color?: string | null
}

export type DuplicateVerdict =
  | { kind: 'none' }
  | { kind: 'intentional' | 'minor'; against: CaptureFingerprint; distance: number }
  | { kind: 'unexpected'; against: CaptureFingerprint; distance: number; differences: string[]; frozen: boolean }

/**
 * Compara una captura nueva con las anteriores del documento. Dos capturas son la misma imagen si coinciden la
 * huella de luminancia (hasta DUPLICATE_BITS) y, cuando ambas la tienen, la firma de color (hasta COLOR_TOLERANCE).
 * Misma imagen con el mismo estado: intencional.
 * Misma imagen con diferencias que deberían verse: inesperado (si es la inmediatamente anterior, congelada).
 */
export function judgeDuplicate(current: CaptureFingerprint, previous: CaptureFingerprint[]): DuplicateVerdict {
  let minor: DuplicateVerdict = { kind: 'none' }
  for (let i = previous.length - 1; i >= 0; i--) {
    const p = previous[i]
    const d = hamming(current.phash, p.phash)
    if (d > DUPLICATE_BITS) continue
    if (current.color && p.color && colorDistance(current.color, p.color) > COLOR_TOLERANCE) continue
    const differences = strongDifferences(current.state, current.pose, p.state, p.pose)
    if (differences.length) return { kind: 'unexpected', against: p, distance: d, differences, frozen: i === previous.length - 1 }
    if (visualKey(current.state) === visualKey(p.state)) return { kind: 'intentional', against: p, distance: d }
    if (minor.kind === 'none') minor = { kind: 'minor', against: p, distance: d }
  }
  return minor
}
