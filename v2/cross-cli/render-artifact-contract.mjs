// Owner-side only: regenerate the required headings, not permissions, states,
// or the native entrypoints. The workspace helper stays self-contained.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const canonical = new URL('../../skills/workflow-ticket-handoff/SKILL.md', import.meta.url);
const consumers = {
  helper: new URL('./handoff.mjs', import.meta.url),
  skill: new URL('./aune-ticketing/SKILL.md', import.meta.url),
  command: new URL('../../commands/ticket-verdict.md', import.meta.url),
};

function fields(markdown, anchor) {
  const parts = markdown.split(anchor + '\n');
  assert(parts.length === 2, 'Expected one canonical section: ' + anchor);
  const rows = parts[1].match(/^(?:  - `[^`\r\n]+`\n)+/)?.[0];
  assert(rows, 'Expected a contiguous list of required headings');
  const names = [...rows.matchAll(/^  - `([^`\r\n]+)`$/gm)].map(row => row[1]);
  assert(names.length >= 2 && names.length === new Set(names).size && names.every(name =>
    name === name.trim() && !/[\u0000-\u001f\u007f\\]/.test(name)), 'Invalid or duplicate artifact heading');
  return names;
}

function replaceOne(text, pattern, render) {
  let count = 0;
  const output = text.replace(pattern, (...args) => { count++; return render(...args); });
  assert.equal(count, 1, 'Expected one derived artifact-heading block: ' + pattern);
  return output;
}

export function renderArtifactContract(markdown, { helper, skill, command }) {
  const verdict = fields(markdown, '- `verdict.md` debe incluir al menos:');
  const result = fields(markdown, '- Al terminar la implementacion, el implementador debe dejar `tmp/<ticket>/result-dev.md` con al menos:');
  const inJS = names => `[${names.map(name => `'${name.replaceAll("'", "\\'")}'`).join(', ')}]`;
  const inMarkdown = names => names.map(name => `\`${name}\``).join(', ');
  helper = replaceOne(helper, /^const sections = \[.*\];$/gm, () => `const sections = ${inJS(verdict)};`);
  helper = replaceOne(helper, /^const resultSections = \[.*\];$/gm, () => `const resultSections = ${inJS(result)};`);
  skill = replaceOne(skill, /^(.*`draft TICKET` con las secciones del contrato Ticketing: )`[^`\n]+`(?:, `[^`\n]+`)*(\. .*)$/gm,
    (_line, start, rest) => `${start}${inMarkdown(verdict)}${rest}`);
  skill = replaceOne(skill, /^(.*`result TICKET` con )`[^`\n]+`(?:, `[^`\n]+`)* y `[^`\n]+`(\. .*)$/gm,
    (_line, start, rest) => `${start}${inMarkdown(result.slice(0, -1))} y \`${result.at(-1)}\`${rest}`);
  command = replaceOne(command, /^(Secciones del veredicto \(archivo solo con handoff activo\):\n)(?:- .+\n)+/gm,
    (_line, start) => start + verdict.map(name => `- ${name}\n`).join(''));
  return { helper, skill, command };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [action, name, ...extra] = process.argv.slice(2);
  assert(!extra.length && (action === 'check' && name === undefined ||
    action === 'render' && Object.hasOwn(consumers, name)),
  'Usage: render-artifact-contract.mjs check | render (helper|skill|command)');
  const inputs = Object.fromEntries(Object.entries(consumers).map(([key, file]) => [key, fs.readFileSync(file, 'utf8')]));
  const rendered = renderArtifactContract(fs.readFileSync(canonical, 'utf8'), inputs);
  if (action === 'render') process.stdout.write(rendered[name]);
  else for (const key of Object.keys(consumers)) {
    if (rendered[key] !== inputs[key]) {
      console.error(`Ticketing artifact headings out of sync: ${key}`);
      process.exitCode = 3;
    }
  }
}
