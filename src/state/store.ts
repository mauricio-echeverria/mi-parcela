import { useCallback, useEffect, useRef, useState } from 'react'
import { STATE_VERSION, createDefaultState } from '../config/defaults'
import { migrateV1, migrateV2, migrateV3, migrateV4, migrateV5, migrateV6, migrateV7, migrateV8, migrateV9, migrateV10, migrateV11, migrateV12 } from './migrations'
import type { DistributionId, ElementId, Placement, PriceKey, ProjectState, ScenarioId, StageId } from '../types'

const STORAGE_KEY = 'mi-parcela:v1'

/** Sobrescribe campos del estado de forma profunda, sin mutar el original. */
function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return (patch ?? base) as T
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (k in out) out[k] = deepMerge(out[k], v)
  }
  return out as T
}

/** Migraciones en orden: el índice i lleva de la versión i+1 a la i+2. */
const MIGRATIONS = [migrateV1, migrateV2, migrateV3, migrateV4, migrateV5, migrateV6, migrateV7, migrateV8, migrateV9, migrateV10, migrateV11, migrateV12]

/**
 * Copia la distribución indicada a la vista activa de cada terreno (`scenarios[id].layout` y puertas).
 * Es la única forma de cambiar la vista activa: los componentes leen siempre `scenarios`.
 */
export function applyDistribution(state: ProjectState, id: DistributionId): ProjectState {
  const next = structuredClone(state)
  next.distribution = id
  for (const sid of ['A', 'B'] as ScenarioId[]) {
    const d = next.distributions[id][sid]
    next.scenarios[sid] = {
      ...next.scenarios[sid],
      layout: structuredClone(d.layout),
      vehicleGateX: d.vehicleGateX,
      pedestrianGateX: d.pedestrianGateX,
      reserved: structuredClone(d.reserved),
      parkingAisle: d.parkingAisle,
    }
  }
  return next
}

export function loadState(): ProjectState {
  const fallback = createDefaultState()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Record<string, any>
    const version = typeof parsed.version === 'number' ? parsed.version : 0
    if (version < 1 || version > STATE_VERSION) return fallback
    let migrated = parsed as ProjectState
    for (let i = version - 1; i < MIGRATIONS.length; i++) migrated = MIGRATIONS[i](migrated as unknown as Record<string, any>)
    const merged = deepMerge(fallback, migrated)
    // Una sola distribución visible (V2). V1 queda como referencia: se abre con ?distribucion=V1.
    return applyDistribution(merged, 'V2')
  } catch {
    return fallback
  }
}

export function saveState(state: ProjectState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export type Path = string

/** Asigna un valor en una ruta con puntos, p. ej. "shared.pool.length". */
export function setAt(state: ProjectState, path: Path, value: unknown): ProjectState {
  const keys = path.split('.')
  const next = structuredClone(state)
  let node: Record<string, unknown> = next as unknown as Record<string, unknown>
  for (let i = 0; i < keys.length - 1; i++) node = node[keys[i]] as Record<string, unknown>
  node[keys[keys.length - 1]] = value
  return next
}

export function useProject() {
  const [state, setState] = useState<ProjectState>(loadState)
  const history = useRef<ProjectState[]>([])
  const [canUndo, setCanUndo] = useState(false)

  useEffect(() => {
    saveState(state)
  }, [state])

  const commit = useCallback((updater: (s: ProjectState) => ProjectState) => {
    setState((prev) => {
      history.current = [...history.current.slice(-49), prev]
      setCanUndo(true)
      return updater(prev)
    })
  }, [])

  const set = useCallback((path: Path, value: unknown) => commit((s) => setAt(s, path, value)), [commit])

  // Las posiciones se escriben en la distribución activa y en la vista del terreno.
  const setPlacement = useCallback(
    (scenario: ScenarioId, id: ElementId, placement: Placement) =>
      commit((s) => {
        const next = structuredClone(s)
        next.scenarios[scenario].layout[id] = placement
        next.distributions[next.distribution][scenario].layout[id] = placement
        return next
      }),
    [commit],
  )

  const setDistribution = useCallback((id: DistributionId) => commit((s) => applyDistribution(s, id)), [commit])

  const setPrice = useCallback((key: PriceKey, value: number) => set(`prices.${key}`, value), [set])
  const setStage = useCallback((stage: StageId, on: boolean) => set(`stages.enabled.${stage}`, on), [set])

  const undo = useCallback(() => {
    const prev = history.current.pop()
    if (prev) setState(prev)
    setCanUndo(history.current.length > 0)
  }, [])

  const reset = useCallback(() => {
    commit(() => createDefaultState())
  }, [commit])

  const replace = useCallback(
    (next: ProjectState) => {
      commit(() => applyDistribution(deepMerge(createDefaultState(), next), next.distribution ?? 'V1'))
    },
    [commit],
  )

  return { state, set, setPlacement, setDistribution, setPrice, setStage, undo, reset, replace, canUndo }
}

export type ProjectApi = ReturnType<typeof useProject>
