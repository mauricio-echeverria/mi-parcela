// Huerto de árboles frutales (propuesta provisional, solo distribución V2).
// Posiciones fijas por terreno, en coordenadas del plano (x este, z norte; la calle está en z = 0).
// Las cantidades, distancias y superficies salen de este archivo; las dimensiones de referencia de cada especie
// (altura, copa, floración y cosecha) son orientativas y deben validarse con el clima, el suelo y las variedades reales.

import type { ElementId, ProjectState, Rect, ScenarioId } from '../types'
import { activeElements, computeAccess, rectArea, rectD, rectW, rectsOverlap, worldFootprint } from './geometry'
import { DRAINAGE_PLAN, interceptRects } from './drainage'
import type { Card, Measure, Row } from './info'
import type { Season } from './vegetation'

export type Growth = 'plantados' | 'crecimiento' | 'adultos'
export const GROWTH_ORDER: Growth[] = ['plantados', 'crecimiento', 'adultos']
export const GROWTH_LABELS: Record<Growth, string> = { plantados: 'Recién plantados', crecimiento: 'En crecimiento', adultos: 'Adultos' }

/** Factores de representación por etapa, relativos a la altura y copa adultas de referencia. Son visuales, no una simulación agrícola. */
export const GROWTH_FACTORS: Record<Growth, { height: number; crown: number; leaves: number; fruit: number; flowers: number; trunk: number }> = {
  plantados: { height: 0.35, crown: 0.35, leaves: 0.4, fruit: 0, flowers: 0.15, trunk: 0.55 },
  crecimiento: { height: 0.65, crown: 0.65, leaves: 0.8, fruit: 0.2, flowers: 0.6, trunk: 0.8 },
  adultos: { height: 1, crown: 1, leaves: 1, fruit: 1, flowers: 1, trunk: 1 },
}

export const ORCHARD_SPACING = 5

export type OrchardGroup = 'cítricos' | 'caducifolios' | 'semicaducifolios'
export type LeafShape = 'elíptica' | 'lanceolada' | 'ovada' | 'lobulada' | 'estrecha'
export type CrownShape = 'globosa' | 'vaso' | 'piramidal' | 'abierta' | 'multitallo'
export type FruitShape = 'esfera' | 'oval' | 'achatada' | 'pera' | 'elipsoide'

export interface FruitSpec {
  shape: FruitShape
  color: string
  /** Diámetro representado en el modelo (m). Mayor que el real para verlo a distancia. */
  modelDiameter: number
  /** Tamaño real orientativo del fruto. */
  sizeText: string
  seasons: Season[]
}

export interface OrchardSpecies {
  id: string
  name: string
  latin: string
  group: OrchardGroup
  evergreen: boolean
  heightAdult: string
  /** Altura adulta representada (m). */
  heightAdultM: number
  crownAdult: string
  /** Radio de copa adulta de referencia (m). Con 5 m de separación, ningún par de radios supera 2,5 m. */
  crownRadius: number
  crownShape: CrownShape
  stems: number
  trunk: string
  leafShape: LeafShape
  /** Dos tonos por estación (sombra y luz). Las caducas brotan en primavera y cambian de color en otoño. */
  leafColors: Record<Season, [string, string]>
  flowering: Season[]
  flowerColor: string | null
  flowerText: string
  fruit: FruitSpec | null
  harvestText: string
  water: string
  roots: string
  pets: 'segura' | 'precaución'
  petNote: string
  maintenance: string
}

const fol = (p: [string, string], v: [string, string], o: [string, string], i: [string, string]): Record<Season, [string, string]> => ({
  primavera: p,
  verano: v,
  otoño: o,
  invierno: i,
})

