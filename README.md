# Fullstack DevTools

Sigue un clic desde el navegador hasta el código del servidor. Fullstack DevTools reúne el DOM, las peticiones HTTP, los cuerpos JSON y las consultas SQL de una aplicación local en un mapa interactivo. Abre el archivo y la línea que te interesan sin salir de la sesión.

**[Descargar para Windows x64](https://github.com/geoni15/fullstack-devtools/releases/latest)** · [Sitio web](https://geoni15.github.io/fullstack-devtools-web/) · [Primeros pasos](#depurar-una-interacción) · [MCP para Codex](#mcp-para-codex) · MIT

## De un botón a la ruta del servidor

En este ejemplo, **Actualizar stock** consulta el inventario de un almacén ficticio. Selecciona el botón para ver su HTML y sus estilos. Cambia a **Frontend**, **Backend**, **JSON** o **SQL** para examinar lo que se ha podido asociar al elemento. La vista **Código** permite recorrer el DOM, revisar los eventos y editar atributos.

![Navegador integrado con el botón Actualizar stock seleccionado, el inspector de HTML y CSS a la derecha y el registro inferior](media/inspector.png)

En **Mapa**, selecciona `GET /api/inventario` en la cronología. La fila de intercambio muestra la petición, el JSON y la ruta encontrada en el proyecto. Puedes filtrar por estado HTTP, aislar una interacción y desprender el mapa para trabajar en otra pantalla.

![Mapa de una petición de inventario con su manejador, el intercambio JSON, la ruta del backend y la cronología](media/mapa.png)

Abre `api.js` desde un enlace al código para revisar la ruta. El editor carga el archivo completo al abrirlo. Guarda con **Ctrl+S**. Si el archivo cambió en disco, puedes recargarlo o confirmar que quieres sobrescribirlo.

![Editor Monaco con la ruta de inventario y el registro de peticiones de la misma sesión](media/editor.png)

## Cómo interpretar la evidencia

- **Código y ejecución.** `STATIC` identifica lo que se encontró al analizar el proyecto. `RUNTIME` identifica lo observado durante la sesión. Una asociación heurística aparece señalada como tal.
- **Red y JSON.** Revisa el método, el estado, la duración, el iniciador y los cuerpos disponibles. Con Node Inspector también puedes observar movimientos JSON del servidor.
- **SQL.** El mapa muestra consultas, tablas y columnas. Los controladores compatibles permiten ver muestras de filas en memoria. La asociación por ruta y tiempo no demuestra que una petición concreta ejecutara una consulta.
- **Seguridad.** El análisis bajo demanda revisa el código entregado al navegador y las peticiones capturadas. Consulta las [precauciones sobre datos sensibles](#seguridad) antes de compartir una captura.

## Requisitos

- Node.js 22.22 o superior y npm.
- El proyecto a inspeccionar debe servirse en un origen local (`localhost`, `127.0.0.1` o `::1`) o en un origen añadido a la lista permitida.
- Desarrollado y probado en Windows 10/11. Electron permite macOS y Linux, pero esta versión no se ha verificado allí.

## Descarga

Versión 0.7.0 para Windows x64 en [Releases](https://github.com/geoni15/fullstack-devtools/releases/latest):

- [Instalador](https://github.com/geoni15/fullstack-devtools/releases/download/v0.7.0/Backend-DevTools-Desktop-0.7.0-setup.exe): instala por usuario y permite elegir la carpeta.
- [Versión portable](https://github.com/geoni15/fullstack-devtools/releases/download/v0.7.0/Backend-DevTools-Desktop-0.7.0-portable.exe): un solo ejecutable, sin instalación.

Los binarios no están firmados; Windows SmartScreen puede mostrar una advertencia.

## Instalación y uso

```bash
git clone https://github.com/geoni15/fullstack-devtools.git
cd fullstack-devtools
npm install
npm run dev
```

Para ejecutar la versión compilada usa `npm start`. Para empaquetar en Windows usa `npm run package:win`, que genera el instalador NSIS y el ejecutable portable en `release/`; `npm run package:dir` genera solo la carpeta sin empaquetar.

### Depurar una interacción

Las pestañas **Aplicación** y **Mapa** están en la barra principal. Los iconos de la derecha muestran u ocultan los paneles de la vista actual. Puedes moverlos desde el asa o desprenderlos en otra ventana.

1. Pulsa **Abrir proyecto** en el explorador. El acceso a archivos queda limitado a la carpeta elegida.
2. Arranca el backend desde la app (se lanza con `--inspect` cuando está configurado) o conéctate a uno en marcha.
3. En **Conexión**, escribe el protocolo de cada servicio y su puerto HTTP o HTTPS. El puerto de la base de datos se configura en el backend. Deja vacío el comando de cada servicio que ya esté en marcha. Elige una ventana separada o el navegador integrado y pulsa **Conectar**. Cada proyecto recuerda sus propios ajustes. Comprueba que la barra indique **Inspección activa**.
4. Señala un elemento y mantén Shift para ver su procedencia. Pulsa Ctrl para fijar el detalle y abrir el código desde un enlace. Haz clic en la página para inspeccionar la interacción.
5. Recorre los modos del panel: cada uno muestra solo su categoría —HTML/CSS el selector, el tamaño, los atributos y los estilos calculados; Frontend el manejador y su código; Backend la ruta, su código y la ejecución; JSON las peticiones y sus cuerpos; SQL las consultas asociadas al elemento con sus filas reales—. Selecciona una petición para ver su ruta, su estado, su SQL y su ejecución; el buscador de peticiones acepta código, frase de estado, categoría, «pendiente» o «ERR».
6. Abre la pestaña «Consola» para seguir en orden cronológico los mensajes de la página y la salida del backend; alterna «Todo», «Frontend», «Backend» o «Solo problemas».
7. Abre la pestaña «Seguridad» para revisar la exposición del backend y otros hallazgos del código entregado al navegador; filtra por gravedad o tipo, busca por host, regla o archivo y usa «Reanalizar» tras cambiar la aplicación. El análisis no se lanza automáticamente al cargar la página: solo se ejecuta cuando lo pides.
8. Abre **Mapa** en la barra principal. Verás un grafo que enlaza el HTML y su DOM, CSS/JS, manejadores, peticiones, rutas, funciones, SQL, tablas y bases de datos; las tablas se dibujan como rejillas SQL completas dentro del mismo lienzo. La página sigue visible en la otra ventana. La tira superior muestra HTML → frontend → backend → base de datos con flechas que se encienden al circular el dato. El inventario incluye todos los controles aunque no los hayas tocado; cada movimiento se agrega en el rail de interacciones y el filtro por evento solo ilumina los nodos alcanzables desde el evento elegido; la casilla «Ocultar el resto del mapa» oculta el resto y re-apila el subgrafo como «Ver interacciones» al instante, también sin haber elegido un evento: se marca y toma el primero disponible; mientras no haya eventos, el mapa lo indica y aplica el filtro en cuanto llegan. Al abrir el mapa, todos los controles inventariados y los ya interactuados se resuelven sin esperar eventos: se dibujan el manejador real, el componente que los renderiza y la cadena dato → petición → ruta con evidencia RUNTIME; los controles que aun así queden sin aristas se enlazan por contención DOM, que describe jerarquía y no flujo de datos. Escribe en el buscador y pulsa un resultado para enfocar todas las rutas alcanzables desde ese control; el buscador también encuentra por estado de la petición (código, frase, categoría, «pendiente» o «ERR») y por SQL. El clic izquierdo en un nodo ilumina toda su cadena —ancestros y descendientes—; en una tabla, columna o celda, además selecciona y muestra el detalle. El clic derecho → «Ver interacciones» aísla y recompacta esa cadena. Mantén Shift para ver el detalle o pulsa Ctrl para fijarlo: fijo, la esquina superior derecha muestra `bloquear` y la ficha conserva scroll y enlaces hasta que sueltes Ctrl.: el color indica envío, recibo, gateway o servidor, la doble flecha marca ida y vuelta observada, y el recuento indica cuántas veces se usó el nodo. Los botones «Todo» e «Interacciones» cambian el alcance; el segundo solo considera interactuados los elementos con eventos o trazas, no los resueltos en segundo plano. El botón «Estructural» conserva las columnas por categoría y ordena sus filas por archivo, línea y posición en el DOM; «Jerárquico» quita las columnas por hora y dibuja un árbol de archivos con los hijos repartidos a ambos lados, desde el HTML y su DOM hasta CSS/JS, manejadores, peticiones y la cadena de backend y SQL; «Cronológico» vuelve a las capas por tipo y hora. Arrastra el separador del nombre de una columna en la barra fija para ajustar su ancho; doble clic lo devuelve al ancho del contenido. Las listas muestran 20 elementos por bloque y cargan más al desplazarse. El dibujo solo mantiene montados los nodos y aristas del visor con un margen de 280 px, y las flechas convergentes comparten un solo tronco. Al pulsar un nodo, su elemento se centra y se resalta en la página. El rail «Movimientos JSON» lista todos los cuerpos JSON capturados en el backend —enviados, devueltos, leídos y serializados— con sus cuerpos completos en memoria; cada nodo afectado los muestra en su detalle y el clic en la cabecera de un movimiento enfoca su nodo. En el hueco entre el frontend y el backend, cada intercambio se dibuja como una fila de tres columnas: la petición del frontend a la izquierda, el JSON en el centro y la petición del backend a la derecha, las tres expandibles por secciones —cabeceras, cuerpos, pila del iniciador y, en la del backend, la ruta con su SQL— y enlazadas con sus nodos del grafo. El texto del SVG no se puede seleccionar: para copiar, usa las tarjetas desplegadas, el detalle o las listas laterales. El desplegable «Todos los estados» aísla las cadenas de las peticiones con un código, una categoría, «pendiente» o «ERR», igual que «Ver interacciones», y se combina con el alcance y el filtro por evento. Desmarca «Vista compacta» para desplegar cualquier nodo y ver todas sus filas y secciones; la sección «Código» carga el archivo completo y se guarda con Ctrl+S. «Cerrar ventana», la X o `Escape` cierran la ventana del mapa; la inspección sigue en el panel.
9. Dentro del mismo mapa, cada tabla es una rejilla SQL con sus columnas, sus usos y las filas reales de las ejecuciones. Haz clic en una celda para trazar su recorrido hasta la consulta y el backend —o desde la consulta hasta la celda si es escritura—, con la consulta en la ficha de la celda y su SQL plegable; el clic derecho abre el menú con «Ver interacciones», «Resaltar en la página» y «Quitar selección». Los filtros «Todo/Lecturas/Escrituras» ocultan y re-apilan nodos, celdas y aristas; un clic en el vacío limpia la selección y la ruta sin reencuadrar el mapa. Las flechas llegan a la fila concreta que tocó cada consulta —o a la columna escrita si no hubo filas—, y las muestras se recogen de toda ejecución del backend mientras la inspección está activa, aunque no haya un clic.

### Trabajar con poco espacio

- **Navegador.** «Sesión» cambia a «Más» en una barra estrecha. Usa las flechas para recorrer los controles y «Volver» o Escape para recuperar la dirección. Si el navegador mide menos de 400 px, el inspector acoplado se oculta temporalmente. Puedes desprenderlo desde esta barra.
- **Mapa.** «Filtros» agrupa las operaciones SQL, el evento y el estado HTTP. El número indica cuántos filtros hay activos. Al reducir el ancho, abre «···» para acceder al orden, la vista compacta, el ajuste del mapa y las demás acciones que dejen de caber.
- **Cronología.** Al abrir una petición se muestra el detalle. Si existe un nodo correspondiente, el mapa lo enfoca. La proximidad temporal por sí sola no demuestra que dos eventos estén relacionados.

## MCP para Codex

Ejecuta `npm install` y `npm run build` desde la raíz. Abre el repositorio como proyecto de confianza en Codex y empieza una sesión para cargar el MCP `fullstack_devtools` y la skill `$fullstack-devtools`. Para usar otro cliente MCP, configura `node` con `apps/desktop/dist/main/mcp.js` como argumento y la raíz del repositorio como directorio de trabajo.

Para usar la ventana que ya tienes abierta, activa **Ventana → Acceso local por MCP**. Si DevTools está cerrado, `act` con `action: start` abre la aplicación compilada. Desde un checkout puedes iniciar una instalación empaquetada configurando `BDT_MCP_EXECUTABLE` con la ruta a su ejecutable en el entorno del cliente MCP.

El MCP tiene tres herramientas. `explore` lista los hijos de una rama, `detail` abre un ítem y `act` controla la sesión, el mapa y acciones concretas en la página. Las ramas incluyen DOM, selección actual, interacciones, nodos desconectados, consola, arranque y red. El código y las listas largas se abren por páginas. Los cuerpos capturados y las filas SQL reales se consultan en la interfaz de DevTools.

## Seguridad

- Raíces de proyecto explícitas, validadas con `realpath`; sin acceso a todo el disco.
- Escritura únicamente con guardado explícito (Ctrl+S o botón «Guardar») en el editor, el mapa o el panel: una sola ruta atómica dentro de la raíz abierta, sobre archivos que ya existen, con conflicto detectado por fecha de modificación y conservando los permisos del original.
- Archivos sensibles (`.env*`, claves, certificados, almacenes de credenciales) nunca se indexan, no se envían a ningún proveedor de IA y se enmascaran.
- Cabeceras sensibles (`authorization`, `cookie`, `set-cookie`, `x-api-key` y nombres con `password`, `token`, `secret`, `jwt` o `session`) siempre enmascaradas.
- Cuerpos JSON completos, sin enmascarar, limitados a 16 000 caracteres y solo en memoria; nunca se escriben en disco ni se exportan.
- Las filas devueltas por SQL se muestran sin enmascarar en la rejilla de las tablas del mapa, a petición explícita para auditar el dato real (hashes, contraseñas, nulos, formatos); permanecen en memoria y no se escriben en disco. El enmascarado de cabeceras, query y secretos de la auditoría no cambia.
- La aplicación inspeccionada corre aislada, sin acceso a IPC, Node ni al sistema de archivos.
- Con la inspección desactivada la app queda inerte: no hay escaneos automáticos de página, ni dominios CDP `Debugger`/`CSS`, ni conexión al inspector de Node del backend. El socket al backend y los drenajes de SQL y JSON cada 400 ms solo existen con la inspección activada; al apagarla se desconectan y al encenderla la conexión es nueva (no recupera el historial observado antes de apagar). El análisis estático sigue disponible.
- Servidores internos solo en loopback y lista blanca de orígenes.
- Proveedor de IA desactivado por defecto. Sin telemetría.
- Versiones exactas y `package-lock.json` versionado.

## Arquitectura

Monorepo con npm workspaces:

| Ruta                               | Rol                                                            |
| ---------------------------------- | -------------------------------------------------------------- |
| `apps/desktop`                     | Aplicación Electron, proceso principal, preloads e interfaz |
| `packages/core/protocol`           | Tipos, canales y esquemas del protocolo IPC                    |
| `packages/browser/network-capture` | Captura y normalización del tráfico de red                     |
| `packages/analysis/routes`         | Índice estático de rutas del backend                           |
| `packages/analysis/sql-analyzer`   | Análisis estático de consultas SQL                             |

## Documentación

- [Especificación del producto](BACKEND_DEVTOOLS_DESKTOP_SPEC.md)
- [Decisiones de arquitectura (ADR)](docs/decisions.md)

## Desarrollo

```bash
npm run typecheck    # TypeScript estricto en todos los paquetes
npm run lint         # ESLint
npm run format:check # Prettier
npm test             # Pruebas unitarias (Vitest)
npm run test:e2e     # Pruebas de extremo a extremo (Playwright)
npm run verify       # typecheck + lint + formato + pruebas unitarias
```

## Limitaciones conocidas

- **Problema conocido, sin solución definitiva: tirones al interactuar con la página.** Con ciertas aplicaciones, al pulsar un control —por ejemplo «Iniciar sesión»— la ventana puede quedarse bloqueada un tiempo. Se ha reducido el trabajo que la app lanza por su cuenta (el análisis de seguridad ya no se ejecuta automáticamente tras cada carga y el dominio `Debugger` de CDP se apaga con la inspección), pero el problema sigue abierto: no se ha podido reproducir ni corregir por completo. Si lo observas, anota si el bloqueo afecta a la página o a la ventana de la app y en qué momento ocurre.
- Prisma usa un motor propio y no expone el SQL al driver de Node: se muestra lo estático, pero no la consulta observada.
- El SQL dinámico se muestra tal como se ejecuta, sin parámetros.
- El mapa agrupa por ruta; no dibuja un grafo de llamadas ni asocia una petición concreta a una consulta SQL: la SQL y la ejecución N2 se asocian por ruta y ventana de 3 s.
- La procedencia de textos formateados, como «RD$ 1,500.00», se resuelve por identidad en ejecución: el objeto parseado de una respuesta concreta que llega a las props o al estado del componente, la función y línea JSX que lo renderizan y la pila que originó la petición. La línea original requiere un build de desarrollo con source maps inline y `sourcesContent` (Vite lo hace por defecto). React 18 usa `_debugSource`; React 19.1+ usa `_debugStack` y el mapeo del módulo transformado a su fuente; React 19.0 no expone ninguno de los dos. Si la app se sirve minificada o con source maps externos, se muestra la cadena de componentes, el vínculo dato → petición y la definición del componente en el workspace (rotulada «Definición», no como línea ejecutada). Si el workspace contiene otra copia del proyecto, prevalece el texto del módulo servido y no se presenta la copia como si fuera la que se ejecuta. Si el cuerpo se sirvió antes de conectar el inspector, queda la coincidencia numérica de respaldo, rotulada como aproximada.
- «Ver interacciones» conserva solo las cadenas que llegan al nodo elegido y salen de él; no demuestra que esas rutas se ejecutaran, solo que están conectadas en el grafo. El resaltado del clic izquierdo ilumina la cadena completa —ancestros y descendientes— pero no oculta nodos ni cambia el layout. Los nodos y aristas conservan su evidencia STATIC/RUNTIME, y la doble flecha solo aparece cuando hay una respuesta capturada (gateway) o una ejecución con respuesta capturada en la misma cadena (servidor).
- La asociación entre un evento de la página y una petición vive en una ventana de 3 s y es heurística salvo que la pila iniciadora de la petición comparta la ubicación exacta `archivo:línea:columna` del manejador del clic, en cuyo caso se rotula directa; coincidir solo el nombre de la función ya no concede evidencia directa. El filtro por evento y la casilla «Ocultar el resto del mapa» son vistas y no prueban causalidad. El enfoque por búsqueda dibuja las rutas alcanzables desde un control, incluidas las declaradas sin tráfico, pero no prueba que se ejecuten hasta interactuar con él. Los valores de los campos y las teclas pulsadas no se capturan; solo se registra el evento sobre el control y las teclas de control (Ctrl, Alt, Shift, Meta, flechas, Enter, Tab, Escape, Inicio, Fin, RePág, AvPág, Supr, Retroceso).
- El mapa se integra en el IDE y puede desprenderse. Para detener la captura de ejecución, desactiva la inspección en la barra del navegador.
- La vista compacta, activada por defecto, muestra las mismas tres líneas que la vista normal en una caja de 48 px y apila las filas más juntas; en una tabla deja solo la cabecera y oculta la rejilla. En compacta no hay tarjetas desplegables: el detalle completo sigue en el tooltip, el buscador y el panel de detalle. Al desmarcarla, cada nodo visible monta una tarjeta HTML que sigue el desplazamiento y el zoom del lienzo; su altura desplegada se mide tras montarla, así que un nodo muy alto puede recolocar el layout en una pasada. La barra superior de tipos acompaña el desplazamiento y el zoom horizontales, pero no el vertical; en el orden jerárquico, que no tiene columnas por tipo, lista las etiquetas de nivel en una fila. El ancho inicial de cada columna se calcula midiendo el texto de sus tarjetas; si una tarjeta no cabe, el título, el tipo o el subtítulo se recortan con «…» y el texto completo sigue disponible en el tooltip y el detalle. Arrastrar el separador de un encabezado en la barra fija cambia el ancho de esa columna entre 44 y 720 px, y un doble clic lo devuelve al ancho del contenido; el ajuste no cambia el zoom ni el tamaño del texto y vive mientras la ventana del mapa sigue abierta. El recorte por visor afecta al SVG y a la capa de tarjetas: los nodos y aristas que quedan fuera del margen de 280 px no se dibujan, pero permanecen en el snapshot y reaparecen al desplazar o alejar. Por debajo de 0,4× de zoom el texto se oculta y quedan los bloques.
- El código se edita sobre el archivo completo, no sobre el bloque recortado de la vista previa, y se guarda por una única ruta atómica dentro de la raíz abierta: no se crean archivos nuevos, se conservan los permisos del original y el límite de lectura y escritura es de 2 MiB. El editor del mapa y del panel es de texto plano, sin resaltado de sintaxis ni autocompletado; el resaltado sigue en Monaco. Si el archivo cambió en disco desde que se abrió, el guardado se detiene y ofrece «Recargar» o «Guardar encima»; una pestaña sucia del IDE nunca se pisa con un cambio externo, se marca «Cambió en disco». Cerrar el mapa con cambios sin guardar pide «Guardar y cerrar», «Descartar y cerrar» o «Cancelar»; el cierre de la aplicación no comprueba las pestañas sucias del IDE, solo el cierre de cada pestaña.
- El peso de un nodo es una medida, no una estimación: en los nodos de código son los bytes UTF-8 del rango de líneas o del archivo completo, en tablas y bases los de la muestra observada —no el tamaño en disco— y en las peticiones los de los cuerpos conservados. Un archivo binario, fuera de la raíz, mayor de 2 MiB o ya borrado se pesa como archivo completo o se declara no medible con su nota; nunca se muestra «0 B» inventado.
- El filtro por estado HTTP es una vista sobre el grafo: aísla las cadenas conectadas a las peticiones con ese estado, pero no demuestra que se ejecutaran ni que el error lo causara el nodo mostrado. La clasificación sale del estado y del resultado capturados; una petición sin respuesta se agrupa como «ERR» y una sin estado reportado como «sin estado». Si el estado elegido todavía no tiene coincidencias, el filtro se mantiene con contador 0 hasta que llegan o se quita.
- Al pulsar un nodo sin selector propio se resalta el ancestro más cercano con selector; el resaltado desplaza la página y dura 2,6 s, y no modifica el DOM ni captura valores.
- El tronco agrupa solo aristas que avanzan hacia la derecha y comparten destino; las aristas hacia atrás o dentro de la misma capa se dibujan por separado. Que las líneas se unan no demuestra causalidad.
- El inventario refleja el DOM en el momento de la consulta y se refresca con throttle de 800 ms mientras el mapa está abierto. Un control eliminado de la página puede permanecer como nodo RUNTIME de la sesión; los controles nuevos aparecen en el siguiente refresco.
- La resolución automática recorre en segundo plano cada control inventariado mientras el mapa está abierto; en páginas con cientos de controles tarda en completarse y el dibujo se va poblando. Se cancela al cerrar el mapa, navegar o limpiar la sesión, y no interactúa con la página.
- Todo elemento, estructura o recurso con selector se enlaza por contención DOM (`CONTAINS`) con su ancestro más cercano del inventario —o con el documento—; los recursos nunca son padres. Esa arista describe jerarquía en el documento; no afirma que fluya un dato.
- El orden jerárquico no inventa padres: si un nodo no tiene aristas de evidencia, queda como raíz. La captura estructural incluye `html`, `head`, `body` y los contenedores semánticos (`main`, `nav`, `header`, `footer`, `section`, `article`, `aside`, `div`) que llevan a un control o recurso, no todos los nodos del DOM; tampoco incluye reglas CSS, variables de JavaScript ni el grafo de llamadas interno de una librería.
- La arista manejador → petición es `direct` cuando la pila iniciadora de la petición contiene un frame en la misma ubicación `archivo:línea` del manejador resuelto en el DOM, y la nota cita esa ubicación. Si solo coincide el nombre de la función iniciadora, la arista es heurística: puede unir peticiones de la misma función ejecutadas en momentos distintos, y la nota lo declara. Lo que no casa por source maps o transpilación sigue heurístico.
- El inventario y los eventos cubren el documento superior y sus shadow roots abiertas; no descienden a iframes ni a shadow roots cerradas.
- La base de datos del mapa se infiere del código o del dialecto SQL; no se verifica la conexión ni el motor real.
- La rejilla de tablas vive en el mapa y comparte su snapshot, así que solo dibuja las tablas que el análisis SQL identifica: las consultas sin tabla identificada se cuentan en el pie pero no se dibujan. Las columnas son las declaradas por el SQL; un `SELECT *` no las enumera, y cuando el analizador cae al modo de respaldo aporta la tabla pero ninguna columna. Una columna sin tabla explícita solo se adjunta si la consulta toca una única tabla; con varias, la tabla queda como «columnas no identificadas». Los alias y las expresiones calculadas no aparecen con el nombre que tendrían en la respuesta, y la ruta azul o ámbar de una celda describe el sentido del dato según la operación SQL, no una prueba de ejecución. Las filas solo existen para consultas observadas durante la inspección: la rejilla fusiona las muestras de cada ejecución emparejando por nombre de columna en minúsculas, así que dos columnas homónimas de la misma tabla comparten columna y las ausentes se marcan con `·`; las columnas que solo trae la respuesta se etiquetan RESULTADO y no tienen evidencia estática. La captura guarda como máximo 12 filas, 24 columnas y 240 caracteres por celda (200 KB por consulta), tal como las devuelve el driver y sin enmascarar, así que pueden contener datos sensibles; permanecen en memoria y no se escriben en disco. La asociación de una ejecución con una consulta estática intenta primero el sitio de llamada: si la pila de la ejecución apunta al mismo `archivo:línea:columna` que un sitio SQL estático, la coincidencia es directa y la nota cita la ubicación; si no, respalda comparando el texto SQL normalizado (espacios y mayúsculas), que es heurístico y puede marcar ejecutado el mismo SQL compartido por varias rutas. Si el SQL no aparece en el código se dibuja como consulta RUNTIME sin función si la pila no resuelve ninguna. No hay muestras retroactivas anteriores a la conexión del inspector, y sin inspector conectado el backend no puede aportar filas: el mapa lo advierte con el estado de la captura. Prisma y los ORM que no pasan por los drivers instrumentados no aportan muestras. La captura instrumenta todas las copias cargadas de cada driver en el caché del proceso —también las anidadas— y envuelve las cargas posteriores; en un backend ESM necesita Node 22.3+ para obtener el cargador de módulos, y no puede instrumentar drivers incluidos dentro de un bundle ni APIs que no exporten clases utilizables. La carpeta de instalación de MySQL no interviene: la captura ocurre dentro del proceso Node, no en el servidor de base de datos.
- Los filtros de tipo y alcance del mapa ocultan y re-apilan el grafo, la búsqueda solo atenúa, y el zoom, el desplazamiento y la selección viven mientras la ventana del mapa sigue abierta. El clic izquierdo nunca aísla: selecciona, muestra el detalle, resalta en la página los controles implicados y enciende durante 2,6 s las celdas SQL que la selección tocó; solo «Ver interacciones» del menú contextual (clic derecho) aísla la cadena, y un clic en el vacío no quita un enfoque activo. El resaltado de página solo alcanza orígenes de elemento con selector declarado —un origen de ruta, función o consulta no tiene recuadro—, y cuando varios controles usan la misma tabla o columna se resaltan todos a la vez.
- Las peticiones externas y preflight no se dibujan en el mapa; se cuentan en el pie.
- La auditoría de seguridad es un análisis textual del código entregado al navegador y de las peticiones capturadas, no un SAST/DAST ni una prueba de explotación: una coincidencia no confirma una vulnerabilidad y un valor construido en tiempo de ejecución puede no aparecer. Las líneas del HTML serializado no corresponden a las líneas del archivo fuente y se rotulan como tales. Los hosts privados y el backend configurado se marcan también en desarrollo, donde el acceso directo es habitual. Los scripts de terceros se escanean igualmente, lo que puede añadir ruido; las credenciales genéricas y los sumideros DOM solo se buscan en código propio. Los secretos se muestran enmascarados y el análisis no sale del equipo.
- El perfil `async`/`await`/`generador`/`flecha`/`try/catch` y la firma se calculan del objeto real de la función o, si no está disponible, de su texto; una función nativa o envuelta con `bind` puede no exponer firma, y el perfil describe la función, no prueba que se haya ejecutado. La etiqueta `try/catch` es textual: exige un bloque `try` y un `catch` en el código de la función, también si están dentro de funciones anidadas, y no confirma que la ruta de error se ejecutara.
- La ejecución N2 requiere un backend Node que pueda exponer Node Inspector.
- Los cuerpos JSON no persisten en disco y no se exportan.
- **Cotas de memoria en sesiones muy largas.** Para no crecer sin límite, los búferes en memoria descartan las entradas más antiguas al superar un tope generoso: los movimientos JSON del backend y las ejecuciones y observaciones SQL del inspector de Node conservan las 2000 más recientes. En una sesión normal no se alcanza; si se supera, el dato antiguo deja de estar disponible en el mapa y no se recupera al reconectar. El análisis SQL repetido se cachea y la deduplicación del registro de actividad se reinicia periódicamente; ninguno de los dos recorta la evidencia mostrada.
- La consola del backend se limita a la salida `stdout`/`stderr` del proceso lanzado por la app; un backend externo que no exponga esa salida no aporta líneas. La consola de la página empieza a capturar al conectar la inspección, así que los mensajes anteriores no aparecen. Las entradas se conservan en memoria durante la sesión y no se paginan.
- La fase «ejecución del backend capturada/no capturada» depende de la evidencia de runtime disponible; una respuesta servida por un proceso no instrumentado se muestra como «no capturada» aunque el servidor haya ejecutado la ruta. El buscador por estado usa esa misma evidencia.
- Solo se permite navegar a orígenes locales o añadidos expresamente a la lista permitida.

## Licencia

Distribuido bajo la licencia MIT. Consulta [LICENSE](LICENSE).
