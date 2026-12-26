/**
 * Registro de secciones exportables al PDF.
 *
 * Cada sección declara: cuándo aplica (el elemento existe en la distribución activa), qué capturas necesita
 * (cámaras y estados de la aplicación) y de dónde salen sus datos (las mismas fuentes que la interfaz).
 * Para incorporar un elemento nuevo basta con agregar una entrada a `EXPORT_SECTIONS`; no hace falta
 * modificar el generador del PDF.
 */
import type { ProjectState, ScenarioId } from '../types'
import { computePropertyInfo, computeFenceInfo, fenceInfoCard, parkingDetailCards, type Row } from '../logic/info'
import { landscapeInfoCard, LANDSCAPE_PLAN } from '../logic/landscape'
import { vehicleEnclosure, vehicleFenceCard } from '../logic/vehicleFence'
import { loungeZone, poolLoungeCard } from '../logic/poolLounge'
import { drainageCards, DRAINAGE_PLAN, type RainLevelId } from '../logic/drainage'
import { computeUpperFloor, visibleElements } from '../logic/geometry'
import type { CameraPreset, FloorView } from '../components/three/Scene'
import { botanicalCard } from '../logic/botanical'
import { ORCHARD_PLAN, ORCHARD_SPACING, orchardCard, orchardSpeciesRows, orchardSummary, type Growth } from '../logic/orchard'
import type { Season } from '../logic/vegetation'
import { waterStorageCard } from '../logic/water'
import { techScreenCard } from '../logic/technical'
import type { QuinchoMode } from '../logic/quincho'

export type SectionStatus = 'confirmada' | 'provisional' | 'pendiente'

export const STATUS_LABEL: Record<SectionStatus, string> = {
  confirmada: 'Confirmada',
  provisional: 'Provisional',
  pendiente: 'Pendiente',
}

export const DISTRIBUTION_LABEL: Record<'V1' | 'V2', string> = {
  V1: 'V1 · Original (referencia)',
  V2: 'V2 · Vivienda central y patio privado',
}

export interface SectionCtx {
  state: ProjectState
  scenarioId: ScenarioId
}

/** Una captura: vista o plano, cámara, día o noche y estados especiales. */
export interface CaptureSpec {
  label: string
  view: '2d' | '3d'
  preset?: CameraPreset
  night?: boolean
  quinchoMode?: QuinchoMode
  rain?: { level: RainLevelId; improved: boolean; layer: boolean }
  /** Planta visible: ambas, primer piso o segundo piso. */
  floor?: FloorView
  /** Oculta las cubiertas en la captura. */
  hideRoof?: boolean
  /** Estación de la vegetación en la captura (si no se indica, la del usuario). */
  season?: Season
  /** Huerto: etapa de crecimiento representada (si no se indica, la del usuario). */
  orchardGrowth?: Growth
  /** Huerto: líneas de riego visibles. Por defecto, ocultas. */
  irrigation?: boolean
}

/** Bloque de datos de una ficha: título y filas etiqueta–valor. */
export interface FactsBlock {
  title: string
  rows: Row[]
}

export interface SectionFacts {
  description: string
  status: SectionStatus
  statusNote: string
  blocks: FactsBlock[]
  materials: string[]
  equipment: string[]
  notes: string[]
}

export interface ExportSection {
  id: string
  title: string
  /** La sección solo se genera si el elemento existe en la distribución activa. */
  appliesTo: (ctx: SectionCtx) => boolean
  captures: (ctx: SectionCtx) => CaptureSpec[]
  facts: (ctx: SectionCtx) => SectionFacts
}

/** Elementos previstos que todavía no están en el modelo: se listan en el índice, sin inventar contenido. */
export const PLANNED_ELEMENTS: { title: string; reason: string }[] = [
  { title: 'Buzón de paquetes', reason: 'Retirado de la propuesta actual; decisión pendiente del propietario.' },
  { title: 'Generador eléctrico', reason: 'No incorporado al modelo; se agregará como sección al definirse.' },
]

type CardLike = {
  title: string
  description?: string
  rows?: Row[]
  groups?: { title: string; rows: Row[] }[]
  traits?: Row[]
  dimensions?: Row[]
  note?: string
}