export const ORCHARD_SPECIES: Record<string, OrchardSpecies> = {
  limonero: {
    id: 'limonero',
    name: 'Limonero',
    latin: 'Citrus × limon',
    group: 'cítricos',
    evergreen: true,
    heightAdult: '3 a 4 m',
    heightAdultM: 3.5,
    crownAdult: '3 a 4 m',
    crownRadius: 1.8,
    crownShape: 'globosa',
    stems: 1,
    trunk: '#b5a08a',
    leafShape: 'elíptica',
    leafColors: fol(['#8cc56a', '#72b055'], ['#3d7f3a', '#2f6b31'], ['#3b7536', '#2d6630'], ['#336d34', '#285c2b']),
    flowering: ['primavera'],
    flowerColor: '#fbfbf4',
    flowerText: 'Primavera; flores blancas y muy perfumadas',
    fruit: { shape: 'oval', color: '#f2d43a', modelDiameter: 0.14, sizeText: '5 a 7 cm', seasons: ['invierno', 'primavera'] },
    harvestText: 'Invierno y primavera (según variedad)',
    water: 'Media a alta; sensible al encharcamiento',
    roots: 'Superficiales; mantener 2 m de pavimentos',
    pets: 'precaución',
    petNote: 'Aceites de hojas y cáscara pueden causar molestias digestivas. Consultar veterinario.',
    maintenance: 'Poda de aclareo tras la cosecha; control de plagas; riego regular.',
  },
  naranjo: {
    id: 'naranjo',
    name: 'Naranjo',
    latin: 'Citrus × sinensis',
    group: 'cítricos',
    evergreen: true,
    heightAdult: '4 a 5 m',
    heightAdultM: 4.0,
    crownAdult: '4 a 5 m',
    crownRadius: 2.2,
    crownShape: 'globosa',
    stems: 1,
    trunk: '#b5a08a',
    leafShape: 'elíptica',
    leafColors: fol(['#8cc56a', '#72b055'], ['#3d7f3a', '#2f6b31'], ['#3b7536', '#2d6630'], ['#336d34', '#285c2b']),
    flowering: ['primavera'],
    flowerColor: '#fbfbf4',
    flowerText: 'Primavera; flores blancas y perfumadas',
    fruit: { shape: 'esfera', color: '#f08a24', modelDiameter: 0.18, sizeText: '7 a 9 cm', seasons: ['invierno'] },
    harvestText: 'Invierno',
    water: 'Media a alta',
    roots: 'Superficiales; mantener 2 m de pavimentos',
    pets: 'precaución',
    petNote: 'Aceites de hojas y cáscara pueden causar molestias digestivas. Consultar veterinario.',
    maintenance: 'Poda de formación y de limpieza; control de plagas; riego regular.',
  },
  mandarino: {
    id: 'mandarino',
    name: 'Mandarino',
    latin: 'Citrus reticulata',
    group: 'cítricos',
    evergreen: true,
    heightAdult: '3 a 4 m',
    heightAdultM: 3.2,
    crownAdult: '3 a 4 m',
    crownRadius: 1.7,
    crownShape: 'globosa',
    stems: 1,
    trunk: '#b5a08a',
    leafShape: 'elíptica',
    leafColors: fol(['#8cc56a', '#72b055'], ['#3d7f3a', '#2f6b31'], ['#3b7536', '#2d6630'], ['#336d34', '#285c2b']),
    flowering: ['primavera'],
    flowerColor: '#fbfbf4',
    flowerText: 'Primavera; flores blancas',
    fruit: { shape: 'achatada', color: '#f5a13a', modelDiameter: 0.14, sizeText: '5 a 6 cm', seasons: ['otoño', 'invierno'] },
    harvestText: 'Otoño e invierno (según variedad)',
    water: 'Media a alta',
    roots: 'Superficiales; mantener 2 m de pavimentos',
    pets: 'precaución',
    petNote: 'Aceites de hojas y cáscara pueden causar molestias digestivas. Consultar veterinario.',
    maintenance: 'Poda ligera; aclareo de frutos; control de plagas.',
  },
  duraznero: {
    id: 'duraznero',
    name: 'Duraznero',
    latin: 'Prunus persica',
    group: 'caducifolios',
    evergreen: false,
    heightAdult: '3 a 4 m',
    heightAdultM: 3.5,
    crownAdult: '4 a 5 m',
    crownRadius: 2.2,
    crownShape: 'vaso',
    stems: 1,
    trunk: '#b8977a',
    leafShape: 'lanceolada',
    leafColors: fol(['#9cc96d', '#86b85a'], ['#5f9a47', '#4f8a3b'], ['#c79a3e', '#b5852f'], ['#8a7a4f', '#7a6b45']),
    flowering: ['primavera'],
    flowerColor: '#f2a7b8',
    flowerText: 'Primavera temprana, antes de la brotación; flores rosadas',
    fruit: { shape: 'esfera', color: '#f4a261', modelDiameter: 0.16, sizeText: '5 a 7 cm', seasons: ['verano'] },
    harvestText: 'Verano (diciembre a febrero)',
    water: 'Media; más exigente en verano y en la fruta',
    roots: 'Moderadas; alejar de tuberías',
    pets: 'precaución',
    petNote: 'Carozos y hojas pueden ser nocivos si los mastican. Consultar veterinario.',
    maintenance: 'Poda anual de fructificación; aclareo de frutos; control de plagas.',
  },
  higuera: {
    id: 'higuera',
    name: 'Higuera',
    latin: 'Ficus carica',
    group: 'caducifolios',
    evergreen: false,
    heightAdult: '3 a 5 m',
    heightAdultM: 3.5,
    crownAdult: '4 a 5 m',
    crownRadius: 2.3,
    crownShape: 'abierta',
    stems: 3,
    trunk: '#c2b29c',
    leafShape: 'lobulada',
    leafColors: fol(['#9fc567', '#8ab454'], ['#6f9a4c', '#5e8a3e'], ['#c9a14a', '#b08535'], ['#8a7a4f', '#7a6b45']),
    flowering: [],
    flowerColor: null,
    flowerText: 'Flor poco visible (la infrutescencia se forma en la axila de la hoja)',
    fruit: { shape: 'pera', color: '#6b3a6e', modelDiameter: 0.12, sizeText: '4 a 6 cm', seasons: ['verano', 'otoño'] },
    harvestText: 'Verano y otoño (según variedad)',
    water: 'Baja a media',
    roots: 'Extensas y superficiales; alejar de pavimentos y muros',
    pets: 'precaución',
    petNote: 'El látex de hojas y ramas puede irritar la piel y las mucosas. Consultar veterinario.',
    maintenance: 'Poda de formación y de limpieza en invierno; retirar brotes de raíz.',
  },
  granado: {
    id: 'granado',
    name: 'Granado',
    latin: 'Punica granatum',
    group: 'semicaducifolios',
    evergreen: false,
    heightAdult: '3 a 4 m',
    heightAdultM: 3.5,
    crownAdult: '3 a 4 m',
    crownRadius: 1.7,
    crownShape: 'multitallo',
    stems: 3,
    trunk: '#b58f72',
    leafShape: 'estrecha',
    leafColors: fol(['#a3c96f', '#8fbb5e'], ['#6c9a4f', '#5c8a44'], ['#c9a24a', '#c0763a'], ['#8a7a4f', '#7a6b45']),
    flowering: ['primavera', 'verano'],
    flowerColor: '#e0493b',
    flowerText: 'Primavera tardía y verano; flores rojo-anaranjadas',
    fruit: { shape: 'esfera', color: '#b5322a', modelDiameter: 0.16, sizeText: '8 a 12 cm', seasons: ['otoño'] },
    harvestText: 'Otoño (marzo a mayo)',
    water: 'Baja a media; tolera suelos secos',
    roots: 'Moderadas',
    pets: 'precaución',
    petNote: 'Semillas y cáscara pueden causar molestias digestivas. Consultar veterinario.',
    maintenance: 'Poda de invierno; retirar brotes de la base; retirar frutos caídos.',
  },
  manzano: {
    id: 'manzano',
    name: 'Manzano',
    latin: 'Malus domestica',
    group: 'caducifolios',
    evergreen: false,
    heightAdult: '3 a 4 m (portainjerto enano o semienano)',
    heightAdultM: 3.5,
    crownAdult: '3 a 4 m',
    crownRadius: 1.9,
    crownShape: 'globosa',
    stems: 1,
    trunk: '#b3a08a',
    leafShape: 'ovada',
    leafColors: fol(['#8fc463', '#7fb456'], ['#4f8a45', '#43793a'], ['#c8a245', '#b58b34'], ['#8a7a4f', '#7a6b45']),
    flowering: ['primavera'],
    flowerColor: '#f6c6d2',
    flowerText: 'Primavera; flores blancas y rosadas',
    fruit: { shape: 'esfera', color: '#c0392b', modelDiameter: 0.16, sizeText: '6 a 8 cm', seasons: ['otoño'] },
    harvestText: 'Otoño (marzo a mayo, según variedad)',
    water: 'Media',
    roots: 'Moderadas; portainjerto enano o semienano',
    pets: 'precaución',
    petNote: 'Las semillas contienen compuestos nocivos si se mastican en cantidad. Consultar veterinario.',
    maintenance: 'Poda de invierno; aclareo de frutos en primavera; control de plagas.',
  },
  peral: {
    id: 'peral',
    name: 'Peral',
    latin: 'Pyrus communis',
    group: 'caducifolios',
    evergreen: false,
    heightAdult: '4 a 6 m',
    heightAdultM: 4.5,
    crownAdult: '3 a 4 m',
    crownRadius: 1.8,
    crownShape: 'piramidal',
    stems: 1,
    trunk: '#ad9d89',
    leafShape: 'ovada',
    leafColors: fol(['#9cc86f', '#86b65c'], ['#4e8d4c', '#3f7c40'], ['#b8a84c', '#a4953d'], ['#8a7a4f', '#7a6b45']),
    flowering: ['primavera'],
    flowerColor: '#fbfbf7',
    flowerText: 'Primavera; flores blancas',
    fruit: { shape: 'pera', color: '#b9c64a', modelDiameter: 0.18, sizeText: '7 a 10 cm', seasons: ['verano', 'otoño'] },
    harvestText: 'Verano y otoño (febrero a abril, según variedad)',
    water: 'Media',
    roots: 'Profundas; alejar de tuberías',
    pets: 'precaución',
    petNote: 'Semillas y carozo pueden causar molestias digestivas. Consultar veterinario.',
    maintenance: 'Poda de formación en invierno; aclareo de frutos; control de plagas.',
  },
  ciruelo: {
    id: 'ciruelo',
    name: 'Ciruelo',
    latin: 'Prunus domestica',
    group: 'caducifolios',
    evergreen: false,
    heightAdult: '3 a 4 m',
    heightAdultM: 3.5,
    crownAdult: '3 a 4 m',
    crownRadius: 1.9,
    crownShape: 'globosa',
    stems: 1,
    trunk: '#a58e7a',
    leafShape: 'ovada',
    leafColors: fol(['#9cc66f', '#8ab75b'], ['#5b8d4a', '#4d7f3f'], ['#b58a3c', '#a8762d'], ['#8a7a4f', '#7a6b45']),
    flowering: ['primavera'],
    flowerColor: '#f7f4f0',
    flowerText: 'Primavera; flores blancas',
    fruit: { shape: 'oval', color: '#5a2a5e', modelDiameter: 0.12, sizeText: '3 a 5 cm', seasons: ['verano'] },
    harvestText: 'Verano (enero a marzo)',
    water: 'Media',
    roots: 'Moderadas; alejar de tuberías',
    pets: 'precaución',
    petNote: 'Carozos y hojas pueden ser nocivos si los mastican. Consultar veterinario.',
    maintenance: 'Poda de aclareo tras la cosecha; control de plagas.',
  },
}

