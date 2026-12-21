// Validación de maniobrabilidad del estacionamiento (sin React ni Three.js).
// Modelo cinemático simplificado: el vehículo entra desde el acceso, gira con su radio mínimo,
// recorre el pasillo y estaciona de frente en un cajón. La salida es la misma trayectoria en reversa.
// Se comprueba que toda la huella quede dentro de la zona transitable y no toque los vehículos
// estacionados en los demás cajones. No modela dinámica, neumáticos ni normativa.

export interface VehicleSpec {
  id: 'car' | 'suv' | 'pickup'
  label: string
  /** Largo y ancho totales, en metros. */
  length: number
  width: number
  /** Radio de giro mínimo (referencia), en metros. */
  minRadius: number
}

/** Vehículos de referencia. Medidas aproximadas de categoría, no de un modelo específico. */
export const VEHICLES: VehicleSpec[] = [
  { id: 'car', label: 'Automóvil', length: 4.4, width: 1.8, minRadius: 5.5 },
  { id: 'suv', label: 'SUV', length: 4.7, width: 1.9, minRadius: 5.9 },
  { id: 'pickup', label: 'Camioneta', length: 5.3, width: 1.95, minRadius: 6.4 },
]

export interface P2 {
  x: number
  z: number
}

export interface Box {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Pose de la trayectoria: centro del vehículo y dirección de avance (vector unitario). */
interface Pose {
  c: P2
  h: P2
}

export interface ParkingLayout {
  /** Ancho y fondo del conjunto de estacionamientos (coordenadas locales). */
  width: number
  /** Profundidad del pasillo de maniobra (franja entre el acceso y los cajones). */
  aisle: number
  /** Profundidad del cajón. */
  slotDepth: number
  slotWidth: number
  /** Margen lateral entre el borde del conjunto y el primer cajón. */
  margin: number
  slots: number
  /** Posición del acceso vehicular sobre el borde del pasillo (coordenada x local). */
  gateX: number
}

/** Huella rectangular del vehículo, centrada en c, con dirección h. */
export function footprint(p: Pose, L: number, W: number): P2[] {
  const px = -p.h.z
  const pz = p.h.x
  const fx = (p.h.x * L) / 2
  const fz = (p.h.z * L) / 2
  const sx = (px * W) / 2
  const sz = (pz * W) / 2
  return [
    { x: p.c.x + fx + sx, z: p.c.z + fz + sz },
    { x: p.c.x + fx - sx, z: p.c.z + fz - sz },
    { x: p.c.x - fx - sx, z: p.c.z - fz - sz },
    { x: p.c.x - fx + sx, z: p.c.z - fz + sz },
  ]
}

function inBox(pt: P2, b: Box, eps = 1e-6) {
  return pt.x >= b.x0 - eps && pt.x <= b.x1 + eps && pt.z >= b.z0 - eps && pt.z <= b.z1 + eps
}

/** Muestras de una huella: vértices, centros de lados y centro. */
function samples(poly: P2[]): P2[] {
  const out: P2[] = [...poly]
  for (let i = 0; i < 4; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % 4]
    out.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
  }
  out.push({ x: poly.reduce((s, p) => s + p.x, 0) / 4, z: poly.reduce((s, p) => s + p.z, 0) / 4 })
  return out
}

/** Intersección de dos polígonos convexos (separación por ejes, SAT). */
export function polygonsOverlap(a: P2[], b: P2[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      const q = poly[(i + 1) % poly.length]
      const nx = -(q.z - p.z)
      const nz = q.x - p.x
      const pa = a.map((v) => v.x * nx + v.z * nz)
      const pb = b.map((v) => v.x * nx + v.z * nz)
      if (Math.max(...pa) < Math.min(...pb) - 1e-9 || Math.max(...pb) < Math.min(...pa) - 1e-9) return false
    }
  }
  return true
}

