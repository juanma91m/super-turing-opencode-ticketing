---
name: aune-ticketing
description: Aplica el handoff vigente de AUNE para diagnóstico, planificación o implementación sustantiva de un ticket Jira concreto en un producto AUNE. No se activa por ID aislado, consulta de estado, tarea sin ticket o revisión formal.
---
# Ticketing AUNE

Desde el producto, ejecutar `node ~/.local/src/super-turing-opencode-ticketing/v2/cross-cli/handoff.mjs policy` y seguir la política devuelta. **En `agy`**, usar desde la raíz Git `node .agents/aune-ticketing.local/handoff.mjs policy` y ese mismo helper local para todas las operaciones. Es una proyección instalada de la política de AUNE; no la edites ni la instales desde el agente. Si falta, informar que el producto no está habilitado para ese cliente: no usar el helper externo, un MCP experimental, ni pedir salir del sandbox. Si el root no es reconocido, no aplicar este adaptador. Leer las instrucciones locales aplicables (`AGENTS.md` y guías del área afectada) si el cliente no las cargó. Conservar los gates y permisos del repo, fuentes Jira, QA y review formal; si sus instrucciones difieren, no resolver el conflicto ampliando permisos ni activando flujos no habilitados. En Virtual Broker no sustituir el wrapper Jira del proyecto; un verdict local no requiere consulta remota.

No ejecutar comandos de handoff por detectar un número. Aplicar la política también cuando el pedido evolucione a un diagnóstico sustantivo. Respetar los pedidos expresos sin archivos conforme al contrato. No reenviar credenciales, logs crudos o adjuntos al broker.

## Operaciones locales

Usar el mismo `handoff.mjs` con operaciones fijas. `draft`, `ready` y `result` reciben exclusivamente el Markdown por stdin; no interpolar texto en shell. No usar otros medios de escritura para esquivar una denegación.

- Planificación: `draft TICKET` con las seis secciones del contrato Ticketing: `Problema / Objetivo`, `Alcance`, `Estado actual`, `Causa / Hipótesis vigente`, `Solución propuesta`, `Validación esperada`. Usar primera línea `Borrador` o `Bloqueado` en `Estado actual`; mantener el archivo por hitos. Al concluir, si está completo y sin bloqueos, poner primera línea `Listo` y usar `ready TICKET`. El helper escribe y relee el archivo; confirmar su contenido antes de anunciarlo listo.
- Implementación: leer `tmp/<ticket>/verdict.md` y ejecutar `check TICKET` antes de la primera edición. Sólo `ready` permite continuar **si además** el verdict, la evidencia, la rama y el árbol de trabajo siguen siendo válidos. `missing`, `incomplete`, `draft` o `blocked` frenan. `stale` o `unverified` requieren revalidar el plan con evidencia vigente y consolidarlo en planificación antes de editar. Un verdict previo de OpenCode sin marca no está invalidado por su formato, pero este adaptador no puede certificarlo sin esa revisión. No remarcarlo automáticamente.
- Al terminar, `result TICKET` con `Cambio realizado`, `Deuda técnica detectada`, `Riesgos / impacto` y `Validaciones manuales recomendadas`. Para validar, leer ambos artefactos y aplicar los checks del producto. No reorganizar el plan durante la validación.

Las operaciones no dan acceso a Jira ni a otros repos. Si el CLI deniega su ejecución o no se puede leer la política, informarlo como bloqueo. No afirmar que un archivo quedó listo si no se verificó.