/** Altura y copa efectivas de una especie en una etapa (valores representados, referenciales). */
export function treeDims(sp: OrchardSpecies, growth: Growth) {
  const f = GROWTH_FACTORS[growth]
  return { height: sp.heightAdultM * f.height, crown: sp.crownRadius * f.crown }
}

/** Follaje visible por estación: los cítricos conservan su follaje; las caducas pierden casi todo en invierno. */
export function leafVisibility(sp: OrchardSpecies, season: Season): number {
  if (sp.evergreen) return season === 'invierno' ? 0.9 : 1
  if (sp.group === 'semicaducifolios') return season === 'invierno' ? 0.25 : season === 'otoño' ? 0.8 : 1
  if (season === 'invierno') return 0.04
  if (season === 'primavera') return 0.7
  return season === 'otoño' ? 0.75 : 1
}

/** Fruto visible: solo en su temporada referencial y según la etapa. */
export function fruitVisibility(sp: OrchardSpecies, season: Season, growth: Growth): number {
  if (!sp.fruit || !sp.fruit.seasons.includes(season)) return 0
  return GROWTH_FACTORS[growth].fruit
}

/** Flor visible: solo en su estación de floración. */
export function flowerVisibility(sp: OrchardSpecies, season: Season, growth: Growth): number {
  if (!sp.flowering.includes(season)) return 0
  return GROWTH_FACTORS[growth].flowers
}

