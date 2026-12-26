# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Sin publicar]

### Integración arquitectónica y paisajismo V1 (propuesta, solo distribución V2)
- Recinto técnico de equipos alrededor del almacenamiento de agua (8,6 × 5,6 m, 2,2 m de altura), con estructura antracita, listones de madera, cubierta con separación para ventilación, puerta de mantenimiento al norte, jardinera exterior al sur y luz de servicio. El estanque, sus capacidades y conexiones no cambian. Ficha y cotas propias.
- Sendero principal de hormigón de 1,5 m (antes 1,2 m) con juntas decorativas cada 1,5 m y bordes definidos. El ancho se cambió en todas las distribuciones, incluida V1.
- Senderos secundarios de gravilla de 1,2 m hacia la bodega, el recinto técnico y la piscina, trazados automáticamente con búsqueda de ruta que evita construcciones, vehículos, huerto y reservas. A: 66,5 m; B: 81,0 m.
- Fachada de acceso: marquesina metálica, marco de madera de la puerta, canaleta y bajadas de aguas lluvias. Sin cambios en superficies, distribución ni vivienda.
- Jardín delantero: jardineras de romero y gramíneas. Se eliminó la lavanda de las jardineras por ser tóxica para perros. Una jardinera nueva junto al cierre frontal. La jardinera de descanso de A se movió a x 46,5–49,5 m para liberar el sendero a la piscina. Un olivo de B se movió 0,15 m para respetar el sendero principal más ancho.
- Drenaje: la gravilla de los senderos secundarios se modela como gravilla (infiltración de 60 mm/h); la base del recinto como hormigón.
- Medidas y ficha de senderos actualizadas (largos, anchos y superficies de cada tramo).
- Cámaras nuevas: `camara=techScreen`, `frontGarden` y `circulation`.
- Secciones nuevas del PDF (solo V2): Fachada y acceso, Jardín delantero, Recinto técnico de equipos, Circulación peatonal.
- Pendiente: ubicación del rincón botánico (monsteras, alocasia y árbol de jade) al alcance de los perros en A; circuito recreativo evaluado y no construido; generador no incorporado; presupuesto no actualizado para los senderos secundarios.

### Huerto de árboles frutales V1 (propuesta, solo distribución V2)
- Huerto en el fondo de cada terreno, fuera de la vivienda, piscina, quincho, estacionamiento y accesos. **A:** 20 × 15 m (300 m²), 12 árboles en 3 filas de 4, separación de 5 m. **B:** 30 × 20 m (600 m²), 24 árboles en 4 filas de 6, separación de 5 m.
- Especies: limonero, naranjo, mandarino (cítricos, follaje persistente); duraznero, higuera, granado, manzano, peral y ciruelo (caducifolios o semicaducifolios). Cada especie tiene modelo 3D propio (tronco, ramificación, altura, copa, densidad de follaje, forma y tamaño de hoja, color y tamaño de fruto). Las geometrías y materiales se reutilizan.
- Estaciones del año (hemisferio sur): primavera, verano, otoño e invierno. Los caducifolios pierden hojas en invierno; no todos fructifican en la misma época.
- Selector «Huerto» (Recién plantados, En crecimiento, Adultos) con tamaños referenciales. No es una simulación agronómica validada.
- Riego por goteo conceptual: tubería principal, líneas secundarias, goteros por árbol, válvulas de control y conexión conceptual a la infraestructura de agua existente. Sin estanques nuevos. Cálculo hidráulico pendiente. Interruptor «Riego por goteo del huerto» en la barra superior (sin persistir).
- Caminos de grava, acceso peatonal desde la vivienda, alcorques con mulch y sin césped innecesario.
- Punto «i» del huerto (superficie, dimensiones, conteo por especie, separación, riego y área de ampliación) y ficha por árbol al seleccionarlo.
- Cámaras «Huerto» (vista general, cenital, nivel humano). Integrado con cotas, plano 2D, día y noche, calidad, lluvia y drenaje.
- Ficha de propiedad: superficie del huerto y fila en el resumen del terreno.
- Árboles del fondo existentes reubicados (no eliminados) para liberar el huerto: en A, olivo (8,5; 84), olivo (12,5; 88,5) y laurel (6; 90) pasan a (7; 66,5), (12,5; 70) y (4,5; 60). En B, olivos (62; 72), (66,5; 76,5) y (71; 70) pasan a (80,5; 74), (80,5; 80,5) y (84,5; 77).
- Sección «Huerto de árboles frutales» en la exportación PDF (5 capturas, solo V2).
- Parámetros nuevos: `camara=orchard|orchardTop|orchardHuman`, `crecimiento=plantados|crecimiento|adultos`, `riego=1`, `ficha=orchard` y `ficha=orchard:N`.
- Validaciones: `typecheck`, `build` y `npm test` (38/38) pasan. Sin problemas en A ni en B (`orchardIssues`, `landscapeIssues`, `drainageIssues`, `validateScenario`).

