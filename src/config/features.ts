/**
 * Funcionalidades temporalmente desactivadas en la interfaz y en la escena.
 * El código y la configuración se conservan para retomarlas en una etapa futura.
 */
export const FEATURES = {
  /** Energía solar: postergada en la fase exterior V1. Oculta paneles, sala técnica e indicadores solares. */
  solar: false,
  /** Pozo de agua (cilindro azul cerca del cierre trasero): sistema de agua no definido. Oculta el marcador en 2D y 3D; la ubicación y los datos se conservan. */
  waterWell: false,
} as const
