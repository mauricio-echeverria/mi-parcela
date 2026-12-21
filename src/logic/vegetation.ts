// Catálogo de vegetación del proyecto. Datos provisionales (propuesta): dimensiones, riego, raíces
// y seguridad para mascotas deben validarse con un profesional y con el suelo y el clima reales.
// La toxicidad se indica según listas veterinarias habituales; antes de usarla como guía, verificar.

export type Season = 'primavera' | 'verano' | 'otoño' | 'invierno'
export const SEASONS: { id: Season; label: string }[] = [
  { id: 'primavera', label: 'Primavera' },
  { id: 'verano', label: 'Verano' },
  { id: 'otoño', label: 'Otoño' },
  { id: 'invierno', label: 'Invierno' },
]

/** Calidad gráfica: cuántas masas de follaje se dibujan por árbol y si hay viento. */
export type Quality = 'bajo' | 'medio' | 'alto'
export const QUALITY_LABELS: Record<Quality, string> = { bajo: 'Bajo', medio: 'Medio', alto: 'Alto' }
export const QUALITY_CLUSTERS: Record<Quality, number> = { bajo: 14, medio: 26, alto: 44 }
export const QUALITY_WIND: Record<Quality, boolean> = { bajo: false, medio: true, alto: true }

export type VegCategory = 'sombra' | 'ornamental' | 'frutal' | 'arbusto' | 'planta baja' | 'gramínea' | 'césped' | 'tropical en maceta'
export type WaterNeed = 'baja' | 'media' | 'alta'
export type PetSafety = 'segura' | 'precaución' | 'tóxica'

export interface VegSpecies {
  id: string
  name: string
  latin: string
  category: VegCategory
  /** Hoja perenne (true) o caduca (false). */
  evergreen: boolean
  /** Altura adulta estimada (texto para el propietario). */
  heightAdult: string
  /** Altura representada en el modelo (m), antes de la variación por ejemplar. */
  heightModel: number
  /** Radio de copa adulta (m). 0 para plantas bajas. */
  crownAdult: number
  water: WaterNeed
  roots: string
  pets: PetSafety
  petNote: string
  maintenance: string
  /** Estación de floración, si la tiene. */
  flowering?: Season
  flowerColor?: string
  trunk: string
  /** Dos tonos de follaje por estación (sombra y luz de la copa). */
  foliage: Record<Season, [string, string]>
  role: string
}

const fol = (p: [string, string], v: [string, string], o: [string, string], i: [string, string]): Record<Season, [string, string]> => ({
  primavera: p,
  verano: v,
  otoño: o,
  invierno: i,
})

