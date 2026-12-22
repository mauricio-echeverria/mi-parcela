import { useEffect, useRef, useState } from 'react'
import type { ExportOptions, ExportResult, ExportProgress, ExportScope } from '../../export/pdf'

const SCOPES: { id: ExportScope; label: string; hint: string }[] = [
  { id: 'A', label: 'Media hectárea', hint: '50 × 100 m' },
  { id: 'B', label: 'Una hectárea', hint: '100 × 100 m' },
  { id: 'both', label: 'Ambos terrenos', hint: 'Un solo documento, cada terreno con su distribución' },
]

interface Props {
  open: boolean
  onClose: () => void
  onRun: (scope: ExportScope, options: ExportOptions, onProgress: (p: ExportProgress) => void, signal: AbortSignal) => Promise<ExportResult>
  /** Valor inicial de «Cotas en las imágenes»: la preferencia de la barra (botón Medidas). */
  measuresDefault: boolean
}

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`
const megabytes = (b: number) => `${(b / 1048576).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MB`

/** Diálogo de exportación a PDF. Mientras genera, cubre la aplicación y bloquea la interacción (incluido el teclado). */
export function PdfExportDialog({ open, onClose, onRun, measuresDefault }: Props) {
  const [scope, setScope] = useState<ExportScope>('both')
  const [measures, setMeasures] = useState(measuresDefault)
  const [log, setLog] = useState(false)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<ExportProgress>({ value: 0, message: '' })
  const [result, setResult] = useState<ExportResult | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const [cancelled, setCancelled] = useState(false)
  const abort = useRef<AbortController | null>(null)

  // Al abrir, las cotas siguen la preferencia actual de la barra.
  useEffect(() => {
    if (open && !running) setMeasures(measuresDefault)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!running) return
    // Fase de captura: las teclas de navegación (WASD, QE, R…) no deben mover la cámara durante la exportación.
    const block = (e: KeyboardEvent) => {
      e.stopPropagation()
      e.preventDefault()
    }
    window.addEventListener('keydown', block, true)
    return () => window.removeEventListener('keydown', block, true)
  }, [running])

  if (!open) return null

  const start = async () => {
    const controller = new AbortController()
    abort.current = controller
    setRunning(true)
    setResult(null)
    setFatal(null)
    setCancelled(false)
    setProgress({ value: 0, message: 'Preparando…' })
    try {
      setResult(await onRun(scope, { measures, log }, setProgress, controller.signal))
    } catch (e) {
      if (e instanceof Error && e.name === 'CaptureAbort') setCancelled(true)
      else setFatal(e instanceof Error ? e.message : String(e))
    } finally {
      abort.current = null
      setRunning(false)
    }
  }

  const t = result?.totals

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="pdf-title">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h2 id="pdf-title" className="text-base font-semibold text-slate-900">Exportar PDF</h2>
        <p className="mt-1 text-xs text-slate-500">Dossier A4 horizontal con portada, índice, vistas 3D y 2D, fichas por elemento y resumen técnico.</p>

        <fieldset className="mt-4 space-y-2" disabled={running}>
          <legend className="sr-only">Terreno a exportar</legend>
          {SCOPES.map((s) => (
            <label key={s.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${scope === s.id ? 'border-slate-900' : 'border-slate-200 hover:bg-slate-50'}`}>
              <input type="radio" name="pdf-scope" className="mt-1" checked={scope === s.id} onChange={() => setScope(s.id)} />
              <span>
                <span className="block font-medium text-slate-900">{s.label}</span>
                <span className="block text-xs text-slate-500">{s.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <fieldset className="mt-3 space-y-1.5 text-xs text-slate-700" disabled={running}>
          <legend className="sr-only">Opciones</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={measures} onChange={(e) => setMeasures(e.target.checked)} />
            Cotas en las imágenes
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} />
            Descargar también el registro técnico de capturas (JSON)
          </label>
        </fieldset>

        {running && (
          <div className="mt-4" aria-live="polite">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-slate-900 transition-[width] duration-200" style={{ width: `${Math.round(progress.value * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-600">{Math.round(progress.value * 100)} % · {progress.message}</p>
            <p className="mt-1 text-[11px] text-slate-400">Cada imagen se captura cuando la escena confirma la cámara y el estado pedidos.</p>
          </div>
        )}

        {cancelled && <p className="mt-4 rounded-md bg-slate-100 p-2 text-xs text-slate-700">Exportación cancelada. Se restauró el terreno, la vista y la cámara.</p>}
        {fatal && <p className="mt-4 rounded-md bg-red-50 p-2 text-xs text-red-800">No se pudo generar el PDF: {fatal} Se restauró el estado de la aplicación.</p>}

        {result && t && !running && (
          <div className="mt-4 text-xs text-slate-700">
            <p>
              Listo: {result.fileName} ({result.pages} páginas, {megabytes(t.bytes)}, {seconds(t.durationMs)}).
            </p>
            <p className="mt-1 text-slate-500">
              Capturas: {t.correct} correctas, {t.reused} reutilizadas, {t.failed} con error{t.retries ? `, ${t.retries} reintento(s)` : ''}.
            </p>
            {result.errors.length > 0 && (
              <div className="mt-2 rounded-md bg-amber-50 p-2 text-amber-900">
                <p className="font-medium">Capturas que no se pudieron generar (marcadas en el PDF; no se sustituyeron por otras):</p>
                <ul className="mt-1 list-disc pl-4">
                  {result.errors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              </div>
            )}
            {result.warnings.length > 0 && (
              <ul className="mt-2 list-disc pl-4 text-slate-500">
                {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            )}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          {running ? (
            <button type="button" onClick={() => abort.current?.abort()} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              Cancelar
            </button>
          ) : (
            <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              Cerrar
            </button>
          )}
          <button type="button" onClick={start} disabled={running} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50">
            {running ? 'Generando…' : 'Generar PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}