// ---------------------------------------------------------------------------
// Distribución por terreno
// ---------------------------------------------------------------------------

export interface Pt {
  x: number
  z: number
}

export interface OrchardTree {
  /** Índice estable dentro del terreno (identifica la selección). */
  id: number
  species: string
  x: number
  z: number
}

export interface Pipe {
  kind: 'principal' | 'secundaria' | 'lateral'
  points: Pt[]
}

export interface Valve {
  kind: 'general' | 'control'
  x: number
  z: number
  label: string
}

export interface OrchardPlan {
  /** Rectángulo de plantación (incluye la mitad de la separación en cada borde). */
  frame: Rect
  cols: number[]
  rows: number[]
  /** Especie por fila y columna, en el orden de `rows`. */
  grid: string[][]
  paths: Rect[]
  pipes: Pipe[]
  valves: Valve[]
  /** Punto de conexión conceptual con el almacenamiento de agua. */
  connection: Pt
}

/** Dos líneas de goteros por árbol, a 0,7 m del tronco a cada lado de la línea lateral. */
export const EMITTER_OFFSET = 0.7

/** Propuesta por terreno. Cada terreno tiene su propia disposición; no se replica entre A y B. */
export const ORCHARD_PLAN: Record<ScenarioId, OrchardPlan> = {
  // Media hectárea: 3 filas de 4 árboles (20 × 15 m). Cítricos en la fila más cercana a la casa; caducifolios al fondo.
  A: {
    frame: { x0: 3, z0: 78, x1: 23, z1: 93 },
    cols: [5.5, 10.5, 15.5, 20.5],
    rows: [80.5, 85.5, 90.5],
    grid: [
      ['limonero', 'limonero', 'naranjo', 'naranjo'],
      ['mandarino', 'mandarino', 'duraznero', 'higuera'],
      ['granado', 'manzano', 'peral', 'ciruelo'],
    ],
    paths: [
      // Acceso peatonal desde la fachada oeste de la vivienda, hasta el perímetro sur del huerto.
      { x0: 20.4, z0: 43.4, x1: 23.6, z1: 44.6 },
      { x0: 20.4, z0: 43.4, x1: 21.6, z1: 77.0 },
      // Sendero perimetral sur, sendero central norte-sur y senderos entre filas.
      { x0: 3, z0: 76.4, x1: 23, z1: 77.6 },
      { x0: 12.4, z0: 77.6, x1: 13.6, z1: 93 },
      { x0: 3, z0: 82.4, x1: 23, z1: 83.6 },
      { x0: 3, z0: 87.4, x1: 23, z1: 88.6 },
    ],
    pipes: [
      { kind: 'principal', points: [{ x: 19.2, z: 30 }, { x: 19.2, z: 75 }, { x: 13, z: 75 }] },
      { kind: 'secundaria', points: [{ x: 13, z: 75 }, { x: 13, z: 90.5 }] },
      { kind: 'lateral', points: [{ x: 5.5, z: 80.5 }, { x: 13, z: 80.5 }, { x: 20.5, z: 80.5 }] },
      { kind: 'lateral', points: [{ x: 5.5, z: 85.5 }, { x: 13, z: 85.5 }, { x: 20.5, z: 85.5 }] },
      { kind: 'lateral', points: [{ x: 5.5, z: 90.5 }, { x: 13, z: 90.5 }, { x: 20.5, z: 90.5 }] },
    ],
    valves: [
      { kind: 'general', x: 19.2, z: 31, label: 'Válvula general (conexión al almacenamiento)' },
      { kind: 'control', x: 13, z: 80.5, label: 'Válvula de control, fila 1' },
      { kind: 'control', x: 13, z: 85.5, label: 'Válvula de control, fila 2' },
      { kind: 'control', x: 13, z: 90.5, label: 'Válvula de control, fila 3' },
    ],
    connection: { x: 19.2, z: 30 },
  },
  // Una hectárea: 4 filas de 6 árboles (30 × 20 m). Cítricos en las dos primeras filas; caducifolios al fondo.
  B: {
    frame: { x0: 45, z0: 66, x1: 75, z1: 86 },
    cols: [47.5, 52.5, 57.5, 62.5, 67.5, 72.5],
    rows: [68.5, 73.5, 78.5, 83.5],
    grid: [
      ['limonero', 'limonero', 'limonero', 'limonero', 'naranjo', 'naranjo'],
      ['naranjo', 'naranjo', 'mandarino', 'mandarino', 'mandarino', 'mandarino'],
      ['duraznero', 'duraznero', 'higuera', 'higuera', 'granado', 'granado'],
      ['manzano', 'manzano', 'peral', 'peral', 'ciruelo', 'ciruelo'],
    ],
    paths: [
      // Acceso peatonal desde la fachada posterior de la vivienda, hasta el perímetro sur del huerto.
      { x0: 49.4, z0: 46.36, x1: 50.6, z1: 66.6 },
      // Sendero perimetral sur, sendero central norte-sur y senderos entre filas.
      { x0: 45, z0: 65.4, x1: 75, z1: 66.6 },
      { x0: 59.4, z0: 66.6, x1: 60.6, z1: 86 },
      { x0: 45, z0: 70.9, x1: 75, z1: 72.1 },
      { x0: 45, z0: 75.9, x1: 75, z1: 77.1 },
      { x0: 45, z0: 80.9, x1: 75, z1: 82.1 },
    ],
    pipes: [
      { kind: 'principal', points: [{ x: 74.5, z: 30 }, { x: 76, z: 30 }, { x: 76, z: 64 }, { x: 60, z: 64 }] },
      { kind: 'secundaria', points: [{ x: 60, z: 64 }, { x: 60, z: 83.5 }] },
      { kind: 'lateral', points: [{ x: 47.5, z: 68.5 }, { x: 60, z: 68.5 }, { x: 72.5, z: 68.5 }] },
      { kind: 'lateral', points: [{ x: 47.5, z: 73.5 }, { x: 60, z: 73.5 }, { x: 72.5, z: 73.5 }] },
      { kind: 'lateral', points: [{ x: 47.5, z: 78.5 }, { x: 60, z: 78.5 }, { x: 72.5, z: 78.5 }] },
      { kind: 'lateral', points: [{ x: 47.5, z: 83.5 }, { x: 60, z: 83.5 }, { x: 72.5, z: 83.5 }] },
    ],
    valves: [
      { kind: 'general', x: 76, z: 31, label: 'Válvula general (conexión al almacenamiento)' },
      { kind: 'control', x: 60, z: 68.5, label: 'Válvula de control, fila 1' },
      { kind: 'control', x: 60, z: 73.5, label: 'Válvula de control, fila 2' },
      { kind: 'control', x: 60, z: 78.5, label: 'Válvula de control, fila 3' },
      { kind: 'control', x: 60, z: 83.5, label: 'Válvula de control, fila 4' },
    ],
    connection: { x: 74.5, z: 30 },
  },
}

