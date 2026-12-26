import { DIMENSIONS, POOL_LIGHT_COLORS } from '../config/defaults'
import { waterStorageCard } from './water'
import { techScreenCard, techScreenMeasures } from './technical'
import { CIRC, circulationFor, circulationSummary, v2Surfaces } from './circulation'
import { landscapeCard } from './landscape'
import { orchardArea, orchardCard, orchardMeasures } from './orchard'
import { vehicleFenceCard, vehicleFenceMeasures } from './vehicleFence'
import { poolLoungeCard } from './poolLounge'
import { evaluateLongitudinal, evaluateParking, LANE_Z, VEHICLES, type LongitudinalLayout, type ManeuverResult } from './maneuver'
import { QUINCHO_HEIGHTS, QUINCHO_LIGHTING, QUINCHO_PENDANT_COUNT, quinchoChairCount } from './quincho'
import type { ProjectState, Rect, ScenarioId } from '../types'
import {
  toWorld,
  visibleElements,
  ELEMENT_LABELS,
  boundsOf,
  computeAccess,
  computeFence,
  computeHouse,
  computeParking,
  elementSize,
  computePool,
  poolEnclosure,
  walkwayFixtures,
  POOL_DOOR_WIDTH,
  BALIZA_HEIGHT,
  WALKWAY_SPACING_TARGET,
  terraceConnector,
  computeSolar,
  futureZone,
  precastModules,
  quinchoSize,
  rect,
  rectArea,
  computeUpperFloor,
  rectD,
  rectW,
  toWorldRect,
  unionArea,
  worldFootprint,
} from './geometry'

/**
 * Información física de la propiedad. Todo se calcula desde la configuración y las geometrías:
 * no hay valores escritos a mano, para que panel, fichas, plano 2D y escena 3D coincidan siempre.
 */

/** Planta única: característica de diseño vigente, no un parámetro editable. */
export const HOUSE_FLOORS = 1

/** Árbol del huerto seleccionado: `orchard:<índice>`. El huerto completo es `orchard`. */
export type OrchardTreeSelection = `orchard:${number}`

export type Selectable = 'house' | 'upperFloor' | 'pool' | 'quincho' | 'parking' | 'techRoom' | 'solarGround' | 'toolShed' | 'waterStorage' | 'techScreen' | 'paths' | 'future' | 'orchard' | OrchardTreeSelection

export interface Row {
  label: string
  value: string
}

export interface Group {
  title: string
  rows: Row[]
}

export interface Card {
  title: string
  rows: Row[]
  groups?: Group[]
}

export interface Pt {
  x: number
  z: number
}

/** Cota arquitectónica: línea entre dos puntos del plano (x este, z norte; la calle está en z = 0). */
export interface Measure {
  id: string
  a: Pt
  b: Pt
  text: string
  /** Lado en el que se escribe la etiqueta, alejado del elemento medido. */
  side: 'above' | 'below' | 'left' | 'right'
}

/** Cifras numéricas para el resumen del panel (sin formato). */
export interface PropertySummary {
  lotArea: number
  occupiedArea: number
  freeArea: number
  occupancyPct: number
  reservedArea: number
  /** Superficie construida total (ambos pisos) y por piso. */
  builtArea: number
  groundArea: number
  upperArea: number
  /** Conteos por nivel, contados desde los recintos generados. */
  levels: {
    ground: { bedrooms: number; baths: number }
    upper: { bedrooms: number; baths: number }
    /** Configuración de la vivienda (dormitorios y baños solicitados). */
    configured: { bedrooms: number; baths: number }
  }
  /** Huella por elemento (m²); puede contar superficies que se tocan. */
  segments: { id: string; label: string; area: number }[]
}

export interface PropertyInfo {
  lot: Card
  house: Card
  pool: Card
  quincho: Card
  parking: Card
  fence: Card
  solar: Card
  summary: PropertySummary
  landscape: Card
  /** Huerto de árboles frutales (propuesta, solo V2). */
  orchard: Card
  vehicleFence: Card
  poolLounge: Card
  /** Fichas para la selección de elementos en el plano y en 3D. */
  cards: Record<Selectable, Card>
  measures: Measure[]
}

const num = (n: number, digits = 2) => n.toLocaleString('es-CL', { maximumFractionDigits: digits })
export const fmtM = (n: number) => `${num(n)} m`
export const fmtM2 = (n: number) => `${num(n, 1)} m²`
const dims = (w: number, d: number) => `${fmtM(w)} × ${fmtM(d)}`

