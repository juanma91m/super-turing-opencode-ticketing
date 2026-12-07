# Handoff AUNE en los CLI habituales

Una skill común (`aune-ticketing`) y un helper local de Ticketing. Codex usa
`$aune-ticketing` (o el pedido concreto en lenguaje natural); Claude Code y agy
usan `/aune-ticketing` donde el CLI descubre la skill. No hay perfiles paralelos,
conexión Jira ni agentes clonados. En Codex y Claude la política se lee viva
del repo canónico y el helper usa el broker publicado. En `agy`, el workspace
enrolado lleva una proyección local del mismo helper y la política.

Ejemplo (ticket ilustrativo): en Codex, `$aune-ticketing Planificá VB-1234
con la evidencia disponible`; en Claude o agy, `/aune-ticketing Implementá
VB-1234 desde el verdict vigente`. La invocación no reemplaza la evidencia
ni concede permisos de ejecución. Si el rol restringe el helper, no eludirlo.

`check` devuelve estado y ruta, no contenido. `ready` registra el HEAD y la
huella del Markdown como testigos mínimos de vigencia: no certifican que el
árbol de trabajo o la evidencia Jira sigan igual ni que el análisis sea
correcto. Los verdicts que ya existen siguen legibles. `check` reconoce
`Criterios de aceptación y validación esperada` como sección histórica, pero
no la usa para certificar un verdict. Un verdict sin testigo exige
revalidación antes de usarlo como gate automatizado.
La exigencia de usar `check` es del flujo de la skill, no un bloqueo global
sobre todos los editores del CLI. `draft`/`ready` no se ejecutan por detectar
un ID; la activación semántica sigue dependiendo del pedido y la política viva.

Los archivos son los mismos para los tres CLI y OpenCode. No se modifica el
wrapper Jira de Virtual Broker, el review formal ni su procedimiento de QA.
Los comandos legacy de Claude y OpenCode se conservan; para interoperar, usar
la entrada nueva `aune-ticketing` en Claude. No se despliega en chats activos ni
se modifica lógica de los productos. Para revertir, retirar sólo los enlaces de
la skill. No borrar los artefactos de trabajo.

Prueba del broker y los gates sin escribir en un producto ni llamar a Jira:

```bash
TICKETING_TEST_PRODUCT=/raíz/física/virtual-broker node --test test/handoff.test.mjs
```

Los encabezados obligatorios de ambos artefactos se mantienen en la
[skill canónica de Ticketing](../../skills/workflow-ticket-handoff/SKILL.md).
`node render-artifact-contract.mjs check` verifica que el comando nativo,
la skill externa y el helper coincidan. Al cambiar ese contrato, `render
helper|skill|command` muestra por stdout el archivo correspondiente
actualizado; revisar el diff antes de reemplazarlo. No corre al arrancar,
no modifica gates y no requiere que el helper de `agy` lea otra ruta.

## `agy`: uso habitual sin flags

Abrir `agy` normalmente desde el producto enrolado. La skill usa
`.agents/aune-ticketing.local/handoff.mjs` dentro del workspace; no hace
falta `--settings`, cambiar el modo, registrar un MCP ni habilitar
acceso al HOME. El helper comprueba la raíz física y escribe sólo las
dos rutas del handoff mediante el mismo control de estados.

El operador instala o refresca la proyección por producto mediante
`node /ruta/workspace-export.mjs apply` desde la raíz canónica. `check`
detecta drift y no escribe. El exportador toma la política AUNE y el
helper del owner, guarda sus huellas y rechaza sobreescribir copias
alteradas. La proyección queda ignorada por `info/exclude`, no se lleva
a worktrees o repos nuevos y no es una nueva fuente de mantenimiento.
El sandbox no puede certificar cambios de la fuente externa: refrescar
como parte del mantenimiento del stack cuando cambie la política o el
helper. No se refresca en cada arranque. Están enroladas las 11 raíces
canónicas del release activo, no Test Lab, repos de soporte ni otros
worktrees. Sin proyección no hay fallback. Esto no cambia las nueve
adopciones de revisión formal ni añade Jira a ningún producto.

### Historial: permisos temporales y piloto MCP

El binding anterior vía `--settings` se conserva como evidencia del
piloto, no como instrucción de uso. No hace falta para la proyección.

La skill se descubre, pero el sandbox de terminal de `agy` 1.5.20 no ve el
helper fuera del workspace. Agregar un enlace o un alias al proyecto no vuelve
visible el archivo de destino ni sus dependencias. Tampoco corresponde usar
`--add-dir` para anexar el HOME o los checkouts completos.

