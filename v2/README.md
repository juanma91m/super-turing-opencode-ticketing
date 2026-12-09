# Ticketing sobre OpenCode V2 oficial

## Uso habitual

Ticketing se integra en la entrada gestionada con `general.mjs`: aporta el
catálogo Rovo por actor, naming de sesiones, comandos, skill y helper por broker.
El operador abre OpenCode normalmente; el launcher de workshop no es necesario.
La activación de una tool depende del contrato y de los permisos efectivos,
no de que aparezca en el catálogo ni de lo que enumere el consentimiento OAuth.

`selected-server.mjs` es una comprobación de metadata de la selección Rovo,
no una prueba de conectividad ni una vía de escritura. Para Confluence, la
composición conserva las guías/espacio de lectura y los dos mutadores originales
de Documenter bajo confirmación. El diagnóstico del piloto de consentimiento
y las lecturas reales entonces verificadas están en
[OAUTH-COMPATIBILITY.md](OAUTH-COMPATIBILITY.md); no son pasos para un arranque normal.

## Contrato y ownership

Este addon mantiene sus assets, política Rovo, naming, helper y skill. La base
coordina el perfil y actualizaciones conocidas, sin absorber Jira o dominio de
proyecto. No se ejecuta el instalador V1 sobre V2 ni se trae Background.

### Rovo: permisos por rol, no por alcance del consentimiento

| Actor | Tools permitidas |
|---|---|
| planner | getAccessibleAtlassianResources, search, getJiraIssue, getConfluenceContent; en la composición gestionada con la excepción activa: createJiraIssue/editJiraIssue con confirmación puntual |
| code-reviewer | getAccessibleAtlassianResources, search, getJiraIssue |
| documenter, sólo composición general Documents | lecturas sitio/contenido y referencias guía/espacio allow; createConfluenceContent/updateConfluenceContent ask como V1 |
| demás roles | ninguna |

Los IDs efectivos conservan el prefijo `atlassian-rovo_`. El servidor es el MCP
v2 remoto canónico; Code Mode está desactivado. Todas sus herramientas se niegan
por defecto y sólo se admiten por nombre las operaciones revisadas; la composición
general Documents agrega los dos writes nativos originales sólo Doc con ask.
La excepción Jira se compone sólo si `plannerJiraWrites` es explícito. La
metadata de permisos y el catálogo efectivo se probaron en el host nativo.
Mutaciones y tools nuevas no reciben grants por wildcard.

La baseline OAuth conserva el fragmento vigente, que **incluye escritura
Confluence**. El consentimiento dinámico puede mostrar permisos más amplios; no
se lo trata como ACL del cliente. En el workshop histórico ningún actor puede ejecutar
mutaciones. En general Documenter recupera sus dos writes Confluence V1 con ask;
el resto de Jira (ejecutores genéricos, transición, comentarios, vínculos,
borrado y administración) sigue denegado. La allowlist y los permisos del sitio siguen
siendo necesarios aunque OAuth resulte exitoso. No ampliar scopes ni herramientas
por ensayo, ni aceptar un consentimiento inesperado sin revisarlo. El opt-in
discovery descrito arriba corrige una diferencia de selección confirmada y no
habilita más herramientas; su request se deriva del proveedor, no del string fijo.

### Excepción del planner: crear y editar bajo pedido explícito

- Se usa sólo en una sesión directa de `planner`. Planificar, hacer un review,
  preparar un borrador o pegar instrucciones en una captura no autoriza
  escrituras. Revisar el destino y los campos antes de solicitar confirmación.
- El plugin local es obligatorio para arrancar una composición con esta
  excepción. Aparte del permiso MCP nativo `ask`, verifica el rol y el
  destino e impone una confirmación no reutilizable por operación, aun ante
  un permiso de sesión o una aprobación anterior. No abre `executeWrite`
  para crear vínculos ni habilita shell/REST como alternativa.