/** Normaliza cualquier ficha del proyecto (Card o InfoCardData) a bloques de datos. */
function blocksOf(c: CardLike): { blocks: FactsBlock[]; materials: string[]; equipment: string[]; description: string; note?: string } {
  const blocks: FactsBlock[] = []
  if (c.dimensions?.length) blocks.push({ title: 'Dimensiones y superficies', rows: c.dimensions })
  if (c.traits?.length) blocks.push({ title: 'Características', rows: c.traits })
  if (c.rows?.length) blocks.push({ title: 'Datos', rows: c.rows })
  for (const g of c.groups ?? []) blocks.push({ title: g.title, rows: g.rows })
  const all = [...(c.rows ?? []), ...(c.traits ?? []), ...(c.dimensions ?? []), ...(c.groups ?? []).flatMap((g) => g.rows)]
  const materials = all.filter((r) => /material/i.test(r.label)).map((r) => r.value)
  const equipment = all.filter((r) => /equipamiento|equipo|luminaria|iluminación/i.test(r.label)).map((r) => `${r.label}: ${r.value}`)
  return { blocks, materials, equipment, description: c.description ?? '', note: c.note }
}

function factsFrom(cards: CardLike[], status: SectionStatus, statusNote: string, extraNotes: string[] = []): SectionFacts {
  const blocks: FactsBlock[] = []
  const materials: string[] = []
  const equipment: string[] = []
  const notes: string[] = [...extraNotes]
  let description = ''
  for (const c of cards) {
    const b = blocksOf(c)
    if (!description && b.description) description = b.description
    // Con varias tarjetas, cada bloque lleva el nombre de su elemento (evita repetir «Datos» sin contexto).
    for (const blk of b.blocks) {
      const title = blk.title === 'Datos' ? c.title : `${c.title}: ${blk.title}`
      blocks.push(cards.length > 1 ? { ...blk, title } : blk)
    }
    materials.push(...b.materials)
    equipment.push(...b.equipment)
    if (b.note) notes.push(b.note)
  }
  return {
    description,
    status,
    statusNote,
    blocks: blocks.filter((x) => x.rows.length || x.title),
    materials: [...new Set(materials)],
    equipment: [...new Set(equipment)],
    notes: [...new Set(notes)],
  }
}

const has = (ctx: SectionCtx, id: string) => visibleElements(ctx.state.shared).includes(id as never)

const PLAN_NOTE = 'Cotas y medidas del modelo, en metros.'

