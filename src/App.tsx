import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { InfoPanel, SelectionCard } from './components/ui/InfoPanel'
import { computePropertyInfo, type Selectable } from './logic/info'
import { GROWTH_LABELS, GROWTH_ORDER, isOrchardTree, orchardTreeCard, orchardTreeIndex, type Growth } from './logic/orchard'
import { QUINCHO_MODES, QUINCHO_MODE_LABELS, type QuinchoMode } from './logic/quincho'
import { Plan2D } from './components/plan2d/Plan2D'
import type { CameraPreset, FloorView } from './components/three/Scene'
import { RAIN_DEPTH, RAIN_ORDER, simulateRain, type RainLevelId } from './logic/drainage'
import { RainPanel } from './components/ui/RainPanel'
import { useProject } from './state/store'
import { PdfExportDialog } from './components/ui/PdfExportDialog'
import type { ExportOptions, ExportProgress, ExportScope, ExportState } from './export/pdf'
import { createAppDriver } from './export/driver'
import { appLifecycle, captureBridge } from './export/capture'
import type { PoolLightColor, ScenarioId, ViewMode } from './types'
import { POOL_LIGHT_COLORS } from './config/defaults'
import { SEASONS, QUALITY_LABELS, clampSeason, type Quality, type Season } from './logic/vegetation'

const Scene = lazy(() => import('./components/three/Scene').then((m) => ({ default: m.Scene })))

// Etiquetas visibles de los escenarios; los identificadores A/B se mantienen internamente.
const SCENARIOS: { id: ScenarioId; label: string }[] = [
  { id: 'A', label: 'Media hectárea' },
  { id: 'B', label: 'Una hectárea' },
]


const VIEWS: { id: ViewMode; label: string }[] = [
  { id: '2d', label: 'Plano 2D' },
  { id: '3d', label: '3D' },
  { id: 'interior', label: 'Interior' },
]

// Controles de cámara visibles. 'complex' es la vista inicial; 'top' y 'housetop' siguen disponibles internamente.
const CAMERAS: { id: CameraPreset; label: string }[] = [
  { id: 'complex', label: 'Conjunto' },
  { id: 'aerial', label: 'Aérea general' },
  { id: 'facade', label: 'Fachada principal' },
  { id: 'frontGarden', label: 'Jardín delantero' },
  { id: 'techScreen', label: 'Recinto técnico' },
  { id: 'circulation', label: 'Senderos' },
  { id: 'pool', label: 'Piscina' },
  { id: 'quincho', label: 'Quincho' },
  { id: 'quinchoPool', label: 'Quincho (desde la piscina)' },
  { id: 'quinchoInside', label: 'Interior del quincho' },
  { id: 'toolShed', label: 'Bodega (exterior)' },
  { id: 'toolShedInside', label: 'Bodega (interior)' },
  { id: 'upperExterior', label: 'Segundo piso (exterior)' },
  { id: 'upperTop', label: 'Segundo piso (cenital)' },
  { id: 'bedroom', label: 'Dormitorio' },
  { id: 'bath', label: 'Baño privado' },
  { id: 'wic', label: 'Walking closet' },
  { id: 'terrace', label: 'Terraza' },
  { id: 'poolNight', label: 'Piscina (nocturna)' },
  { id: 'poolWater', label: 'Agua de la piscina' },
  { id: 'poolLounge', label: 'Terraza de descanso' },
  { id: 'water', label: 'Almacenamiento de agua' },
  { id: 'botanical', label: 'Rincón botánico' },
  { id: 'orchard', label: 'Huerto (vista general)' },
  { id: 'orchardTop', label: 'Huerto (cenital)' },
  { id: 'orchardHuman', label: 'Huerto (nivel humano)' },
  { id: 'access', label: 'Acceso vehicular' },
  { id: 'parking', label: 'Estacionamiento' },
  { id: 'entrance', label: 'Acceso principal' },
  { id: 'gate', label: 'Portones (calle)' },
  { id: 'gateInside', label: 'Portones (interior)' },
  { id: 'rear', label: 'Vista posterior' },
  { id: 'free', label: 'Vista libre' },
  { id: 'center', label: 'Centrar en vivienda' },
  { id: 'human', label: 'Nivel humano' },
  { id: 'top', label: 'Cenital' },
]