/** Trayectoria de entrada de frente a un cajón: recta, arco derecho de 90°, recta en el pasillo, arco izquierdo de 90° y recta final. */
export function entryPath(gateX: number, slotCenterX: number, slotDepth: number, slotZ0: number, L: number, R: number, zc: number): Pose[] {
  const poses: Pose[] = []
  const zs = zc - R
  // Acercamiento desde la calle (hasta 3 m antes del punto de giro)
  for (let z = zs - 3; z < zs; z += 0.1) poses.push({ c: { x: gateX, z }, h: { x: 0, z: 1 } })
  // Arco derecho: de avanzar en +z a avanzar en +x
  const c1 = { x: gateX + R, z: zs }
  for (let k = 0; k <= 16; k++) {
    const phi = (k / 16) * (Math.PI / 2)
    poses.push({ c: { x: c1.x - R * Math.cos(phi), z: c1.z + R * Math.sin(phi) }, h: { x: Math.sin(phi), z: Math.cos(phi) } })
  }
  // Recta en el pasillo hasta quedar frente al cajón
  const xStart = gateX + R
  const xEnd = slotCenterX - R
  for (let x = xStart; x <= xEnd; x += 0.1) poses.push({ c: { x, z: zc }, h: { x: 1, z: 0 } })
  // Arco izquierdo: de avanzar en +x a avanzar en +z
  const c2 = { x: xEnd, z: zc + R }
  for (let k = 0; k <= 16; k++) {
    const phi = (k / 16) * (Math.PI / 2)
    poses.push({ c: { x: c2.x + R * Math.sin(phi), z: c2.z - R * Math.cos(phi) }, h: { x: Math.cos(phi), z: Math.sin(phi) } })
  }
  // Entrada recta al cajón, con la nariz junto al fondo
  const zT = slotZ0 + slotDepth - 0.1 - L / 2
  for (let z = zc + R; z <= zT; z += 0.1) poses.push({ c: { x: slotCenterX, z }, h: { x: 0, z: 1 } })
  return poses
}

export interface ManeuverResult {
  vehicle: VehicleSpec['id']
  slot: number
  feasible: boolean
  /** Cota de giro (zc) que cumple, si existe. */
  zc: number | null
  /** Trayectoria encontrada, para dibujarla en 2D. */
  path: Pose[] | null
}

/** Comprueba una trayectoria completa frente al espacio transitable y a los vehículos estacionados. */
function pathFeasible(poses: Pose[], v: VehicleSpec, drivable: Box[], target: Box, parked: P2[][]): boolean {
  for (const p of poses) {
    const poly = footprint(p, v.length, v.width)
    for (const pt of samples(poly)) {
      const ok = drivable.some((b) => inBox(pt, b)) || inBox(pt, target)
      if (!ok) return false
    }
    for (const car of parked) if (polygonsOverlap(poly, car)) return false
  }
  return true
}

/** Huellas de los pilares negros traseros: uno en cada límite de cajón, junto al fondo del cajón (Scene.tsx, 0,14 m). */
export function pillarFootprints(layout: ParkingLayout): P2[][] {
  const { slots, slotWidth, margin, aisle, slotDepth } = layout
  const h = 0.07
  const z = aisle + slotDepth + 0.12
  return Array.from({ length: slots + 1 }, (_, k) => {
    const x = margin + k * slotWidth
    return [
      { x: x - h, z: z - h },
      { x: x + h, z: z - h },
      { x: x + h, z: z + h },
      { x: x - h, z: z + h },
    ]
  })
}

/**
 * Evalúa cada cajón para cada tipo de vehículo, con los demás cajones ocupados.
 * El acceso entra por el borde del pasillo (z = 0) en `gateX`.
 */