export function computePropertyInfo(state: ProjectState, scenarioId: ScenarioId): PropertyInfo {
  const shared = state.shared
  const sc = state.scenarios[scenarioId]
  const W = sc.width
  const D = sc.depth

  // Elementos construidos y pavimentos, para ocupación y superficie libre.
  const built = visibleElements(shared).flatMap((id) => worldFootprint(id, shared, sc))
  const access = computeAccess(shared, sc)
  // V2: gravilla de senderos secundarios y base de hormigón del recinto técnico
  const v2 = v2Surfaces(state, scenarioId)
  const paved = [...access.driveway, ...access.paths.flatMap((p) => p.rects), ...v2.gravel]
  const occupiedArea = unionArea([...built, ...paved, ...v2.concrete])
  const pavedArea = unionArea(paved)
  const lotArea = W * D

  const reservedArea = sc.reserved.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.z1 - r.z0), 0)
  const lot: Card = {
    title: 'Terreno',
    rows: [
      { label: 'Superficie total', value: fmtM2(lotArea) },
      ...(sc.reserved.length ? [{ label: 'Áreas reservadas para ampliación', value: fmtM2(reservedArea) }] : []),
      { label: 'Ancho', value: fmtM(W) },
      { label: 'Largo', value: fmtM(D) },
      { label: 'Perímetro', value: fmtM(2 * (W + D)) },
      { label: 'Superficie ocupada', value: fmtM2(occupiedArea) },
      { label: 'Superficie libre', value: fmtM2(lotArea - occupiedArea) },
      { label: 'Ocupación', value: `${num(lotArea ? (occupiedArea / lotArea) * 100 : 0, 1)} %` },
      { label: 'De ella, pavimento', value: fmtM2(pavedArea) },
      ...(state.distribution === 'V2' ? [{ label: 'Huerto de árboles frutales (propuesta)', value: fmtM2(orchardArea(scenarioId)) }] : []),
    ],
  }

  // Vivienda en L.
  const h = computeHouse(shared.house)
  const hp = sc.layout.house
  const socialW = toWorldRect(h.socialWing, hp, h.w, h.d)
  const privateW = toWorldRect(h.privateWing, hp, h.w, h.d)
  const builtHouse = rectArea(h.socialWing) + rectArea(h.privateWing)
  const upper = computeUpperFloor(shared.house)
  const upperCard: Card = {
    title: 'Segundo piso parcial (propuesta)',
    rows: [
      { label: 'Dimensiones', value: dims(rectW(upper.footprint), rectD(upper.footprint)) },
      { label: 'Superficie', value: fmtM2(upper.area) },
      { label: 'Altura libre', value: fmtM(DIMENSIONS.upperFloorHeight) },
      { label: 'Terraza', value: `${dims(DIMENSIONS.terraceWidth, DIMENSIONS.terraceDepth)} · ${fmtM2(upper.terraceArea)}` },
      { label: 'Estado', value: 'Dimensiones provisionales' },
    ],
    groups: [
      {
        title: 'Recintos',
        rows: upper.rooms.map((r) => ({ label: r.name, value: `${dims(rectW(r.rect), rectD(r.rect))} · ${fmtM2(rectArea(r.rect))}` })),
      },
      {
        title: 'Estructura y seguridad',
        rows: [
          { label: 'Estructura', value: 'Conceptual: columnas metálicas y vigas de acero. Dimensionamiento y validación sísmica pendientes.' },
          { label: 'Barandas', value: 'Vidrio sin huecos hasta 1,10 m (protección para perros).' },
          { label: 'Escalera', value: `${DIMENSIONS.stairRisers} peldaños, alzada ${fmtM((shared.house.wallHeight + DIMENSIONS.upperFloorSlab) / DIMENSIONS.stairRisers)} y huella ${fmtM(DIMENSIONS.stairTread)}, con barandas cerradas` },
        ],
      },
      {
        title: 'Equipamiento',
        rows: [
          { label: 'Dormitorio', value: 'Cama King, veladores, televisión, sillón de lectura, ventanales, cortinas y aire acondicionado' },
          { label: 'Walking closet', value: 'Armarios, cajoneras, zapatero y espejo' },
          { label: 'Baño', value: 'Ducha amplia, lavamanos doble e inodoro. Bañera no incluida (no cabe con la ducha en 3 × 3 m)' },
          { label: 'Terraza', value: 'Barandas de seguridad, dos sillones exteriores, mesa auxiliar e iluminación cálida' },
        ],
      },
    ],
  }
  const house: Card = {
    title: 'Vivienda',
    rows: [
      { label: 'Superficie construida', value: fmtM2(builtHouse + upper.area) },
      { label: 'Primer piso', value: fmtM2(builtHouse) },
      ...(upper.enabled ? [{ label: 'Segundo piso (parcial)', value: fmtM2(upper.area) }] : []),
      { label: 'Dimensión envolvente', value: dims(h.w, h.d) },
      { label: 'Pisos', value: upper.enabled ? `${HOUSE_FLOORS + 1} (segundo piso parcial)` : String(HOUSE_FLOORS) },
      { label: 'Altura de muros', value: fmtM(shared.house.wallHeight) },
      { label: 'Dormitorios', value: String(shared.house.bedrooms) },
      { label: 'Baños', value: String(shared.house.bathrooms) },
    ],
    groups: [
      {
        title: 'Ala social',
        rows: [
          { label: 'Dimensiones', value: dims(rectW(h.socialWing), rectD(h.socialWing)) },
          { label: 'Superficie', value: fmtM2(rectArea(h.socialWing)) },
        ],
      },
      {
        title: 'Ala privada',
        rows: [
          { label: 'Dimensiones', value: dims(rectW(h.privateWing), rectD(h.privateWing)) },
          { label: 'Superficie', value: fmtM2(rectArea(h.privateWing)) },
        ],
      },
      {
        title: 'Recintos',
        rows: h.rooms.map((r) => ({ label: r.name, value: fmtM2(rectArea(r.rect)) })),
      },
    ],
  }
  // Las alas quedan disponibles para las cotas del plano.
  const wingsWorld = [socialW, privateW]

  // Piscina: profundidad sin definir en la configuración.
  const pool = computePool(shared)
  const connector = terraceConnector(state, scenarioId)
  const enclosure = poolEnclosure(shared, state.scenarios[scenarioId])
  const poolCard: Card = {
    title: 'Piscina',
    rows: [
      { label: 'Largo del espejo de agua', value: fmtM(shared.pool.length) },
      { label: 'Ancho del espejo de agua', value: fmtM(shared.pool.width) },
      { label: 'Profundidad', value: 'No definida' },
      { label: 'Superficie de agua', value: fmtM2(pool.waterArea) },
      { label: 'Superficie de terraza', value: fmtM2(pool.deckArea) },
      ...(connector
        ? [
            { label: 'Conector de terraza al quincho', value: `${fmtM(connector.length)} de ancho · ${fmtM2(connector.area)}` },
            { label: 'Terraza continua (piscina + conector)', value: fmtM2(pool.deckArea + connector.area) },
          ]
        : []),
      { label: 'Ancho de terraza', value: fmtM(shared.pool.deckWidth) },
      { label: 'Huella total', value: dims(pool.w, pool.d) },
      { label: 'Reposeras', value: String(shared.pool.loungers) },
    ],
    groups: [
      {
        title: 'Cierre de seguridad (propuesta)',
        rows: [
          { label: 'Longitud del cierre', value: fmtM(enclosure.perimeter) },
          { label: 'Altura del cierre', value: fmtM(enclosure.height) },
          { label: 'Superficie protegida', value: fmtM2(enclosure.area) },
          { label: 'Recinto protegido', value: dims(enclosure.width, enclosure.depth) },
          { label: 'Puerta', value: `${fmtM(POOL_DOOR_WIDTH)} de ancho, abre hacia el exterior` },
          { label: 'Autocierre y pestillo', value: 'Sí; pestillo a 1,40 m, en el lado interior' },
          { label: 'Estado por defecto', value: 'Cerrada' },
          { label: 'Aberturas fuera de la puerta', value: 'Ninguna' },
        ],
      },
      {
        title: 'Equipamiento de seguridad (propuesta)',
        rows: [
          { label: 'Perfiles verticales', value: 'Sin travesaños; postes anclados a una base firme' },
          { label: 'Escalones de acceso', value: 'Antideslizantes' },
          { label: 'Iluminación de piscina', value: shared.pool.lighting ? `Sí, luz ${POOL_LIGHT_COLORS[shared.pool.lightColor].label.toLowerCase()}` : 'No' },
          { label: 'Aro salvavidas y pértiga', value: 'Sí, junto al cierre' },
          { label: 'Desagües', value: 'Rejillas antientrapamiento' },
          { label: 'Cubierta de seguridad', value: 'No instalada; posibilidad futura' },
        ],
      },
      {
        title: 'Validación',
        rows: [{ label: 'Estado', value: 'Propuesta conceptual. Seguridad real, instalación y cumplimiento normativo pendientes de validación profesional' }],
      },
    ],
  }

  // Quincho.
  const q = quinchoSize(shared.quincho.area)
  const quinchoCard: Card = {
    title: 'Quincho',
    rows: [
      { label: 'Largo', value: fmtM(q.w) },
      { label: 'Ancho', value: fmtM(q.d) },
      { label: 'Altura libre (frente)', value: fmtM(QUINCHO_HEIGHTS.eave) },
      { label: 'Altura de cumbrera', value: fmtM(QUINCHO_HEIGHTS.ridge) },
      { label: 'Superficie total', value: fmtM2(q.w * q.d) },
      { label: 'Capacidad del comedor', value: `${quinchoChairCount()} personas` },
    ],
    groups: [
      {
        title: 'Iluminación (propuesta)',
        rows: [
          { label: 'Focos generales', value: `${QUINCHO_LIGHTING.generalCount} · ${QUINCHO_LIGHTING.generalKelvin.toLocaleString('es-CL')} K` },
          { label: 'Lámparas colgantes', value: `${QUINCHO_PENDANT_COUNT} · ${QUINCHO_LIGHTING.pendantKelvin.toLocaleString('es-CL')} K` },
          { label: 'Cocina y parrilla', value: `${QUINCHO_LIGHTING.kitchenCount} focos · ${QUINCHO_LIGHTING.kitchenKelvin.toLocaleString('es-CL')} K` },
          { label: 'Tiras LED indirectas', value: `${QUINCHO_LIGHTING.ambientKelvin.toLocaleString('es-CL')} K` },
          { label: 'Balizas exteriores', value: String(QUINCHO_LIGHTING.exteriorCount) },
          { label: 'Modos', value: 'Reunión, preparación y ambiente (se eligen en esta ficha)' },
        ],
      },
    ],
  }

  // Estacionamientos.
  const pk = computeParking(shared, sc.parkingAisle)
  const covered = Math.min(shared.parking.covered, shared.parking.spaces)
  const parkingCard: Card = {
    title: 'Estacionamientos',
    rows: [
      { label: 'Vehículos', value: String(shared.parking.spaces) },
      { label: 'Techados', value: String(covered) },
      { label: 'Abiertos', value: String(Math.max(0, shared.parking.spaces - covered)) },
      { label: 'Ancho por vehículo', value: fmtM(DIMENSIONS.parkingSpaceWidth) },
      { label: 'Largo por vehículo', value: fmtM(DIMENSIONS.parkingSpaceDepth) },
      { label: 'Pasillo de maniobra', value: fmtM(sc.parkingAisle) },
      { label: 'Altura libre bajo cubierta', value: fmtM(DIMENSIONS.carportClearance) },
      { label: 'Altura de cubierta', value: fmtM(DIMENSIONS.carportClearance + DIMENSIONS.carportRoofThickness) },
      { label: 'Superficie de espacios', value: fmtM2(shared.parking.spaces * DIMENSIONS.parkingSpaceWidth * DIMENSIONS.parkingSpaceDepth) },
      { label: 'Superficie total (espacios y maniobra)', value: fmtM2(pk.w * pk.d) },
      { label: 'Superficie techada', value: fmtM2(roofProjection(shared).area) },
    ],
  }

  // Cierre perimetral.
  const fence = computeFence(sc)
  const fenceCard: Card = {
    title: 'Cierre perimetral',
    rows: [
      { label: 'Tipo', value: 'Panderetas de hormigón prefabricado' },
      { label: 'Altura', value: fmtM(shared.fence.height) },
      { label: 'Perímetro', value: fmtM(fence.perimeter) },
      { label: 'Longitud neta del cierre', value: fmtM(fence.frontLength + fence.sideLength) },
      { label: 'Frente, sin portones', value: fmtM(fence.frontLength) },
      { label: 'Lados y fondo', value: fmtM(fence.sideLength) },
      { label: 'Portón vehicular corredero (ancho libre)', value: fmtM(DIMENSIONS.vehicleGateWidth) },
      { label: 'Acceso peatonal', value: fmtM(DIMENSIONS.pedestrianGateWidth) },
      { label: 'Cámaras', value: String(shared.fence.cameras) },
    ],
  }

  // Energía solar: superficie y potencia según los paneles efectivamente ubicados.
  const solar = computeSolar(shared)
  const placed = solar.panels.length
  const panelArea = DIMENSIONS.panelLength * DIMENSIONS.panelWidth
  const hostLabel =
    shared.solar.location === 'roof-house'
      ? 'Techo de la casa'
      : shared.solar.location === 'roof-parking'
        ? 'Cubierta del estacionamiento'
        : 'Instalación en terreno'
  const solarCard: Card = {
    title: 'Energía solar',
    rows: [
      { label: 'Paneles configurados', value: String(shared.solar.panels) },
      { label: 'Paneles ubicados', value: String(placed) },
      { label: 'Superficie ocupada por paneles', value: fmtM2(placed * panelArea) },
      { label: 'Potencia instalada', value: `${num((placed * shared.solar.panelWatts) / 1000)} kWp` },
      { label: 'Ubicación', value: hostLabel },
      { label: 'Inclinación', value: `${shared.solar.tilt}°` },
      { label: 'Batería', value: `${shared.solar.batteryKwh} kWh` },
    ],
  }

  const pedestrian = access.paths.find((pth) => pth.id === 'peatonal')
  const walk = walkwayFixtures(pedestrian?.centerline ?? [])
  const quinchoPath = access.paths.find((pth) => pth.id === 'quincho')
  const circ = circulationFor(state, scenarioId)
  const circSum = circulationSummary(circ)
  const isV2 = state.distribution === 'V2'
  const secondaryGroups: Group[] = isV2
    ? [
        {
          title: 'Senderos secundarios (propuesta)',
          rows: [
            ...circ.secondary.map((p) => ({ label: p.label, value: `${fmtM(p.length)} · ${fmtM2(p.rects.reduce((a, r) => a + (r.x1 - r.x0) * (r.z1 - r.z0), 0))}` })),
            { label: 'Largo total', value: fmtM(circSum.secondaryLength) },
            { label: 'Superficie total', value: fmtM2(circSum.secondaryArea) },
            { label: 'Ancho', value: fmtM(CIRC.secondaryWidth) },
            { label: 'Material', value: 'Gravilla compactada estabilizada, con bordes discretos' },
            ...(circ.unreachable.length > 0 ? [{ label: 'Sin recorrido', value: circ.unreachable.join(', ') }] : []),
          ],
        },
      ]
    : []
  const pathsCard: Card = {
    title: 'Caminos y acceso',
    rows: [
      { label: 'Ancho del acceso vehicular', value: fmtM(DIMENSIONS.drivewayWidth) },
      { label: 'Ancho del sendero principal', value: fmtM(DIMENSIONS.mainPathWidth) },
      { label: 'Superficie pavimentada', value: fmtM2(pavedArea) },
    ],
    groups: [
      {
        title: 'Sendero peatonal (propuesta)',
        rows: [
          { label: 'Largo', value: fmtM(walk.length) },
          { label: 'Ancho', value: fmtM(DIMENSIONS.mainPathWidth) },
          { label: 'Superficie', value: fmtM2(walk.length * DIMENSIONS.mainPathWidth) },
          { label: 'Material', value: isV2 ? 'Hormigón con juntas decorativas cada 1,5 m, superficie antideslizante' : 'Pavimento claro antideslizante' },
          { label: 'Cantidad de balizas', value: String(walk.fixtures.length) },
          { label: 'Altura de balizas', value: fmtM(BALIZA_HEIGHT) },
          { label: 'Separación', value: `${fmtM(walk.spacing)} (objetivo ${fmtM(WALKWAY_SPACING_TARGET)})` },
          { label: 'Temperatura de color', value: '2.700 K' },
        ],
      },
      {
        title: 'Ruta al quincho',
        rows: [
          { label: 'Largo del recorrido', value: fmtM(quinchoPath?.length ?? 0) },
          { label: 'Ancho', value: fmtM(DIMENSIONS.pathWidth) },
          { label: 'Paso por la piscina', value: 'No; rodea el recinto con cierre' },
        ],
      },
      ...secondaryGroups,
    ],
  }

  const fut = futureZone(shared, sc)
  const futureArea = shared.future.houseExtensionArea
  const futureCard: Card = {
    title: 'Ampliación futura',
    rows:
      futureArea > 0 && fut
        ? [
            { label: 'Superficie de ampliación', value: fmtM2(futureArea) },
            { label: 'Dimensión de referencia', value: dims(rectW(fut), rectD(fut)) },
            { label: 'Estacionamientos techados adicionales', value: String(shared.future.extraCoveredSpaces) },
            { label: 'Estado', value: 'No construida' },
          ]
        : [{ label: 'Estado', value: 'Sin ampliación definida' }],
  }

  const toolShedCard: Card = {
    title: 'Bodega de herramientas y mantenimiento (propuesta)',
    rows: [
      { label: 'Dimensiones', value: dims(DIMENSIONS.toolShedWidth, DIMENSIONS.toolShedDepth) },
      { label: 'Superficie', value: fmtM2(DIMENSIONS.toolShedWidth * DIMENSIONS.toolShedDepth) },
      { label: 'Altura referencial', value: fmtM(DIMENSIONS.toolShedHeight) },
      { label: 'Puerta', value: `Doble, ${fmtM(DIMENSIONS.toolShedDoorWidth)} de ancho libre` },
      { label: 'Piso', value: `Hormigón, ${Math.round(DIMENSIONS.toolShedFloorRise * 100)} cm sobre el terreno` },
      { label: 'Estado', value: 'Dimensiones provisionales' },
    ],
    groups: [
      {
        title: 'Materiales',
        rows: [
          { label: 'Estructura', value: 'Metalcon (perfiles de acero galvanizado)' },
          { label: 'Cubierta', value: 'Metálica antracita con pendiente hacia el frente' },
          { label: 'Fachada', value: 'Panel coherente con la vivienda y el quincho' },
          { label: 'Ventilación', value: 'Natural, por rejillas en la cara posterior y lateral' },
        ],
      },
      {
        title: 'Equipamiento interior',
        rows: [
          { label: 'Equipamiento', value: 'Tractor cortacésped · cortacésped tradicional · desbrozadora · hidrolavadora · carretilla · escalera · herramientas de jardinería · mangueras · estanterías · banco de trabajo · panel organizador' },
          { label: 'Circulación', value: 'Pasillo libre central para retirar el tractor por la puerta' },
          { label: 'Combustibles', value: 'No se almacenan en la bodega' },
        ],
      },
      {
        title: 'Iluminación y respaldo',
        rows: [
          { label: 'Interior', value: 'Luminarias LED en cielo' },
          { label: 'Exterior', value: 'Luminaria con sensor de movimiento sobre la puerta' },
          { label: 'Respaldo eléctrico', value: 'Circuito no prioritario (el sistema de respaldo aún no está definido)' },
        ],
      },
    ],
  }

  const cards: Record<Selectable, Card> = {
    house,
    orchard: orchardCard(state, scenarioId),
    upperFloor: upperCard,
    toolShed: toolShedCard,
    waterStorage: waterStorageCard(state, scenarioId),
    techScreen: techScreenCard(state, scenarioId),
    pool: poolCard,
    quincho: quinchoCard,
    parking: parkingCard,
    techRoom: {
      title: 'Sala técnica',
      rows: [
        { label: 'Dimensiones', value: dims(DIMENSIONS.techRoomWidth, DIMENSIONS.techRoomDepth) },
        { label: 'Superficie', value: fmtM2(DIMENSIONS.techRoomWidth * DIMENSIONS.techRoomDepth) },
      ],
    },
    solarGround: solarCard,
    paths: pathsCard,
    future: futureCard,
  }

  const countRooms = (rooms: { type: string }[], types: string[]) => rooms.filter((r) => types.includes(r.type)).length
  const summary: PropertySummary = {
    lotArea,
    occupiedArea,
    freeArea: lotArea - occupiedArea,
    occupancyPct: lotArea ? (occupiedArea / lotArea) * 100 : 0,
    reservedArea,
    builtArea: builtHouse + upper.area,
    groundArea: builtHouse,
    upperArea: upper.enabled ? upper.area : 0,
    levels: {
      ground: { bedrooms: countRooms(h.rooms, ['master', 'bedroom']), baths: countRooms(h.rooms, ['ensuite', 'bathroom']) },
      upper: {
        bedrooms: upper.enabled ? upper.rooms.filter((r) => r.kind === 'bedroom').length : 0,
        baths: upper.enabled ? upper.rooms.filter((r) => r.kind === 'bath').length : 0,
      },
      configured: { bedrooms: shared.house.bedrooms, baths: shared.house.bathrooms },
    },
    segments: visibleElements(shared).map((id) => ({
      id,
      label: ELEMENT_LABELS[id],
      area: unionArea(worldFootprint(id, shared, sc)),
    })),
  }

  return {
    lot,
    house,
    summary,
    landscape: landscapeCard(state, scenarioId),
    orchard: orchardCard(state, scenarioId),
    vehicleFence: vehicleFenceCard(state, scenarioId),
    poolLounge: poolLoungeCard(state, scenarioId),
    pool: poolCard,
    quincho: quinchoCard,
    parking: parkingCard,
    fence: fenceCard,
    solar: solarCard,
    cards,
    measures: [...buildMeasures(state, scenarioId, wingsWorld), ...vehicleFenceMeasures(state, scenarioId), ...orchardMeasures(state, scenarioId), ...techScreenMeasures(state, scenarioId)],
  }
}

