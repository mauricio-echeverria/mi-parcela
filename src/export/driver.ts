import { analyzeImage, appLifecycle, captureBridge, composeLabels, inspectPlanSvg, planSvgFor, rasterizeSvg, type CameraState } from './capture'
import { CaptureSession, type CaptureHost } from './session.ts'
import type { VisualState } from './protocol'
import type { ExportState } from './pdf'
import { restoreSavedCameras, snapshotCameraMemory } from '../components/three/cameraCommand'

/**
 * Driver de la aplicación para la exportación (ver AGENTS.md, «Arquitectura de captura del PDF»): traduce cada
 * solicitud de captura a las mismas órdenes que usa la interfaz, junto con el id de la solicitud, y restaura el
 * estado, la cámara y la memoria de cámaras del usuario al terminar (también tras error o cancelación).
 */
export interface AppAccess {
  /** Estado actual de la aplicación (último render). */
  read(): ExportState
  /** Aplica un cambio parcial; todas las órdenes de una llamada se confirman en un mismo render. */
  write(patch: Partial<ExportState> & { captureRequest?: string | null }): void
  /** Contenedor del visor, donde está el plano 2D. */
  root(): HTMLElement | null
  /** Modo exportación: renderizado bajo demanda y navegación de cámara bloqueada. */
  setExporting(on: boolean): void
}

/** Escala de la captura 3D (respecto del lienzo en pantalla) y del plano 2D. */
export const SCENE_SCALE = 1.6
export const PLAN_SCALE = 2
/** Plazo de seguridad por intento. No es una espera: la captura ocurre al confirmar la escena. */
export const CAPTURE_TIMEOUT_MS = 90_000

/** Estado visual esperado a partir del estado de la aplicación. */
export function visualOf(s: ExportState): VisualState {
  const view = s.view === '2d' ? '2d' : '3d'
  return {
    scenarioId: s.scenarioId,
    distribution: s.distribution,
    view,
    preset: view === '3d' ? s.preset : null,
    floorView: s.floorView,
    hideRoof: s.hideRoof,
    night: s.night,
    rainLevel: s.rainLevel,
    rainDepth: s.rainDepth,
    rainImproved: s.rainImproved,
    rainLayer: s.rainLayer,
    rainFlow: s.rainFlow,
    rainStage: s.rainStage,
    season: s.season,
    quality: s.quality,
    showMeasures: s.showMeasures,
    showInfo: s.showInfo,
    quinchoMode: s.quinchoMode,
    umbrellaOpen: [...s.umbrellaOpen],
    orchardGrowth: s.orchardGrowth,
    irrigation: s.showIrrigation,
  }
}

/** Órdenes de la aplicación para un estado visual. En 2D no se toca la cámara (no se consume una orden). */
function patchOf(v: VisualState): Partial<ExportState> {
  const patch: Partial<ExportState> = {
    scenarioId: v.scenarioId as ExportState['scenarioId'],
    view: v.view,
    night: v.night,
    floorView: v.floorView as ExportState['floorView'],
    hideRoof: v.hideRoof,
    rainLevel: v.rainLevel as ExportState['rainLevel'],
    rainDepth: v.rainDepth,
    rainImproved: v.rainImproved,
    rainLayer: v.rainLayer,
    rainFlow: v.rainFlow,
    rainStage: v.rainStage,
    season: v.season as ExportState['season'],
    quality: v.quality as ExportState['quality'],
    showMeasures: v.showMeasures,
    showInfo: v.showInfo,
    quinchoMode: v.quinchoMode as ExportState['quinchoMode'],
    umbrellaOpen: [...v.umbrellaOpen],
    orchardGrowth: v.orchardGrowth as ExportState['orchardGrowth'],
    showIrrigation: v.irrigation,
    selected: null,
    rainPanelOpen: false,
  }
  if (v.view === '3d' && v.preset) patch.preset = v.preset as ExportState['preset']
  return patch
}

export function createBrowserHost(access: AppAccess): CaptureHost {
  return {
    channel: captureBridge.channel,
    epoch: () => appLifecycle.epoch,
    write: (v, requestId, extra) => access.write({ ...patchOf(v), ...(extra as Partial<ExportState>), captureRequest: requestId }),
    async grab(view, requestId) {
      const expected = captureBridge.channel.current?.expected
      if (!expected || captureBridge.channel.current?.id !== requestId) throw new Error(`la solicitud ${requestId} ya no está activa`)
      if (view === '2d') {
        const svg = planSvgFor(access.root(), requestId)
        if (!svg) throw new Error('el plano 2D no muestra la solicitud')
        const report = inspectPlanSvg(svg, expected)
        const r = await rasterizeSvg(svg, PLAN_SCALE)
        return { rawUrl: r.url, finalUrl: r.url, width: r.width, height: r.height, report, labelsDrawn: report.measureLabels, labelsDropped: 0 }
      }
      const g = captureBridge.grab?.(SCENE_SCALE, requestId)
      if (!g) throw new Error('la escena 3D no tiene aplicada la solicitud')
      const finalUrl = await composeLabels(g, SCENE_SCALE)
      return { rawUrl: g.url, finalUrl, width: g.width, height: g.height, report: g.report, labelsDrawn: g.labels.length, labelsDropped: g.dropped }
    },
    analyze: analyzeImage,
    now: () => performance.now(),
  }
}

export interface ExportDriver {
  snapshot(): ExportState
  /** Entra en modo exportación, respalda cámara y memoria de cámaras y abre la sesión de captura. */
  start(signal?: AbortSignal): CaptureSession
  /** Restaura el estado y la cámara del usuario y sale del modo exportación. Nunca lanza; devuelve avisos. */
  finish(original: ExportState, session: CaptureSession): Promise<string[]>
}

export function createAppDriver(access: AppAccess): ExportDriver {
  let savedCamera: CameraState | null = null
  let memory: ReturnType<typeof snapshotCameraMemory> | null = null
  return {
    snapshot: () => access.read(),
    start(signal) {
      savedCamera = captureBridge.camera?.get() ?? null
      memory = snapshotCameraMemory()
      access.setExporting(true)
      return new CaptureSession(createBrowserHost(access), { timeoutMs: CAPTURE_TIMEOUT_MS, maxAttempts: 2, signal })
    },
    async finish(original, session) {
      const warnings: string[] = []
      try {
        warnings.push(
          ...(await session.restore(visualOf(original), {
            view: original.view,
            preset: original.preset,
            selected: original.selected,
            rainPanelOpen: original.rainPanelOpen,
          })),
        )
        // Cámara exacta del usuario (pudo moverla libremente después de elegir el preset) y memoria por terreno.
        if (original.view !== '2d' && savedCamera) captureBridge.camera?.set(savedCamera)
        if (memory) restoreSavedCameras(memory.saved)
      } catch (e) {
        warnings.push(`restauración: ${e instanceof Error ? e.message : String(e)}`)
      } finally {
        captureBridge.channel.current = null
        access.write({ captureRequest: null })
        access.setExporting(false)
      }
      return warnings
    },
  }
}