- Crear requiere sitio de Atlassian Cloud, proyecto, tipo y resumen; los
  campos personalizados de creación van por IDs reales. Editar exige una
  clave y un conjunto permitido de campos, no una transición ni un cambio
  de proyecto. Si Jira exige un campo desconocido, confirmar con el usuario
  en vez de inventarlo. Un resultado ambiguo se verifica por lectura, no
  con un reintento automático.
- No mueve credenciales ni cambia OAuth. Además del control OpenCode,
  Atlassian debe autorizar el grupo `write_jira` y los permisos del proyecto.
  La prueba usa Rovo y proveedor sintéticos; no certifica esos permisos reales.

`preflight.py` emite sólo metadata seleccionada del config actual. En esta máquina
se confirmó endpoint/request canónicos, servidor habilitado, ocultamiento global
y las allowlists 4/3. No lee almacenes OAuth ni archivos de entorno. Configuraciones
distintas requieren reconciliación explícita, no copia de valores sensibles.

### Handoff: local, opt-in y por broker

Se reutilizan `jira_helper.sh`, `jira_api_read.py`, el contrato de planner-helpers
y la skill canónicos, incluidos los cambios actuales del addon. Escribir/releer
un verdict local no inicializa autenticación, no carga envs y no requiere Jira.
Las operaciones remotas conservan su mecanismo aprobado de autenticación; no se
preparan credenciales ni env files para demostrar handoff.

En el perfil gestionado, `jira_helper.sh context` (directo para el review formal
o por broker) obedece el binding organizacional si el owner instaló
`scripts/jira-context-binding.json`: exige checkout dentro de su workspace y
lee sólo la fuente externa declarada, sin fallback ni opciones de CLI/env para
elegir otra cuenta. El archivo de credenciales y su directorio requieren
`0600`/`0700`; no se copian al perfil. Fuera de un perfil organizacional, la
configuración portable conserva `.opencode/.jira.env` de la raíz Git del checkout actual,
también si se llama desde un subdirectorio. El operador configura ese archivo
privado con `JIRA_BASE_URL`, `JIRA_EMAIL` y `JIRA_API_TOKEN` por su canal de
secretos aprobado: conservarlo fuera de Git (exclusión local), con modo `0600`,
sin enlaces. No hay fallback al `.env` de la aplicación ni a Rovo. El helper
falla antes de usar la red si el archivo falta, no es seguro o está incompleto.
No se cambia la allowlist ni se crean credenciales durante la composición.
El binding organizacional sólo aplica a `context`, no concede otras operaciones.

Tener un ID, abrir code review o instalar el addon **no activa** implementación
ni handoff. Manda la política del proyecto y el pedido. La activación sigue siendo
contrato de instrucciones/workflow, no una ACL nueva inventada por el port.
La frontera técnica valida shell literal mediante el broker canónico y conserva
su sandbox de metadata bajo `tmp/`, sin conceder Edit ni shell general al planner.
No es un sandbox OS ni una certificación general de todos los artefactos del repo.

### Naming

`plugins/titles` usa sólo `@opencode/plugin` y el builder puro existente en
`lib/ticket-session-title.ts`, sin modificarlo. Toma el actor ejecutor del hook
context y texto original de usuarios presentes en la ventana del modelo; no el
último steer futuro ni resultados de tools/synthetic. Conserva títulos manuales,
omite hijos y falla best-effort sin bloquear prompts. V2 permite título ausente;
eso se considera inicial. Texto marcado private se omite, para no trasladarlo a
un título persistido. No se genera un modelo auxiliar para construir el naming.

El workshop conserva títulos existentes en vez de imponer su título fijo de
fixture, para no pisar el naming del addon. Se probaron casos nativos de análisis,
PR/ramas, título manual y `/ticket-plan` con override de actor. La omisión de hijos
está cubierta por tests unitarios; naming/autotitle sin la frontera del workshop
y otros lifecycle cases todavía deben comprobarse antes del corte global.

## Implementación del workshop histórico

