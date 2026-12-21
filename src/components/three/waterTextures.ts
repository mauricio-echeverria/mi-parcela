// Texturas procedurales del agua y del vaso de la piscina. Se generan una sola vez (sin archivos externos)
// y se reutilizan en todas las instancias. Los mapas de normales y de cáusticas son teselables.

import * as THREE from 'three'

const N = 256
const TILE = 128

export interface WaterTextures {
  /** Normales de ondulación (RGB, teselable). */
  normal: THREE.DataTexture
  /** Redes de cáusticas en escala de grises (teselable). Se suman con mezcla aditiva. */
  caustic: THREE.DataTexture
  /** Baldosas blancas con junta azul claro. */
  tile: THREE.DataTexture
  /** Halo radial de las luminarias sumergidas. */
  glow: THREE.DataTexture
}

let cache: WaterTextures | null = null

/** Ondas de baja frecuencia con frecuencias enteras (así el mapa se repite sin costuras). */
const WAVES: [number, number, number, number][] = [
  [2, 1, 0.8, 0.2],
  [-1, 3, 0.6, 1.3],
  [3, -2, 0.5, 2.1],
  [4, 4, 0.35, 0.7],
  [-5, 2, 0.25, 1.9],
  [6, -5, 0.2, 0.4],
]

function height(x: number, y: number): number {
  let h = 0
  for (const [fx, fy, a, p] of WAVES) h += a * Math.cos(2 * Math.PI * (fx * x + fy * y) + p)
  return h
}

function normalMap(): THREE.DataTexture {
  const H = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = height(x / N, y / N)
  const data = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const hl = H[y * N + ((x - 1 + N) % N)]
      const hr = H[y * N + ((x + 1) % N)]
      const hd = H[((y - 1 + N) % N) * N + x]
      const hu = H[((y + 1) % N) * N + x]
      const nx = -(hr - hl) * 5
      const ny = -(hu - hd) * 5
      const len = Math.hypot(nx, ny, 1)
      const i = (y * N + x) * 4
      data[i] = Math.round((nx / len) * 127.5 + 127.5)
      data[i + 1] = Math.round((ny / len) * 127.5 + 127.5)
      data[i + 2] = Math.round((1 / len) * 127.5 + 127.5)
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** Hash determinista para celdas de Worley (coordenadas enteras, con envoltura). */
function hash(i: number, j: number, P: number): [number, number] {
  const a = ((i % P) + P) % P
  const b = ((j % P) + P) % P
  const s1 = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  const s2 = Math.sin(a * 269.5 + b * 183.3) * 43758.5453
  return [s1 - Math.floor(s1), s2 - Math.floor(s2)]
}

/** Redes de cáusticas: bordes entre celdas de Worley, donde la distancia a los dos puntos más cercanos es casi igual. */
function causticMap(): THREE.DataTexture {
  const P = 6
  const data = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const px = (x / N) * P
      const py = (y / N) * P
      const ci = Math.floor(px)
      const cj = Math.floor(py)
      let d1 = 1e9
      let d2 = 1e9
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const [rx, ry] = hash(ci + di, cj + dj, P)
          const fx = ci + di + 0.15 + 0.7 * rx
          const fy = cj + dj + 0.15 + 0.7 * ry
          const d = Math.hypot(px - fx, py - fy)
          if (d < d1) {
            d2 = d1
            d1 = d
          } else if (d < d2) d2 = d
        }
      }
      const edge = Math.max(0, 1 - (d2 - d1) * 7)
      const v = Math.round(255 * Math.pow(edge, 3))
      const i = (y * N + x) * 4
      data[i] = data[i + 1] = data[i + 2] = v
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.needsUpdate = true
  return t
}

/** Baldosa blanca con junta de 4 % del lado y leve variación tonal. */
function tileMap(): THREE.DataTexture {
  const data = new Uint8Array(TILE * TILE * 4)
  const joint = Math.round(TILE * 0.04)
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const edge = x < joint || y < joint
      const shade = 246 + Math.round(4 * Math.sin(x * 0.7 + y * 0.45))
      const i = (y * TILE + x) * 4
      if (edge) {
        data[i] = 150
        data[i + 1] = 205
        data[i + 2] = 215
      } else {
        data[i] = shade
        data[i + 1] = Math.min(255, shade)
        data[i + 2] = 250
      }
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, TILE, TILE, THREE.RGBAFormat)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.needsUpdate = true
  return t
}

/** Halo radial (1 en el centro, 0 en el borde), usado de forma aditiva. */
function glowMap(): THREE.DataTexture {
  const S = 64
  const data = new Uint8Array(S * S * 4)
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot((x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5) * 2
      const v = Math.round(255 * Math.max(0, 1 - r) ** 2)
      const i = (y * S + x) * 4
      data[i] = data[i + 1] = data[i + 2] = v
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** Devuelve los mapas del agua, creándolos la primera vez. */
export function getWaterTextures(): WaterTextures {
  if (!cache) cache = { normal: normalMap(), caustic: causticMap(), tile: tileMap(), glow: glowMap() }
  return cache
}