/** Árboles del terreno, en orden de fila y columna. Cada uno tiene un id estable. */
export function orchardTrees(scenarioId: ScenarioId): OrchardTree[] {
  const plan = ORCHARD_PLAN[scenarioId]
  const out: OrchardTree[] = []
  plan.grid.forEach((row, ri) =>
    row.forEach((species, ci) => {
      out.push({ id: out.length, species, x: plan.cols[ci], z: plan.rows[ri] })
    }),
  )
  return out
}

export function polylineLength(points: Pt[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
  return total
}

/** Distancia de un punto a un rectángulo (0 si está dentro). */
function distPtRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1)
  const dz = Math.max(r.z0 - z, 0, z - r.z1)
  return Math.hypot(dx, dz)
}

/** Puntos de muestra a lo largo de una polilínea (cada 0,25 m). */
function samplePolyline(points: Pt[]): Pt[] {
  const out: Pt[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25))
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })
  }
  return out
}

/**
 * Obstáculos existentes del terreno: construcciones, accesos y reservas. El almacenamiento de agua se devuelve
 * aparte, porque es el punto de conexión del riego (la tubería arranca en él).
 */
function existingObstacles(state: ProjectState, scenarioId: ScenarioId) {
  const sc = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const storage = worldFootprint('waterStorage', state.shared, sc)
  const others: ElementId[] = activeElements(state.shared).filter((id) => id !== 'waterStorage')
  const constructions: Rect[] = [
    ...others.flatMap((id) => worldFootprint(id, state.shared, sc)),
    ...access.driveway,
    ...access.apron,
    ...access.paths.flatMap((p) => p.rects),
  ]
  return { sc, constructions, storage, reserved: sc.reserved as Rect[] }
}

