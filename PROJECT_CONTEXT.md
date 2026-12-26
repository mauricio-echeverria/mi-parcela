# Contexto del proyecto

Estado actual de Mi Parcela. Las reglas de trabajo están en [AGENTS.md](AGENTS.md) y las decisiones de diseño en [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md). Revisar los tres antes de cambiar la lógica o agregar funcionalidades.

## Objetivo

Proyecto personal para diseñar, visualizar y conocer las dimensiones reales de una vivienda en una parcela. Es una herramienta conceptual y evolutiva, no un plano aprobado para construcción.

## Estado de la interfaz

- Barra superior: nombre del proyecto, selector de terreno (Media hectárea / Una hectárea), vistas Plano 2D, 3D e Interior, control **Día** (sol) / **Noche** (luna) visible en 3D e Interior, control **Puntos de información** (3D), control **Mostrar medidas**, exportar imagen y pantalla completa. El modo noche es independiente de la vista: no mueve la cámara ni reinicia la escena, y se conserva al cambiar de terreno. `?vista=night` abre la vista 3D en modo noche.
- Escena a pantalla casi completa. Controles de cámara en la parte inferior: Conjunto (vista inicial), Aérea general, Fachada principal, Piscina, Quincho, Acceso vehicular, Estacionamiento, Acceso principal, Portones (calle), Portones (interior), Vista posterior, Vista libre, Centrar en vivienda, Nivel humano (1,65 m) y Cenital. Sobre la escena, barra superior con **Enfocar elemento** y **Restaurar cámara**, y un botón **?** con los controles.
- Navegación: clic izquierdo para girar, clic derecho para desplazar, rueda o pellizco del trackpad para acercar y alejar. Teclas W/A/S/D (avanzar, lateral), Q/E (bajar, elevar; la cámara no baja de 0,25 m), F (enfocar la selección), R (restaurar cámara) y Escape (cerrar la selección). Doble clic sobre cualquier geometría para enfocarla con vuelo suave; la distancia depende del tamaño del objeto. Cada terreno recuerda su propia posición de cámara; el cambio día/noche no la mueve.
- Selector de distribución: retirado de la barra. Solo se muestra V2; V1 se abre con `?distribucion=V1`.
- Panel derecho **Información de la propiedad**: plegable y de solo lectura. Muestra terreno, vivienda (alas, recintos, pisos, altura, dormitorios y baños), piscina, quincho, estacionamientos, cierre perimetral y energía solar.
- **Ficha contextual:** al seleccionar un elemento en el plano o en 3D aparece su ficha. Un clic en el vacío la cierra.
- **Puntos de información:** botón «i» junto a un tramo representativo del cierre. Abren una ficha compacta de solo lectura con tipo, material, medidas de referencia y dimensiones de los accesos. Componente reutilizable en `src/components/three/InfoPoint.tsx`; los datos salen de `computeFenceInfo` en `src/logic/info.ts`.
- **Quincho:** punto «i» con sus dimensiones, materiales, cubierta, piso, capacidad y equipamiento. Las características nuevas se marcan como propuesta. Vistas «Quincho (desde la piscina)» e «Interior del quincho».
- **Estacionamiento (acceso V5):** cuatro puntos «i» (acceso vehicular, estacionamientos, área de maniobras y cubierta). Las fichas leen las medidas del modelo y el resultado de la simulación de maniobras. En el plano 2D se dibujan las trayectorias de referencia de automóvil, SUV y camioneta hacia el primer y el último cajón.
- **Acceso principal:** clic en el portón vehicular o en la puerta peatonal para abrirlos o cerrarlos. La calle, la zona de aproximación y la superficie peatonal son representaciones conceptuales.
- **Ocultos, conservados en el código:** formularios de configuración (`ConfigPanel`), presupuesto (`BudgetPanel`), validaciones visibles y comparador de escenarios. No se muestran en la interfaz principal.

## Arquitectura

