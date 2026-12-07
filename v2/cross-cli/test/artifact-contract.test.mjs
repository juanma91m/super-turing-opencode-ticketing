import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { renderArtifactContract } from '../render-artifact-contract.mjs';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const canonical = read('../../../skills/workflow-ticket-handoff/SKILL.md');
const inputs = {
  helper: read('../handoff.mjs'),
  skill: read('../aune-ticketing/SKILL.md'),
  command: read('../../../commands/ticket-verdict.md'),
};

test('native command, external skill and self-contained helper match canonical headings', () => {
  assert.deepEqual(renderArtifactContract(canonical, inputs), inputs);
});

test('regeneration repairs headings without changing gates, transport or optional sections', () => {
  const stale = {
    helper: inputs.helper.replace("'Problema / Objetivo'", "'Encabezado viejo'"),
    skill: inputs.skill.replace('`Deuda técnica detectada`', '`Encabezado viejo`'),
    command: inputs.command.replace('- Validación esperada\n', '- Encabezado viejo\n'),
  };
  assert.deepEqual(renderArtifactContract(canonical, stale), inputs);
  assert.throws(() => renderArtifactContract(canonical.replace('  - `Alcance`', '  - `Problema / Objetivo`'), inputs), /duplicate/);
  assert.throws(() => renderArtifactContract(canonical, { ...inputs,
    helper: inputs.helper + "\nconst sections = ['extra'];\n" }), /one derived/);
});