export function evaluateParking(layout: ParkingLayout, vehicles: VehicleSpec[] = VEHICLES): ManeuverResult[] {
  const { width, aisle, slotDepth, slotWidth, margin, slots, gateX } = layout
  const band: Box = { x0: 0, z0: 0, x1: width, z1: aisle }
  // Acceso vehicular frente al terreno: ancho del portón (5 m) hacia la calle
  const approach: Box = { x0: gateX - 2.5, z0: -14, x1: gateX + 2.5, z1: 0 }
  const out: ManeuverResult[] = []
  const pillars: P2[][] = pillarFootprints(layout)
  for (const v of vehicles) {
    for (let k = 0; k < slots; k++) {
      const cx = margin + (k + 0.5) * slotWidth
      const target: Box = { x0: margin + k * slotWidth, z0: aisle, x1: margin + (k + 1) * slotWidth, z1: aisle + slotDepth }
      // Obstáculos: pilares traseros (uno por límite de cajón) y otros cajones ocupados por vehículos del mismo tipo
      const parked: P2[][] = [...pillars]
      for (let j = 0; j < slots; j++) {
        if (j === k) continue
        const jx = margin + (j + 0.5) * slotWidth
        const zT = aisle + slotDepth - 0.1 - v.length / 2
        parked.push(footprint({ c: { x: jx, z: zT }, h: { x: 0, z: 1 } }, v.length, v.width))
      }
      let best: ManeuverResult = { vehicle: v.id, slot: k, feasible: false, zc: null, path: null }
      const R = v.minRadius
      for (let zc = v.width / 2 + 0.05; zc <= aisle - v.width / 2 - 0.05 + 1e-9; zc += 0.05) {
        if (zc - R < -3) continue
        // Cajones a la izquierda del acceso: se calcula la trayectoria espejada y luego se refleja.
        const mirrored = cx < gateX
        const cxp = mirrored ? 2 * gateX - cx : cx
        let poses = entryPath(gateX, cxp, slotDepth, aisle, v.length, R, zc)
        if (mirrored) poses = poses.map((q) => ({ c: { x: 2 * gateX - q.c.x, z: q.c.z }, h: { x: -q.h.x, z: q.h.z } }))
        if (pathFeasible(poses, v, [band, approach], target, parked)) {
          best = { vehicle: v.id, slot: k, feasible: true, zc: Number(zc.toFixed(2)), path: poses }
          break
        }
      }
      out.push(best)
    }
  }
  return out
}

/** Menor profundidad de pasillo que permite todas las maniobras, buscada entre `from` y `to`. */
export function minAisleDepth(base: ParkingLayout, from = 6, to = 16, step = 0.25, vehicles: VehicleSpec[] = VEHICLES): number | null {
  for (let a = from; a <= to + 1e-9; a += step) {
    const res = evaluateParking({ ...base, aisle: a }, vehicles)
    if (res.every((r) => r.feasible)) return Number(a.toFixed(2))
  }
  return null
}

// ---------------------------------------------------------------------------
// Conjunto longitudinal: cajones en fila paralela al cierre lateral, pasillo perpendicular a la fila.
// Coordenadas locales del conjunto (igual que computeParking): x = longitud (0..length), z = profundidad
// (pasillo 0..aisle; cajones aisle..depth). El acceso entra por el extremo x = 0 (dir +1) o x = length (dir -1).
// El carril de acceso se encuentra en z = laneZ. El vehículo avanza por el carril, gira hacia los cajones
// con su radio mínimo y estaciona de frente. La salida es la misma trayectoria en reversa.
// ---------------------------------------------------------------------------

export interface LongitudinalLayout {
  length: number
  depth: number
  aisle: number
  slotDepth: number
  slotWidth: number
  margin: number
  slots: number
  laneZ: number
  dir: 1 | -1
}

/** Posición del carril de acceso dentro del pasillo, en coordenadas locales (m desde el borde exterior del pasillo). */
export const LANE_Z = 2

/** Maniobra frontal delante de los primeros cajones (fuera del conjunto cubierto), en coordenadas locales. */
export const FRONT_APRON = { x0: -4.5, x1: 0, z0: 0, z1: 10 }
/** Carril de acceso desde la calle, en coordenadas locales (franja de 5 m centrada en el carril). */
export const LANE_HALF_WIDTH = 2.5

