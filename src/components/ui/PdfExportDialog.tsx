import { useEffect, useState } from 'react'
import type { ExportResult, ExportProgress, ExportScope } from '../../export/pdf'

const SCOPES: { id: ExportScope; label: string; hint: string }[] = [
  { id: 'A', label: 'Media hectárea', hint: '50 × 100 m' },
  { id: 'B', label: 'Una hectárea', hint: '100 × 100 m' },
  { id: 'both', label: 'Ambos terrenos', hint: 'Un solo documento, cada terreno con su distribución' },
]

interface Props {
  open: boolean
  onClose: () => void
  onRun: (scope: ExportScope, onProgress: (p: ExportProgress) => void) => Promise<ExportResult>
}

/** Diálogo de exportación a PDF. Mientras genera, cubre la aplicación y bloquea la interacción (incluido el teclado). */
export function PdfExportDialog({ open, onClose, onRun }: Props) {
  const [scope, setScope] = useState<ExportScope>('both')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<ExportProgress>({ value: 0, message: '' })
  const [result, setResult] = useState<ExportResult | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)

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
    setRunning(true)
    setResult(null)
    setFatal(null)
    setProgress({ value: 0, message: 'Preparando…' })
    try {
      setResult(await onRun(scope, setProgress))
    } catch (e) {
      setFatal(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="pdf-title">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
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

        {running && (
          <div className="mt-4" aria-live="polite">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-slate-900 transition-[width] duration-200" style={{ width: `${Math.round(progress.value * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-600">{Math.round(progress.value * 100)} % · {progress.message}</p>
            <p className="mt-1 text-[11px] text-slate-400">No mueva la cámara ni cambie de vista hasta que termine.</p>
          </div>
        )}

        {fatal && <p className="mt-4 rounded-md bg-red-50 p-2 text-xs text-red-800">No se pudo generar el PDF: {fatal}</p>}

        {result && !running && (
          <div className="mt-4 text-xs text-slate-700">
            <p>Listo: {result.fileName} ({result.pages} páginas).</p>
            {result.errors.length > 0 && (
              <div className="mt-2 rounded-md bg-amber-50 p-2 text-amber-900">
                <p className="font-medium">Algunas capturas no se pudieron generar y aparecen marcadas en el PDF:</p>
                <ul className="mt-1 list-disc pl-4">
                  {result.errors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={running} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            Cerrar
          </button>
          <button type="button" onClick={start} disabled={running} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50">
            {running ? 'Generando…' : 'Generar PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}