/** Cotas: se colocan fuera de cada elemento, siempre a partir de sus geometrías. */
function buildMeasures(state: ProjectState, scenarioId: ScenarioId, wings: Rect[]): Measure[] {
  const shared = state.shared
  const sc = state.scenarios[scenarioId]
  const W = sc.width
  const D = sc.depth
  const off = 1.5
  const out: Measure[] = []
  const add = (id: string, a: Pt, b: Pt, text: string, side: Measure['side']) => out.push({ id, a, b, text, side })

  // Terreno: ancho en la calle y largo en el lateral.
  // La cota de ancho va bajo el rótulo de la calle.
  add('lot-w', { x: 0, z: -5 }, { x: W, z: -5 }, fmtM(W), 'below')
  add('lot-d', { x: -3, z: 0 }, { x: -3, z: D }, fmtM(D), 'left')

  // Alas de la vivienda: ancho sobre la cara exterior inferior o superior, largo sobre la cara izquierda.
  const hb = boundsOf(wings)
  const eps = 0.01
  wings.forEach((r, i) => {
    const name = i === 0 ? 'social' : 'privada'
    if (Math.abs(r.z0 - hb.z0) < eps) add(`ala-${name}-w`, { x: r.x0, z: r.z0 - off }, { x: r.x1, z: r.z0 - off }, fmtM(rectW(r)), 'below')
    else add(`ala-${name}-w`, { x: r.x0, z: r.z1 + off }, { x: r.x1, z: r.z1 + off }, fmtM(rectW(r)), 'above')
    if (Math.abs(r.x0 - hb.x0) < eps) add(`ala-${name}-d`, { x: r.x0 - off, z: r.z0 }, { x: r.x0 - off, z: r.z1 }, fmtM(rectD(r)), 'left')
    else add(`ala-${name}-d`, { x: r.x1 + off, z: r.z0 }, { x: r.x1 + off, z: r.z1 }, fmtM(rectD(r)), 'right')
  })

  // Piscina: espejo de agua.
  const pool = computePool(shared)
  const water = toWorldRect(pool.water, sc.layout.pool, pool.w, pool.d)
  add('pool-l', { x: water.x0, z: water.z1 + off }, { x: water.x1, z: water.z1 + off }, fmtM(shared.pool.length), 'above')
  add('pool-w', { x: water.x0 - off, z: water.z0 }, { x: water.x0 - off, z: water.z1 }, fmtM(shared.pool.width), 'left')

  // Quincho.
  const q = quinchoSize(shared.quincho.area)
  const qr = toWorldRect(rect(0, 0, q.w, q.d), sc.layout.quincho, q.w, q.d)
  add('quincho-w', { x: qr.x0, z: qr.z1 + off }, { x: qr.x1, z: qr.z1 + off }, fmtM(q.w), 'above')
  add('quincho-d', { x: qr.x1 + off, z: qr.z0 }, { x: qr.x1 + off, z: qr.z1 }, fmtM(q.d), 'right')

  // Estacionamientos: ancho del conjunto bajo la fila y fondo al costado.
  const pk = computeParking(shared, sc.parkingAisle)
  const pr = toWorldRect(rect(0, 0, pk.w, pk.d), sc.layout.parking, pk.w, pk.d)
  add('parking-w', { x: pr.x0, z: pr.z0 - off }, { x: pr.x1, z: pr.z0 - off }, fmtM(pk.w), 'below')
  add('parking-d', { x: pr.x1 + off, z: pr.z0 }, { x: pr.x1 + off, z: pr.z1 }, fmtM(pk.d), 'right')

  // Cierre, solar y caminos no llevan cotas propias para no saturar el plano: sus fichas las detallan.
  return out
}

