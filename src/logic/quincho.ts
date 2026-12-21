// Distribución del quincho: fuente única de posiciones y medidas para la escena, la ficha y la validación.
// Coordenadas locales del quincho: x = 0 es el frente abierto hacia la piscina; x = w es el muro posterior
// parcial (cocina y parrilla); z = 0 y z = d son los laterales, abiertos. Medidas provisionales.

export interface Rect {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Medidas de referencia del quincho (provisionales, ver DESIGN_DECISIONS.md). */
export const QUINCHO_HEIGHTS = {
  /** Altura libre en el frente abierto (borde bajo de la cubierta). */
  eave: 2.75,
  /** Altura de la cumbrera, en el muro posterior. */
  ridge: 3.05,
  /** Altura de la cubierta de madera interior: el cielo queda bajo la cubierta metálica. */
  ceiling: 2.7,
}

/** Altura del muro posterior parcial, sobre la zona de cocina. */
export const QUINCHO_WALL_HEIGHT = 2.6
/** Largo del muro posterior parcial, a lo largo de z (desde el lateral z = 0). */
export const QUINCHO_WALL_LENGTH = 4.0

export const QUINCHO_LAYOUT = {
  /** Mesón de preparación con muebles inferiores (incluye parrilla y lavaplatos empotrados). */
  counter: { x0: 5.2, z0: 0.3, x1: 5.9, z1: 3.2 } as Rect,
  grill: { x0: 5.25, z0: 1.7, x1: 5.85, z1: 2.5 } as Rect,
  sink: { x0: 5.3, z0: 0.75, x1: 5.8, z1: 1.2 } as Rect,
  /** Campana sobre la parrilla y chimenea que sube hasta la cubierta. */
  hood: { x0: 5.2, z0: 1.6, x1: 5.9, z1: 2.6 } as Rect,
  chimney: { x0: 5.5, z0: 2.0, x1: 5.75, z1: 2.25 } as Rect,
  fridge: { x0: 5.25, z0: 3.25, x1: 5.85, z1: 3.85 } as Rect,
  /** Despensa alta contra el muro posterior. */
  pantry: { x0: 5.25, z0: 3.95, x1: 5.85, z1: 4.8 } as Rect,
  /** Mesa rectangular de madera: 1,0 × 2,6 m. */
  table: { x0: 1.7, z0: 1.2, x1: 2.7, z1: 3.8 } as Rect,
  /** Sillas de 0,5 × 0,5 m (incluye respaldo): 3 por lado largo y 1 por cabecera (8 en total). */
  chairs: [
    { x0: 2.73, z0: 1.45, x1: 3.23, z1: 1.95 },
    { x0: 2.73, z0: 2.25, x1: 3.23, z1: 2.75 },
    { x0: 2.73, z0: 3.05, x1: 3.23, z1: 3.55 },
    { x0: 1.17, z0: 1.45, x1: 1.67, z1: 1.95 },
    { x0: 1.17, z0: 2.25, x1: 1.67, z1: 2.75 },
    { x0: 1.17, z0: 3.05, x1: 1.67, z1: 3.55 },
    { x0: 1.95, z0: 0.5, x1: 2.45, z1: 1.0 },
    { x0: 1.95, z0: 4.0, x1: 2.45, z1: 4.5 },
  ] as Rect[],
  /** Pilares de esquina (la sección de acero y la de madera coinciden en planta). */
  posts: [
    { x0: 0, z0: 0, x1: 0.2, z1: 0.2 },
    { x0: 0, z0: 4.8, x1: 0.2, z1: 5 },
    { x0: 5.8, z0: 0, x1: 6, z1: 0.2 },
    { x0: 5.8, z0: 4.8, x1: 6, z1: 5 },
  ] as Rect[],
  /** Muro posterior parcial, sobre la zona de cocina. */
  wall: { x0: 5.93, z0: 0, x1: 6.07, z1: QUINCHO_WALL_LENGTH } as Rect,
  /** Televisión montada sobre el mesón, bajo la cubierta. */
  tv: { x0: 5.93, z0: 0.5, x1: 5.98, z1: 1.4 } as Rect,
  /** Luminarias colgantes sobre el comedor (centros en z). */
  pendantZ: [1.7, 2.5, 3.3],
  pendantX: 2.2,
}

/** Capacidad del comedor según las sillas de la distribución. */
export function quinchoChairCount() {
  return QUINCHO_LAYOUT.chairs.length
}

export const rectOverlap = (a: Rect, b: Rect) => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.z0 < b.z1 - 1e-6 && b.z0 < a.z1 - 1e-6
const inside = (r: Rect, outer: Rect) => r.x0 >= outer.x0 - 1e-6 && r.x1 <= outer.x1 + 1e-6 && r.z0 >= outer.z0 - 1e-6 && r.z1 <= outer.z1 + 1e-6

/**
 * Comprueba que el mobiliario, la parrilla, el mesón y los pilares quepan dentro de la planta
 * y no se superpongan en el piso. Los elementos empotrados (parrilla y lavaplatos) deben quedar dentro del mesón.
 */
export function quinchoLayoutIssues(w: number, d: number): string[] {
  const L = QUINCHO_LAYOUT
  const plan: [string, Rect][] = [
    ['mesón', L.counter],
    ['refrigerador', L.fridge],
    ['despensa', L.pantry],
    ['mesa', L.table],
    ...L.chairs.map((c, i) => [`silla ${i + 1}`, c] as [string, Rect]),
    ...L.posts.map((p, i) => [`pilar ${i + 1}`, p] as [string, Rect]),
  ]
  const issues: string[] = []
  const bounds: Rect = { x0: 0, z0: 0, x1: w, z1: d }
  for (const [name, r] of plan) if (!inside(r, bounds)) issues.push(`${name} sale de la planta`)
  for (let i = 0; i < plan.length; i++) {
    for (let j = i + 1; j < plan.length; j++) {
      if (rectOverlap(plan[i][1], plan[j][1])) issues.push(`${plan[i][0]} se superpone con ${plan[j][0]}`)
    }
  }
  for (const [name, r] of [
    ['parrilla', L.grill],
    ['lavaplatos', L.sink],
  ] as [string, Rect][]) {
    if (!inside(r, L.counter)) issues.push(`${name} no queda dentro del mesón`)
  }
  // Circulación: espacio libre entre el comedor y el mesón (mínimo 0,9 m)
  const gapToCounter = L.counter.x0 - Math.max(...L.chairs.map((c) => c.x1))
  if (gapToCounter < 0.9) issues.push('circulación entre comedor y mesón menor a 0,9 m')
  const gapFront = Math.min(...L.chairs.map((c) => c.x0))
  if (gapFront < 0.9) issues.push('circulación frente al comedor menor a 0,9 m')
  return issues
}

// ---------------------------------------------------------------------------
// Iluminación del quincho (propuesta provisional). Fuente única de cantidades, temperaturas y modos.
// ---------------------------------------------------------------------------

export type QuinchoMode = 'reunion' | 'preparacion' | 'ambiente'

export const QUINCHO_MODES: QuinchoMode[] = ['reunion', 'preparacion', 'ambiente']

export const QUINCHO_MODE_LABELS: Record<QuinchoMode, string> = {
  reunion: 'Modo reunión',
  preparacion: 'Modo preparación',
  ambiente: 'Modo ambiente',
}

/** Intensidad relativa de cada grupo de luminarias en cada modo (1 = plena). Solo aplica de noche. */
export const QUINCHO_MODE_LEVELS: Record<QuinchoMode, { general: number; kitchen: number; pendants: number; ambient: number }> = {
  reunion: { general: 1, kitchen: 0, pendants: 1, ambient: 1 },
  preparacion: { general: 1, kitchen: 1.6, pendants: 0.4, ambient: 0.4 },
  ambiente: { general: 0.3, kitchen: 0, pendants: 0.35, ambient: 1 },
}

export const QUINCHO_LIGHTING = {
  /** Focos generales en el cielo, distribuidos sobre la zona de circulación. */
  generalCount: 6,
  generalKelvin: 3000,
  /** Lámparas colgantes sobre el comedor (cantidad tomada de la distribución). */
  pendantKelvin: 2700,
  /** Iluminación funcional de cocina y parrilla. */
  kitchenCount: 3,
  kitchenKelvin: 4000,
  /** Tiras LED indirectas en el cielo y las vigas. */
  ambientKelvin: 2700,
  /** Balizas bajas en el frente, hacia la terraza. */
  exteriorCount: 2,
}

export const QUINCHO_PENDANT_COUNT = QUINCHO_LAYOUT.pendantZ.length