### Exportación PDF: sincronización determinista de capturas (Fase 1)
- Cada captura es una solicitud con identificador único. La escena 3D (`CaptureSync`) o el plano 2D la confirman solo cuando el render coincide con el estado pedido durante 3 cuadros seguidos. Se comprueban terreno, distribución, vista, cámara (posición, objetivo, orientación), piso, cubierta, día/noche, lluvia, capas de drenaje, estación, calidad, cotas, puntos «i» y animaciones. Se eliminaron las esperas por tiempo fijo.
- La cámara pedida por la exportación prevalece sobre la cámara guardada del terreno (`cameraCommand.ts`), también tras pasar de 2D a 3D, cambiar de terreno o de piso, o volver a montar la escena. Corrige las capturas congeladas de la auditoría (conjunto, terraza, acceso vehicular, estacionamiento, cierre, drenaje).
- Validación de imágenes: detecta imágenes vacías, congeladas y duplicadas no intencionales. Las escenas nocturnas oscuras con luces se aceptan. Para decidir si dos imágenes son iguales se comparan la luminancia y el color. Hace un reintento controlado y, si falla otra vez, muestra un error explícito en el PDF, sin sustituir la imagen.
- Restauración en `finally` del terreno, la vista, la iluminación, la cámara y la memoria de cámaras al terminar, cancelar o fallar. Nuevo botón Cancelar en el diálogo.
- Registro técnico opcional en JSON por captura.
- Optimización:
  - renderizado bajo demanda durante la exportación;
  - miniaturas reducidas a 200 ppp;
  - solicitudes idénticas reutilizadas e incrustadas una sola vez;
  - cotas fuera de cuadro o detrás de la cámara descartadas.
- Las cotas en las imágenes siguen la preferencia de la barra y se pueden cambiar en el diálogo.
- Se corrigió una pérdida preexistente de etiquetas de cotas 3D tras exportar.
- Pruebas automatizadas con `npm test` (`tests/export/`).
- Sin cambios en el diseño editorial del PDF, en las construcciones ni en las distribuciones.

### Controles de medidas y puntos de información (barra superior)
- Los botones «Mostrar medidas» y «Puntos de información» pasan a ser iconos compactos (regla e «i») con estado activo e inactivo diferenciado.
- Medidas: al desactivarlas desaparecen todas las mediciones visuales de la escena (etiquetas, líneas y cotas), también las de la cerca vehicular, y las cotas del plano 2D.
- Puntos de información: al desactivarlos desaparecen todos los puntos «i» del 3D. Se corrigió el punto de la cerca interior de vehículos, que no respondía al interruptor.
- Preferencias guardadas en `localStorage` (`miParcela.medidas`, `miParcela.puntosInfo`). Por defecto, ambas activadas. Los parámetros de URL `medidas=0` e `info=0` tienen prioridad.
- Sin cambios en la cámara, en los datos del panel lateral, en los cálculos ni en las construcciones. En el PDF, las cotas siguen la opción «Cotas en las imágenes» del diálogo, que por defecto toma esta preferencia.

### Agua de la piscina: material, movimiento y lluvia (propuesta provisional)
- Nuevo componente `PoolWater` (`src/components/three/PoolWater.tsx`) y mapas procedurales teselables (`waterTextures.ts`): normales de ondulación, cáusticas, baldosas y halo de luminarias. Sin archivos externos ni dependencias nuevas.
- Superficie con shader propio: transparencia, Fresnel, reflejos del entorno (cubo renovado con poca frecuencia), brillo solar de día y absorción de color hacia el fondo.
- Fondo y paredes de baldosas con absorción por profundidad, cáusticas animadas sobre fondo y paredes, y escalones sumergidos en la entrada. El vaso anterior, que era un bloque sólido, se reemplazó por fondo y paredes; las medidas de 8 × 4 m no cambian.
- Movimiento: ondulación continua de baja amplitud, dirección del viento que cambia despacio, y perturbación pequeña alrededor de las boquillas de retorno.
- Lluvia: impactos con anillos concéntricos; densidad y amplitud según el nivel (leve, moderada, intensa). El nivel del agua no cambia; el rebalse no se simula.
- Noche: halo de las luminarias sumergidas sobre el fondo y el agua, con el color elegido.
- Calidad bajo, medio y alto (`WATER_QUALITY`): bajo sin reflejos del entorno ni impactos; medio y alto con reflejos y lluvia; alto con segunda capa de cáusticas y de ondulación.
- Vista nueva «Agua de la piscina» en el navegador de cámaras; capturas de agua añadidas a la sección de piscina del PDF.
- Rendimiento (medición en Chrome headless con renderizado por software, solo comparativa; no representa una GPU real): vista «Piscina» con calidad medio, 2,8 fps antes y 2,8 fps después; calidad bajo 2,8 fps y alto 2,3 fps después.
- Pendiente: medición en un equipo con GPU, revisión de los reflejos en el PDF, y el modelo de drenaje todavía no incluye la ampliación pavimentada de la terraza.

### Terraza de descanso de la piscina (propuesta provisional, V2)
- Ampliación de la plataforma de la piscina hacia el lado libre: A al este (4,3 m de profundidad) y B al norte (4,5 m), largo de 13 m. El agua de 8 × 4 m no cambia.
- Mobiliario con modelos 3D detallados: 4 reposeras reclinables (3 posiciones con clic), 2 quitasoles de unos 3 m (abrir y cerrar con clic; se cierran solos con lluvia intensa), 2 mesas auxiliares, sofá de 3 plazas, 2 sillones, mesa de centro, baúl y ducha exterior.
- Reja nueva que sigue el perímetro de la ampliación (A 20,6 m; B 13,0 m). Puerta de la piscina sin cambios.
- Iluminación cálida indirecta en el borde de la terraza, luces de acceso y de la ducha, y luces nocturnas en el sofá, la ducha y dos reposeras. Las luces bajo el agua se mantienen.
- Cámara «Terraza de descanso» y ficha «Terraza de descanso de la piscina» en el panel; sección nueva en el PDF (vista de día y de noche).
- Validación (`poolLoungeIssues`): sin observaciones en A y B; validación general y drenaje sin observaciones.
- Pendiente: el modelo de drenaje todavía no incluye la ampliación pavimentada; el Plano 2D no muestra el mobiliario nuevo.