Una prueba aislada con Node 20.19.2, sin red y con archivos del runtime
montados en sólo lectura confirmó que el mismo helper puede leer un verdict
`ready`, rechazar `blocked` y `stale`, y escribir los dos artefactos mediante
el broker únicamente bajo `tmp/` del fixture. Esto prueba la visibilidad
necesaria; no certifica la ejecución bajo el sandbox nativo de `agy`.

La alternativa nativa es un permiso de lectura por proyecto, no global. En un
piloto sintético con `--settings` temporal, la tool de terminal del agente
de `agy` 1.5.20 pudo leer el archivo concedido, no pudo escribirlo y no vio el
archivo de control. Con esos límites, la tool validó el verdict escrito por
Claude como `ready` y devolvió `blocked` y `stale` con código 3 para los
controles. Un segundo turno con los mismos permisos publicó `verdict.md`
y `result-dev.md` en `tmp/` del fixture mediante el broker. También confirmó
que el broker rechaza un `result-dev.md` cuando el verdict está bloqueado.
Se comprobaron los bytes de ambos archivos y el sello del verdict.

Antes de llevarlo a un producto, revisar qué archivos externos haría
visibles, incluida la metadata del release, y limitar el acceso a archivos
aprobados. No dar acceso a directorios de configuración o repos externos
completos ni usar Bash fuera del sandbox. No hay permisos nuevos desplegados.

### Binding mínimo por proyecto

El dueño de Ticketing puede previsualizar un recibo con
`node /ruta/provision-read-binding.mjs` desde la raíz canónica; la vista
previa no escribe archivos. Con `--write`, el operador instala un único
recibo privado por raíz, sin sobrescribir aprobaciones anteriores. El
recibo fija la raíz, la generación activa y la versión del recibo de Core.
No es una copia de la política, del perfil ni de las declaraciones del
broker.

El lector usa `node /ruta/handoff.mjs --project-binding policy` o
`node /ruta/handoff.mjs --project-binding check TICKET`. Verifica el release
activo, la raíz Git física, el recibo, la ubicación de la política viva y el
alcance del artefacto. No busca otro binding ni vuelve al perfil completo
si falla. Tras cambiar la generación, revisar y renovar el recibo
explícitamente. El aprovisionador corre fuera del agente y no debe ser
parte de los permisos del proyecto.

Por defecto el recibo sólo permite lectura. Para escritura, el operador
añade `--local-writes` al aprovisionamiento. Ese recibo fija también la
huella del helper y habilita `draft`, `ready` y `result` mediante un sink
atómico de Ticketing para los dos archivos del handoff. No usa el broker
genérico ni el helper Jira. Los modos de Codex, Claude y OpenCode que
usan el broker anterior no cambian. La misma prueba en el sandbox de
`agy` escribió ambos artefactos con este entrypoint sin exponer el perfil
ni Jira, y rechazó el resultado para un verdict bloqueado.

El aprovisionador imprime `agySessionSettings`: la lista de archivos
exactos de sólo lectura para usar con `agy --sandbox --settings ARCHIVO`
desde la raíz aprobada. Con `--local-writes --agy-settings --write` también
escribe el JSON de sesión privado junto al recibo; sin `--write` sólo muestra
el plan. La reversión consiste en dejar de pasar ese JSON y retirar, como
operador, los dos archivos privados. No registrar reglas globales ni usar un proyecto
por defecto que se comparta con otros repos. La configuración de sesión
no requiere otro ejecutable, perfil ni login. El helper valida la raíz
independientemente de cómo se arrancó `agy`; no cambiar de raíz ni
agregar otros directorios a esa sesión. No imprime el contenido de los
archivos concedidos.

El modo interactivo manual `!` no sirve para certificar el sandbox de la
tool de terminal del agente. En el piloto sin red hizo visible también el
archivo de control no concedido (`sentinel=visible`). El chequeo se detuvo
antes de invocar el helper. Una prueba válida debe usar la tool del agente,
mostrar el archivo concedido y ocultar el de control.

### Piloto MCP pausado

`reader.mjs` expone únicamente `ticketing_policy` y `ticketing_check` por
stdio. No ofrece el contenido del verdict, comandos, escrituras, Jira ni
permisos de terminal. Toma una raíz física fija en el registro; la sesión MCP
debe iniciarse desde esa raíz y el release activo debe reconocerla. La tool
sólo acepta un ID literal y nunca una ruta. Las dependencias se preparan con
`npm ci --ignore-scripts` antes de activar el servidor.

El plugin local sólo se preparó como experimento y no se instaló en la
configuración habitual ni en un producto. `agy plugin validate` aceptó el
manifiesto, pero no se confirmó la conexión del cliente y la escritura
nunca formó parte del piloto. No habilitarlo por defecto.