/** Superficie total del huerto (rectángulo de plantación). */
export function orchardArea(scenarioId: ScenarioId): number {
  return rectArea(ORCHARD_PLAN[scenarioId].frame)
}

/** Revisa el huerto de un terreno. Vacío si la distribución no es V2 o si todo cumple. */
export function orchardIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  if (state.distribution !== 'V2') return []
  const plan = ORCHARD_PLAN[scenarioId]
  const { sc, constructions, storage, reserved } = existingObstacles(state, scenarioId)
  const W = sc.width
  const D = sc.depth
  const trees = orchardTrees(scenarioId)
  const issues: string[] = []
  const f = plan.frame
  const all = [...constructions, ...storage]

  if (f.x0 < 0 || f.z0 < 0 || f.x1 > W || f.z1 > D) issues.push('El huerto queda fuera del terreno.')
  for (const c of all) if (rectsOverlap(f, c)) issues.push('El huerto se superpone con una construcción o camino existente.')
  for (const q of reserved) if (rectsOverlap(f, q)) issues.push('El huerto se superpone con un área reservada para ampliación.')

  trees.forEach((t, i) => {
    const sp = ORCHARD_SPECIES[t.species]
    const r = sp.crownRadius
    const label = `${sp.name} ${i + 1}`
    for (const c of all) {
      const d = distPtRect(t.x, t.z, c) - r
      if (d < 1.5) issues.push(`${label}: la copa queda a ${Math.max(0, d).toFixed(1)} m de una construcción o camino (mínimo 1,5 m).`)
    }
    for (const q of reserved) {
      const d = distPtRect(t.x, t.z, q) - r
      if (d < 1.5) issues.push(`${label}: la copa invade o queda junto a un área reservada (mínimo 1,5 m).`)
    }
    const toFence = Math.min(t.x, W - t.x, t.z, D - t.z) - r
    if (toFence < 2) issues.push(`${label}: la copa queda a ${Math.max(0, toFence).toFixed(1)} m del cierre (mínimo 2 m).`)
    for (let j = i + 1; j < trees.length; j++) {
      const u = trees[j]
      const need = r + ORCHARD_SPECIES[u.species].crownRadius + 0.2
      if (Math.hypot(u.x - t.x, u.z - t.z) < need) issues.push(`${label} y ${ORCHARD_SPECIES[u.species].name} ${j + 1}: las copas adultas se superponen.`)
    }
  })

  // Senderos propios: dentro del terreno, sin invadir construcciones ni reservas.
  for (const p of plan.paths) {
    for (const c of all) if (rectsOverlap(p, c)) issues.push('Un sendero del huerto se superpone con una construcción o camino existente.')
    for (const q of reserved) if (rectsOverlap(p, q)) issues.push('Un sendero del huerto se superpone con un área reservada.')
  }

  // Riego: tuberías y válvulas sin cruzar construcciones (cruces con senderos son conceptuales).
  for (const pipe of plan.pipes) {
    for (const s of samplePolyline(pipe.points)) {
      if (s.x < 0 || s.z < 0 || s.x > W || s.z > D) {
        issues.push('Una tubería de riego queda fuera del terreno.')
        break
      }
      if (constructions.some((c) => distPtRect(s.x, s.z, c) < 0.3)) {
        issues.push('Una tubería de riego pasa junto a una construcción (mínimo 0,3 m).')
        break
      }
    }
  }
  for (const v of plan.valves) {
    if (constructions.some((c) => distPtRect(v.x, v.z, c) < 0.3)) issues.push(`${v.label}: junto a una construcción.`)
  }

  // Drenaje: el huerto no ocupa el jardín de lluvia, el vertedero, el canal ni la rejilla de intercepción.
  const dp = DRAINAGE_PLAN[scenarioId]
  const drainageZones = [dp.rainGarden, dp.gap, dp.channel]
  if (state.distribution === 'V2') {
    const intercept = interceptRects(state, scenarioId)
    const items: Rect[] = [...drainageZones, ...intercept]
    if (items.some((z) => rectsOverlap(f, z))) issues.push('El huerto ocupa una zona de drenaje (jardín de lluvia, canal o rejilla).')
  }
  return issues
}