### Cierre interior de la zona vehicular (propuesta, V2)
- Reja de 1,50 m con el diseño de la piscina, en el lado del acceso vehicular que da al jardín, y reja transversal en el fondo del estacionamiento. Ambas se conectan a la fachada a la calle y al perímetro. Calculada por terreno: A 33,40 m de reja más puerta de 1,20 m; B 41,90 m de reja más puerta.
- Puerta peatonal de 1,20 m en el sendero del estacionamiento, cerrada por defecto, que se cierra sola a los 6 s. Abre hacia el jardín en ambos terrenos. Luz discreta de noche.
- Ficha «Cierre de la zona vehicular (propuesta)» en el panel (Accesos), cotas por tramo y punto informativo en 3D. Sección nueva en el PDF (vista aérea y puerta de noche).
- Validación (`vehicleFenceIssues`): continuidad con la fachada y el perímetro, portón dentro de la zona, separación de 0,3 m del estacionamiento y de las construcciones, barrido de la puerta. Sin observaciones en A y B.
- Parámetros nuevos en `DIMENSIONS` (altura, separación de barrotes, separación inferior, postes, puerta). Sin cambios en estado ni en construcciones.
- Pendiente: diseño de detalle de la separación inferior según la pendiente, confirmación de la posición de la puerta, y revisión en Plano 2D.

### Vegetación: catálogo, árboles con corteza y estaciones (propuesta provisional)
- Catálogo de vegetación (`src/logic/vegetation.ts`) con categorías de sombra, ornamental, frutal, arbusto, planta baja, gramínea, césped y tropical en maceta. Cada especie tiene altura adulta, copa, riego, raíces, mantenimiento, seguridad para mascotas (provisional) y paleta por estación.
- Árboles con corteza procedural, copa formada por masas de follaje en instancias con variación de tamaño, rotación y tono por ejemplar, y floración solo en la estación de cada especie.
- Selector de estación (primavera, verano, otoño, invierno) y de calidad gráfica (bajo, medio, alto), con parámetros de URL `estacion` y `calidad`. Calidad bajo: sin viento y menos masas de follaje.
- Viento suave en las copas desde calidad media, y LOD por distancia.
- Plantas del rincón botánico con hojas propias: monstera con hendiduras, alocasia en forma de flecha y jade con hojas gruesas.
- Lawn con variación tonal y textura de corteza.
- Ficha «Jardines y vegetación» en el panel, agrupada por especie con cantidad, altura adulta, copa, riego, raíces, mantenimiento y seguridad para mascotas.
- Pendiente: modelos GLB con licencia, rediseño de la distribución por función, cámaras paisajísticas específicas, medición de rendimiento antes y después, y capturas del PDF en otras estaciones.

### Interfaz: navegador de cámaras y panel de información
- Navegador de cámaras por categoría (General, Vivienda, Exterior, Accesos, Servicios técnicos, Navegación libre). Se despliega desde la barra inferior, que muestra la cámara activa. Las 28 cámaras existentes se mantienen; ninguna se eliminó.
- Panel de información: resumen superior con terreno, superficie construida, ocupada y libre, huella por elemento en barra y conteo de dormitorios y baños por nivel, comparado con la configuración.
- Secciones plegables agrupadas por categoría. Vivienda se divide en información general, primer piso, segundo piso, recintos y terraza. Se agregan las fichas de bodega de herramientas y almacenamiento de agua.
- Al seleccionar un elemento en la escena o en el plano, su sección se abre y se resalta en el panel.
- Cálculo del resumen en `computePropertyInfo` (`PropertySummary`). Sin cambios en construcciones ni en presupuestos.
- Hallazgo: el segundo piso suma un dormitorio y un baño que el primer piso ya cubre como dormitorio principal y baño en suite. El panel lo señala; la decisión queda pendiente.

### Piscina nocturna, rincón botánico y almacenamiento de agua (propuestas)
- Piscina: iluminación nocturna con color elegido en la ficha (azul, blanco cálido, ámbar o verde): luz de agua, puntos bajo el agua, franja LED en el borde y luminarias en las esquinas del cierre. Cámara «Piscina (nocturna)» y sección del PDF. Migración a la versión 12 (`migrateV11`: `pool.lightColor`).
- Almacenamiento de agua: recinto de 7 × 4 m con reserva potable de 5.000 L y estanque de lluvia de 10.000 L (media hectárea) o 20.000 L (una hectárea), sala de bombas y filtros, bajada de lluvia y nivel de referencia con 60 mm de lluvia. Ficha con captación estimada, cámara y sección del PDF. Migración a la versión 13 (`migrateV12`).
- Rincón botánico (solo V2): jardinera de 3 × 2 m con dos monsteras, una alocasia y un árbol de jade, con un punto informativo por planta.
- Se retira la zona canina propuesta (descanso, bebederos, barrera y bulldogs de referencia) por decisión del propietario.
- Cámaras «Piscina (nocturna)», «Almacenamiento de agua», «Rincón botánico». Secciones nuevas en el PDF.

