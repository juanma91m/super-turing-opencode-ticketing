import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { operate, provisionReadBinding, resolveReadBinding } from '../handoff.mjs';

test('the project receipt permits only policy/check without the release profile or broker', async t => {
  const home = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ticketing-project-receipt-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const workspace = path.join(home, 'workspace');
  const root = path.join(workspace, 'product');
  const aune = path.join(workspace, 'super-turing-opencode-aune');
  const sibling = path.join(home, 'other', 'product');
  const generation = path.join(home, 'generation-a');
  const install = path.join(home, '.local/state/opencode-stack/install');
  const marker = path.join(install, 'current.json');
  const file = (name, data) => {
    fs.mkdirSync(path.dirname(name), { recursive: true, mode: 0o700 });
    fs.writeFileSync(name, typeof data === 'string' ? data : JSON.stringify(data), { mode: 0o600 });
  };
  const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, {
    cwd, env: { HOME: home, PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const cwd of [root, aune, sibling]) {
    fs.mkdirSync(cwd, { recursive: true, mode: 0o700 });
    git(cwd, 'init', '-q');
    git(cwd, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
      'commit', '--allow-empty', '-qm', 'synthetic fixture');
  }
  file(path.join(root, '.git/info/exclude'), '/tmp/\n');
  const policy = path.join(aune, 'components/workspace-context/policies/ticket-handoff.md');
  file(policy, '# Synthetic policy\n');
  const entry = path.join(home, '.opencode/bin/opencode');
  const launcher = '#!/bin/sh\nexit 99\n';
  file(entry, launcher);
  const active = gen => {
    file(marker, {
      kind: 'opencode-stack-managed-generation', generation: gen,
      entrySHA256: createHash('sha256').update(launcher).digest('hex'),
    });
    file(path.join(gen, 'complete.json'), { kind: 'data-preserving-update-complete', entry, version: '2.4.2' });
  };
  active(generation);
  const settings = path.join(generation, 'settings.json');
  file(settings, { workspace, products: ['product'] });
  const preview = await provisionReadBinding(home, root);
  assert.equal(preview.written, false);
  assert(!fs.existsSync(preview.file));
  await assert.rejects(provisionReadBinding(home, sibling), /not an approved canonical/i);
  await assert.rejects(resolveReadBinding(home, root), { code: 'ENOENT' });
  const { file: installed, written } = await provisionReadBinding(home, root, { write: true });
  assert(written);
  await assert.rejects(provisionReadBinding(home, root, { write: true }), { code: 'EEXIST' });

  // A project consumer need not see any of these files or other capabilities.
  fs.unlinkSync(settings);
  fs.rmSync(path.join(aune, '.git'), { recursive: true });
  const binding = await resolveReadBinding(home, root);
  assert.equal(binding.policy, policy);
  assert.equal(binding.broker, undefined);
  assert.equal(operate(binding, 'check', 'FIXTURE-10').state, 'missing');
  assert.throws(() => operate(binding, 'ready', 'FIXTURE-10', 'synthetic'), /policy and check only/);
  assert(!fs.existsSync(path.join(root, 'tmp')));
  await assert.rejects(resolveReadBinding(home, sibling), { code: 'ENOENT' });
  file(policy, '# Same live synthetic policy, updated\n');
  assert.equal((await resolveReadBinding(home, root)).policy, policy);
  const receipt = fs.readFileSync(installed, 'utf8');
  file(installed, { ...JSON.parse(receipt), broker: '/synthetic/unauthorized' });
  await assert.rejects(resolveReadBinding(home, root), /does not match/);
  file(installed, receipt);
  file(settings, { workspace, products: ['product'] });
  git(aune, 'init', '-q');
  // The operator must explicitly remove the old approval before enabling writes.
  await assert.rejects(provisionReadBinding(home, root, { write: true, localWrites: true }), { code: 'EEXIST' });
  fs.unlinkSync(installed);
  await provisionReadBinding(home, root, { write: true, localWrites: true });
  fs.unlinkSync(settings);
  const writer = await resolveReadBinding(home, root);
  assert.equal(writer.broker, undefined);
  assert.equal(writer.localWrites, true);
  assert.equal(operate(writer, 'check', 'FIXTURE-10').state, 'missing');
  const verdict = state => [
    'Problema / Objetivo', 'Alcance', 'Estado actual', 'Causa / Hipótesis vigente', 'Solución propuesta', 'Validación esperada',
  ].map(h => `## ${h}\n${h === 'Estado actual' ? state : 'Synthetic.'}`).join('\n\n');
  const result = [
    'Cambio realizado', 'Deuda técnica detectada', 'Riesgos / impacto', 'Validaciones manuales recomendadas',
  ].map(h => `## ${h}\nSynthetic.`).join('\n\n');
  assert.equal(operate(writer, 'draft', 'FIXTURE-10', verdict('Bloqueado')).state, 'draft');
  assert.throws(() => operate(writer, 'result', 'FIXTURE-10', result), /current ready/);
  assert(!fs.existsSync(path.join(root, 'tmp/FIXTURE-10/result-dev.md')));
  assert.equal(operate(writer, 'ready', 'FIXTURE-10', verdict('Listo')).state, 'ready');
  assert.equal(operate(writer, 'check', 'FIXTURE-10').state, 'ready');
  assert.equal(operate(writer, 'result', 'FIXTURE-10', result).file, 'tmp/FIXTURE-10/result-dev.md');
  assert.equal(fs.readFileSync(path.join(root, 'tmp/FIXTURE-10/result-dev.md'), 'utf8'), result + '\n');
  assert.equal(fs.statSync(path.join(root, 'tmp/FIXTURE-10/result-dev.md')).mode & 0o777, 0o600);
  const writeReceipt = fs.readFileSync(installed, 'utf8');
  file(installed, { ...JSON.parse(writeReceipt), writerSHA256: 'a'.repeat(64) });
  await assert.rejects(resolveReadBinding(home, root), /does not match/);
  file(installed, writeReceipt);
  const protectedFile = path.join(root, 'app.txt');
  file(protectedFile, 'preserve');
  for (const [ticket, link] of [['FIXTURE-11', fs.linkSync], ['FIXTURE-12', fs.symlinkSync]]) {
    const dest = path.join(root, 'tmp', ticket, 'verdict.md');
    fs.mkdirSync(path.dirname(dest));
    link(protectedFile, dest);
    assert.throws(() => operate(writer, 'ready', ticket, verdict('Listo')), /aliased or unsafe/);
  }
  assert.equal(fs.readFileSync(protectedFile, 'utf8'), 'preserve');
  active(path.join(home, 'generation-b'));
  await assert.rejects(resolveReadBinding(home, root), /does not match/);
});