// ---------------------------------------------------------------------------
// Punto informativo del cierre de panderetas. Valores tomados de la configuración y la geometría.
// ---------------------------------------------------------------------------

export interface FenceInfoData {
  height: number
  module: number
  plateHeight: number
  platesPerModule: number
  perimeter: number
  netLength: number
  modules: number
  vehicleGate: number
  pedestrianGate: number
  driveway: number
  pathWidth: number
}

/** Datos del cierre para la ficha informativa. Cambian con el terreno activo y la configuración compartida. */
export function computeFenceInfo(state: ProjectState, scenarioId: ScenarioId): FenceInfoData {
  const sc = state.scenarios[scenarioId]
  const fence = computeFence(sc)
  const height = state.shared.fence.height
  const modules = fence.segments.reduce((n, s) => n + precastModules(Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z)), 0)
  return {
    height,
    module: DIMENSIONS.precastModule,
    plateHeight: DIMENSIONS.precastPlateHeight,
    platesPerModule: Math.round(height / DIMENSIONS.precastPlateHeight),
    perimeter: fence.perimeter,
    netLength: fence.frontLength + fence.sideLength,
    modules,
    vehicleGate: DIMENSIONS.vehicleGateWidth,
    pedestrianGate: DIMENSIONS.pedestrianGateWidth,
    driveway: DIMENSIONS.drivewayWidth,
    pathWidth: DIMENSIONS.pathWidth,
  }
}