/** Categorías del navegador de cámaras. Cada cámara de CAMERAS figura en exactamente una categoría. */
const CAMERA_GROUPS: { title: string; ids: CameraPreset[] }[] = [
  { title: 'General', ids: ['complex', 'aerial', 'top', 'center', 'human'] },
  { title: 'Vivienda', ids: ['facade', 'rear', 'upperExterior', 'upperTop', 'bedroom', 'bath', 'wic', 'terrace'] },
  { title: 'Exterior', ids: ['pool', 'poolNight', 'poolWater', 'poolLounge', 'quincho', 'quinchoPool', 'quinchoInside', 'botanical'] },
  { title: 'Huerto', ids: ['orchard', 'orchardTop', 'orchardHuman'] },
  { title: 'Accesos', ids: ['access', 'parking', 'entrance', 'gate', 'gateInside', 'circulation'] },
  { title: 'Jardín y fachada', ids: ['frontGarden', 'techScreen'] },
  { title: 'Servicios técnicos', ids: ['toolShed', 'toolShedInside', 'water'] },
  { title: 'Navegación libre', ids: ['free'] },
]

const VALID_VIEWS: ViewMode[] = ['2d', '3d', 'interior']

function RulerIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 17 17 3l4 4L7 21z" />
      <path d="M7 13l2 2M10 10l2 2M13 7l2 2" />
    </svg>
  )
}

function DropIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11z" />
    </svg>
  )
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5h.01" />
    </svg>
  )
}