/** Cifras para el resumen: cantidades por especie, longitudes y superficies. */
export function orchardSummary(scenarioId: ScenarioId) {
  const plan = ORCHARD_PLAN[scenarioId]
  const trees = orchardTrees(scenarioId)
  const counts = new Map<string, number>()
  for (const t of trees) counts.set(t.species, (counts.get(t.species) ?? 0) + 1)
  const groupCount = (g: OrchardGroup) => trees.filter((t) => ORCHARD_SPECIES[t.species].group === g).length
  const pipeLength = plan.pipes.reduce((s, p) => s + polylineLength(p.points), 0)
  const mainLength = plan.pipes.filter((p) => p.kind !== 'lateral').reduce((s, p) => s + polylineLength(p.points), 0)
  const pathArea = plan.paths.reduce((s, r) => s + rectArea(r), 0)
  return {
    area: rectArea(plan.frame),
    width: rectW(plan.frame),
    depth: rectD(plan.frame),
    trees: trees.length,
    rows: plan.rows.length,
    perRow: plan.cols.length,
    counts,
    citrus: groupCount('cítricos'),
    deciduous: groupCount('caducifolios') + groupCount('semicaducifolios'),
    pipeLength,
    mainLength,
    emitters: trees.length * 2,
    valves: plan.valves.length,
    pathArea,
  }
}

/** Superficie disponible para ampliaciones: áreas reservadas que no ocupa el huerto ni sus senderos. */
export function orchardExpansionArea(state: ProjectState, scenarioId: ScenarioId): number {
  const sc = state.scenarios[scenarioId]
  const plan = ORCHARD_PLAN[scenarioId]
  const used: Rect[] = [plan.frame, ...plan.paths]
  let free = 0
  for (const r of sc.reserved) {
    // Aproximación por rejilla de 0,5 m (las áreas reservadas no se solapan entre sí).
    const cell = 0.5
    let a = 0
    for (let x = r.x0 + cell / 2; x < r.x1; x += cell) {
      for (let z = r.z0 + cell / 2; z < r.z1; z += cell) {
        if (!used.some((u) => x > u.x0 && x < u.x1 && z > u.z0 && z < u.z1)) a += cell * cell
      }
    }
    free += a
  }
  return free
}

export const ORCHARD_LABEL = 'Huerto de árboles frutales'

export function orchardMeasures(state: ProjectState, scenarioId: ScenarioId): Measure[] {
  if (state.distribution !== 'V2') return []
  const plan = ORCHARD_PLAN[scenarioId]
  const f = plan.frame
  return [
    { id: 'orchard-w', a: { x: f.x0, z: f.z1 + 2.5 }, b: { x: f.x1, z: f.z1 + 2.5 }, text: `Huerto ${rectW(f)} m`, side: 'above' },
    { id: 'orchard-d', a: { x: f.x1 + 2.5, z: f.z0 }, b: { x: f.x1 + 2.5, z: f.z1 }, text: `Huerto ${rectD(f)} m`, side: 'right' },
    {
      id: 'orchard-s',
      a: { x: plan.cols[0], z: f.z0 - 2.2 },
      b: { x: plan.cols[1], z: f.z0 - 2.2 },
      text: `Separación ${ORCHARD_SPACING} m`,
      side: 'below',
    },
  ]
}

function fmt(n: number, digits = 1) {
  return n.toLocaleString('es-CL', { maximumFractionDigits: digits })
}