### Segundo piso parcial (propuesta)
- Segundo piso parcial de 8 × 6,25 m (50 m²) sobre el ala privada, en ambos terrenos, con dimensiones provisionales. La planta baja se mantiene en 150 m². Superficie construida total: 200 m².
- Recintos: dormitorio principal 5 × 5 m (cama King, veladores, TV, sillón de lectura, ventanal panorámico, cortinas, aire acondicionado), walking closet 3 × 3 m, baño privado 3 × 3 m (ducha, lavamanos doble, inodoro; bañera no incluida), circulación y escalera de 7 m², terraza 6 × 2,5 m en voladizo con barandas de vidrio hasta 1,10 m sin huecos, dos sillones y mesa auxiliar.
- Escalera interior de 17 peldaños (alzada y huella provisionales) en el pasillo de la planta baja, con guarda de vidrio. Forjado de 0,30 m con hueco de escalera.
- Estructura conceptual de acero. Sin cálculo estructural ni validación sísmica: pendientes de profesional.
- Ventanales hacia el jardín y la piscina; ventana alta hacia la calle y el vecino.
- Vistas: exterior día y noche, cenital del segundo piso y de la planta baja, dormitorio, baño, walking closet y terraza.
- Opciones de visualización: plantas «Ambas plantas», «Primer piso» y «Segundo piso», y «Ocultar cubierta». Parámetros de URL: `piso=ground|upper`, `cubierta=oculta`.
- Cámaras nuevas: «Segundo piso (exterior)», «Segundo piso (cenital)», «Dormitorio», «Baño privado», «Walking closet» y «Terraza».
- Ficha «Segundo piso parcial (propuesta)» y punto informativo en 3D; contorno punteado y terraza en el plano 2D.
- Migración de estado a la versión 11 (`migrateV10`): agrega `house.upperFloor = true`.
- Terraza incluida como superficie construida en el drenaje. Sin avisos de validación ni de drenaje en A y B.
- Sección «Segundo piso parcial» en el PDF, y la vivienda con su planta baja y su superficie total.

### Bodega de herramientas y mantenimiento (propuesta)
- Nuevo elemento `toolShed` de 6 × 4 m y 2,70 m de altura referencial, con posiciones propias en media hectárea (oeste de la vivienda, puerta hacia el área verde) y una hectárea (norte-este, a 4,5 m de la sala técnica). Dimensiones provisionales; la ubicación no se replica entre terrenos.
- Modelo: estructura Metalcon, muros de panel, cubierta antracita con pendiente, piso de hormigón elevado 15 cm con canaleta frontal, puerta doble de 2,40 m libres que abre y cierra con un clic, rejillas de ventilación natural, iluminación LED interior y luminaria exterior sobre la puerta.
- Interior con el equipamiento indicado: tractor cortacésped, cortacésped tradicional, desbrozadora, hidrolavadora, carretilla, escalera, herramientas de jardinería, mangueras, estanterías, banco de trabajo y panel organizador. Pasillo libre para retirar el tractor. Sin combustibles.
- Cámaras «Bodega (exterior)» y «Bodega (interior)». Punto «i» con dimensiones, materiales, equipamiento e iluminación. Sección nueva en el PDF.
- Simulación de lluvia: la bodega cuenta como superficie construida y obstáculo del drenaje. Sin avisos de validación ni de drenaje en A y B.
- Migración de estado a la versión 10 (`migrateV9`): agrega la posición de la bodega en cada distribución y terreno guardado.

### Exportación a PDF
- Botón «Exportar PDF» junto a «Exportar imagen». Diálogo para elegir media hectárea, una hectárea o ambos terrenos en un mismo documento; barra de progreso, bloqueo de la interacción durante la captura y lista de errores.
- Dossier A4 horizontal: portada con vista aérea, índice con números de página, información general, plano 2D, vistas 3D, una sección por elemento (vivienda, entrada, cierre, estacionamiento, piscina, quincho, jardines, caminos e iluminación, drenaje) y resumen técnico. Cada sección con capturas de día y noche cuando corresponde y su estado (confirmada, provisional o pendiente).
- Cada terreno con su distribución propia. Pie de página con el terreno, la distribución, la fecha y la numeración.
- Registro dinámico de secciones (`EXPORT_SECTIONS`, `src/export/sections.ts`) y regla permanente en AGENTS.md, sección 4.3.
- Captura automática: la app espera el render, dibuja las cotas sobre la imagen y restaura terreno, vista, iluminación y cámara al terminar.
- Dependencia nueva: `jspdf` 4.2.1.
- Pendiente: buzón de paquetes y generador eléctrico no están en el modelo; se listan como sin elemento.

### Lluvia, drenaje y propuestas de escorrentía (conceptual)
- Nuevo modo de lluvia independiente del día y la noche: sin lluvia, leve, moderada e intensa, con precipitación acumulada configurable (10 a 120 mm) y progreso del evento en seis etapas.
- Simulación en malla de 0,5 m (`src/logic/drainage.ts`): infiltración que decae en el tiempo, escorrentía por diferencia de cota, muros que bloquean el flujo, puntos de intercambio con la calle (portones y salida de drenaje) y balance de masa (error 0,00 %). Resultados por zona: vivienda, quincho, piscina, estacionamiento, entradas, senderos, cierre, jardines y jardín de lluvia.
- Capas 3D: lámina de agua, flechas de flujo y mapa cenital con verde (< 2 cm), amarillo (2–5 cm) y rojo (≥ 5 cm). Vista cenital disponible desde el panel.
- Propuestas de drenaje, con plan propio para cada terreno: pendiente de acondicionamiento de 2 % en 2 m alrededor de vivienda y quincho; jardín de lluvia de 0,20 m con vertedero y canal hasta la calle; rejilla en la calzada de maniobra; rejilla de intercepción en la cara posterior de vivienda, quincho y piscina; bajadas y canaletas hacia el jardín; pavimento permeable en estacionamiento y maniobra frontal.
- Puntos «i» de los elementos propuestos con dimensiones, materiales, función, pendiente y capacidad conceptual. Sin presupuestos.
- Validación: `drainageIssues` sin observaciones en A y B (ningún elemento fuera del predio, sobre construcciones ni en áreas reservadas; sin contacto con la piscina).
- Hallazgo de la revisión: sin pendiente natural la parcela no evacúa agua; al representar la pendiente, la cara posterior de la vivienda y de la piscina se empozaba. Se incorporó la rejilla de intercepción para corregirlo.
- Pendiente: levantamiento topográfico, ensayos de infiltración y cálculo de drenaje por profesional.