/** Ficha del cierre de panderetas: solo lectura, sin precios. Las medidas son de referencia provisionales. */
export function fenceInfoCard(d: FenceInfoData) {
  return {
    title: 'Pandereta prefabricada de hormigón',
    description: 'Cierre perimetral de hormigón liso en los cuatro lados del terreno.',
    traits: [
      { label: 'Tipo', value: 'Pandereta prefabricada' },
      { label: 'Material', value: 'Hormigón prefabricado' },
      { label: 'Color', value: 'Gris claro' },
      { label: 'Terminación', value: 'Hormigón liso' },
      { label: 'Placas por módulo', value: `${d.platesPerModule}` },
    ],
    dimensions: [
      { label: 'Altura total', value: fmtM(d.height) },
      { label: 'Ancho nominal del módulo', value: fmtM(d.module) },
      { label: 'Altura nominal de cada placa', value: fmtM(d.plateHeight) },
      { label: 'Perímetro total', value: fmtM(d.perimeter) },
      { label: 'Longitud neta de panderetas', value: fmtM(d.netLength) },
      { label: 'Módulos aproximados', value: `${d.modules}` },
      { label: 'Portón vehicular (ancho libre)', value: fmtM(d.vehicleGate) },
      { label: 'Acceso peatonal', value: fmtM(d.pedestrianGate) },
      { label: 'Camino vehicular', value: fmtM(d.driveway) },
      { label: 'Camino peatonal', value: fmtM(d.pathWidth) },
    ],
    note: 'Medidas de referencia provisionales. No incluye datos estructurales ni espesores definitivos.',
    schematic: { module: d.module, height: d.height, plates: d.platesPerModule },
  }
}


