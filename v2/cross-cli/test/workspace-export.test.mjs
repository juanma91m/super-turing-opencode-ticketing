import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import test from 'node:test';
import { renderWorkspaceHelper } from '../workspace-export.mjs';

test('workspace projection runs without install metadata or external access and refuses other roots', t => {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ticketing-workspace-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const root = path.join(scratch, 'product');
  const other = path.join(scratch, 'other');
  const env = { HOME: scratch, PATH: '/usr/bin:/bin', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, { cwd, env, stdio: ['ignore', 'pipe', 'ignore'] });
  for (const dir of [root, other]) {
    fs.mkdirSync(dir);
    git(dir, 'init', '-q');
    git(dir, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-qm', 'synthetic');
  }
  fs.writeFileSync(path.join(root, '.git/info/exclude'), '/tmp/\n');
  const policy = '# Synthetic policy\n';
  const { text } = renderWorkspaceHelper(fs.readFileSync(new URL('../handoff.mjs', import.meta.url), 'utf8'), { root, policy });
  const local = path.join(root, '.agents/aune-ticketing.local/handoff.mjs');
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, text, { mode: 0o600 });
  const run = (cwd, argv, input) => spawnSync(process.execPath, [local, ...argv], {
    cwd, env, input, encoding: 'utf8', timeout: 8000, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const name = 'FIXTURE-20';
  const artifact = path.join(root, 'tmp', name, 'verdict.md');
  const verdict = state => ['Problema / Objetivo', 'Alcance', 'Estado actual', 'Causa / Hipótesis vigente',
    'Solución propuesta', 'Validación esperada'].map(h => `## ${h}\n${h === 'Estado actual' ? state : 'Synthetic.'}`).join('\n\n');
  const result = ['Cambio realizado', 'Deuda técnica detectada', 'Riesgos / impacto', 'Validaciones manuales recomendadas']
    .map(h => `## ${h}\nSynthetic.`).join('\n\n');
  const check = state => {
    const r = run(root, ['check', name]);
    assert.equal(r.status, state === 'ready' ? 0 : 3, r.stderr);
    assert.equal(JSON.parse(r.stdout).state, state);
  };
  assert.equal(run(root, ['policy']).stdout, policy);
  assert.equal(run(other, ['policy']).status, 2);
  assert.equal(run(other, ['ready', name], verdict('Listo')).status, 2);
  assert.equal(run(root, ['ready', '../FIXTURE-20'], verdict('Listo')).status, 2);
  assert.equal(run(root, ['--project-binding', 'policy']).status, 2);
  check('missing');
  assert.equal(run(root, ['draft', name], verdict('Bloqueado')).status, 0);
  check('blocked');
  assert.equal(run(root, ['result', name], result).status, 2);
  assert.equal(run(root, ['ready', name], verdict('Listo')).status, 0);
  check('ready');
  assert.equal(run(root, ['result', name], result).status, 0);
  assert.equal(fs.readFileSync(path.join(path.dirname(artifact), 'result-dev.md'), 'utf8'), result + '\n');
  fs.appendFileSync(artifact, 'Edited fixture.\n');
  check('unverified');
  const outside = path.join(other, 'tmp');
  assert(!fs.existsSync(outside));
});