### Pozo de agua retirado temporalmente de la visualización
- El cilindro azul (1,4 m de diámetro, 1 m de alto) era el marcador del pozo de la sección «Servicios básicos» (`computeServices`, `Scene.tsx` y `Plan2D.tsx`). No era un estanque de piscina ni de riego. Se incorporó como marcador provisional de la futura fuente de agua.
- Se oculta con `FEATURES.waterWell = false` en 2D y 3D, en ambos terrenos. Se conservan la ubicación automática, el dibujo y los precios del pozo en `budget.ts`, que no forman parte de la interfaz.
- No se modificó ningún otro elemento. La fosa séptica, el empalme y el resto de servicios siguen como estaban.
- Pendiente: definir abastecimiento de agua, bombeo, riego y saneamiento antes de volver a mostrar un elemento técnico.

### Navegación libre e inspección arquitectónica
- Controles de cámara ampliados sobre OrbitControls (sin sistema paralelo): rotación orbital, paneo con clic derecho, zoom con rueda o trackpad y distancia mínima de 0,6 m (antes 2 m). Amortiguación activada.
- Teclado: W/A/S/D (avanzar, lateral), Q/E (bajar, elevar; altura mínima 0,25 m), F (enfocar selección), R (restaurar cámara) y Escape (cerrar selección). Se ignora al escribir en campos y con teclas modificadoras.
- Enfoque: doble clic sobre cualquier geometría o F sobre el elemento seleccionado. Vuelo suave de 0,9 s; la distancia se calcula desde la esfera del objeto (sin valor fijo). Un doble clic sobre superficies grandes limita el radio a 12 m.
- Presets nuevos: Nivel humano (ojos a 1,65 m, sin personaje) y Cenital. Barra superior con Enfocar elemento, Restaurar cámara y ayuda «?».
- Cada terreno conserva su propia posición de cámara al alternar A y B. El cambio día/noche no mueve la cámara.
- Near/far sin cambios (0,1 / 2000) y sin cambios globales de renderizado.

### Corrección de z-fighting en accesos exteriores (V2)
- Causa: en A, la plataforma de hormigón del estacionamiento y el camino de gravilla compartían la misma cota superior (0,04 m) en una zona de solape. Además, el camino peatonal, el camino al estacionamiento y la ruta al quincho se superponían a la misma altura (0,055 m) junto a la entrada y al piso del quincho.
- Solución geométrica en `computeAccess` (`src/logic/geometry.ts`): los rectángulos de gravilla y de caminos se recortan por diferencia (`subtractRect` / `subtractRects`) contra plataformas, estacionamiento y piso del quincho. Ninguna superficie comparte área con otra.
- No se usa `polygonOffset`, no se cambian `depthTest` ni los planos de cámara (near 0,1 / far 2000).
- Verificación: sin solapes en V2 para A y B; longitudes de la ruta al quincho sin cambios (A 18,60 m, B 11,10 m); sendero sin cambios (A 39,94 m / 15 balizas, B 37,04 m / 13).
- Pendiente: el parpadeo durante rotación o zoom no se verificó con capturas estáticas; requiere revisión interactiva.

### Paisajismo mediterráneo (V2)
- En V2 se eliminan los árboles repetidos del perímetro, el cerco vivo de arbustos esféricos y los arbustos genéricos junto al acceso peatonal. V1 conserva la vegetación original como referencia histórica.
- Media hectárea: 7 árboles (2 olivos junto al acceso peatonal, un algarrobo protagonista en el jardín delantero, un granado en el jardín lateral y 3 árboles agrupados hacia el fondo) y 3 jardineras (acceso peatonal, fachada y sector de descanso).
- Una hectárea: 10 árboles en grupos pequeños (2 olivos junto al acceso, un algarrobo protagonista, 2 granados laterales, 3 olivos en el fondo y 2 laureles) y 3 jardineras. Propuesta independiente; no replica la de A.
- Modelos: copas irregulares deformadas de forma determinística, troncos ahusados con ramas, y colores por especie. Luz ornamental de baja intensidad solo en los dos árboles protagonistas.
- Punto informativo «Paisajismo»: cantidad de árboles, especies, zonas, alturas estimadas y validación de distancias (sin precios).
- Validación de distancias en `src/logic/landscape.ts`: copa a una distancia mínima de construcciones, caminos y reservas; 2 m del cierre; sin árboles sobre balizas. Resultado: sin observaciones en A y en B.
- Pendiente: las copas son modelos procedurales simplificados; no reflejan follaje ni especies reales.

### Estacionamientos de cuatro cajones, cierre de piscina e iluminación exterior y del quincho
- Capacidad de estacionamientos de 6 a 4, todos techados. Cubierta de 12,6 × 5,5 m (cajones de 2,8 × 5,5 m, pasillo de 6 m en V2), altura libre de 2,60 m.
- A: centro del conjunto a 14 m del frente, junto al cierre occidental y a 2 m de él; el portón entra directo al pasillo. B: centro a 18 m del frente, junto al cierre oriental.
- Maniobras: los cuatro cajones con automóvil, SUV y camioneta validados en A y en B (12/12 cada terreno).
- Cierre de seguridad independiente de la piscina: 1,50 m, 77 m², perímetro de 36 m, puerta de 1,00 m con autocierre y pestillo, sin aberturas. Aro salvavidas, pértiga y rejillas antientrapamiento. Propuesta conceptual.
- Ruta peatonal al quincho calculada para rodear el recinto de la piscina (18,6 m en A y 11,1 m en B). Antes cruzaba la terraza.
- Sendero peatonal con balizas de 0,60 m alternadas (15 en A, 13 en B). Antes había una luz puntual por tramo.
- Quincho: seis focos generales, tres colgantes, tres focos de cocina y parrilla, tiras indirectas y dos balizas exteriores. Modos reunión, preparación y ambiente en la ficha del quincho. Solo de noche.
- Puerta de la piscina y modos del quincho: estado de la sesión, no se guarda en el proyecto. Capturas: parámetros `noche=1`, `puerta=abierta`, `quinchoModo=`.
- Selector V1/V2 retirado de la barra: se muestra solo V2.
- Persistencia a la versión 9: la distribución V2 guardada se reemplaza por la disposición nueva, y la capacidad guardada de 6 estacionamientos pasa a 4 (solo si era el valor por defecto anterior).
- Pendiente: V1 (referencia) con cuatro cajones muestra maniobras no validadas, porque su acceso no encaja con el conjunto más corto; no se corrigió en esta iteración.
- Pendiente: el buzón. La especificación de esta iteración pide mantenerlo, pero la solicitud anterior lo retiró (ver nota en la respuesta).

