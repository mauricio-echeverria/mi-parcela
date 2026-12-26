import type {
  DistributionId,
  DistributionLayout,
  PoolLightColor,
  PriceKey,
  PriceTable,
  ProjectState,
  ScenarioConfig,
  ScenarioId,
  SharedConfig,
  StageId,
} from '../types'

export const STATE_VERSION = 13

/** Configuración arquitectónica central (compartida por ambos terrenos). */
export const DEFAULT_SHARED: SharedConfig = {
  house: {
    area: 150,
    bedrooms: 4,
    bathrooms: 2,
    socialShare: 0.62,
    socialWingDepth: 5.6,
    privateWingDepth: 8,
    wallHeight: 2.6,
    upperFloor: true,
  },
  pool: { length: 8, width: 4, deckWidth: 1.5, loungers: 4, lighting: true, lightColor: 'azul' },
  quincho: { area: 30, grill: true, counter: true, diningSeats: 8 },
  parking: { spaces: 4, covered: 4 },
  fence: {
    frontType: 'hormigon-prefabricado',
    sideType: 'hormigon-prefabricado',
    height: 2,
    cameras: 4,
    lightSpacing: 20,
  },
  solar: {
    panels: 14,
    panelWatts: 570,
    inverterKw: 8,
    batteryKwh: 10,
    gridTie: true,
    location: 'roof-house',
    azimuth: 0,
    tilt: 25,
  },
  materials: {
    system: 'metalcon',
    finish: 'media',
    facadeColor: '#f2f2ef',
    roofColor: '#2b2f33',
    woodAccents: true,
  },
  vegetation: { hedge: true, trees: 24, lawnArea: 600 },
  future: { extraCoveredSpaces: 4, houseExtensionArea: 20 },
}

/** Nombres visibles de las distribuciones. */
export const DISTRIBUTION_META: Record<DistributionId, { name: string; short: string }> = {
  V1: { name: 'Distribución V1 — Original', short: 'V1 Original' },
  V2: { name: 'Distribución V2 — Vivienda central y patio privado', short: 'V2 Patio privado' },
}

/**
 * Posiciones y entorno por distribución y terreno. Solo cambian posiciones, orientaciones, puertas y áreas reservadas;
 * las dimensiones de la vivienda, piscina, quincho y estacionamiento vienen de SHARED.
 * Ver DESIGN_DECISIONS.md (Propuesta pendiente) y AGENTS.md, sección 4.1.
 */
export const DISTRIBUTION_LAYOUTS: Record<DistributionId, Record<ScenarioId, DistributionLayout>> = {
  V1: {
    A: {
      layout: {
        house: { x: 25, z: 42.4, rot: 0 },
        pool: { x: 30.2, z: 45.14, rot: 0 },
        quincho: { x: 40.2, z: 45.14, rot: 0 },
        parking: { x: 11.8, z: 27, rot: 0 },
        techRoom: { x: 14.2, z: 43.25, rot: 0 },
        toolShed: { x: 8, z: 60, rot: 180 },
        waterStorage: { x: 18, z: 28, rot: 0 },
        solarGround: { x: 12, z: 70, rot: 0 },
      },
      vehicleGateX: 11.8,
      pedestrianGateX: 24.05,
      reserved: [],
      parkingAisle: 10.5,
    },
    B: {
      layout: {
        house: { x: 50, z: 42.4, rot: 0 },
        pool: { x: 55.2, z: 45.14, rot: 0 },
        quincho: { x: 65.2, z: 45.14, rot: 0 },
        parking: { x: 17.8, z: 27, rot: 0 },
        techRoom: { x: 39.2, z: 43.25, rot: 0 },
        toolShed: { x: 80, z: 60, rot: 180 },
        waterStorage: { x: 71, z: 30, rot: 0 },
        solarGround: { x: 20, z: 70, rot: 0 },
      },
      vehicleGateX: 17.8,
      pedestrianGateX: 49.05,
      reserved: [],
      parkingAisle: 10.5,
    },
  },
  V2: {
    A: {
      layout: {
        house: { x: 31.9, z: 40, rot: 0 },
        pool: { x: 38.7, z: 44.25, rot: 0 },
        quincho: { x: 40.6, z: 52, rot: 0 },
        parking: { x: 7.75, z: 14, rot: 90 },
        techRoom: { x: 14.5, z: 62, rot: 0 },
        toolShed: { x: 16, z: 52, rot: 90 },
        waterStorage: { x: 18, z: 28, rot: 0 },
        solarGround: { x: 12, z: 70, rot: 0 },
      },
      vehicleGateX: 11.5,
      pedestrianGateX: 24.05,
      reserved: [{ id: 'posterior', label: 'Ampliación posterior', x0: 26, z0: 57, x1: 48, z1: 97 }],
      parkingAisle: 6,
    },
    B: {
      layout: {
        house: { x: 54, z: 40, rot: 0 },
        pool: { x: 60.8, z: 44.25, rot: 0 },
        quincho: { x: 71.3, z: 44.25, rot: 0 },
        parking: { x: 92.25, z: 18, rot: 270 },
        techRoom: { x: 84, z: 60, rot: 0 },
        toolShed: { x: 92, z: 66, rot: 180 },
        waterStorage: { x: 71, z: 30, rot: 0 },
        solarGround: { x: 88, z: 84, rot: 0 },
      },
      vehicleGateX: 88.5,
      pedestrianGateX: 49.05,
      reserved: [{ id: 'oeste', label: 'Ampliación oeste y jardín lateral', x0: 3, z0: 8, x1: 42, z1: 94 }],
      parkingAisle: 6,
    },
  },
}