// ---------- Estacionamiento: maniobrabilidad y fichas de información ----------

/** Geometría de maniobra del estacionamiento de un terreno (orientación 0: transversal; 90/270: longitudinal). */
export function parkingManeuverLayout(state: ProjectState, scenarioId: ScenarioId) {
  const sc = state.scenarios[scenarioId]
  const pk = computeParking(state.shared, sc.parkingAisle)
  const { w: pw } = elementSize('parking', state.shared, sc.parkingAisle)
  const base = {
    width: pw,
    aisle: sc.parkingAisle,
    slotDepth: DIMENSIONS.parkingSpaceDepth,
    slotWidth: DIMENSIONS.parkingSpaceWidth,
    margin: DIMENSIONS.parkingMargin,
    slots: state.shared.parking.spaces,
  }
  if (sc.layout.parking.rot !== 0) {
    // Conjunto girado: el acceso entra por el extremo de la fila y el carril queda junto al pasillo exterior.
    const L: LongitudinalLayout = {
      length: pw,
      depth: pk.d,
      aisle: sc.parkingAisle,
      slotDepth: DIMENSIONS.parkingSpaceDepth,
      slotWidth: DIMENSIONS.parkingSpaceWidth,
      margin: DIMENSIONS.parkingMargin,
      slots: state.shared.parking.spaces,
      laneZ: LANE_Z,
      dir: sc.layout.parking.rot === 90 ? 1 : -1,
    }
    return { kind: 'longitudinal' as const, L }
  }
  return {
    kind: 'transversal' as const,
    layout: {
      ...base,
      /** Acceso vehicular en coordenadas locales del conjunto (el portón queda alineado con el centro). */
      gateX: sc.vehicleGateX - (sc.layout.parking.x - pk.w / 2),
    },
  }
}