### Optimización de estacionamientos y circulación (V2)
- Estacionamiento de A reorganizado: seis cajones en fila longitudinal paralela al cierre occidental, a unos 2 m de él, a continuación del portón. Cubierta de 18,2 × 11,5 m; cajones de 2,8 × 5,5 m; pasillo de maniobra de 6 m; altura libre de 2,60 m en el borde trasero.
- Estacionamiento de B en fila longitudinal paralela al cierre oriental, con el pasillo hacia el interior. La cubierta no tapa la fachada principal. El acceso vehicular sale del portón (88,5 m) y llega directo al pasillo.
- Ambos terrenos: las seis maniobras (automóvil, SUV y camioneta) entran, giran, estacionan y salen en los seis cajones (18/18).
- Superficie pavimentada frente a la versión anterior de V2 (cálculo aproximado): A pasa de unos 401 m² a unos 334 m² (−67 m², −17 %), con el camino de acceso de 110 m² a 80 m². B pasa de unos 381 m² a unos 344 m² (−37 m², −10 %), con el camino de 90 m² sin cambio de longitud.
- Se agrega una plazoleta de maniobra frontal de 4,5 × 10 m delante de la cubierta.
- Selector V1/V2 retirado de la barra. Solo se muestra V2; V1 queda como referencia y se abre con `?distribucion=V1`.
- Buzón retirado del proyecto: se eliminan el modelo, la ficha, el punto «i», la cámara y los nichos del cierre.
- Migración a la versión 8: la distribución V2 guardada se reemplaza por la nueva disposición de estacionamientos (antes el navegador conservaba la posición anterior). La distribución V1 guardada conserva su pasillo de referencia de 10,5 m.

### Refinamiento de la distribución V2
- V2 es la distribución inicial. V1 se conserva sin cambios.
- A: quincho al norte de la piscina, con terraza de 1,75 m de conexión (terraza total de 55,5 m²); estacionamiento a 3,0 m de la casa; área reservada posterior de 880 m².
- B: piscina con 1,5 m de circulación hacia la casa, quincho a 2,0 m de la piscina (terraza de 55 m²); estacionamiento a 4,6 m de la casa; franja oeste reservada de 3 354 m².
- Áreas reservadas por distribución y terreno: plano 2D, ficha del terreno y validación de solapes.
- Validación de maniobras: los seis cajones con automóvil, SUV y camioneta; los pilares traseros entran como obstáculos; la ficha muestra el resultado por cajón.
- Validación de separaciones con advertencias orientativas (estacionamiento–vivienda, piscina–vivienda, piscina–quincho).
- Encuadre inicial 3D calculado según el conjunto de cada terreno.
- Estado en versión 7, con migración desde la versión 6.
- Propuesta pendiente de aprobación; ver DESIGN_DECISIONS.md.

### Rediseño del quincho
- Mismo volumen: 6 × 5 m (30 m²), junto a la piscina, con frente abierto hacia la terraza y laterales abiertos.
- Estructura metálica antracita con pilares revestidos en madera, cubierta metálica oscura con pendiente y cielo interior de madera.
- Muro posterior parcial de 4 m sobre la zona de cocina y parrilla. Mesón con muebles inferiores, parrilla empotrada con rejilla y refractario, campana con chimenea hasta la cubierta, lavaplatos con grifería, refrigerador y despensa.
- Comedor con mesa de madera de 1,0 × 2,6 m y 8 sillas con patas, asiento y respaldo; circulación de al menos 1,17 m. Televisión montada sobre el mesón, bajo la cubierta.
- Piso de porcelanato exterior antideslizante con apariencia de madera, con juntas y tablones, y conexión peatonal de 1,5 m con la terraza de la piscina (sin modificar la piscina).
- Iluminación: luminarias colgantes sobre el comedor, franjas cálidas en el cielo, luz de preparación y luz indirecta sobre el muro posterior. Integrada con los modos día y noche.
- Distribución en `src/logic/quincho.ts` (fuente única para la escena y la validación). Ficha con dimensiones, materiales, cubierta, piso, capacidad y equipamiento, marcados como propuesta provisional. Sin costos.
- Validación: la distribución no tiene superposiciones dentro de la planta. Se avisa si algún elemento sale de la planta o si la circulación baja de 0,9 m.
- Vistas: «Quincho (desde la piscina)» e «Interior del quincho».