export const EXPORT_SECTIONS: ExportSection[] = [
  {
    id: 'general',
    title: 'Información general del terreno',
    appliesTo: () => true,
    captures: () => [{ label: 'Vista cenital con cotas', view: '3d', preset: 'top' }],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.lot], 'provisional', 'Dimensiones del terreno y superficie de referencia. Las dimensiones del predio son provisionales.')
    },
  },
  {
    id: 'plan',
    title: 'Plano 2D general',
    appliesTo: () => true,
    captures: () => [{ label: 'Plano general con cotas', view: '2d' }],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      const cotas = info.measures.map((m) => ({ label: 'Cota', value: m.text }))
      return { ...factsFrom([], 'provisional', 'La distribución V2 es propuesta; su aprobación está pendiente.'), description: PLAN_NOTE, blocks: cotas.length ? [{ title: 'Cotas del plano', rows: cotas }] : [] }
    },
  },
  {
    id: 'views3d',
    title: 'Vistas 3D generales',
    appliesTo: () => true,
    captures: () => [
      { label: 'Conjunto, día', view: '3d', preset: 'complex' },
      { label: 'Vista aérea, día', view: '3d', preset: 'aerial' },
      { label: 'Conjunto, noche', view: '3d', preset: 'complex', night: true },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.lot], 'provisional', 'Imágenes conceptuales. Los materiales y colores son representativos.', ['Vistas diurnas y nocturnas del conjunto construido.'])
    },
  },
  {
    id: 'house',
    title: 'Vivienda y fachadas',
    appliesTo: () => true,
    captures: () => [
      { label: 'Fachada principal, día', view: '3d', preset: 'facade' },
      { label: 'Vista posterior, día', view: '3d', preset: 'rear' },
      { label: 'Fachada principal, noche', view: '3d', preset: 'facade', night: true },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.house], 'provisional', 'Casa moderna en L: 150 m² en planta baja y segundo piso parcial de 50 m² (propuesta). Las características no están confirmadas.')
    },
  },
  {
    id: 'upperFloor',
    title: 'Segundo piso parcial (dormitorio principal)',
    appliesTo: (ctx) => computeUpperFloor(ctx.state.shared.house).enabled,
    captures: () => [
      { label: 'Exterior desde el jardín, día', view: '3d', preset: 'upperExterior' },
      { label: 'Exterior desde el jardín, noche', view: '3d', preset: 'upperExterior', night: true },
      { label: 'Planta del segundo piso, cenital', view: '3d', preset: 'upperTop', floor: 'upper', hideRoof: true },
      { label: 'Planta baja, cenital', view: '3d', preset: 'housetop', floor: 'ground', hideRoof: true },
      { label: 'Dormitorio, noche', view: '3d', preset: 'bedroom', night: true, floor: 'upper', hideRoof: true },
      { label: 'Baño privado', view: '3d', preset: 'bath', floor: 'upper', hideRoof: true },
      { label: 'Walking closet', view: '3d', preset: 'wic', floor: 'upper', hideRoof: true },
      { label: 'Terraza, día', view: '3d', preset: 'terrace', floor: 'upper' },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom(
        [info.cards.upperFloor],
        'provisional',
        'Propuesta conceptual con dimensiones provisionales. La estructura, el forjado y la escalera requieren cálculo profesional y validación sísmica antes de cualquier decisión.',
      )
    },
  },
  {
    id: 'waterStorage',
    title: 'Almacenamiento de agua',
    appliesTo: (ctx) => has(ctx, 'waterStorage'),
    captures: () => [
      { label: 'Exterior, día', view: '3d', preset: 'water' },
      { label: 'Exterior, noche', view: '3d', preset: 'water', night: true },
    ],
    facts: (ctx) => factsFrom([waterStorageCard(ctx.state, ctx.scenarioId) as CardLike], 'provisional', 'Reserva potable de 5.000 L y estanque de lluvia (10.000 L en media hectárea; 20.000 L en una hectárea). Dimensiones provisionales; sin cálculo hidráulico.'),
  },
  {
    id: 'botanical',
    title: 'Rincón botánico',
    appliesTo: (ctx) => ctx.state.distribution === 'V2',
    captures: () => [{ label: 'Rincón botánico, día', view: '3d', preset: 'botanical' }],
    facts: (ctx) =>
      factsFrom(
        [botanicalCard(ctx.state, ctx.scenarioId) as CardLike],
        'provisional',
        'Propuesta provisional. Las plantas del rincón son tóxicas para perros; ubicar fuera de su alcance.',
      ),
  },
  {
    id: 'access',
    title: 'Entrada vehicular y peatonal',
    appliesTo: () => true,
    captures: () => [
      { label: 'Portones desde la calle', view: '3d', preset: 'gate' },
      { label: 'Acceso vehicular', view: '3d', preset: 'access' },
      { label: 'Acceso principal', view: '3d', preset: 'entrance' },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.cards.paths], 'provisional', 'Portón vehicular corredizo y acceso peatonal: dimensiones provisionales.')
    },
  },
  {
    id: 'fence',
    title: 'Cierre perimetral',
    appliesTo: () => true,
    captures: () => [
      { label: 'Cierre desde la calle', view: '3d', preset: 'gate' },
      { label: 'Vista aérea del perímetro', view: '3d', preset: 'aerial' },
    ],
    facts: (ctx) => {
      const card = fenceInfoCard(computeFenceInfo(ctx.state, ctx.scenarioId))
      return factsFrom([card], 'confirmada', 'Pandereta prefabricada: alternativa seleccionada por el propietario. Dimensiones provisionales.')
    },
  },
  {
    id: 'parking',
    title: 'Estacionamiento',
    appliesTo: (ctx) => has(ctx, 'parking'),
    captures: () => [
      { label: 'Estacionamiento, día', view: '3d', preset: 'parking' },
      { label: 'Acceso vehicular', view: '3d', preset: 'access' },
      { label: 'Estacionamiento, noche', view: '3d', preset: 'parking', night: true },
    ],
    facts: (ctx) => {
      const d = parkingDetailCards(ctx.state, ctx.scenarioId)
      return factsFrom([d.access, d.parking, d.maneuver, d.roof], 'confirmada', 'Cuatro estacionamientos techados: decisión del propietario. Las maniobras se validan en ambos terrenos.')
    },
  },
  {
    id: 'pool',
    title: 'Piscina y elementos de seguridad',
    appliesTo: (ctx) => has(ctx, 'pool'),
    captures: () => [
      { label: 'Piscina, día', view: '3d', preset: 'pool' },
      { label: 'Piscina, noche', view: '3d', preset: 'pool', night: true },
      { label: 'Piscina nocturna, luz del color elegido', view: '3d', preset: 'poolNight', night: true },
      { label: 'Agua de la piscina, vista cercana', view: '3d', preset: 'poolWater' },
      { label: 'Agua de la piscina, noche', view: '3d', preset: 'poolWater', night: true },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.cards.pool], 'provisional', 'Profundidad no definida. El cierre de seguridad es conceptual y no reemplaza una cubierta certificada.')
    },
  },
  {
    id: 'quincho',
    title: 'Quincho',
    appliesTo: (ctx) => has(ctx, 'quincho'),
    captures: () => [
      { label: 'Quincho, día', view: '3d', preset: 'quincho' },
      { label: 'Interior, reunión', view: '3d', preset: 'quinchoInside', night: true, quinchoMode: 'reunion' },
      { label: 'Interior, ambiente', view: '3d', preset: 'quinchoInside', night: true, quinchoMode: 'ambiente' },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.cards.quincho], 'provisional', 'Iluminación con modos de reunión, preparación y ambiente: propuesta conceptual.')
    },
  },
  {
    id: 'toolShed',
    title: 'Bodega de herramientas y mantenimiento',
    appliesTo: (ctx) => has(ctx, 'toolShed'),
    captures: () => [
      { label: 'Exterior, día', view: '3d', preset: 'toolShed' },
      { label: 'Exterior, noche', view: '3d', preset: 'toolShed', night: true },
      { label: 'Interior, puerta abierta, noche', view: '3d', preset: 'toolShedInside', night: true },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.cards.toolShed], 'provisional', 'Propuesta conceptual. Dimensiones provisionales; sin almacenamiento de combustibles.')
    },
  },
  {
    id: 'landscape',
    title: 'Jardines y vegetación',
    appliesTo: (ctx) => ctx.state.distribution === 'V2' && Boolean(LANDSCAPE_PLAN[ctx.scenarioId]),
    captures: () => [
      { label: 'Vista aérea, día', view: '3d', preset: 'aerial' },
      { label: 'Fachada principal, día', view: '3d', preset: 'facade' },
    ],
    facts: (ctx) =>
      factsFrom([landscapeInfoCard(ctx.state, ctx.scenarioId) as CardLike], 'provisional', 'Especies y ubicaciones conceptuales. Las copas son modelos simplificados, no follaje real.'),
  },
  {
    id: 'facade',
    title: 'Fachada y acceso',
    appliesTo: (ctx) => ctx.state.distribution === 'V2',
    captures: () => [
      { label: 'Entrada, día', view: '3d', preset: 'entrance' },
      { label: 'Fachada principal, noche', view: '3d', preset: 'facade', night: true },
      { label: 'Entrada, noche', view: '3d', preset: 'entrance', night: true },
    ],
    facts: () =>
      factsFrom(
        [
          {
            title: 'Fachada de acceso (propuesta)',
            rows: [
              { label: 'Configuración', value: 'Vivienda en L, primer piso de 150 m² y segundo piso parcial de 50 m² (sin cambios)' },
              { label: 'Revestimiento', value: 'Estuco en tonos cálidos, con paños de madera en el acceso' },
              { label: 'Marquesina', value: 'Metálica color antracita, con voladizo sobre la entrada' },
              { label: 'Puerta y marcos', value: 'Puerta con apariencia de madera; marcos oscuros' },
              { label: 'Canaletas y bajadas', value: 'Canaleta bajo el alero y bajadas en los extremos del ala social' },
              { label: 'Iluminación', value: 'Luminaria de acceso y uplights de fachada (modo noche)' },
            ],
          } as CardLike,
        ],
        'provisional',
        'Materiales y terminaciones conceptuales. Superficies y distribución interior sin cambios.',
      ),
  },
  {
    id: 'frontGarden',
    title: 'Jardín delantero',
    appliesTo: (ctx) => ctx.state.distribution === 'V2',
    captures: () => [{ label: 'Jardín delantero, nivel humano', view: '3d', preset: 'frontGarden' }],
    facts: (ctx) => {
      const plan = LANDSCAPE_PLAN[ctx.scenarioId]
      const beds = plan.planters.filter((p) => p.zone === 'jardín delantero' || p.zone === 'fachada')
      return factsFrom(
        [
          {
            title: 'Jardín delantero (propuesta)',
            rows: [
              { label: 'Jardineras de la fachada y del frente', value: String(beds.length) },
              { label: 'Especies', value: 'Romero y gramíneas ornamentales (bajo consumo hídrico)' },
              { label: 'Toxicidad', value: 'Sin lavanda en zonas de paso de perros. Romero: no tóxico (ASPCA). Gramíneas: verificar en la base ASPCA antes de plantar' },
              { label: 'Plantas del rincón botánico', value: 'Monsteras, alocasia y árbol de jade: tóxicas para perros. Ubicación pendiente de decisión' },
            ],
          } as CardLike,
        ],
        'provisional',
        'Propuesta de paisajismo: especies y ubicaciones conceptuales, sin cálculo de riego.',
      )
    },
  },
  {
    id: 'technical',
    title: 'Recinto técnico de equipos',
    appliesTo: (ctx) => ctx.state.distribution === 'V2' && has(ctx, 'waterStorage'),
    captures: () => [
      { label: 'Desde la calle, día', view: '3d', preset: 'techScreen' },
      { label: 'Desde la calle, noche', view: '3d', preset: 'techScreen', night: true },
    ],
    facts: (ctx) => factsFrom([techScreenCard(ctx.state, ctx.scenarioId) as CardLike], 'provisional', 'Dimensiones provisionales. El estanque y sus conexiones no cambian; el generador no está incorporado.'),
  },
  {
    id: 'circulation',
    title: 'Circulación peatonal',
    appliesTo: (ctx) => ctx.state.distribution === 'V2',
    captures: () => [{ label: 'Senderos, vista cenital', view: '3d', preset: 'circulation' }],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.cards.paths as CardLike], 'provisional', 'Trazado conceptual. Pavimentos y anchos referenciales; el recreativo para mascotas se evalúa y no se construye en esta etapa.')
    },
  },
  {
    id: 'orchard',
    title: 'Huerto de árboles frutales',
    appliesTo: (ctx) => ctx.state.distribution === 'V2' && Boolean(ORCHARD_PLAN[ctx.scenarioId]),
    captures: () => [
      { label: 'Vista general, verano, adultos', view: '3d', preset: 'orchard', season: 'verano', orchardGrowth: 'adultos' },
      { label: 'Vista cenital, verano, adultos', view: '3d', preset: 'orchardTop', season: 'verano', orchardGrowth: 'adultos' },
      { label: 'Distribución con riego, cenital', view: '3d', preset: 'orchardTop', season: 'verano', orchardGrowth: 'adultos', irrigation: true },
      { label: 'Nivel humano entre filas, verano', view: '3d', preset: 'orchardHuman', season: 'verano', orchardGrowth: 'adultos' },
      { label: 'Recién plantados, vista general', view: '3d', preset: 'orchard', season: 'primavera', orchardGrowth: 'plantados' },
    ],
    facts: (ctx) => {
      const s = orchardSummary(ctx.scenarioId)
      const card = orchardCard(ctx.state, ctx.scenarioId) as CardLike
      const speciesRows = orchardSpeciesRows(ctx.scenarioId)
      return {
        ...factsFrom(
          [card],
          'provisional',
          `Propuesta conceptual: ${s.trees} árboles en ${s.rows} filas, con ${ORCHARD_SPACING} m entre árboles. Especies, dimensiones y riego pendientes de validación con el clima, el suelo y el cálculo hidráulico.`,
        ),
        blocks: [
          { title: 'Árboles por especie', rows: speciesRows },
          ...factsFrom([card], 'provisional', '').blocks,
        ],
        description: 'Huerto de árboles frutales en la zona posterior, con senderos de gravilla, alcorques con cobertura orgánica y riego por goteo conceptual.',
        notes: ['Las capturas de crecimiento son representaciones visuales de referencia, no una simulación agrícola validada.'],
      }
    },
  },
  {
    id: 'poolLounge',
    title: 'Terraza de descanso de la piscina',
    appliesTo: (ctx) => Boolean(loungeZone(ctx.state, ctx.scenarioId)),
    captures: () => [
      { label: 'Terraza de descanso, vista exterior, día', view: '3d', preset: 'poolLounge' },
      { label: 'Terraza de descanso, noche', view: '3d', preset: 'poolLounge', night: true },
    ],
    facts: (ctx) => factsFrom([poolLoungeCard(ctx.state, ctx.scenarioId) as CardLike], 'provisional', 'Propuesta provisional. Mobiliario y dimensiones por confirmar.'),
  },
  {
    id: 'vehicleFence',
    title: 'Cierre de la zona vehicular',
    appliesTo: (ctx) => ctx.state.distribution === 'V2' && Boolean(vehicleEnclosure(ctx.state, ctx.scenarioId)),
    captures: () => [
      { label: 'Cierre de la zona vehicular, vista aérea, día', view: '3d', preset: 'aerial' },
      { label: 'Puerta peatonal interior, noche', view: '3d', preset: 'parking', night: true },
    ],
    facts: (ctx) =>
      factsFrom([vehicleFenceCard(ctx.state, ctx.scenarioId) as CardLike], 'provisional', 'Propuesta provisional. Dimensiones y materiales por confirmar en diseño de detalle.'),
  },
  {
    id: 'paths',
    title: 'Caminos e iluminación',
    appliesTo: () => true,
    captures: () => [
      { label: 'Acceso principal, día', view: '3d', preset: 'entrance' },
      { label: 'Acceso principal, noche', view: '3d', preset: 'entrance', night: true },
    ],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.cards.paths], 'provisional', 'Balizas de 60 cm y trazado de senderos: propuesta conceptual, sin cálculo lumínico.')
    },
  },
  {
    id: 'drainage',
    title: 'Sistema de drenaje',
    appliesTo: (ctx) => Boolean(DRAINAGE_PLAN[ctx.scenarioId]),
    captures: () => [
      { label: 'Cenital con mejoras y capa de acumulación', view: '3d', preset: 'top', rain: { level: 'intense', improved: true, layer: true } },
      { label: 'Vista aérea, lluvia intensa sin mejoras', view: '3d', preset: 'aerial', rain: { level: 'intense', improved: false, layer: false } },
      { label: 'Vista aérea, lluvia intensa con mejoras', view: '3d', preset: 'aerial', rain: { level: 'intense', improved: true, layer: false } },
    ],
    facts: (ctx) => {
      const c = drainageCards(ctx.state, ctx.scenarioId)
      const cards = [c.garden, c.route, c.grate, c.grading, c.roof, c.permeable] as unknown as CardLike[]
      return factsFrom(cards, 'pendiente', 'Propuesta pendiente de aprobación. Modelo conceptual, no un estudio hidráulico validado.')
    },
  },
  {
    id: 'summary',
    title: 'Resumen técnico general',
    appliesTo: () => true,
    captures: () => [{ label: 'Vista aérea general', view: '3d', preset: 'aerial' }],
    facts: (ctx) => {
      const info = computePropertyInfo(ctx.state, ctx.scenarioId)
      return factsFrom([info.lot, info.house, info.pool, info.quincho, info.parking, info.fence], 'provisional', 'Resumen de las fichas del proyecto. Cifras conceptuales.')
    },
  },
]
