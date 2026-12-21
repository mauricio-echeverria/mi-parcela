// Almacenamiento de agua: reserva potable y estanque de agua de lluvia (propuesta; dimensiones provisionales).
// Sin precios. La captación se estima desde la superficie de techos de la vivienda.

import type { ProjectState, ScenarioId } from '../types'
import { DIMENSIONS } from '../config/defaults'
import { computeHouse, rectArea } from './geometry'
import type { Card } from './info'

const litres = (n: number) => `${Math.round(n).toLocaleString('es-CL')} L`

/** Estanque de lluvia de cada terreno: 10.000 L en media hectárea y 20.000 L en una hectárea. */
export function rainTank(scenarioId: ScenarioId) {
  return scenarioId === 'A'
    ? { liters: DIMENSIONS.waterRainLitersA, diameter: DIMENSIONS.waterRainDiameterA, height: DIMENSIONS.waterRainHeightA }
    : { liters: DIMENSIONS.waterRainLitersB, diameter: DIMENSIONS.waterRainDiameterB, height: DIMENSIONS.waterRainHeightB }
}

/** Superficie de captación: techos de la planta baja (el volumen del segundo piso reemplaza el techo que cubre). */
export function roofArea(state: ProjectState): number {
  const h = computeHouse(state.shared.house)
  return rectArea(h.socialWing) + rectArea(h.privateWing)
}

/** Simulación de captación con lluvia de referencia: litros por milímetro, lluvia para llenar y llenado a 60 mm. */
export function waterSimulation(state: ProjectState, scenarioId: ScenarioId) {
  const area = roofArea(state)
  const perMm = area * DIMENSIONS.waterRoofEfficiency
  const tank = rainTank(scenarioId)
  const at60 = perMm * 60
  return {
    area,
    perMm,
    mmToFill: tank.liters / perMm,
    at60,
    fillPct: Math.min(100, (at60 / tank.liters) * 100),
  }
}

export function waterStorageCard(state: ProjectState, scenarioId: ScenarioId): Card {
  const tank = rainTank(scenarioId)
  const sim = waterSimulation(state, scenarioId)
  return {
    title: 'Almacenamiento de agua',
    rows: [
      { label: 'Dimensiones del recinto', value: `${DIMENSIONS.waterStorageWidth} m × ${DIMENSIONS.waterStorageDepth} m` },
      { label: 'Reserva potable', value: `${litres(DIMENSIONS.waterPotableLiters)} · tanque de ${DIMENSIONS.waterPotableDiameter} m de diámetro` },
      { label: 'Estanque de lluvias', value: `${litres(tank.liters)} · tanque de ${tank.diameter} m de diámetro, ${tank.height} m de alto` },
      { label: 'Superficie de captación (techos)', value: `${sim.area.toFixed(1).replace('.', ',')} m²` },
      { label: 'Captación por cada 10 mm de lluvia', value: litres(sim.perMm * 10) },
      { label: 'Lluvia para llenar el estanque', value: `${Math.round(sim.mmToFill)} mm` },
      { label: 'Lluvia de referencia (60 mm)', value: `${litres(sim.at60)} · estanque al ${Math.round(sim.fillPct)} %` },
    ],
    groups: [
      {
        title: 'Equipamiento',
        rows: [
          { label: 'Bombas', value: 'Presurizadora de agua potable y bomba de agua de lluvia (riego y usos no potables)' },
          { label: 'Filtros', value: 'Filtro de sedimentos en la captación y filtro en la línea potable; tratamiento por definir' },
          { label: 'Zona técnica', value: 'Tablero, válvulas y control de nivel dentro del mismo recinto' },
        ],
      },
      {
        title: 'Pendientes',
        rows: [
          { label: 'Abastecimiento potable', value: 'Red o pozo: sin definir' },
          { label: 'Agua de lluvia', value: 'No apta para consumo sin tratamiento' },
        ],
      },
    ],
  }
}