export const VEG_SPECIES: Record<string, VegSpecies> = {
  olivo: {
    id: 'olivo',
    name: 'Olivo',
    latin: 'Olea europaea',
    category: 'frutal',
    evergreen: true,
    heightAdult: '4 a 6 m',
    heightModel: 4.6,
    crownAdult: 2.3,
    water: 'baja',
    roots: 'Extensas y superficiales; mantener 3 m de pavimentos y tuberías',
    pets: 'precaución',
    petNote: 'Hojas y frutos pueden causar molestias digestivas. Consultar veterinario.',
    maintenance: 'Poda de formación; recoger frutos caídos.',
    trunk: '#6e6252',
    foliage: fol(['#9aa98a', '#8a9b78'], ['#8d9c79', '#7d8f6a'], ['#8f9a79', '#7f8b6a'], ['#7f8a70', '#6f7b61']),
    role: 'Ornamental y frutal, copa plateada',
  },
  algarrobo: {
    id: 'algarrobo',
    name: 'Algarrobo',
    latin: 'Ceratonia siliqua',
    category: 'sombra',
    evergreen: true,
    heightAdult: '6 a 8 m',
    heightModel: 6.8,
    crownAdult: 3.3,
    water: 'baja',
    roots: 'Pivotante profunda; alejar de muros y fundaciones',
    pets: 'precaución',
    petNote: 'Las vainas en exceso pueden causar molestias digestivas.',
    maintenance: 'Poda de aclareo; recoger vainas en temporada.',
    trunk: '#5b4a3a',
    foliage: fol(['#5f7f4f', '#6b8c55'], ['#4f6f42', '#5b7b47'], ['#56703f', '#647f4a'], ['#4d6540', '#58714a']),
    role: 'Sombra protagonista',
  },
  granado: {
    id: 'granado',
    name: 'Granado',
    latin: 'Punica granatum',
    category: 'frutal',
    evergreen: false,
    heightAdult: '3 a 4 m',
    heightModel: 3.2,
    crownAdult: 1.5,
    water: 'media',
    roots: 'Moderadas; tolera suelos secos',
    pets: 'precaución',
    petNote: 'Semillas y cáscara pueden causar molestias digestivas.',
    maintenance: 'Poda de invierno; retirar frutos que caen al suelo.',
    flowering: 'primavera',
    flowerColor: '#d8473f',
    trunk: '#7a5a44',
    foliage: fol(['#7fa05a', '#8db366'], ['#6f8c4a', '#7b9450'], ['#a58a4a', '#b5964f'], ['#8a7a55', '#7a6b4a']),
    role: 'Ornamental de flor y fruto',
  },
  laurel: {
    id: 'laurel',
    name: 'Laurel',
    latin: 'Laurus nobilis',
    category: 'ornamental',
    evergreen: true,
    heightAdult: '4 a 5 m (podado)',
    heightModel: 4.2,
    crownAdult: 1.7,
    water: 'baja',
    roots: 'Superficiales; alejar de pavimentos',
    pets: 'tóxica',
    petNote: 'Tóxico para perros y gatos: hojas y frutos. Mantener fuera de su alcance.',
    maintenance: 'Poda de forma dos veces al año.',
    trunk: '#5e4d3c',
    foliage: fol(['#3a6a45', '#428050'], ['#2f5a3a', '#36643f'], ['#34603f', '#3c6a46'], ['#2c5036', '#345c3e']),
    role: 'Perímetro ornamental',
  },
  pistacho: {
    id: 'pistacho',
    name: 'Pistacho ornamental',
    latin: 'Pistacia chinensis',
    category: 'ornamental',
    evergreen: false,
    heightAdult: '8 a 10 m',
    heightModel: 8.5,
    crownAdult: 3.0,
    water: 'baja',
    roots: 'Profundas; alejar de tuberías',
    pets: 'precaución',
    petNote: 'Verificar tolerancia con la especie exacta antes de plantar donde haya mascotas.',
    maintenance: 'Poda de formación en invierno.',
    trunk: '#6a5a4a',
    foliage: fol(['#8fae5f', '#9cba6c'], ['#7b9d4e', '#88a95a'], ['#c77b3a', '#d88f4a'], ['#8f8a70', '#7f7a62']),
    role: 'Sombra de otoño con color',
  },
  lavanda: {
    id: 'lavanda',
    name: 'Lavanda',
    latin: 'Lavandula angustifolia',
    category: 'arbusto',
    evergreen: true,
    heightAdult: '0,5 a 0,8 m',
    heightModel: 0.6,
    crownAdult: 0.5,
    water: 'baja',
    roots: 'Superficiales; ideal en gravilla',
    pets: 'tóxica',
    petNote: 'Tóxica para perros y gatos en cantidades importantes. Consultar veterinario.',
    maintenance: 'Poda tras la floración.',
    flowering: 'verano',
    flowerColor: '#8b7bb8',
    trunk: '#6b5a4a',
    foliage: fol(['#8f9e95', '#9aa99f'], ['#7f9a86', '#8ca494'], ['#7d8a7a', '#8a9685'], ['#6f7d70', '#7a887b']),
    role: 'Jardinera de acceso y fachada',
  },
  gramineas: {
    id: 'gramineas',
    name: 'Gramínea ornamental',
    latin: 'Stipa tenuissima',
    category: 'gramínea',
    evergreen: false,
    heightAdult: '0,6 a 0,9 m',
    heightModel: 0.7,
    crownAdult: 0.35,
    water: 'baja',
    roots: 'Fasciculadas y superficiales',
    pets: 'segura',
    petNote: 'Verificar con veterinario antes de plantar donde haya mascotas que mastiquen plantas.',
    maintenance: 'Corte anual a fines de invierno.',
    flowering: 'verano',
    flowerColor: '#e6d9b8',
    trunk: '#8a7a5a',
    foliage: fol(['#a8b06e', '#b4ba7a'], ['#a3a86b', '#b0b277'], ['#b59a6a', '#c4a877'], ['#9c8f68', '#a89c76']),
    role: 'Gramínea de jardinera',
  },
  romero: {
    id: 'romero',
    name: 'Romero',
    latin: 'Salvia rosmarinus',
    category: 'arbusto',
    evergreen: true,
    heightAdult: '0,6 a 1,5 m',
    heightModel: 0.8,
    crownAdult: 0.6,
    water: 'baja',
    roots: 'Superficiales; tolera suelo pobre',
    pets: 'segura',
    petNote: 'Verificar con veterinario según la mascota.',
    maintenance: 'Poda ligera después de la floración.',
    flowering: 'primavera',
    flowerColor: '#8fa0d8',
    trunk: '#6b5a4a',
    foliage: fol(['#6f8f7a', '#7a9a85'], ['#5f8068', '#6b8c74'], ['#66776a', '#728374'], ['#5a6e5f', '#66786a']),
    role: 'Arbusto aromático de descanso',
  },
  cesped: {
    id: 'cesped',
    name: 'Césped natural',
    latin: 'Festuca arundinacea (mezcla)',
    category: 'césped',
    evergreen: true,
    heightAdult: '5 a 8 cm (corte)',
    heightModel: 0.06,
    crownAdult: 0,
    water: 'media',
    roots: 'Fibrosas y superficiales',
    pets: 'segura',
    petNote: 'Sin toxicidad conocida en la mezcla; verificar fertilizantes y pesticidas.',
    maintenance: 'Riego regular, corte semanal en temporada, aireación.',
    trunk: '#6b5a4a',
    foliage: fol(['#9bbf6f', '#a9cb7c'], ['#8fae6b', '#9fbb78'], ['#a79a5f', '#b5a56c'], ['#8c9a6a', '#97a574']),
    role: 'Superficie de estar y juego',
  },
  monstera: {
    id: 'monstera',
    name: 'Monstera',
    latin: 'Monstera deliciosa',
    category: 'tropical en maceta',
    evergreen: true,
    heightAdult: 'Hasta 1,5 m en maceta',
    heightModel: 0.7,
    crownAdult: 0.4,
    water: 'media',
    roots: 'Maceta; sin riesgo sobre pavimentos',
    pets: 'tóxica',
    petNote: 'Tóxica: oxalatos de calcio; irritación de boca y vómitos.',
    maintenance: 'Tutor; hojas limpias; sustrato que seque en parte.',
    trunk: '#5b4a3a',
    foliage: fol(['#3d7d46', '#4a8a52'], ['#3d7d46', '#4a8a52'], ['#3f7a48', '#4c8a54'], ['#356b3e', '#3f7a48']),
    role: 'Tropical en maceta',
  },
  alocasia: {
    id: 'alocasia',
    name: 'Alocasia («manto de Eva»)',
    latin: 'Alocasia spp. (especie por confirmar)',
    category: 'tropical en maceta',
    evergreen: true,
    heightAdult: 'Hasta 1 m',
    heightModel: 0.6,
    crownAdult: 0.3,
    water: 'media',
    roots: 'Rizoma en maceta',
    pets: 'tóxica',
    petNote: 'Tóxica: oxalatos de calcio; muy irritante si la mastican.',
    maintenance: 'Humedad alta; sin encharcar.',
    trunk: '#4a5a3a',
    foliage: fol(['#2f5a3a', '#3c6b47'], ['#2f5a3a', '#3c6b47'], ['#335d3d', '#3f6d4a'], ['#284d33', '#345c40']),
    role: 'Tropical en maceta',
  },
  jade: {
    id: 'jade',
    name: 'Árbol de jade',
    latin: 'Crassula ovata',
    category: 'tropical en maceta',
    evergreen: true,
    heightAdult: '0,6 a 1,2 m',
    heightModel: 0.8,
    crownAdult: 0.4,
    water: 'baja',
    roots: 'Maceta; sustrato drenante',
    pets: 'tóxica',
    petNote: 'Tóxico para mascotas: vómitos, letargo y falta de coordinación si lo consumen.',
    maintenance: 'Riego escaso; sol parcial; poda de forma.',
    trunk: '#6b4f3a',
    foliage: fol(['#5f8a52', '#6d9a5e'], ['#5a8450', '#688f5b'], ['#7a7a4a', '#88864f'], ['#6a7a50', '#76865b']),
    role: 'Suculenta arbórea en maceta',
  },
}