1. **Configuración compartida.** `ProjectState.shared` contiene casa, piscina, quincho, estacionamientos, cierre, solar, materiales, vegetación y ampliación futura. Ambos terrenos la usan.
2. **Ubicación independiente por terreno.** Cada escenario tiene `layout` (posición y rotación de cada elemento), dimensiones y portones.
3. **Lógica separada de la presentación.** `src/logic/` no importa React ni Three.js: geometría, información dimensional, presupuesto y validaciones.
4. **Fuente única de medidas.** `src/logic/info.ts` (`computePropertyInfo`) calcula todas las superficies, dimensiones, cantidades y cotas. El panel, las fichas, el plano 2D y la escena 3D leen de ahí.
5. **Unidades.** Metros para el mundo 3D y el plano. Superficies en m². Montos en CLP sin decimales.
6. **Coordenadas.** `x` es este-oeste (ancho del terreno). `z` es norte-sur. La calle está en `z = 0`, abajo en el plano 2D, y el norte queda hacia arriba. La escena 3D se espeja con un grupo `scale={[1, 1, -1]}`.
7. **Vivienda en L.** Ala social `[0, La] × [0, dA]` y ala privada `[0, dB] × [dA, dA + Lb]`. Con `socialShare` se reparte la superficie total (`house.area`), que se mantiene igual a la suma de las alas.
8. **Persistencia.** LocalStorage con clave `mi-parcela:v1`. `STATE_VERSION = 5`. `src/state/migrations.ts` migra desde las versiones 1, 2, 3 y 4 (la versión 5 pasa el estacionamiento de 2 a 6 cajones techados si seguía con el valor por defecto). Solo reemplaza los valores que siguen igual a los originales (la versión 3 actualiza la ubicación del estacionamiento y el portón peatonal; la versión 4 actualiza la altura y el tipo de cierre si siguen con sus valores por defecto). Si el esquema cambia, subir la versión y escribir la migración.
9. **Funcionalidades desactivadas.** `src/config/features.ts` controla la energía solar. Con `solar: false` no se muestran paneles, sala técnica ni indicadores solares. La lógica se conserva para retomarla.
10. **Parámetros de URL** para abrir vistas concretas: `escenario`, `vista`, `camara`, `medidas=0`, `info=0` y `ficha`. Tienen prioridad sobre las preferencias guardadas.
11. **Controles visuales independientes.** En la barra superior, dos botones de icono: **Medidas** (regla) oculta todas las mediciones de la escena (etiquetas, líneas, cotas del terreno, vivienda, piscina, quincho, estacionamiento, rejas y portones) y las cotas del plano 2D; **Puntos de información** («i») oculta todos los puntos informativos del 3D. Ambas preferencias se guardan en `localStorage` (`miParcela.medidas`, `miParcela.puntosInfo`), por defecto activadas. No mueven la cámara ni cambian el panel de información, los cálculos ni las validaciones. En el PDF, la opción «Cotas en las imágenes» del diálogo parte de la preferencia de Medidas y se puede cambiar para cada exportación. Los puntos «i» nunca van en el PDF.
11. **Exportación.** `src/export/` genera un dossier PDF A4 horizontal con jsPDF: portada con vista aérea, índice con números de página, información general, plano 2D, vistas 3D, una sección por elemento (con capturas día y noche cuando corresponde, ficha de datos y estado de decisión) y resumen técnico. Opciones: Media hectárea, Una hectárea o ambos terrenos en un documento. Las secciones se toman de `EXPORT_SECTIONS` (registro dinámico).

## Parámetros actuales (valores por defecto)