const maneuverCache = new Map<string, ManeuverResult[]>()

/**
 * Resultados de la simulación de maniobras, en coordenadas locales del conjunto (cacheados por geometría).
 * En el conjunto longitudinal con acceso por x = longitud, las trayectorias se reflejan para quedar en coordenadas locales.
 */
export function computeManeuvers(state: ProjectState, scenarioId: ScenarioId): ManeuverResult[] {
  const sc = state.scenarios[scenarioId]
  const lay = parkingManeuverLayout(state, scenarioId)
  const key = JSON.stringify([lay, sc.layout.parking.rot])
  const hit = maneuverCache.get(key)
  if (hit) return hit
  let res: ManeuverResult[]
  if (lay.kind === 'transversal') {
    res = evaluateParking(lay.layout, VEHICLES)
  } else {
    const L = lay.L
    res = evaluateLongitudinal(L, VEHICLES)
    if (L.dir < 0) {
      res = res.map((r) => ({
        ...r,
        path: r.path?.map((q) => ({ c: { x: L.length - q.c.x, z: q.c.z }, h: { x: -q.h.x, z: q.h.z } })) ?? null,
      }))
    }
  }
  maneuverCache.set(key, res)
  return res
}

/** Resumen de maniobras por tipo de vehículo: cuántos cajones se validan para cada uno. */
export function maneuverSummary(state: ProjectState, scenarioId: ScenarioId) {
  const res = computeManeuvers(state, scenarioId)
  return VEHICLES.map((v) => {
    const mine = res.filter((r) => r.vehicle === v.id)
    return { vehicle: v, ok: mine.filter((r) => r.feasible).length, total: mine.length }
  })
}

/**
 * Proyección de la cubierta: 0,2 m de voladizo lateral, 0,2 m delante del pasillo y 0,25 m detrás de los cajones
 * (ver Parking en Scene.tsx). Es la única fuente de la superficie techada.
 */
export function roofProjection(shared: ProjectState['shared']) {
  const pk = computeParking(shared)
  const len = pk.w + 0.4
  const depth = DIMENSIONS.parkingSpaceDepth + 0.45
  return { len, depth, area: len * depth }
}