/** Botón compacto de icono con estado activo/inactivo visible. */
function IconToggle({ label, pressed, onClick, icon }: { label: string; pressed: boolean; onClick: () => void; icon: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={`${label}: ${pressed ? 'activadas' : 'ocultas'}`}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${pressed ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`}
    >
      {icon}
    </button>
  )
}

const PREF_MEASURES = 'miParcela.medidas'
const PREF_INFO = 'miParcela.puntosInfo'

/** Preferencia visual guardada en localStorage ('1' o '0'). Sin almacenamiento, usa el valor por defecto. */
function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key)
    if (v === '1' || v === '0') return v === '1'
  } catch {
    /* sin almacenamiento disponible */
  }
  return fallback
}

function writePref(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? '1' : '0')
  } catch {
    /* sin almacenamiento disponible */
  }
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </svg>
  )
}
const VALID_CAMERAS = CAMERAS.map((c) => c.id) as string[]
// Plantas visibles: ambas, solo primer piso o solo segundo piso (sesión; no se guarda en el proyecto).
const FLOOR_VIEWS: { id: FloorView; label: string }[] = [
  { id: 'all', label: 'Ambas plantas' },
  { id: 'ground', label: 'Primer piso' },
  { id: 'upper', label: 'Segundo piso' },
]

export default function App() {
  const { state, set, setPlacement, setDistribution } = useProject()
  // Parámetros opcionales de URL para abrir una vista concreta: ?escenario=B&vista=3d&camara=facade
  const params = new URLSearchParams(window.location.search)
  const [scenarioId, setScenarioId] = useState<ScenarioId>(params.get('escenario') === 'B' ? 'B' : 'A')
  // 'night' en la URL es un atajo: vista 3D con modo noche activo.
  const vistaParam = params.get('vista') ?? ''
  const [view, setView] = useState<ViewMode>(VALID_VIEWS.includes(vistaParam as ViewMode) ? (vistaParam as ViewMode) : '3d')
  // Día/Noche es independiente de la vista: no mueve la cámara ni reinicia la escena.
  // ?noche=1 activa el modo noche en cualquier vista (capturas, por ejemplo del interior del quincho).
  const [night, setNight] = useState(vistaParam === 'night' || params.get('noche') === '1')
  const [preset, setPreset] = useState<CameraPreset>(
    VALID_CAMERAS.includes(params.get('camara') ?? '') ? (params.get('camara') as CameraPreset) : 'complex',
  )
  const [nonce, setNonce] = useState(0)
  // Enfoque pedido desde la interfaz (botón «Enfocar elemento» o tecla F).
  const [focusNonce, setFocusNonce] = useState(0)
  const [helpOpen, setHelpOpen] = useState(false)
  // Lluvia y drenaje: estado de la sesión (no se guarda en el proyecto). Parámetros de URL para capturas:
  // lluvia=light|moderate|intense, mm=60, mejoras=1, capa=1, flujo=1, etapa=0..5, drenaje=1 (panel abierto).
  const [rainLevel, setRainLevel] = useState<RainLevelId>(RAIN_ORDER.includes(params.get('lluvia') as RainLevelId) ? (params.get('lluvia') as RainLevelId) : 'none')
  const [rainDepth, setRainDepth] = useState(Number(params.get('mm')) >= RAIN_DEPTH.min ? Number(params.get('mm')) : RAIN_DEPTH.default)
  const [rainImproved, setRainImproved] = useState(params.get('mejoras') === '1')
  const [rainStage, setRainStage] = useState(params.get('etapa') !== null ? Number(params.get('etapa')) : 5)
  const [rainLayer, setRainLayer] = useState(params.get('capa') === '1')
  const [rainFlow, setRainFlow] = useState(params.get('flujo') !== '0')
  const [rainPanelOpen, setRainPanelOpen] = useState(params.get('drenaje') === '1')
  const [fullscreen, setFullscreen] = useState(false)
  // Preferencias visuales: se guardan al pulsar el botón (no al cambiar el estado del PDF). El parámetro de URL tiene prioridad.
  const [showMeasures, setShowMeasures] = useState(() => (params.has('medidas') ? params.get('medidas') !== '0' : readPref(PREF_MEASURES, true)))
  const SELECTABLES: Selectable[] = ['house', 'upperFloor', 'pool', 'quincho', 'parking', 'techRoom', 'solarGround', 'toolShed', 'waterStorage', 'techScreen', 'paths', 'future', 'orchard']
  const fichaParam = params.get('ficha')
  const [selected, setSelected] = useState<Selectable | null>(
    SELECTABLES.includes(fichaParam as Selectable) || isOrchardTree(fichaParam) ? (fichaParam as Selectable) : null,
  )
  // Huerto: etapa de crecimiento representada y riego por goteo visible. Sesión, no se guardan en el proyecto.
  const [orchardGrowth, setOrchardGrowth] = useState<Growth>(GROWTH_ORDER.includes(params.get('crecimiento') as Growth) ? (params.get('crecimiento') as Growth) : 'adultos')
  const [showIrrigation, setShowIrrigation] = useState(params.get('riego') === '1')
  const [infoOpen, setInfoOpen] = useState(true)
  const [camNavOpen, setCamNavOpen] = useState(false)
  const [showInfo, setShowInfo] = useState(() => (params.has('info') ? params.get('info') !== '0' : readPref(PREF_INFO, true)))
  const toggleMeasures = () => {
    const next = !showMeasures
    setShowMeasures(next)
    writePref(PREF_MEASURES, next)
  }
  const toggleInfo = () => {
    const next = !showInfo
    setShowInfo(next)
    writePref(PREF_INFO, next)
  }
  const info = useMemo(() => computePropertyInfo(state, scenarioId), [state, scenarioId])
  const viewportRef = useRef<HTMLDivElement>(null)
  // Puerta de la piscina y modo del quincho: estado de la sesión, no se guarda en el proyecto.
  const [poolDoorOpen, setPoolDoorOpen] = useState(params.get('puerta') === 'abierta')
  // Puerta de la bodega: estado de la sesión. La vista interior de la bodega la abre sola.
  const [toolDoorOpen, setToolDoorOpen] = useState(params.get('bodega') === 'abierta')
  // Planta visible y cubierta: sesión de visualización del segundo piso (URL: piso=ground|upper, cubierta=oculta).
  // Estación y calidad de la vegetación: sesión, no se guardan en el proyecto.
  const [season, setSeason] = useState<Season>(clampSeason(params.get('estacion')))
  const [quality, setQuality] = useState<Quality>(params.get('calidad') === 'bajo' || params.get('calidad') === 'alto' ? (params.get('calidad') as Quality) : 'medio')
  const [floorView, setFloorView] = useState<FloorView>(FLOOR_VIEWS.some((f) => f.id === params.get('piso')) ? (params.get('piso') as FloorView) : 'all')
  const [roofHidden, setRoofHidden] = useState(params.get('cubierta') === 'oculta')
  // Abierta desde la interfaz, la puerta se cierra sola (autocierre); abierta por URL, queda como se pidió.
  const [poolDoorAuto, setPoolDoorAuto] = useState(false)
  // Terraza de descanso: inclinación de cada reposera (0 a 2) y quitasoles abiertos (sesión).
  const [loungeRecline, setLoungeRecline] = useState<number[]>([0, 0, 0, 0])
  const [umbrellaOpen, setUmbrellaOpen] = useState<boolean[]>([true, true])
  // Temporal simulado (lluvia intensa): los quitasoles se cierran solos; el usuario puede volver a abrirlos.
  useEffect(() => {
    if (rainLevel === 'intense') setUmbrellaOpen([false, false])
  }, [rainLevel])
  // Puerta peatonal interior de la zona vehicular: cerrada por defecto; se cierra sola (sesión).
  const [vehicleDoorOpen, setVehicleDoorOpen] = useState(false)
  useEffect(() => {
    if (!vehicleDoorOpen) return
    const t = window.setTimeout(() => setVehicleDoorOpen(false), 6000)
    return () => window.clearTimeout(t)
  }, [vehicleDoorOpen])
  const [quinchoMode, setQuinchoMode] = useState<QuinchoMode>(
    QUINCHO_MODES.includes(params.get('quinchoModo') as QuinchoMode) ? (params.get('quinchoModo') as QuinchoMode) : 'reunion',
  )
  const togglePoolDoor = () => {
    setPoolDoorAuto(true)
    setPoolDoorOpen((o) => !o)
  }
  useEffect(() => {
    if (!poolDoorOpen || !poolDoorAuto) return
    const t = window.setTimeout(() => setPoolDoorOpen(false), 6000)
    return () => window.clearTimeout(t)
  }, [poolDoorOpen, poolDoorAuto])

  // Parámetro opcional ?distribucion=V1|V2 para abrir una distribución concreta (capturas y revisión).
  useEffect(() => {
    const requested = params.get('distribucion')
    if ((requested === 'V1' || requested === 'V2') && requested !== state.distribution) setDistribution(requested)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const sc = state.scenarios[scenarioId]
  // Simulación conceptual de lluvia: se recalcula al cambiar terreno, intensidad, precipitación o mejoras.
  const rain = useMemo(
    () => (rainLevel === 'none' ? null : simulateRain(state, scenarioId, rainLevel, rainDepth, rainImproved)),
    [state, scenarioId, rainLevel, rainDepth, rainImproved],
  )

  const pickCamera = (id: CameraPreset) => {
    setPreset(id)
    setNonce((n) => n + 1)
  }

  // Restaura el último preset elegido, deshaciendo la navegación libre (tecla R).
  const restoreCamera = () => pickCamera(preset === 'free' ? 'complex' : preset)

  const changeView = (v: ViewMode) => {
    setView(v)
    if (v === 'interior') pickCamera('housetop')
    else if (v !== '2d') pickCamera('complex')
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  }

  const capture = () => {
    if (view === '2d') {
      const svg = viewportRef.current?.querySelector('svg')
      if (!svg) return
      const xml = new XMLSerializer().serializeToString(svg)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
      a.download = `plano-${sc.id}.svg`
      a.click()
      return
    }
    const url = (viewportRef.current?.querySelector('canvas') as HTMLCanvasElement | null)?.toDataURL('image/png')
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `captura-${sc.id}-${view}-${preset}.png`
    a.click()
  }

  // Estado visible para la exportación PDF: se actualiza tras cada render y el driver lo lee al empezar cada captura.
  const exportState: ExportState = {
    scenarioId,
    view,
    preset,
    night,
    selected,
    showMeasures,
    showInfo,
    quinchoMode,
    rainLevel,
    rainDepth,
    rainImproved,
    rainLayer,
    rainFlow,
    rainStage,
    rainPanelOpen,
    floorView,
    hideRoof: roofHidden,
    season,
    quality,
    umbrellaOpen,
    distribution: state.distribution,
    orchardGrowth,
    showIrrigation,
  }
  const exportStateRef = useRef(exportState)
  useEffect(() => {
    exportStateRef.current = exportState
  })
  const [pdfOpen, setPdfOpen] = useState(false)
  // Exportación PDF: solicitud de captura aplicada (la escena y el plano la confirman) y modo exportación.
  const [captureRequest, setCaptureRequest] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  // Cada montaje de la aplicación cambia la época: una exportación en curso detecta el remontaje y se aborta.
  useEffect(() => {
    appLifecycle.epoch++
    return () => captureBridge.channel.fail(new Error('La aplicación se desmontó durante la exportación.'))
  }, [])
  const runExport = async (scope: ExportScope, options: ExportOptions, onProgress: (p: ExportProgress) => void, signal: AbortSignal) => {
    // Carga diferida: jsPDF solo se descarga al exportar.
    const driver = createAppDriver({
      read: () => exportStateRef.current,
      write: (patch) => {
        if (patch.scenarioId !== undefined) setScenarioId(patch.scenarioId)
        if (patch.view !== undefined) setView(patch.view)
        if (patch.night !== undefined) setNight(patch.night)
        if (patch.preset !== undefined) {
          setPreset(patch.preset)
          setNonce((n) => n + 1)
        }
        if (patch.selected !== undefined) setSelected(patch.selected as Selectable | null)
        if (patch.showMeasures !== undefined) setShowMeasures(patch.showMeasures)
        if (patch.showInfo !== undefined) setShowInfo(patch.showInfo)
        if (patch.quinchoMode !== undefined) setQuinchoMode(patch.quinchoMode)
        if (patch.floorView !== undefined) setFloorView(patch.floorView)
        if (patch.hideRoof !== undefined) setRoofHidden(patch.hideRoof)
        if (patch.rainLevel !== undefined) setRainLevel(patch.rainLevel)
        if (patch.rainDepth !== undefined) setRainDepth(patch.rainDepth)
        if (patch.rainImproved !== undefined) setRainImproved(patch.rainImproved)
        if (patch.rainLayer !== undefined) setRainLayer(patch.rainLayer)
        if (patch.rainFlow !== undefined) setRainFlow(patch.rainFlow)
        if (patch.rainStage !== undefined) setRainStage(patch.rainStage)
        if (patch.rainPanelOpen !== undefined) setRainPanelOpen(patch.rainPanelOpen)
        if (patch.season !== undefined) setSeason(patch.season)
        if (patch.quality !== undefined) setQuality(patch.quality)
        if (patch.umbrellaOpen !== undefined) setUmbrellaOpen(patch.umbrellaOpen)
        if (patch.orchardGrowth !== undefined) setOrchardGrowth(patch.orchardGrowth)
        if (patch.showIrrigation !== undefined) setShowIrrigation(patch.showIrrigation)
        if (patch.captureRequest !== undefined) setCaptureRequest(patch.captureRequest)
      },
      root: () => viewportRef.current,
      setExporting,
    })
    const { runPdfExport } = await import('./export/pdf')
    return runPdfExport({ state, scope, driver, options, onProgress, signal })
  }

  const segment = (active: boolean) =>
    `rounded-md px-3 py-1 text-xs font-medium transition-colors ${active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`

  return (
    <div className="flex h-screen flex-col bg-white text-slate-900">
      {/* Barra superior minimalista */}
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-2">
        <div className="mr-1 text-sm font-semibold tracking-tight">Mi Parcela</div>

        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {SCENARIOS.map((s) => (
            <button key={s.id} onClick={() => { setScenarioId(s.id); setSelected(null) }} className={segment(scenarioId === s.id)}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {VIEWS.map((v) => (
            <button key={v.id} onClick={() => changeView(v.id)} className={segment(view === v.id)}>
              {v.label}
            </button>
          ))}
        </div>

        {view !== '2d' && (
          <div role="group" aria-label="Iluminación" className="flex gap-1 rounded-lg bg-slate-100 p-1">
            <button aria-pressed={!night} onClick={() => setNight(false)} className={`flex items-center gap-1.5 ${segment(!night)}`}>
              <SunIcon /> Día
            </button>
            <button aria-pressed={night} onClick={() => setNight(true)} className={`flex items-center gap-1.5 ${segment(night)}`}>
              <MoonIcon /> Noche
            </button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2 text-xs">
          {view !== '2d' && <IconToggle label="Puntos de información" pressed={showInfo} onClick={toggleInfo} icon={<InfoIcon />} />}
          {state.distribution === 'V2' && (
            <IconToggle label="Riego por goteo del huerto" pressed={showIrrigation} onClick={() => setShowIrrigation((v) => !v)} icon={<DropIcon />} />
          )}
          <IconToggle label="Medidas" pressed={showMeasures} onClick={toggleMeasures} icon={<RulerIcon />} />
          <button className="rounded-md border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50" onClick={capture}>
            Exportar imagen
          </button>
          <button className="rounded-md border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50" onClick={() => setPdfOpen(true)}>
            Exportar PDF
          </button>
          <button className="rounded-md border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50" onClick={toggleFullscreen}>
            {fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          </button>
        </div>
      </header>

      <PdfExportDialog open={pdfOpen} onClose={() => setPdfOpen(false)} onRun={runExport} measuresDefault={showMeasures} />

      <div className="flex min-h-0 flex-1">
      {/* Escena a pantalla casi completa */}
      <main ref={viewportRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {view === '2d' ? (
          <div className="h-full w-full p-3">
            <Plan2D
              state={state}
              scenarioId={scenarioId}
              onMove={(id, p) => setPlacement(scenarioId, id, p)}
              measures={info.measures}
              showMeasures={showMeasures}
              selected={selected}
              onSelect={setSelected}
              orchardGrowth={orchardGrowth}
              showIrrigation={showIrrigation}
              captureToken={captureRequest}
            />
          </div>
        ) : (
          <div className="absolute inset-0">
            <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-slate-500">Cargando escena 3D…</div>}>
              <Scene
                state={state}
                scenarioId={scenarioId}
                view={view}
                night={night}
                preset={preset}
                nonce={nonce}
                measures={info.measures}
                showMeasures={showMeasures}
                showInfo={showInfo}
                onSelect={setSelected}
                poolDoorOpen={poolDoorOpen}
                onTogglePoolDoor={togglePoolDoor}
                toolDoorOpen={toolDoorOpen}
                onToggleToolDoor={() => setToolDoorOpen((o) => !o)}
                floorView={floorView}
                hideRoof={roofHidden}
                season={season}
                quality={quality}
                orchardGrowth={orchardGrowth}
                showIrrigation={showIrrigation}
                rainLevel={rainLevel}
                loungeRecline={loungeRecline}
                umbrellaOpen={umbrellaOpen}
                onToggleRecline={(i) => setLoungeRecline((r) => r.map((v, k) => (k === i ? (v + 1) % 3 : v)))}
                onToggleUmbrella={(i) => setUmbrellaOpen((u) => u.map((v, k) => (k === i ? !v : v)))}
                vehicleDoorOpen={vehicleDoorOpen}
                onToggleVehicleDoor={() => setVehicleDoorOpen((o) => !o)}
                quinchoMode={quinchoMode}
                selected={selected}
                focusNonce={focusNonce}
                onRestore={restoreCamera}
                rain={rain}
                rainStage={rain ? Math.min(rainStage, rain.stages.length - 1) : 0}
                rainLayer={rainLayer}
                rainFlow={rainFlow}
                drainageImproved={rainImproved}
                captureToken={captureRequest}
                exporting={exporting}
                captureMeta={{ rainDepth, rainStage }}
              />
            </Suspense>

            {/* Acciones de cámara: enfocar, restaurar y ayuda de controles */}
            <div className="absolute left-3 top-3 flex items-start gap-1 text-[11px]">
              <div className="flex gap-1 rounded-xl bg-white/85 p-1 shadow-sm backdrop-blur">
                <button
                  onClick={() => setFocusNonce((n) => n + 1)}
                  disabled={!selected}
                  title={selected ? 'Enfocar el elemento seleccionado (F)' : 'Seleccione un elemento para enfocarlo'}
                  className="rounded-lg px-2.5 py-1 text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
                >
                  Enfocar elemento
                </button>
                <button onClick={restoreCamera} title="Restaurar cámara (R)" className="rounded-lg px-2.5 py-1 text-slate-700 transition-colors hover:bg-slate-100">
                  Restaurar cámara
                </button>
              </div>
              <div className="relative">
                <button
                  onClick={() => setHelpOpen((o) => !o)}
                  aria-expanded={helpOpen}
                  aria-label="Ayuda de controles de cámara"
                  className="flex h-7 w-7 items-center justify-center rounded-xl bg-white/85 font-semibold text-slate-700 shadow-sm backdrop-blur hover:bg-slate-100"
                >
                  ?
                </button>
                {helpOpen && (
                  <div className="absolute left-0 top-9 w-72 rounded-xl bg-white p-3 text-[12px] leading-relaxed text-slate-700 shadow-lg">
                    <div className="mb-1.5 font-semibold text-slate-900">Controles de cámara</div>
                    <ul className="space-y-1">
                      <li><b>Clic izquierdo y arrastrar:</b> girar alrededor de la propiedad.</li>
                      <li><b>Clic derecho y arrastrar:</b> desplazar la vista.</li>
                      <li><b>Rueda o pellizco del trackpad:</b> acercar y alejar.</li>
                      <li><b>W / S:</b> avanzar y retroceder. <b>A / D:</b> desplazarse de lado.</li>
                      <li><b>Q / E:</b> bajar y elevar la cámara.</li>
                      <li><b>Doble clic</b> sobre un elemento: enfocarlo.</li>
                      <li><b>F:</b> enfocar el elemento seleccionado. <b>R:</b> restaurar cámara.</li>
                      <li><b>Escape:</b> cerrar la selección.</li>
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* Lluvia y drenaje: panel plegable */}
            <div className="absolute left-3 top-14 flex flex-col items-start gap-1 text-[11px]">
              <button
                onClick={() => setRainPanelOpen((o) => !o)}
                aria-expanded={rainPanelOpen}
                className={`rounded-xl px-2.5 py-1 shadow-sm backdrop-blur transition-colors ${rainPanelOpen ? 'bg-slate-900 text-white' : 'bg-white/85 text-slate-700 hover:bg-slate-100'}`}
              >
                Lluvia y drenaje
              </button>
              {rainPanelOpen && (
                <RainPanel
                  level={rainLevel}
                  onLevel={setRainLevel}
                  depthMm={rainDepth}
                  onDepth={setRainDepth}
                  improved={rainImproved}
                  onImproved={setRainImproved}
                  stage={rain ? Math.min(rainStage, rain.stages.length - 1) : 0}
                  onStage={setRainStage}
                  layer={rainLayer}
                  onLayer={setRainLayer}
                  flow={rainFlow}
                  onFlow={setRainFlow}
                  onTopView={() => {
                    setRainLayer(true)
                    pickCamera('top')
                  }}
                  sim={rain}
                  onClose={() => setRainPanelOpen(false)}
                />
              )}
            </div>

            {/* Plantas y cubierta: independientes del primer y segundo piso */}
            <div className="absolute bottom-3 left-3 flex flex-col items-start gap-1 text-[11px]">
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white/85 p-1 shadow-sm backdrop-blur" role="group" aria-label="Estación de la vegetación">
                <span className="px-1.5 text-slate-500">Estación</span>
                {SEASONS.map((se) => (
                  <button
                    key={se.id}
                    onClick={() => setSeason(se.id)}
                    aria-pressed={season === se.id}
                    className={`rounded-lg px-2 py-1 transition-colors ${season === se.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    {se.label}
                  </button>
                ))}
                <span className="px-1.5 text-slate-500">Calidad</span>
                {(Object.keys(QUALITY_LABELS) as Quality[]).map((q) => (
                  <button
                    key={q}
                    onClick={() => setQuality(q)}
                    aria-pressed={quality === q}
                    className={`rounded-lg px-2 py-1 transition-colors ${quality === q ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    {QUALITY_LABELS[q]}
                  </button>
                ))}
              </div>
              {state.distribution === 'V2' && (
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white/85 p-1 shadow-sm backdrop-blur" role="group" aria-label="Etapa de crecimiento del huerto">
                  <span className="px-1.5 text-slate-500">Huerto</span>
                  {GROWTH_ORDER.map((g) => (
                    <button
                      key={g}
                      onClick={() => setOrchardGrowth(g)}
                      aria-pressed={orchardGrowth === g}
                      className={`rounded-lg px-2 py-1 transition-colors ${orchardGrowth === g ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                    >
                      {GROWTH_LABELS[g]}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-1 rounded-xl bg-white/85 p-1 shadow-sm backdrop-blur" role="group" aria-label="Plantas visibles">
                {FLOOR_VIEWS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFloorView(f.id)}
                    aria-pressed={floorView === f.id}
                    className={`rounded-lg px-2.5 py-1 transition-colors ${floorView === f.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setRoofHidden((o) => !o)}
                aria-pressed={roofHidden}
                className={`rounded-xl px-2.5 py-1 shadow-sm backdrop-blur transition-colors ${roofHidden ? 'bg-slate-900 text-white' : 'bg-white/85 text-slate-700 hover:bg-slate-100'}`}
              >
                {roofHidden ? 'Mostrar cubierta' : 'Ocultar cubierta'}
              </button>
              {state.distribution === 'V2' && (
                <button
                  onClick={() => setVehicleDoorOpen((o) => !o)}
                  aria-pressed={vehicleDoorOpen}
                  className={`rounded-xl px-2.5 py-1 shadow-sm backdrop-blur transition-colors ${vehicleDoorOpen ? 'bg-slate-900 text-white' : 'bg-white/85 text-slate-700 hover:bg-slate-100'}`}
                >
                  {vehicleDoorOpen ? 'Cerrar puerta peatonal interior' : 'Abrir puerta peatonal interior'}
                </button>
              )}
            </div>

            {/* Navegador de cámaras por categoría, plegable */}
            <div className="absolute bottom-3 left-1/2 flex max-w-[95%] -translate-x-1/2 flex-col items-center gap-1">
              {camNavOpen && (
                <div className="max-h-[60vh] w-[min(600px,calc(100vw-24rem))] overflow-auto rounded-xl bg-white/95 p-3 text-[11px] shadow-lg backdrop-blur">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3">
                    {CAMERA_GROUPS.map((g) => (
                      <div key={g.title}>
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{g.title}</div>
                        <div className="flex flex-wrap gap-1">
                          {g.ids.map((id) => (
                            <button
                              key={id}
                              onClick={() => pickCamera(id)}
                              aria-pressed={preset === id}
                              className={`rounded-lg px-2 py-1 text-left transition-colors ${preset === id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                            >
                              {CAMERAS.find((c) => c.id === id)?.label ?? id}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <button
                onClick={() => setCamNavOpen((v) => !v)}
                aria-expanded={camNavOpen}
                className="rounded-xl bg-white/85 px-3 py-1 text-[11px] text-slate-700 shadow-sm backdrop-blur transition-colors hover:bg-slate-100"
              >
                Cámara: <span className="font-semibold text-slate-900">{CAMERAS.find((c) => c.id === preset)?.label ?? preset}</span> {camNavOpen ? '▾' : '▴'}
              </button>
            </div>
          </div>
        )}
        {selected && (
          <SelectionCard card={isOrchardTree(selected) ? orchardTreeCard(state, scenarioId, orchardTreeIndex(selected), orchardGrowth) : info.cards[selected]} onClose={() => setSelected(null)}>
            {selected === 'pool' && (
              <div className="mt-3 border-t border-slate-200 pt-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Puerta del cierre</div>
                <button
                  onClick={togglePoolDoor}
                  aria-pressed={poolDoorOpen}
                  className="w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  {poolDoorOpen ? 'Cerrar puerta' : 'Abrir puerta'}
                </button>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {poolDoorOpen ? 'Abierta. Se cierra sola tras unos segundos.' : 'Cerrada por defecto. Al abrirla se cierra sola.'}
                </p>
              </div>
            )}
            {selected === 'pool' && (
              <div className="mt-3 border-t border-slate-200 pt-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Iluminación nocturna</div>
                <button
                  onClick={() => set('shared.pool.lighting', !state.shared.pool.lighting)}
                  aria-pressed={state.shared.pool.lighting}
                  className="mb-2 w-full rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  {state.shared.pool.lighting ? 'Apagar iluminación' : 'Encender iluminación'}
                </button>
                <div className="flex flex-col gap-1">
                  {(Object.keys(POOL_LIGHT_COLORS) as PoolLightColor[]).map((c) => (
                    <button
                      key={c}
                      onClick={() => set('shared.pool.lightColor', c)}
                      aria-pressed={state.shared.pool.lightColor === c}
                      className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                        state.shared.pool.lightColor === c ? 'bg-slate-900 font-semibold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span className="inline-block h-3 w-3 rounded-full" style={{ background: POOL_LIGHT_COLORS[c].color }} />
                      {POOL_LIGHT_COLORS[c].label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">Color de la luz y del agua de noche. Propuesta: no reemplaza el cierre de seguridad.</p>
              </div>
            )}
            {selected === 'quincho' && (
              <div className="mt-3 border-t border-slate-200 pt-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Iluminación nocturna</div>
                <div className="flex flex-col gap-1">
                  {QUINCHO_MODES.map((m) => (
                    <button
                      key={m}
                      onClick={() => setQuinchoMode(m)}
                      aria-pressed={quinchoMode === m}
                      className={`rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                        quinchoMode === m ? 'bg-slate-900 font-semibold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {QUINCHO_MODE_LABELS[m]}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">Se aplican de noche. De día las luminarias permanecen apagadas.</p>
              </div>
            )}
          </SelectionCard>
        )}
      </main>
      <InfoPanel info={info} open={infoOpen} onToggle={() => setInfoOpen((v) => !v)} selected={selected} />
      </div>
    </div>
  )
}