| Parámetro | Valor |
|---|---|
| Vivienda | 150 m² en L en planta baja, más segundo piso parcial de 50 m² (propuesta) con el dormitorio principal, 4 dormitorios, 2 baños, muros de 2,6 m |
| Ala social | 5,6 m de fondo, con superficie de 62 % |
| Ala privada | 8 m de fondo |
| Piscina | Espejo de agua 8 × 4 m, terraza perimetral de 1,5 m (huella 11 × 7 m), iluminación nocturna de color elegido (propuesta) |
| Agua de la piscina (propuesta provisional) | Superficie transparente con reflejos del entorno, ondulación animada, absorción por profundidad (fondo modelado de 1,65 m), cáusticas sobre fondo y paredes, escalones sumergidos y boquillas conceptuales. Impactos de lluvia según el nivel elegido; el nivel del agua no cambia. Calidad bajo, medio y alto. Cámara «Agua de la piscina» |
| Terraza de descanso (propuesta provisional, solo V2) | Ampliación de la plataforma hacia el lado libre (A: este, 4,3 m; B: norte, 4,5 m; largo de 13 m). Mobiliario de descanso con 4 reposeras reclinables, 2 quitasoles, sofá, 2 sillones, mesas, baúl y ducha exterior. Reja nueva de 20,6 m en A y 13,0 m en B. Iluminación cálida indirecta y luces de acceso. Cámara «Terraza de descanso». Sin presupuesto |
| Almacenamiento de agua | Reserva potable 5.000 L y estanque de lluvia de 10.000 L (A) o 20.000 L (B), recinto de 7 × 4 m (propuesta) |
| Rincón botánico | Jardinera de 3 × 2 m con 4 plantas, solo V2 (propuesta) |
| Quincho | 6 × 5 m (30 m²), frente abierto hacia la piscina, muro posterior parcial de 4 m con cocina y parrilla. Altura libre 2,75 m y cumbrera 3,05 m. Mesa de 8 sillas. Distribución en `src/logic/quincho.ts` (provisional) |
| Estacionamientos | 4 vehículos, todos techados bajo una cubierta convencional de 12,6 × 5,5 m (V2, provisional). En V2, fila longitudinal paralela al cierre lateral, pasillo de 6 m, altura libre de 2,6 m. V1: acercados a la vivienda (centro a 27 m del frente), pasillo de 10,5 m. V2: cuatro cajones en fila longitudinal paralela al cierre lateral, pasillo de 6 m y cubierta de 18,2 × 11,5 m que no tapa la fachada. Cajón de 2,8 × 5,5 m, hormigón. Cubierta con altura libre de 2,6 m (borde trasero), pendiente hacia el fondo, estructura negra mate, sin paneles. Validación de maniobra en `src/logic/maneuver.ts` (provisional) |
| Cierre de la zona vehicular (propuesta, V2) | Reja de 1,50 m en el lado del acceso que da al jardín, más reja transversal en el fondo del estacionamiento. Se conecta con la fachada a la calle y con las panderetas perimetrales. Puerta peatonal de 1,20 m en el sendero del estacionamiento, cerrada por defecto. Longitud calculada por terreno y tramo en la ficha. Dimensiones provisionales |
| Cierre | Panderetas prefabricadas de hormigón gris claro de 2 m de altura en los cuatro lados (alternativa seleccionada por el propietario). Pilares cada 2 m, placas horizontales de 0,50 m (4 por módulo). 4 cámaras. Portón vehicular corredizo de 5 m libres en diseño horizontal negro antracita, con pilares de hormigón iluminados; acceso peatonal opaco de 1,2 m con timbre y manilla. Longitud neta: 293,8 m (A) y 393,8 m (B). Dimensiones provisionales |
| Cierre de seguridad de la piscina (propuesta) | Cierre de 1,50 m alrededor de la terraza (77 m², perímetro de 36 m), sin aberturas salvo una puerta de 1,00 m con autocierre, cerrada por defecto. Se abre y cierra desde la ficha de piscina o haciendo clic en la puerta (en 3D). Ruta al quincho fuera del recinto. Conceptual; validación profesional pendiente |
| Sendero peatonal (propuesta) | Balizas de 0,60 m a 2.700 K, alternadas, separación de unos 2,7 m. Encendidas solo de noche. Largo de 40 m (A) y 37 m (B) |
| Iluminación del quincho (propuesta) | 6 focos generales, 3 colgantes, 3 focos de cocina y parrilla, tiras indirectas y 2 balizas. Modos reunión, preparación y ambiente en la ficha del quincho. Solo de noche |
| Paisajismo (propuesta, V2) | A: 7 árboles y 3 jardineras. B: 10 árboles y 3 jardineras. Olivo, algarrobo, granado y laurel, con copas irregulares. Punto «i» con la propuesta. Solo en V2; V1 conserva la vegetación original como referencia. Provisional |
| Solar | Postergada temporalmente (oculta). Configuración conservada: 14 paneles de 570 W (7,98 kWp), inclinación de 25°, inversor de 8 kW, batería de 10 kWh |
| Vegetación | Cerco vivo, 24 árboles, 600 m² de césped |
| Ampliación futura | Zona de 20 m² de referencia, no construida. 4 estacionamientos techados adicionales |
| Terreno A | 50 × 100 m. Perímetro 300 m |
| Terreno B | 100 × 100 m. Perímetro 400 m |
| Etapas de presupuesto | 1 a 7 activas. La 8 (ampliaciones) desactivada |

## Distribuciones del predio