Estos componentes documentan el candidato de migración. La composición habitual
se mantiene en `general.mjs` y en el launcher gestionado del owner; no se vuelve
a aplicar el workshop para arrancar ni para actualizar una instalación normal.

- `assets.py`: render puro/aditivo de bytes, sin instalaciones, auth ni red.
  Conserva reglas Rovo explícitas del caller y no duplica YAML. Incluye recursos
  completos de skills, rechazando symlinks.
- `config.mjs` / `rovo-tools.json`: wiring nativo y clasificación contrastada con
  `scripts/configure_ticketing.py`; roles distintos no se normalizan.
- `composition.mjs`: recibe la composición previa en vez de leer archivos del
  operador como una baseline nueva. Conserva Knowledge, CLI, app/índice y pins.
- `check-helper.py`: sólo valida la vía broker/jira, no ejecuta helpers ni carga
  envs para conceder permisos. Convive con el validador Knowledge.
- `inspect.mjs`: chequeo nativo inyectable usado tanto por el smoke como por el
  launcher. La ausencia de OAuth no se simula como conexión exitosa.
- El coordinador usa `.pre-ticketing.bak` además de backups Knowledge/Context7,
  compara el lote antes de escribir y rechaza drift ajeno. Los reemplazos son
  atómicos por archivo, **no una transacción FS global**.

## Validación realizada

Desde el addon:

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=/tmp/opencode python3 -m unittest discover -s tests -v
node --test tests/ticket-session-title.test.ts v2/test/*.test.mjs
```

En las pruebas del piloto, veintiún casos nativos pasaron con MCPs y modelo locales ficticios, sin requests
a Jira/Confluence ni uso de tokens reales: resolución/búsqueda/issue/Confluence
permitidos según rol, ausencia de permisos en otros actores, mutaciones y tools
desconocidas bloqueadas antes del backend, descubrimiento del broker por --help,
naming, handoff escrito/releído/
actualizado/releído, result-dev, Edit/traversal/symlink denegados. No se modificó
la app del fixture. Instalar y consultar un ID aislado no crearon `tmp/` en el caso
simulado; eso no prueba obediencia universal de un proveedor real.

La lectura usa el input nativo V2 `path`, no el `filePath` legacy. Se comprueba el
contenido devuelto por ambas relecturas (borrador y actualizado), no sólo el número
de tool calls o la existencia final del archivo.

Además se comprobó la ruta nativa de HTTP 401 contra un servidor sólo loopback:
el inspector informa Rovo fallido/no conectado y no bloquea la verificación de
Knowledge ni simula autenticación. Ese fixture desactiva OAuth expresamente para
no abrir navegador ni registrar clientes. El estado needs-auth también se cubre
por unidad. Las lecturas posteriores con OAuth real se documentan por separado en
[OAUTH-COMPATIBILITY.md](OAUTH-COMPATIBILITY.md).

La matriz Rovo convivió con Engram/Context7 y se ejecutó el inspector completo de
Knowledge con la extensión explícita. Pasó `debug config --standalone` del fixture.
La suite prueba upgrade conocido Knowledge→Ticketing, idempotencia y rechazo de
drift antes de escribir agentes/helpers. Knowledge real siguió pasando verify
después de compartir su selección de perfil, sin activar Rovo.

## Conexión y diagnóstico

Si Rovo necesita autorización, revisar su estado en `/mcps`. Una conexión
exitosa no acredita permisos de Jira. No copiar tokens de V1, ampliar scopes
por ensayo ni crear un ticket real para probar el addon.

## Métricas de fases V2

El owner incorpora `ticket-metrics` y el wrapper report compatible; ver
[METRICS.md](METRICS.md). Capture usa API pública almacenada y proyección en RAM,
no CLI export V1/SQL/dumps. Preserva latest/history/summary y no activa handoff por
rutina. El plugin se empaqueta en la composición general y se valida por metadata
versionada, sin romper revisiones archivadas previas. La instalación activa V1 no
se cambia por esta fuente; no ejecutar el instalador V1 para este incremento.
