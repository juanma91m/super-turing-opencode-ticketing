import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inspectVerdict, operate, resolve } from '../handoff.mjs';

const draft = s => `# Problema / Objetivo
Resolver el caso sintético.
## Alcance
Sólo el fixture.
## Estado actual
${s}
## Causa / Hipótesis vigente
El fixture conserva una decisión.
## Solución propuesta
Cambiar el valor local de prueba.
## Validación esperada
Comprobar el resultado sintético.
`;
const delivery = `## Cambio realizado
Valor sintético.
## Deuda técnica detectada
Ninguna en el fixture.
## Riesgos / impacto
Sólo prueba local.
## Validaciones manuales recomendadas
Releer la salida.
`;

test('classifies missing, incomplete, blocked, draft, legacy and stale', () => {
  const head = 'a'.repeat(40);
  assert.equal(inspectVerdict(undefined, head), 'missing');
  assert.equal(inspectVerdict('## Estado actual\nListo', head), 'incomplete');
  assert.equal(inspectVerdict(draft('Listo pero bloqueado'), head), 'blocked');
  assert.equal(inspectVerdict(draft('Borrador'), head), 'draft');
  assert.equal(inspectVerdict(draft('Listo'), head), 'unverified');
  assert.equal(inspectVerdict(draft('Estado histórico con descripción')
    .replace('## Validación esperada', '## Criterios de aceptación y validación esperada'), head), 'unverified');
  assert.equal(inspectVerdict(draft('Estado histórico con descripción')
    .replace('## Validación esperada\nComprobar el resultado sintético.', ''), head), 'incomplete');
  const body = draft('Listo').trimEnd();
  const digest = createHash('sha256').update(body).digest('hex');
  const verdict = `${body}\n\n<!-- ticketing-base:${head} body:${digest} -->\n`;
  assert.equal(inspectVerdict(verdict, head), 'ready');
  assert.equal(inspectVerdict(verdict, 'b'.repeat(40)), 'stale');
  assert.equal(inspectVerdict(verdict.replace('Sólo el fixture.', 'Alcance cambiado.'), head), 'stale');
  assert.equal(inspectVerdict(verdict + '\n## Alcance\nDuplicado.', head), 'incomplete');
});

test('the published broker round trips the same handoff between consumers without Jira', { skip: !process.env.TICKETING_TEST_PRODUCT }, async t => {
  const home = os.homedir();
  const binding = await resolve(home, process.env.TICKETING_TEST_PRODUCT);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ticketing-fixture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: root,
    env: { PATH: '/usr/bin:/bin', HOME: root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '-q');
  const head = () => git('rev-parse', 'HEAD').toString().trim();
  const commit = () => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-qm', 'synthetic local fixture');
  commit();
  const ticket = 'FIXTURE-123';
  // The real policy resolver refuses this checkout; only the test runs the
  // local broker against a fixture root. Never write a dummy ticket in AUNE.
  await assert.rejects(resolve(home, root), /Not an approved canonical/);
  const fixture = { ...binding, root };
  assert.throws(() => operate(fixture, 'draft', ticket, draft('Borrador')), /ignored locally/);
  fs.appendFileSync(path.join(root, '.git/info/exclude'), '\n/tmp/FIXTURE-*/\n');
  assert.throws(() => operate(fixture, 'draft', '../other', draft('Borrador')), /concrete/);
  assert.equal(operate(fixture, 'check', ticket).state, 'missing');
  assert.throws(() => operate(fixture, 'result', ticket, delivery), /ready verdict/);
  operate(fixture, 'draft', ticket, draft('Bloqueado'));
  assert.equal(operate(fixture, 'check', ticket).state, 'blocked');
  assert.throws(() => operate(fixture, 'ready', ticket, draft('Listo pero bloqueado')), /explícitamente|explicitly/);
  assert.throws(() => operate(fixture, 'ready', ticket, draft('Estado histórico con descripción')), /explicitly/);
  assert.throws(() => operate(fixture, 'ready', ticket, draft('Listo')
    .replace('## Validación esperada', '## Criterios de aceptación y validación esperada')), /sections missing/);
  operate(fixture, 'draft', ticket, draft('Borrador'));
  assert.equal(operate(fixture, 'check', ticket).state, 'draft');
  const first = head();
  operate(fixture, 'ready', ticket, draft('Listo'));
  assert.equal(operate({ ...fixture }, 'check', ticket).state, 'ready');
  assert.equal(operate({ ...fixture }, 'result', ticket, delivery).file, `tmp/${ticket}/result-dev.md`);
  assert.equal(fs.readFileSync(path.join(root, 'tmp', ticket, 'result-dev.md'), 'utf8'), delivery);
  commit();
  assert.notEqual(head(), first);
  assert.equal(operate(fixture, 'check', ticket).state, 'stale');
  assert.throws(() => operate(fixture, 'result', ticket, delivery), /ready verdict/);
  const alias = path.join(root, 'tmp/FIXTURE-543');
  fs.symlinkSync(path.join(root, 'tmp', ticket), alias);
  assert.throws(() => operate(fixture, 'draft', 'FIXTURE-543', draft('Borrador')), /alias/);
});