### Acceso vehicular y estacionamientos (V5)
- Validación de maniobrabilidad (`src/logic/maneuver.ts`): entrada de frente, giro con radio mínimo, estacionamiento y salida en reversa, con los demás cajones ocupados. Resultado: automóvil, SUV y camioneta entran, giran, estacionan y salen en los seis cajones.
- Pasillo de maniobra de 10,5 m (antes 6 m). La camioneta de referencia exige 10,25 m mínimo; el automóvil, 6,0 m; el SUV, 6,55 m. El acceso debe quedar centrado respecto del conjunto.
- Cajones de 2,8 × 5,5 m (antes 2,6 m). Conjunto de 18,2 × 16,0 m con márgenes laterales de 0,7 m.
- Cubierta continua sobre los seis cajones (antes dos). Estructura negra mate, cubierta antracita con pendiente de 0,17 m hacia el fondo, canaleta trasera con bajadas en las columnas, columnas detrás de los cajones y banda de luz cálida. Altura libre de 2,70 m en el borde trasero. Superficie techada de 110,7 m².
- Materiales: hormigón gris claro en cajones y hormigón gris medio en el pasillo. La gravilla queda solo en el acceso vehicular, que pasa a 5 m de ancho.
- Trayectorias de referencia en el plano 2D (automóvil, SUV y camioneta).
- Cuatro puntos «i»: acceso vehicular, estacionamientos, área de maniobras y cubierta. Sus datos salen del modelo.
- Migración de persistencia a la versión 5: el estacionamiento pasa de 2 a 6 cajones techados si seguía con el valor por defecto.
- Medidas provisionales, pendientes de validación estructural por un profesional competente.

### Mejoras visuales del acceso principal
- Portón vehicular y puerta peatonal en antracita gris con reflejos moderados, sin negro absoluto. Perfiles horizontales y marco perimetral más legibles.
- Clic en el portón vehicular: abre y cierra la hoja, que se desplaza por el riel hacia el lado de la calle (representación conceptual). Mismo riel y motor.
- Clic en la puerta peatonal: abre hacia el interior sobre bisagras visibles. Incorpora manilla, cerradura y videoportero junto al acceso.
- Pilares de acceso en hormigón más cálido y remate metálico antracita, diferenciados de los postes del cierre.
- Buzón: metal más claro, manilla vertical y bisagras de la puerta inferior. Misma ubicación y funciones.
- Entorno de calle (conceptual): calzada frente al terreno, zona de aproximación vehicular entre la calle y el portón, y superficie peatonal frente a la puerta y al buzón. No se asume una vereda real.
- Dimensiones del terreno, vivienda, piscina, quincho, estacionamientos y cierre sin cambios.

### Buzón de paquetes
- Buzón independiente de metal con acabado antracita (o negro mate) junto a la puerta peatonal, en un hueco de 0,50 m del cierre. No bloquea circulación ni abre huecos adicionales.
- Medidas provisionales: 1,10 m de alto, 0,50 m de ancho y 0,45 m de profundidad. Se definen en `DIMENSIONS` (`src/config/defaults.ts`) y en la ficha de `src/logic/info.ts`.
- Recepción por tapa superior abatible con bandeja basculante interior. Compartimiento inferior con puerta de retiro hacia el interior, con cerradura. Base de anclaje, etiqueta «Paquetes» y luz LED discreta de noche.
- Demostración 3D conceptual al seleccionar el buzón o desde «Ver demostración» en su ficha: abre la tapa, deja caer un paquete en la bandeja, la inclina, lo lleva al compartimiento inferior y abre la puerta de retiro. No valida mecánica ni resistencia.
- Punto informativo reutilizable con altura, ancho, profundidad, material, tipo de recepción, tipo de retiro y funcionamiento. Sin precios.
- El hueco de 0,50 m reduce la longitud neta del cierre: 293,3 m (A) y 393,3 m (B).
- Vista de cámara «Buzón (calle)». Misma pieza en ambos terrenos.

### Exterior V4: acceso principal e información del cierre
- Portón vehicular rediseñado: perfiles horizontales continuos, marco estructural, riel inferior, motor eléctrico discreto y luz cálida bajo el marco. Ancho libre de 5 m y altura de 2 m sin cambios.
- Pilares de acceso de hormigón gris claro, con remate saliente y ranura de luz cálida. Se distinguen de los postes modulares del cierre.
- Acceso peatonal de 1,20 m con el mismo lenguaje horizontal, manilla, videoportero y pilares propios.
- Caminos de acceso: bordes de hormigón en el acceso vehicular y macetas bajas junto al acceso peatonal.
- Placas de las panderetas de 0,50 m (4 por módulo de 2 m).
- Iluminación: portón, pilares y acceso peatonal se encienden de noche; de día las luminarias quedan apagadas.
- Botón «Puntos de información» y punto «i» junto al cierre, con ficha compacta de solo lectura (tipo, material, color, terminación, altura, módulos, perímetro, longitud neta y dimensiones de accesos). Sin precios.
- Vistas de portones desde la calle y desde el interior.

### Cierre de hormigón prefabricado
- Reemplazo de rejas y mallas por panderetas prefabricadas de hormigón gris claro en los cuatro lados, de 2 m de altura.
- Pilares cada 2 m con capitel y panderetas horizontales apiladas entre ellos, sin huecos y con juntas marcadas.
- Portón vehicular corredizo de 5 m libres en negro mate, con pilares de hormigón iluminados en cálido. Acceso peatonal opaco de 1,2 m con pilares propios.
- Componente modular único (`src/components/three/PrecastFence.tsx`) para ambos terrenos; los tramos se generan según el perímetro.
- Panel de información: tipo de cierre, altura, perímetro y longitud neta.
- Migración de persistencia a la versión 4: la altura de 1,8 m y los tipos de cierre se actualizan solo si siguen con los valores por defecto.