- Dos distribuciones: **V1 — Original** (conserva las posiciones anteriores, sin cambios) y **V2 — Vivienda central y patio privado** (propuesta pendiente de aprobación, distribución inicial; ver DESIGN_DECISIONS.md).
- Selector V1/V2 discreto en la barra superior; también se abre con `?distribucion=V1|V2`.
- V2 es una distribución propia para cada terreno (AGENTS.md, sección 4.1). A: estacionamiento longitudinal junto al cierre occidental, casa corrida hacia la calle y quincho al norte de la piscina. B: casa centrada en el frente, piscina y quincho al este, estacionamiento longitudinal junto al cierre oriental y franja oeste reservada.
- Áreas reservadas por distribución y terreno (`reserved`): se dibujan en el plano 2D, suman en la ficha del terreno y se validan (no pueden solaparse con construcciones ni salir del terreno).
- Validación de separaciones (advertencias orientativas): estacionamiento–vivienda 3 m, circulación piscina–vivienda 1,5 m, terraza piscina–quincho 1,5 m. Maniobra: los cuatro cajones con cada tipo de vehículo, con los pilares traseros como obstáculos; la ficha indica el resultado por cajón.
- Las posiciones viven en `state.distributions[V][A|B]` (posiciones, puertas de vehículo y peatón, áreas reservadas). `state.scenarios[id]` es solo la vista de la distribución activa; `applyDistribution` (`src/state/store.ts`) la copia y `setPlacement` escribe en ambos lugares.
- Las dimensiones siguen en `SHARED` y `DIMENSIONS`: una distribución no cambia tamaños.
- Terraza de conexión: `terraceConnector` (`src/logic/geometry.ts`) se dibuja solo en V2 entre la plataforma de la piscina y el quincho, en cualquier lado.
- Encuadre inicial 3D: el preset «Conjunto» se calcula con el conjunto construido de cada distribución y terreno.
- Versión de estado 7: migración `migrateV6` (V2 pasa a ser la distribución inicial y se reemplazan sus posiciones; V1 se conserva).
- Limitación: caminos, jardines y vegetación se derivan de la distribución; no tienen configuración propia por terreno todavía.

## Convenciones

- Código y comentarios técnicos en el idioma del archivo. Textos para el usuario en español.
- Dimensiones reales en metros. No escribir valores de medidas a mano en textos: calcularlos desde `info.ts`.
- No agregar dependencias sin necesidad. Las declaradas están en `package.json`.
- Los precios son estimaciones, no cotizaciones.

## Verificación

- `npm run typecheck` y `npm run build`. No hay suite de pruebas automatizadas.
- Revisión visual de ambos escenarios con capturas en las vistas afectadas.

## Lluvia y drenaje (conceptual)
- Panel **Lluvia y drenaje** (plegado por defecto, esquina superior izquierda de la vista 3D). Intensidad: sin lluvia, leve (5 mm/h), moderada (15 mm/h) o intensa (40 mm/h); precipitación acumulada de 10 a 120 mm (60 mm por defecto); progreso del evento en seis etapas; interruptores para terreno con mejoras, dirección del flujo y capa de acumulación. Funciona igual de día y de noche y no mueve la cámara.
- Simulación en malla de 0,5 m sobre el predio (`src/logic/drainage.ts`), con balance de masa verificado (error 0,00 %). Resultados: profundidad máxima por zona (vivienda, quincho, piscina, estacionamiento, entradas, senderos, cierre, jardines y jardín de lluvia) y balance del evento.
- Mapa cenital (botón «Ver vista cenital con la capa»): verde < 2 cm, amarillo 2–5 cm, rojo ≥ 5 cm; flechas azules con la dirección del flujo.
- Mejoras propuestas (solo con «Terreno con mejoras de drenaje»): pendiente de acondicionamiento de 2 % en 2 m alrededor de vivienda y quincho; jardín de lluvia de 0,20 m de profundidad con vertedero y ruta controlada hasta la calle; rejilla en el borde de la calzada de maniobra; rejilla de intercepción en la cara posterior de vivienda, quincho y piscina; bajadas y canaletas hacia el jardín; pavimento permeable en estacionamiento y maniobra frontal. Cada terreno tiene su propio plan (`DRAINAGE_PLAN`).
- Bodega de herramientas (propuesta): puertas que se abren y cierran con un clic; cámaras exterior e interior (la interior abre la puerta). Su huella y su losa elevada entran en la simulación de lluvia como superficie construida.
- Puntos «i» de los elementos propuestos: jardín de lluvia, ruta de excedentes, rejillas, pendiente, cubiertas y pavimento permeable.