export function clampSeason(v: string | null | undefined): Season {
  return SEASONS.some((s) => s.id === v) ? (v as Season) : 'verano'
}

/** Factor de follaje visible por estación: las caducas pierden casi todas sus hojas en invierno. */
export function leafFactor(sp: VegSpecies, season: Season): number {
  if (sp.evergreen) return season === 'invierno' ? 0.9 : 1
  return season === 'invierno' ? 0.22 : season === 'otoño' ? 0.8 : 1
}

/** Floración: solo en la estación propia de la especie. */
export function isFlowering(sp: VegSpecies, season: Season): boolean {
  return sp.flowering === season
}

/** Datos para la ficha de una especie: texto preparado, sin cifras de costo. */
export function speciesRows(sp: VegSpecies, count: number) {
  return [
    { label: 'Nombre científico', value: sp.latin },
    { label: 'Cantidad de ejemplares', value: String(count) },
    { label: 'Altura adulta estimada', value: sp.heightAdult },
    { label: 'Diámetro de copa adulta', value: sp.crownAdult > 0 ? `${(sp.crownAdult * 2).toLocaleString('es-CL', { maximumFractionDigits: 1 })} m` : 'No aplica' },
    { label: 'Riego', value: sp.water },
    { label: 'Raíces', value: sp.roots },
    { label: 'Mantenimiento', value: sp.maintenance },
    { label: 'Seguridad para mascotas', value: `${sp.pets}. ${sp.petNote}` },
  ]
}