### Mejoras de exterior V2
- Control **Día** (sol) y **Noche** (luna) en la barra superior, visible en 3D e Interior. Reemplaza la pestaña "Nocturna" y reutiliza su modo: no duplica la escena ni mueve la cámara. `?vista=night` sigue funcionando.
- Transición día/noche animada: luz solar, luz de luna, cielo, pasto y emisión de luminarias y ventanas cambian de forma continua.
- Noche: cielo estrellado, ventanas con luz cálida, luminarias de acceso principal, aplique sobre la puerta, uplights de fachada, sendero peatonal, portón vehicular, portón peatonal, estacionamiento, quincho, piscina y luminarias perimetrales.
- Estacionamiento: 6 espacios de 2,60 × 5,50 m (provisional), pasillo de 6 m, líneas de separación, jardineras con arbustos, cubierta antracita con altura libre de 2,60 m y banda de luz cálida. Camionetas con cabina, llantas y luces.
- Cierre de 1,80 m en todo el perímetro: frente metálico negro y malla galvanizada en laterales y fondo.
- Portón vehicular corredizo de 5 m libres, con riel de guía, riel de piso y pilares iluminados. Acceso peatonal de 1,20 m con pilares y luz propios.
- Panel de información con largo por vehículo, altura libre y de cubierta, superficie de espacios y total, y ancho de portones.
- Vistas de primer plano "Estacionamiento" y "Acceso principal".
- Ambos terrenos usan los mismos modelos y valores.

### Fase exterior V1
- Vivienda en L con cubiertas inclinadas de metal oscuro, fachada de estuco, marcos de ventanas oscuros y jardineras junto a la entrada.
- Piscina con terraza de pavimento claro.
- Quincho con campana y chimenea.
- Estacionamientos acercados a la vivienda, con gravilla y cubierta convencional sin paneles.
- Cierre con reja negra, portón vehicular corredizo con lamas y pilares.
- Caminos rectos: vehicular desde el portón y peatonal hasta la entrada.
- Árboles con follaje irregular y cerco vivo menos repetitivo.
- Energía solar postergada temporalmente: oculta en la escena, el plano y el panel; configuración conservada.
- Migración de persistencia a la versión 3.

### Cambiado
- Interfaz simplificada: la escena ocupa casi toda la pantalla. Se ocultan los formularios de configuración, el presupuesto, el comparador y las validaciones; su lógica se conserva en el código.
- Nuevo panel "Información de la propiedad": plegable, de solo lectura, con terreno, vivienda, piscina, quincho, estacionamientos, cierre y energía solar.
- Control "Mostrar medidas" para cotas en el plano 2D y en la escena 3D.
- Ficha contextual al seleccionar un elemento (vivienda, piscina, quincho, estacionamientos, sala técnica, paneles, caminos y ampliación futura).
- Vista inicial "Conjunto" que encuadra vivienda, piscina y quincho.
- Parámetros de URL `medidas=0` y `ficha=<elemento>`.
- Documentación: CLAUDE.md, AGENTS.md, DESIGN_DECISIONS.md y PROJECT_CONTEXT actualizado.

## [0.2.0] · 2026-12-20

### Cambiado
- Vivienda en L de 150 m² configurable; ala social y privada con etiquetas separadas y recintos visibles en el plano.
- Piscina 8×4 m de agua con terraza perimetral de 1,5 m, escalones y reposeras, ubicada en el hueco de la L.
- Quincho de 30 m² junto a la piscina, conectado por caminos.
- Seis estacionamientos (2 techados, 4 abiertos) con acceso vehicular continuo.
- Cierre perimetral completo con portones, acceso peatonal, cámaras, luminarias y vegetación; coherente entre plano 2D y 3D.
- Paneles solares: 14 × 570 W = 7,98 kWp, sobre la vivienda, en el techo del estacionamiento o en el suelo.
- Escenarios A y B comparten la misma configuración arquitectónica; la vivienda no escala con el terreno.
- Presupuesto en CLP por grupos (terreno, construcción, obras exteriores, servicios, honorarios, reserva) con supuestos documentados; caminos sin contar zonas superpuestas.
- Vistas de cámara predefinidas (aérea, fachada, acceso, piscina, quincho, posterior, cenital, vista libre) y "Centrar en vivienda".
- Plano 2D: silueta de la vivienda, norte, cotas, zoom "zona de la vivienda" / "terreno completo" y leyenda fuera del plano.
- Vista 3D: materiales, vanos con marcos, puertas corredizas, agua y escalones de la piscina, vehículos, árboles, arbustos y sombras.
- Persistencia: STATE_VERSION 2; la migración desde v1 reemplaza solo los valores que siguen siendo los originales.

### Corregido
- Espejo izquierda/derecha en la vista 3D.
- Orientación de la vista cenital.
- Agua de la piscina oculta por el césped.
- Solapamiento de rutas de piscina y quincho (se contaba doble).
- Etiquetas de calle y portones fuera de posición.
- Cifras del comparador que se partían en dos líneas.

## [0.1.0] · 2026-12-20

### Agregado
- Base del proyecto con React, TypeScript, Vite, Three.js, React Three Fiber, Drei y Tailwind CSS.
- Configuración central compartida y dos escenarios de terreno (A: 50 × 100 m; B: 100 × 100 m).
- Vivienda en L de 150 m² con recintos, muros y vanos.
- Plano 2D con cotas, medición y arrastre de elementos.
- Vista 3D con cámara aérea, de suelo y cenital.
- Vista interior sin techos y vista nocturna con luminarias.
- Piscina, quincho, estacionamientos, sala técnica y paneles solares en tres ubicaciones.
- Cierre perimetral con portón vehicular, acceso peatonal y cierre adaptado al terreno.
- Presupuesto en CLP con precios editables, honorarios y reserva para imprevistos.
- Comparador de escenarios y etapas de construcción activables.
- Validaciones básicas de terreno, superposiciones, acceso, cierre y solar.
- Persistencia en LocalStorage, importación y exportación JSON, captura de imágenes y restauración.
- Documentación: README, PROJECT_CONTEXT, ROADMAP y CHANGELOG.