/** Ficha general del huerto (punto «i» principal, panel y PDF). */
export function orchardCard(state: ProjectState, scenarioId: ScenarioId): Card {
  if (state.distribution !== 'V2') {
    return { title: ORCHARD_LABEL, rows: [{ label: 'Estado', value: 'Propuesta de la distribución V2; no aplica en V1 (referencia)' }] }
  }
  const s = orchardSummary(scenarioId)
  const issues = orchardIssues(state, scenarioId)
  const expansion = orchardExpansionArea(state, scenarioId)
  const layout = scenarioId === 'A' ? 'tres filas de cuatro árboles' : 'cuatro filas de seis árboles'
  const rows: Row[] = [
    { label: 'Superficie total', value: `${fmt(s.area, 0)} m²` },
    { label: 'Ancho × largo', value: `${fmt(s.width, 0)} m × ${fmt(s.depth, 0)} m (referencial)` },
    { label: 'Cantidad de árboles', value: String(s.trees) },
    { label: 'Distribución inicial', value: layout },
    { label: 'Separación entre árboles', value: `${ORCHARD_SPACING} m (entre troncos, en filas y columnas)` },
    { label: 'Cítricos y caducifolios', value: `${s.citrus} perennes de cítricos · ${s.deciduous} caducifolios o semicaducifolios` },
    { label: 'Sistema de riego', value: `Goteo conceptual: ${s.valves} válvulas, ${s.emitters} goteros (2 por árbol), ${fmt(s.pipeLength, 0)} m de tubería aprox.` },
    { label: 'Superficie para ampliaciones', value: `${fmt(expansion, 0)} m² de áreas reservadas sin ocupar` },
    { label: 'Validación', value: issues.length === 0 ? 'Sin observaciones' : `${issues.length} ${issues.length === 1 ? 'observación' : 'observaciones'}` },
  ]
  const speciesRows: Row[] = [...s.counts.entries()].map(([id, n]) => ({
    label: `${ORCHARD_SPECIES[id].name} (${ORCHARD_SPECIES[id].latin})`,
    value: `${n} · ${ORCHARD_SPECIES[id].group}`,
  }))
  return {
    title: ORCHARD_LABEL,
    rows,
    groups: [
      { title: 'Árboles por especie', rows: speciesRows },
      {
        title: 'Riego por goteo (propuesta conceptual)',
        rows: [
          { label: 'Conexión', value: 'Almacenamiento de agua: reserva potable y estanque de lluvia (sin estanques nuevos)' },
          { label: 'Componentes', value: `Tubería principal ${fmt(s.mainLength, 0)} m, secundaria y laterales, ${s.valves} válvulas (1 general y de control por fila), goteros por árbol` },
          { label: 'Pendiente', value: 'Caudal, presión, filtrado y cálculo hidráulico. No se asume que el abastecimiento actual sea suficiente.' },
        ],
      },
      {
        title: 'Características generales',
        rows: [
          { label: 'Alcorques', value: 'Cobertura orgánica (corteza o astillas) de 1,8 m de diámetro alrededor de cada árbol' },
          { label: 'Senderos', value: `Gravilla de 1,2 m entre filas y acceso peatonal desde la vivienda (${fmt(s.pathArea, 0)} m² en total)` },
          { label: 'Dimensiones', value: 'Medidas de referencia. Los tamaños adultos y la separación se validan con la variedad y el clima reales.' },
        ],
      },
    ],
  }
}

/** Ficha de un árbol seleccionado: especie, dimensiones representadas y cuidados (referenciales). */
export function orchardTreeCard(state: ProjectState, scenarioId: ScenarioId, index: number, growth: Growth): Card {
  const tree = orchardTrees(scenarioId)[index]
  if (!tree || state.distribution !== 'V2') return orchardCard(state, scenarioId)
  const sp = ORCHARD_SPECIES[tree.species]
  const dims = treeDims(sp, growth)
  const season = sp.flowering.length ? sp.flowering.join(', ') : 'Sin floración vistosa'
  const foliage = sp.evergreen ? 'Perenne (conserva el follaje)' : sp.group === 'semicaducifolios' ? 'Semicaduca (pierde parte del follaje en invierno)' : 'Caduca (pierde el follaje en invierno)'
  return {
    title: `${sp.name}, árbol ${index + 1}`,
    rows: [
      { label: 'Especie', value: sp.name },
      { label: 'Nombre científico', value: sp.latin },
      { label: 'Grupo', value: sp.group === 'cítricos' ? 'Cítricos (perennes)' : sp.group === 'caducifolios' ? 'Caducifolio de frutal' : 'Semicaducifolio' },
      { label: 'Etapa representada', value: GROWTH_LABELS[growth] },
      { label: 'Altura actual representada', value: `${fmt(dims.height, 1)} m (referencial)` },
      { label: 'Altura adulta referencial', value: sp.heightAdult },
      { label: 'Diámetro de copa adulta', value: `${sp.crownAdult} (referencial)` },
      { label: 'Forma de la copa', value: sp.crownShape },
      { label: 'Tipo de follaje', value: `${foliage}. Hoja ${sp.leafShape}` },
      { label: 'Floración', value: sp.flowerText },
      { label: 'Cosecha', value: sp.harvestText },
      { label: 'Necesidades de agua', value: sp.water },
      { label: 'Raíces', value: sp.roots },
      { label: 'Mantenimiento', value: sp.maintenance },
      { label: 'Seguridad para mascotas', value: `${sp.pets === 'precaución' ? 'Precaución' : 'Segura'}. ${sp.petNote}` },
    ],
    groups: [
      {
        title: 'Lectura de la vista',
        rows: [
          { label: 'Floración y cosecha', value: `Se muestran solo en su temporada referencial. Floración: ${season}.` },
          { label: 'Tamaños', value: 'Alturas y copas representadas con valores de referencia; no son una simulación agrícola validada.' },
        ],
      },
    ],
  }
}

export function isOrchardTree(s: string | null | undefined): s is `orchard:${number}` {
  return typeof s === 'string' && /^orchard:\d+$/.test(s)
}

export function orchardTreeIndex(s: `orchard:${number}`): number {
  return Number(s.slice('orchard:'.length))
}

/** Resumen de los árboles de cada especie para la ficha del punto «i» (PDF y panel). */
export function orchardSpeciesRows(scenarioId: ScenarioId): Row[] {
  const s = orchardSummary(scenarioId)
  return [...s.counts.entries()].map(([id, n]) => ({ label: ORCHARD_SPECIES[id].name, value: String(n) }))
}