## Integración arquitectónica y paisajismo (propuesta, V2)
- Recinto técnico que oculta el almacenamiento de agua (8,6 × 5,6 m, 2,2 m de altura) con listones de madera, estructura antracita, puerta norte, jardinera sur y luz de servicio. Ficha y cámara propias (`camara=techScreen`).
- Sendero principal de hormigón de 1,5 m con juntas decorativas. Senderos secundarios de gravilla de 1,2 m hacia la bodega, el recinto técnico y la piscina (`camara=circulation`). Los trazados se calculan en `src/logic/circulation.ts`.
- Fachada de acceso con marquesina, marco de madera de la puerta, canaleta y bajadas (`camara=entrance` y `facade`, con `noche=1` para la noche).
- Jardín delantero con jardineras de romero y gramíneas, sin lavanda (tóxica para perros). Cámara `camara=frontGarden`.
- Pendiente: el rincón botánico (monsteras, alocasia y árbol de jade) está junto al sendero de entrada en A, al alcance de los perros. Decidir su ubicación.
- No se construyó el circuito recreativo; no se incorporó generador. Ver DESIGN_DECISIONS.md.

## Huerto de árboles frutales (propuesta, V2)
- Huerto en el fondo de cada terreno: A 20 × 15 m con 12 árboles; B 30 × 20 m con 24 árboles. Filas separadas 5 m. Especies y reglas en `src/logic/orchard.ts`; modelos 3D en `src/components/three/Orchard.tsx`.
- Estaciones del año en el 3D (hemisferio sur). Los caducifolios pierden hojas en invierno; los cítricos mantienen follaje.
- Selector «Huerto»: Recién plantados, En crecimiento, Adultos (`crecimiento=` en la URL). Riego por goteo conceptual con interruptor en la barra superior (`riego=1`, no persistido).
- Árboles existentes del fondo reubicados en ambos terrenos (ver CHANGELOG).
- Limitaciones: sin cálculo hidráulico, sin simulación agronómica, el suelo del huerto se trata como césped en el modelo de drenaje.

## Exportación PDF
- Dossier generado en el navegador: `mi-parcela-<terreno>-<fecha>.pdf`. Cada terreno usa su distribución (V1 o V2 según el selector). La portada muestra la vista aérea del primer terreno seleccionado.
- Capturas sincronizadas: cada imagen es una solicitud con identificador que la escena confirma después de dibujar la cámara y el estado pedidos (AGENTS.md, sección 4.4). Una captura que no se puede confirmar, o que sale vacía o congelada, se reintenta una vez. Si sigue fallando, la página muestra el aviso y el diálogo lista el error, sin sustituir la imagen. El resto del documento se genera.
- Opciones del diálogo: cotas en las imágenes, y descarga del registro técnico de capturas (JSON). La exportación se puede cancelar. Al terminar, cancelar o fallar, la app vuelve al terreno, la vista, la iluminación y la cámara del usuario.
- Las miniaturas se reducen a su tamaño impreso, y una imagen repetida (por ejemplo, la vista aérea) se renderiza e incrusta una sola vez.
- Estado de cada sección: confirmada, provisional o pendiente, según `DESIGN_DECISIONS.md`. Sin presupuestos.
- La bodega de herramientas aparece como sección propia del PDF, con capturas exterior de día y de noche, e interior con la puerta abierta.
- Buzón de paquetes y generador eléctrico figuran en el PDF como «sin elemento en el proyecto actual»: no están incorporados al modelo.