/** Terrenos con sus dimensiones y precios. Las posiciones activas se copian desde DISTRIBUTION_LAYOUTS. */
export const DEFAULT_SCENARIOS: Record<'A' | 'B', ScenarioConfig> = {
  A: {
    id: 'A',
    name: 'Media hectárea',
    width: 50,
    depth: 100,
    landPricePerM2: 9000,
    ...structuredClone(DISTRIBUTION_LAYOUTS.V1.A),
  },
  B: {
    id: 'B',
    name: 'Una hectárea',
    width: 100,
    depth: 100,
    landPricePerM2: 7500,
    ...structuredClone(DISTRIBUTION_LAYOUTS.V1.B),
  },
}

export interface PriceMeta {
  label: string
  unit: string
  group: string
}

/**
 * Precios unitarios de referencia en CLP. Son estimaciones conceptuales,
 * no cotizaciones comerciales. Todos son editables desde la interfaz.
 */
export const DEFAULT_PRICES: PriceTable = {
  houseMetalcon: 950_000,
  houseMadera: 880_000,
  houseSip: 920_000,
  poolPerM2: 450_000,
  poolDeckPerM2: 65_000,
  poolEquipment: 1_800_000,
  poolLighting: 450_000,
  lounger: 120_000,
  quinchoPerM2: 420_000,
  grill: 1_200_000,
  counter: 900_000,
  parkingOpen: 350_000,
  parkingCovered: 1_300_000,
  fenceFrontDecorative: 85_000,
  fenceFrontMesh: 24_000,
  fenceFrontWall: 140_000,
  fenceSideMesh: 22_000,
  fenceSideMetal: 70_000,
  vehicleGate: 2_500_000,
  pedestrianGate: 450_000,
  camera: 180_000,
  securityLight: 120_000,
  hedgePerM: 8_000,
  solarPanel: 150_000,
  solarStructurePerPanel: 60_000,
  inverterPerKw: 230_000,
  batteryPerKwh: 450_000,
  gridConnection: 600_000,
  techRoom: 2_500_000,
  well: 8_000_000,
  septic: 3_500_000,
  electricalConnection: 1_500_000,
  lawnPerM2: 4_500,
  tree: 35_000,
  pathPerM2: 25_000,
  drivewayPerM2: 12_000,
  futureExtensionPerM2: 950_000,
  architecturePct: 6,
  contingencyPct: 10,
}

