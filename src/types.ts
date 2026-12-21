// Tipos del dominio. Todas las medidas están en metros y los montos en CLP.
// Sistema de coordenadas del plano: x = este (ancho del terreno), z = norte (fondo).
// El frente del terreno (calle) está en z = 0.

export type ScenarioId = 'A' | 'B'
export type ViewMode = '2d' | '3d' | 'interior'
export type Rotation = 0 | 90 | 180 | 270

export type ElementId = 'house' | 'pool' | 'quincho' | 'parking' | 'techRoom' | 'solarGround' | 'toolShed' | 'waterStorage'

export const STAGES = [1, 2, 3, 4, 5, 6, 7, 8] as const
export type StageId = (typeof STAGES)[number]

/** Posición de un elemento: centro de su huella y rotación antihoraria vista desde arriba. */
export interface Placement {
  x: number
  z: number
  rot: Rotation
}

export type ConstructionSystem = 'metalcon' | 'madera' | 'sip'
export type FinishLevel = 'economica' | 'media' | 'superior'
export type FrontFenceType = 'metalico-decorativo' | 'malla-galvanizada' | 'muro-mixto' | 'hormigon-prefabricado'
export type SideFenceType = 'malla-galvanizada' | 'metalico' | 'hormigon-prefabricado'
export type SolarLocation = 'roof-house' | 'roof-parking' | 'ground'

export interface HouseConfig {
  area: number
  bedrooms: number
  bathrooms: number
  /** Proporción de la superficie destinada al ala social (living, comedor, cocina, oficina, logia). */
  socialShare: number
  socialWingDepth: number
  privateWingDepth: number
  wallHeight: number
  /** Segundo piso parcial sobre el ala privada (propuesta; dimensiones provisionales). */
  upperFloor: boolean
}

/** Color de la iluminación nocturna de la piscina (propuesta). */
export type PoolLightColor = 'azul' | 'blanco' | 'ambar' | 'verde'

export interface PoolConfig {
  length: number
  width: number
  deckWidth: number
  loungers: number
  lighting: boolean
  lightColor: PoolLightColor
}

export interface QuinchoConfig {
  area: number
  grill: boolean
  counter: boolean
  diningSeats: number
}

export interface ParkingConfig {
  spaces: number
  covered: number
}

export interface FenceConfig {
  frontType: FrontFenceType
  sideType: SideFenceType
  height: number
  cameras: number
  lightSpacing: number
}

export interface SolarConfig {
  panels: number
  panelWatts: number
  inverterKw: number
  batteryKwh: number
  gridTie: boolean
  location: SolarLocation
  /** 0 = hacia el norte (óptimo en Chile). Grados, positivo hacia el este. */
  azimuth: number
  tilt: number
}

export interface MaterialsConfig {
  system: ConstructionSystem
  finish: FinishLevel
  facadeColor: string
  roofColor: string
  woodAccents: boolean
}

export interface VegetationConfig {
  hedge: boolean
  trees: number
  lawnArea: number
}

export interface FutureConfig {
  extraCoveredSpaces: number
  houseExtensionArea: number
}

/** Configuración arquitectónica central, compartida por ambos escenarios. */
export interface SharedConfig {
  house: HouseConfig
  pool: PoolConfig
  quincho: QuinchoConfig
  parking: ParkingConfig
  fence: FenceConfig
  solar: SolarConfig
  materials: MaterialsConfig
  vegetation: VegetationConfig
  future: FutureConfig
}

/** Configuración propia de cada terreno: dimensiones, precio y ubicación de elementos. */
export interface ScenarioConfig {
  id: ScenarioId
  name: string
  width: number
  depth: number
  landPricePerM2: number
  layout: Record<ElementId, Placement>
  vehicleGateX: number
  pedestrianGateX: number
  /** Áreas reservadas de la distribución activa. */
  reserved: ReservedArea[]
  /** Profundidad del pasillo de maniobra de la distribución activa (m). */
  parkingAisle: number
}

export type PriceKey =
  | 'houseMetalcon'
  | 'houseMadera'
  | 'houseSip'
  | 'poolPerM2'
  | 'poolDeckPerM2'
  | 'poolEquipment'
  | 'poolLighting'
  | 'lounger'
  | 'quinchoPerM2'
  | 'grill'
  | 'counter'
  | 'parkingOpen'
  | 'parkingCovered'
  | 'fenceFrontDecorative'
  | 'fenceFrontMesh'
  | 'fenceFrontWall'
  | 'fenceSideMesh'
  | 'fenceSideMetal'
  | 'vehicleGate'
  | 'pedestrianGate'
  | 'camera'
  | 'securityLight'
  | 'hedgePerM'
  | 'solarPanel'
  | 'solarStructurePerPanel'
  | 'inverterPerKw'
  | 'batteryPerKwh'
  | 'gridConnection'
  | 'techRoom'
  | 'well'
  | 'septic'
  | 'electricalConnection'
  | 'lawnPerM2'
  | 'tree'
  | 'pathPerM2'
  | 'drivewayPerM2'
  | 'futureExtensionPerM2'
  | 'architecturePct'
  | 'contingencyPct'

export type PriceTable = Record<PriceKey, number>

/** Distribución del predio: V1 original, V2 vivienda central con patio privado. Solo cambian posiciones. */
export type DistributionId = 'V1' | 'V2'

/** Área reservada para una ampliación futura. Coordenadas del plano (x este, z norte). */
export interface ReservedArea {
  id: string
  label: string
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Posiciones y entorno de una distribución para un terreno concreto. */
export interface DistributionLayout {
  layout: Record<ElementId, Placement>
  vehicleGateX: number
  pedestrianGateX: number
  reserved: ReservedArea[]
  /** Profundidad del pasillo de maniobra (m). Depende de la orientación del conjunto de estacionamientos. */
  parkingAisle: number
}

export interface ProjectState {
  version: number
  shared: SharedConfig
  /** Terrenos. `layout`, `vehicleGateX` y `pedestrianGateX` reflejan siempre la distribución activa. */
  scenarios: Record<ScenarioId, ScenarioConfig>
  /** Distribución activa. */
  distribution: DistributionId
  /** Posiciones guardadas de cada distribución, por terreno. Fuente de verdad al guardar. */
  distributions: Record<DistributionId, Record<ScenarioId, DistributionLayout>>
  prices: PriceTable
  stages: {
    current: StageId
    enabled: Record<StageId, boolean>
  }
}

export interface Rect {
  x0: number
  z0: number
  x1: number
  z1: number
}