## Limitaciones conocidas
- Bodega de herramientas: las dimensiones son provisionales. Las luces se listan como circuito no prioritario del sistema de respaldo, pero el sistema de respaldo aún no está definido ni modelado. El equipamiento es representativo, no una marca ni un modelo específico.
- PDF: las capturas son fotogramas de la escena en el momento de exportar; no hay vista de detalle por cada cota. La revisión visual de las páginas se hizo sobre las exportaciones de prueba de media hectárea, una hectárea y ambos terrenos.
- Drenaje: **modelo conceptual, no un estudio hidráulico validado.** No hay levantamiento topográfico: la pendiente natural (0,5 % en A, 0,4 % en B) es un supuesto que se usa solo en la hidráulica; la escena 3D dibuja el terreno plano y la diferencia de cota no se muestra. No se modela la red pública ni la saturación del suelo. La altura de agua en la calle es un supuesto por intensidad. Los valores de infiltración, capacidad de rejillas y altura de piso (20 cm) son valores de trabajo que requieren ensayos de suelo y cálculo profesional.
- Drenaje: el pavimento permeable y las bajadas se representan en la ficha y en la simulación, no como cambio geométrico en la escena 3D. El drenaje no aparece en la vista 2D.
- Drenaje: el mapa cenital puede quedar parcialmente fuera del encuadre según el terreno; el jardín de lluvia de B queda en el borde inferior de esa vista.
- Cierre de la piscina: conceptual. Altura, barrotes, puerta y pestillo no están validados por un profesional; no reemplaza una cubierta de seguridad certificada.
- Puerta de la piscina: la apertura se ve animada desde la ficha o al hacer clic en la puerta. En las capturas de cámara general la diferencia entre abierta y cerrada es pequeña; no hay una vista dedicada de la puerta.
- Ruta al quincho y sendero: cálculo en rejilla de 0,3 m, con los obstáculos inflados 0,6 m. Es una representación, no un trazado de obra.
- Iluminación: intensidades y temperaturas son representativas, sin simulación lumínica real.
- V1 (referencia): con cuatro cajones, sus maniobras no quedan validadas; no se corrigió.
- Paisajismo: copas procedurales con corteza y follaje en instancias (variación de tamaño, rotación y tono por ejemplar). No son modelos GLB ni especies reales; el catálogo (`src/logic/vegetation.ts`) define dimensiones y cuidados provisionales. Estación y calidad son controles de sesión; la distribución de árboles no cambió.
- Pozo de agua: oculto en 2D y 3D porque el sistema de agua no está definido (`FEATURES.waterWell`). La fosa séptica sigue visible como marcador de servicios.
- Navegación: no hay colisión con muros ni construcciones; la cámara puede atravesarlos si se desplaza con el teclado. El límite es solo la altura mínima sobre el suelo. El doble clic sobre elementos repetidos (panderetas, balizas) enfoca el punto tocado con el tamaño de la instancia, no del conjunto.
- Navegación: el ritmo del teclado se mide con el tiempo real del cuadro; en equipos lentos el desplazamiento se percibe más corto.
- Navegación: los controles de trackpad (rueda y pellizco) se apoyan en OrbitControls; no se comprobó en hardware real, solo con eventos de rueda simulados.

- La geometría de la vivienda es conceptual: los muros son cajas, sin vigas ni estructura.
- Los paneles solares son rectángulos. La generación no se simula.
- La vista interior muestra recintos y mobiliario de forma esquemática.
- Las cotas 3D son líneas con etiquetas flotantes; pueden saturar la vista cercana.
- Fase exterior V1: la fachada de estuco se ve grisácea en la cara sur, que queda en sombra con la iluminación actual. La iluminación global no se modificó.
- Fase exterior V1: los modelos son procedurales (cajas, cilindros y poliedros). No hay modelos 3D externos de vehículos ni de mobiliario.
- Mejoras V2: la iluminación de noche usa unas 22 luces puntuales, siempre montadas (con intensidad 0 de día) para no recompilar shaders. En equipos modestos puede bajar la tasa de cuadros.
- Mejoras V2: la luna proyecta sombras desde la misma dirección que el sol. No hay simulación astronómica.
- Mejoras V2: las camionetas son modelos procedurales (cajas, cilindros y llantas), no modelos reales.
- Cierre de hormigón: el hormigón es una textura procedural sobre cajas. La luz del lado de calle queda en sombra y el tono se ve gris cálido; no hay juntas de vaciado reales ni texturas fotográficas.
- Algunas etiquetas del plano se superponen en zonas densas (por ejemplo, "Técnico" con "Dormitorio principal" en el escenario B).
- Quincho: la distribución es una representación esquemática (mobiliario y equipamiento con formas simplificadas). El cielo y las franjas cálidas son representativos; no hay simulación lumínica real.
- Estacionamiento: la simulación de maniobras es cinemática y simplificada (radios de giro de referencia, sin dinámica, neumáticos ni normativa). Solo considera la entrada de frente y la salida en reversa por la misma trayectoria. Las columnas y jardineras no entran en la simulación: quedan detrás de la fila de cajones, fuera de todas las trayectorias calculadas.
- Estacionamiento: la cubierta es una estructura de columnas traseras con voladizo de unos 5,5 m hacia el pasillo. Requiere validación estructural profesional.
- Acceso principal: la apertura del portón es conceptual (no modela el motor ni el mecanismo). La hoja se desplaza frente al cierre, no dentro del riel real.
- Acceso principal: de noche el cierre y los pilares se ven oscuros desde la calle; las luces cálidas de los pilares se distinguen mejor de cerca.
- Las validaciones son básicas y no reemplazan la revisión normativa (OGUC, SEC, municipalidad).