export const PRICE_META: Record<PriceKey, PriceMeta> = {
  houseMetalcon: { label: 'Vivienda Metalcon', unit: 'CLP/m²', group: 'Vivienda' },
  houseMadera: { label: 'Vivienda madera', unit: 'CLP/m²', group: 'Vivienda' },
  houseSip: { label: 'Vivienda paneles SIP', unit: 'CLP/m²', group: 'Vivienda' },
  poolPerM2: { label: 'Piscina (espejo de agua)', unit: 'CLP/m²', group: 'Piscina' },
  poolDeckPerM2: { label: 'Terraza de piscina', unit: 'CLP/m²', group: 'Piscina' },
  poolEquipment: { label: 'Sala de filtrado y equipos', unit: 'CLP', group: 'Piscina' },
  poolLighting: { label: 'Iluminación piscina', unit: 'CLP', group: 'Piscina' },
  lounger: { label: 'Reposera', unit: 'CLP/u', group: 'Piscina' },
  quinchoPerM2: { label: 'Quincho techado', unit: 'CLP/m²', group: 'Quincho' },
  grill: { label: 'Parrilla', unit: 'CLP', group: 'Quincho' },
  counter: { label: 'Mesón', unit: 'CLP', group: 'Quincho' },
  parkingOpen: { label: 'Estacionamiento exterior', unit: 'CLP/u', group: 'Estacionamientos' },
  parkingCovered: { label: 'Estacionamiento techado', unit: 'CLP/u', group: 'Estacionamientos' },
  fenceFrontDecorative: { label: 'Cierre frontal metálico decorativo', unit: 'CLP/ml', group: 'Cierre' },
  fenceFrontMesh: { label: 'Cierre frontal malla', unit: 'CLP/ml', group: 'Cierre' },
  fenceFrontWall: { label: 'Cierre frontal muro mixto', unit: 'CLP/ml', group: 'Cierre' },
  fenceSideMesh: { label: 'Malla galvanizada con postes', unit: 'CLP/ml', group: 'Cierre' },
  fenceSideMetal: { label: 'Cierre lateral metálico', unit: 'CLP/ml', group: 'Cierre' },
  vehicleGate: { label: 'Portón vehicular eléctrico', unit: 'CLP', group: 'Cierre' },
  pedestrianGate: { label: 'Acceso peatonal', unit: 'CLP', group: 'Cierre' },
  camera: { label: 'Cámara de seguridad', unit: 'CLP/u', group: 'Cierre' },
  securityLight: { label: 'Luminaria perimetral', unit: 'CLP/u', group: 'Cierre' },
  hedgePerM: { label: 'Cerco vivo', unit: 'CLP/ml', group: 'Cierre' },
  solarPanel: { label: 'Panel solar', unit: 'CLP/u', group: 'Energía solar' },
  solarStructurePerPanel: { label: 'Estructura e instalación', unit: 'CLP/panel', group: 'Energía solar' },
  inverterPerKw: { label: 'Inversor híbrido', unit: 'CLP/kW', group: 'Energía solar' },
  batteryPerKwh: { label: 'Baterías de litio', unit: 'CLP/kWh', group: 'Energía solar' },
  gridConnection: { label: 'Conexión a red (net billing)', unit: 'CLP', group: 'Energía solar' },
  techRoom: { label: 'Sala técnica', unit: 'CLP', group: 'Energía solar' },
  well: { label: 'Pozo y sistema de agua', unit: 'CLP', group: 'Urbanización' },
  septic: { label: 'Fosa séptica y drenes', unit: 'CLP', group: 'Urbanización' },
  electricalConnection: { label: 'Empalme eléctrico', unit: 'CLP', group: 'Urbanización' },
  lawnPerM2: { label: 'Césped', unit: 'CLP/m²', group: 'Jardines y caminos' },
  tree: { label: 'Árbol', unit: 'CLP/u', group: 'Jardines y caminos' },
  pathPerM2: { label: 'Caminos peatonales', unit: 'CLP/m²', group: 'Jardines y caminos' },
  drivewayPerM2: { label: 'Camino vehicular (maicillo)', unit: 'CLP/m²', group: 'Jardines y caminos' },
  futureExtensionPerM2: { label: 'Ampliación futura', unit: 'CLP/m²', group: 'Ampliaciones' },
  architecturePct: { label: 'Arquitectura y permisos', unit: '% de obras', group: 'Honorarios' },
  contingencyPct: { label: 'Imprevistos', unit: '% del total', group: 'Honorarios' },
}

export const STAGE_LABELS: Record<StageId, string> = {
  1: 'Compra del terreno',
  2: 'Cierre perimetral y portón',
  3: 'Urbanización y servicios',
  4: 'Construcción de la vivienda',
  5: 'Instalación solar',
  6: 'Piscina y quincho',
  7: 'Estacionamientos y jardines',
  8: 'Futuras ampliaciones',
}

export function createDefaultState(): ProjectState {
  return structuredClone({
    version: STATE_VERSION,
    shared: DEFAULT_SHARED,
    // La distribución inicial (V2) se aplica a la vista de cada terreno, igual que applyDistribution en store.ts.
    scenarios: {
      A: { ...structuredClone(DEFAULT_SCENARIOS.A), ...structuredClone(DISTRIBUTION_LAYOUTS.V2.A) },
      B: { ...structuredClone(DEFAULT_SCENARIOS.B), ...structuredClone(DISTRIBUTION_LAYOUTS.V2.B) },
    },
    distribution: 'V2' as DistributionId,
    distributions: DISTRIBUTION_LAYOUTS,
    prices: DEFAULT_PRICES,
    stages: {
      current: 7 as StageId,
      enabled: { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true, 8: false },
    },
  })
}