/** Trayectorias de cada vehículo hacia el cajón k, en la orientación de acceso +1 (la otra se refleja). */
function longitudinalPath(L: LongitudinalLayout, v: VehicleSpec, k: number): { poses: Pose[]; zFinal: number } | null {
  const xk = L.margin + (k + 0.5) * L.slotWidth
  const R = v.minRadius
  const zFinal = L.depth - 0.1 - v.length / 2
  const zArc = L.laneZ + R
  if (zArc > zFinal) return null
  const xt = xk - R
  const poses: Pose[] = []
  // Recta por el carril, desde antes del giro
  for (let x = xt - 8; x < xt; x += 0.1) poses.push({ c: { x, z: L.laneZ }, h: { x: 1, z: 0 } })
  // Arco de 90° hacia los cajones (de avanzar en +x a avanzar en +z)
  for (let i = 0; i <= 24; i++) {
    const phi = (i / 24) * (Math.PI / 2)
    poses.push({ c: { x: xt + R * Math.sin(phi), z: L.laneZ + R - R * Math.cos(phi) }, h: { x: Math.cos(phi), z: Math.sin(phi) } })
  }
  // Recta final hasta quedar dentro del cajón, con la nariz junto al fondo
  for (let z = zArc; z <= zFinal; z += 0.1) poses.push({ c: { x: xk, z }, h: { x: 0, z: 1 } })
  return { poses, zFinal }
}

/** Obstáculos del conjunto: pilares del fondo (uno por límite de cajón) y vehículos estacionados en los demás cajones. */
function longitudinalObstacles(L: LongitudinalLayout, v: VehicleSpec, k: number): P2[][] {
  const out: P2[][] = []
  const h = 0.07
  for (let j = 0; j <= L.slots; j++) {
    const x = L.margin + j * L.slotWidth
    const z = L.depth + 0.12
    out.push([
      { x: x - h, z: z - h },
      { x: x + h, z: z - h },
      { x: x + h, z: z + h },
      { x: x - h, z: z + h },
    ])
  }
  const zT = L.depth - 0.1 - v.length / 2
  for (let j = 0; j < L.slots; j++) {
    if (j === k) continue
    const xj = L.margin + (j + 0.5) * L.slotWidth
    out.push(footprint({ c: { x: xj, z: zT }, h: { x: 0, z: 1 } }, v.length, v.width))
  }
  return out
}

/** Evalúa cada cajón con cada tipo de vehículo en el conjunto longitudinal. Devuelve trayectorias en coordenadas locales. */
export function evaluateLongitudinal(L: LongitudinalLayout, vehicles: VehicleSpec[] = VEHICLES): ManeuverResult[] {
  const drivable: Box[] = [
    { x0: -30, z0: L.laneZ - LANE_HALF_WIDTH, x1: 0, z1: L.laneZ + LANE_HALF_WIDTH },
    { x0: FRONT_APRON.x0, z0: FRONT_APRON.z0, x1: FRONT_APRON.x1, z1: FRONT_APRON.z1 },
    { x0: 0, z0: 0, x1: L.length, z1: L.aisle },
    { x0: 0, z0: L.aisle, x1: L.length, z1: L.depth },
  ]
  const out: ManeuverResult[] = []
  for (const v of vehicles) {
    for (let k = 0; k < L.slots; k++) {
      const xk = L.margin + (k + 0.5) * L.slotWidth
      const target: Box = { x0: L.margin + k * L.slotWidth, z0: L.aisle, x1: L.margin + (k + 1) * L.slotWidth, z1: L.depth }
      const path = longitudinalPath(L, v, k)
      let best: ManeuverResult = { vehicle: v.id, slot: k, feasible: false, zc: null, path: null }
      if (path) {
        const obstacles = longitudinalObstacles(L, v, k)
        const ok = path.poses.every((p) => {
          const poly = footprint(p, v.length, v.width)
          for (const pt of samples(poly)) {
            if (!(drivable.some((b) => inBox(pt, b)) || inBox(pt, target))) return false
          }
          return !obstacles.some((o) => polygonsOverlap(poly, o))
        })
        if (ok) best = { vehicle: v.id, slot: k, feasible: true, zc: Number((L.laneZ + v.minRadius).toFixed(2)), path: path.poses }
      }
      void xk
      out.push(best)
    }
  }
  return out
}

/** Menor profundidad de pasillo (m) que permite todas las maniobras, con el carril en `laneZ`. */
export function minLongitudinalAisle(base: LongitudinalLayout, from = 4, to = 9, step = 0.1): number | null {
  for (let a = from; a <= to + 1e-9; a += step) {
    const L = { ...base, aisle: Number(a.toFixed(2)), depth: Number((a + base.slotDepth).toFixed(2)) }
    if (evaluateLongitudinal(L).every((r) => r.feasible)) return L.aisle
  }
  return null
}