/** Fichas de acceso, estacionamientos, área de maniobras y cubierta. Todos los datos salen del modelo. */
export function parkingDetailCards(state: ProjectState, scenarioId: ScenarioId) {
  const sc = state.scenarios[scenarioId]
  const pk = computeParking(state.shared, sc.parkingAisle)
  const n = state.shared.parking.spaces
  const sw = DIMENSIONS.parkingSpaceWidth
  const sd = DIMENSIONS.parkingSpaceDepth
  const aisle = sc.parkingAisle
  const access = computeAccess(state.shared, sc)
  const drive = access.driveway.reduce((sum, r) => sum + Math.max(r.x1 - r.x0, r.z1 - r.z0), 0)
  const summary = maneuverSummary(state, scenarioId)
  const allOk = summary.every((s) => s.ok === s.total)
  const maneuverRows = summary.map((s) => ({ label: s.vehicle.label, value: `${s.ok} de ${s.total} cajones` }))
  // Verificación cajón por cajón: ingreso, giro y salida con los demás cajones ocupados y los pilares traseros.
  const results = computeManeuvers(state, scenarioId)
  const slotRows = Array.from({ length: state.shared.parking.spaces }, (_, k) => ({
    label: `Cajón ${k + 1}`,
    value: VEHICLES.map((v) => `${v.label.split(' ')[0]} ${results.find((r) => r.vehicle === v.id && r.slot === k)?.feasible ? 'OK' : 'no'}`).join(' · '),
  }))
  const roof = roofProjection(state.shared)
  const rise = DIMENSIONS.carportRise
  // Puntos de anclaje de las fichas, en coordenadas del mundo (válidos para cualquier orientación).
  const at = (x: number, z: number) => toWorld({ x, z }, sc.layout.parking, pk.w, pk.d)
  const dw = access.driveway[0]
  const gateAnchor = { x: (dw.x0 + dw.x1) / 2 + 2.8, z: (dw.z0 + dw.z1) / 2 }
  const anchors = [gateAnchor, at(pk.w / 2, aisle + sd / 2), at(pk.w / 2, aisle / 2), at(pk.w / 2, pk.d + 0.8)]

  return {
    anchors,
    access: {
      title: 'Acceso vehicular',
      description: 'Ingreso desde la calle por el portón vehicular, con un solo camino recto hasta el pasillo de maniobra.',
      traits: [
        { label: 'Material', value: 'Gravilla compactada y estabilizada, con bordes de hormigón' },
        { label: 'Sentido de circulación', value: 'Doble sentido por el mismo portón' },
      ],
      dimensions: [
        { label: 'Largo', value: fmtM(drive) },
        { label: 'Ancho', value: fmtM(DIMENSIONS.drivewayWidth) },
        { label: 'Maniobra frontal pavimentada', value: fmtM2(access.apron.reduce((s, r) => s + (r.x1 - r.x0) * (r.z1 - r.z0), 0)) },
        { label: 'Pavimento bajo cubierta (pasillo y cajones)', value: fmtM2(pk.w * pk.d) },
        { label: 'Superficie del camino', value: fmtM2(access.driveway.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.z1 - r.z0), 0)) },
      ],
      note: 'Medidas provisionales. Pendiente de validación profesional.',
    },
    parking: {
      title: 'Estacionamientos',
      description: `${n} cajones de ${fmtM(sw)} × ${fmtM(sd)}, con hormigón gris claro y líneas de demarcación.`,
      traits: [{ label: 'Material del pavimento', value: 'Hormigón gris claro, con pendiente hacia el pasillo' }],
      dimensions: [
        { label: 'Capacidad', value: String(n) },
        { label: 'Ancho por cajón', value: fmtM(sw) },
        { label: 'Largo por cajón', value: fmtM(sd) },
        { label: 'Superficie de cajones', value: fmtM2(n * sw * sd) },
      ],
      note: 'Cajones de referencia. Las dimensiones definitivas dependen del vehículo elegido.',
    },
    maneuver: {
      title: 'Área de maniobras',
      description: 'Pasillo entre el acceso y los cajones. Cada vehículo entra, gira, estaciona y sale sin mover a los demás.',
      traits: [
        { label: 'Resultado de validación', value: allOk ? 'Cumple con todos los vehículos' : 'No cumple: revisar pasillo' },
        ...maneuverRows,
        ...slotRows,
      ],
      dimensions: [
        { label: 'Largo', value: fmtM(pk.w) },
        { label: 'Profundidad del pasillo', value: fmtM(aisle) },
        { label: 'Superficie', value: fmtM2(pk.w * aisle) },
      ],
      note: 'Simulación cinemática simplificada: radios de giro de referencia, pilares traseros como obstáculos, sin dinámica ni normativa.',
    },
    roof: {
      title: 'Cubierta',
      description: `Estructura continua sobre los ${n} cajones, con pendiente hacia el fondo y canaletas con bajadas en los pilares posteriores.`,
      traits: [
        { label: 'Estructura', value: 'Metálica negra mate' },
        { label: 'Techo', value: 'Panel metálico antracita con pendiente' },
      ],
      dimensions: [
        { label: 'Largo', value: fmtM(roof.len) },
        { label: 'Ancho', value: fmtM(roof.depth) },
        { label: 'Superficie techada', value: fmtM2(roof.area) },
        { label: 'Altura libre (borde trasero)', value: fmtM(DIMENSIONS.carportClearance) },
        { label: 'Altura libre (borde frontal)', value: fmtM(DIMENSIONS.carportClearance + rise) },
      ],
      note: 'Dimensiones estructurales preliminares. Deben validarse con un profesional competente.',
    },
  }
}

/** Ficha del quincho: medidas del modelo y características nuevas marcadas como propuesta provisional. Sin costos. */
export function quinchoInfoCard(shared: ProjectState['shared']) {
  const q = quinchoSize(shared.quincho.area)
  const seats = quinchoChairCount()
  return {
    title: 'Quincho',
    description:
      'Espacio recreativo junto a la piscina, con frente abierto hacia la terraza, cocina y parrilla contra el muro posterior y comedor bajo cubierta.',
    traits: [
      { label: 'Materiales', value: 'Estructura metálica antracita, pilares con revestimiento de madera, muro de estuco (propuesta)' },
      { label: 'Tipo de cubierta', value: 'Metálica oscura con pendiente, cielo de madera (propuesta)' },
      { label: 'Tipo de piso', value: 'Porcelanato exterior antideslizante, imitación madera (propuesta)' },
      { label: 'Capacidad del comedor', value: `${seats} personas (propuesta)` },
      {
        label: 'Equipamiento',
        value: 'Parrilla empotrada con rejilla, campana y chimenea, mesón, lavaplatos, muebles inferiores, frigobar, despensa y televisión (propuesta)',
      },
    ],
    dimensions: [
      { label: 'Largo', value: fmtM(q.w) },
      { label: 'Ancho', value: fmtM(q.d) },
      { label: 'Altura libre (frente)', value: fmtM(QUINCHO_HEIGHTS.eave) },
      { label: 'Altura de cumbrera', value: fmtM(QUINCHO_HEIGHTS.ridge) },
      { label: 'Superficie', value: fmtM2(q.w * q.d) },
    ],
    note: 'Distribución, mobiliario, piso, cubierta y equipamiento son propuestas provisionales. Pendiente de validación.',
  }
}
