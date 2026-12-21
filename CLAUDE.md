# CLAUDE.md — Instrucciones para Claude Code en Mi Parcela

Las reglas permanentes del proyecto están en [AGENTS.md](AGENTS.md). Leerlo antes de cualquier cambio, junto con [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) y [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md). Este archivo solo agrega notas operativas; no repite ni contradice las reglas de AGENTS.md.

## Comandos

- `npm run dev`: servidor de desarrollo (puerto 5173 por defecto).
- `npm run typecheck`: comprobación de tipos (`tsc -b`).
- `npm run build`: comprobación de tipos y build de producción.
- `./levantar.sh`: instala dependencias si faltan, comprueba Node ≥ 20.19 y abre el navegador. Opciones: `--reinstalar`, `--puerto N`, `--build`.

No hay suite de pruebas automatizadas. Las validaciones son `typecheck`, `build` y revisión visual.

## Revisión visual

Para capturas se usa Chrome headless sobre el servidor de desarrollo, con parámetros de URL:

- `escenario=A|B`, `vista=2d|3d|interior|night`, `camara=complex|aerial|facade|pool|quincho|access|rear|free|center|human|top`, `distribucion=V1|V2`, `noche=1` (modo noche en cualquier vista), `puerta=abierta` (puerta de la piscina), `quinchoModo=reunion|preparacion|ambiente`, `lluvia=light|moderate|intense`, `mm=10..120`, `mejoras=1` (drenaje propuesto), `capa=1` (mapa de acumulación), `flujo=0|1`, `etapa=0..5`, `drenaje=1` (panel de lluvia abierto).
- `medidas=0` oculta las cotas; `info=0` oculta los puntos «i»; `ficha=<elemento>` abre una ficha de selección. Ambos parámetros tienen prioridad sobre las preferencias guardadas.

Guardar las capturas fuera del proyecto, en la carpeta temporal de la sesión, salvo que el propietario pida incluirlas en el repositorio.

## Exportación PDF

- Código: `src/export/` (`pdf.ts` genera el dossier; `sections.ts` es el registro `EXPORT_SECTIONS`; `driver.ts` controla la app durante la exportación; `capture.ts` expone el puente de captura de la escena 3D y del plano 2D). Diálogo: `src/components/ui/PdfExportDialog.tsx`. Botón «Exportar PDF» en la barra superior.
- Para probar: abrir la app, pulsar «Exportar PDF», elegir terreno y generar. El diálogo cubre la pantalla durante la captura y bloquea el teclado de navegación. Al terminar, la app vuelve a su terreno, vista, iluminación y cámara.
- Las capturas usan el mismo modelo y medidas que la interfaz. Las cotas del 3D se dibujan sobre la imagen (`drawLabels`) para que queden legibles en el PDF.
- Al agregar un elemento al proyecto, registrar también su sección en `EXPORT_SECTIONS` (AGENTS.md, sección 4.3).
- Bodega de herramientas: `bodega=abierta` abre la puerta; `camara=toolShed` (exterior) y `camara=toolShedInside` (interior, abre la puerta). Verificar A y B por separado: la posición de la bodega es distinta en cada terreno.
- Agua de la piscina: `camara=poolWater` (vista cercana; con `noche=1` y `lluvia=light|moderate|intense`). Calidad con `calidad=bajo|medio|alto`. Verificar A y B por separado.
- Terraza de descanso de la piscina: `camara=poolLounge` (con `noche=1` para la noche). Verificar A y B por separado.
- Piscina nocturna: `camara=poolNight&noche=1`. Almacenamiento de agua: `camara=water` (con `noche=1` para la noche). Rincón botánico: `camara=botanical`. Verificar A y B por separado; el rincón solo existe en V2.
- Segundo piso: `piso=ground|upper` (planta baja o segundo piso, sin parámetro: ambas), `cubierta=oculta`; cámaras `upperExterior`, `upperTop`, `bedroom`, `bath`, `wic` (dormitorio, baño y walking closet) y `terrace`. Verificar A y B por separado.
- Dependencia: `jspdf` (generación de PDF en el navegador, sin servicio externo).

## Reglas operativas

- La distribución inicial es V2; V1 se mantiene como referencia (`distribucion=V1`).
- Las distribuciones de A y B son independientes (AGENTS.md, sección 4.1). Al cambiar o revisar una distribución, validar y capturar cada terreno por separado; no asumir que lo válido en A lo es en B.

- No hacer commit, merge ni push sin autorización explícita. Sin autorización, dejar los cambios en el árbol de trabajo.
- Al terminar, detener los procesos que se iniciaron en la sesión (por ejemplo, el servidor de desarrollo).
- Las respuestas al propietario van en español.