/** Medidas de referencia fijas, en metros. */
export const DIMENSIONS = {
  // Estacionamiento (validado con src/logic/maneuver.ts; valores provisionales, ver DESIGN_DECISIONS.md)
  parkingSpaceWidth: 2.8,
  parkingSpaceDepth: 5.5,
  /** Pasillo de maniobra: la camioneta de referencia es la que exige más profundidad. */
  parkingAisle: 10.5,
  /** Margen lateral entre el conjunto y el primer y último cajón (espacio de apertura de puertas). */
  parkingMargin: 0.7,
  /** Altura libre preliminar bajo la cubierta, en el borde trasero (el más bajo). */
  carportClearance: 2.6,
  /** Pendiente de la cubierta: el borde frontal queda 0,17 m más alto y el agua baja hacia atrás. */
  carportRise: 0.17,
  carportRoofThickness: 0.16,
  drivewayWidth: 5,
  vehicleGateWidth: 5,
  pedestrianGateWidth: 1.2,
  // Cierre interior de la zona vehicular (propuesta; dimensiones provisionales, ver DESIGN_DECISIONS.md)
  vehicleFenceHeight: 1.5,
  vehicleFenceBarClear: 0.05,
  vehicleFenceBottomGap: 0.1,
  vehicleFencePostSpacing: 2.5,
  vehicleDoorWidth: 1.2,
  vehicleFenceRearOffset: 0.3,
  vehicleFenceClearance: 0.3,
  pathWidth: 1.2,
  // Sendero principal de hormigón (portón peatonal → entrada), referencial: 1,50 m
  mainPathWidth: 1.5,
  panelLength: 2.278,
  panelWidth: 1.134,
  techRoomWidth: 3,
  techRoomDepth: 2.5,
  // Bodega de herramientas y mantenimiento (propuesta; dimensiones provisionales, ver DESIGN_DECISIONS.md)
  toolShedWidth: 6,
  toolShedDepth: 4,
  toolShedHeight: 2.7,
  toolShedDoorWidth: 2.4,
  toolShedDoorHeight: 2.3,
  toolShedFloorRise: 0.15,
  // Almacenamiento de agua (propuesta; volúmenes de referencia del proyecto, dimensiones provisionales)
  waterPotableLiters: 5000,
  waterRainLitersA: 10000,
  waterRainLitersB: 20000,
  waterStorageWidth: 7,
  waterStorageDepth: 4,
  waterPotableDiameter: 2,
  waterPotableHeight: 1.6,
  waterRainDiameterA: 2.6,
  waterRainHeightA: 1.9,
  waterRainDiameterB: 3.2,
  waterRainHeightB: 2.5,
  waterRoofEfficiency: 0.8,
  // Segundo piso parcial de la vivienda (propuesta; dimensiones provisionales, ver DESIGN_DECISIONS.md)
  upperFloorWidth: 8,
  upperFloorDepth: 6.25,
  upperFloorHeight: 2.6,
  upperFloorSlab: 0.3,
  terraceWidth: 6,
  terraceDepth: 2.5,
  stairRisers: 17,
  stairTread: 0.27,
  stairWidth: 1,
  postSpacing: 3,
  // Cierre de panderetas prefabricadas de hormigón (valores provisionales, ver DESIGN_DECISIONS.md)
  precastModule: 2,
  precastPillar: 0.22,
  precastThickness: 0.12,
  precastPlateHeight: 0.5,
}

/** Colores de la iluminación nocturna de la piscina (propuesta). `color` es la luz; `water` el tono del agua de noche. */
export const POOL_LIGHT_COLORS: Record<PoolLightColor, { label: string; color: string; water: string }> = {
  azul: { label: 'Azul', color: '#7fe3ff', water: '#0b6a88' },
  blanco: { label: 'Blanco cálido', color: '#fff1d6', water: '#7a6a4f' },
  ambar: { label: 'Ámbar', color: '#ffb457', water: '#8a5a1f' },
  verde: { label: 'Verde', color: '#7ee8a0', water: '#1f7a4a' },
}
