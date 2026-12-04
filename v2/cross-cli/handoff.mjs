// Local-only handoff adapter. Calls the existing reviewed broker with fixed verbs.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const core = fileURLToPath(new URL('../../../opencode-stack', import.meta.url));
const policyPath = 'components/workspace-context/policies/ticket-handoff.md';
const names = ['verdict.md', 'result-dev.md'];
const sections = ['Problema / Objetivo', 'Alcance', 'Estado actual', 'Causa / Hipótesis vigente', 'Solución propuesta', 'Validación esperada'];
const resultSections = ['Cambio realizado', 'Deuda técnica detectada', 'Riesgos / impacto', 'Validaciones manuales recomendadas'];
const stamp = /^<!-- ticketing-base:([0-9a-f]{40}|[0-9a-f]{64}) body:([0-9a-f]{64}) -->$/gm;
const footer = /^<!-- ticketing-base:[^\r\n]* -->\r?$/gm;
const limit = 64 * 1024;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const kind = 'aune-ticketing-policy-check-v1';
const writeKind = 'aune-ticketing-local-writes-v1';
const entrypoint = fileURLToPath(import.meta.url);
// Replaced only by the owner exporter for a workspace-local copy.
const workspaceBinding = null; // workspace-binding-slot
const bindingDirectory = home => path.join(home, '.local/state/opencode-stack/install/ticketing-projects');
const projectBindingFile = (home, root) => path.join(bindingDirectory(home), `${sha256(root)}.json`);
const env = home => ({ HOME: home, PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0', PYTHONDONTWRITEBYTECODE: '1' });

function git(root, home, args, statuses = [0]) {
  // Only capture stdout. Node's default stdin socket can report EPERM in
  // Codex's offline sandbox even when Git itself exits successfully.
  const r = spawnSync('/usr/bin/git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null',
    '-c', 'core.excludesFile=/dev/null', ...args], {
    cwd: root, env: env(home), stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 8000,
  });
  assert(!r.error && statuses.includes(r.status), 'Could not verify local Git state');
  return r.stdout.trim();
}

function canonicalRoot(home, cwd) {
  const root = git(cwd, home, ['rev-parse', '--show-toplevel']);
  assert(path.isAbsolute(root) && fs.realpathSync(root) === root, 'Expected a physical project root');
  return root;
}

function policyFile(workspace) {
  const policy = path.join(workspace, 'super-turing-opencode-aune', policyPath);
  assert(fs.realpathSync(policy) === policy, 'AUNE policy is not available at its canonical checkout');
  const info = fs.lstatSync(policy);
  assert(info.isFile() && info.nlink === 1 && info.uid === process.getuid() && !(info.mode & 0o002) && info.size < limit,
    'Unsafe AUNE policy');
  return policy;
}

async function releaseBinding(home, coreDir) {
  const { ownedFile, readActiveRelease } = await import(pathToFileURL(path.join(coreDir, 'v2/install/active-release.mjs')));
  const active = readActiveRelease(home);
  return { ...active, ownedFile, read: file => JSON.parse(fs.readFileSync(ownedFile(file), 'utf8')) };
}

function reviewedProduct(home, cwd, settings) {
  const workspace = settings.workspace;
  assert(typeof workspace === 'string' && path.isAbsolute(workspace) && fs.realpathSync(workspace) === workspace &&
    Array.isArray(settings.products) && settings.products.every(x => /^[a-z][a-z0-9-]*$/.test(x)),
  'Expected a reviewed AUNE workspace');
  const root = canonicalRoot(home, cwd);
  assert(settings.products.some(x => root === path.join(workspace, x)),
     'Not an approved canonical AUNE Git root; no handoff activated');
  const aune = path.join(workspace, 'super-turing-opencode-aune');
  assert(canonicalRoot(home, aune) === aune,
     'AUNE policy is not available at its canonical checkout');
  return { home, root, policy: policyFile(workspace) };
}

export async function resolve(home, cwd, coreDir = core) {
  const { generation, ownedFile, read } = await releaseBinding(home, coreDir);
  const project = reviewedProduct(home, cwd, read(path.join(generation, 'settings.json')));
  const cfg = path.join(generation, 'profiles/private/home/.config/opencode');
  const guard = read(path.join(cfg, 'opencode.json')).plugins.filter(x => x?.package?.endsWith('/general/plugins/access'));
  assert(guard.length === 1, 'Missing published broker integrity policy');
  for (const rel of ['scripts/planner_shell.py', 'scripts/jira_helper.sh', 'scripts/jira_api_read.py', 'planner-helpers/ticketing.json']) {
    const file = path.join(cfg, rel);
    assert(sha256(fs.readFileSync(ownedFile(file))) === guard[0].options?.pinned?.[file],
      'Published Ticketing broker differs from its pin');
  }
  const declaration = read(path.join(cfg, 'planner-helpers/ticketing.json')).jira;
  assert(declaration.path === 'scripts/jira_helper.sh' && declaration.metadata_scope === 'tmp' &&
    declaration.verbs?.verdict && declaration.verbs?.write, 'Unsupported broker declaration');
  return { ...project, broker: path.join(cfg, 'scripts/planner_shell.py') };
}

function privateDirectory(dir) {
  const st = fs.lstatSync(dir);
  assert(st.isDirectory() && st.uid === process.getuid() && (st.mode & 0o777) === 0o700 &&
    fs.realpathSync(dir) === dir, 'Expected physical private binding directory');
}

// Operator-only provisioning. The sandboxed consumer never reads settings.json,
// opencode.json, the AUNE Git metadata, or any raw Jira/broker executable.
export async function provisionReadBinding(home, cwd, { write = false, localWrites = false, agySettings = false, coreDir = core } = {}) {
  const { generation, receiptVersion, ownedFile, read } = await releaseBinding(home, coreDir);
  const { root, policy } = reviewedProduct(home, cwd, read(path.join(generation, 'settings.json')));
  assert(path.resolve(cwd) === root, 'Provision from the exact product root');
  const file = projectBindingFile(home, root);
  const receipt = localWrites
    ? { kind: writeKind, generation, receiptVersion, root, writerSHA256: sha256(fs.readFileSync(ownedFile(entrypoint))) }
    : { kind, generation, receiptVersion, root };
  const files = [
    file, policy, entrypoint, path.join(coreDir, 'v2/install/active-release.mjs'),
    path.join(home, '.local/state/opencode-stack/install/current.json'),
    path.join(home, '.opencode/bin/opencode'), path.join(generation, 'complete.json'),
  ];
  assert(files.every(value => !/[()\r\n]/.test(value) && path.isAbsolute(value)), 'Unsafe exact permission path');
  const agySessionSettings = { permissions: { allow: files.map(value => `read_file(${value})`) } };
  const settingsFile = file.replace(/\.json$/, '.agy-settings.json');
  if (write) {
    const directory = bindingDirectory(home);
    privateDirectory(path.dirname(directory));
    try { fs.mkdirSync(directory, { mode: 0o700 }); }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    privateDirectory(directory);
    // Do not overwrite an existing approval or silently renew after an update.
    const content = JSON.stringify(receipt) + '\n';
    fs.writeFileSync(file, content, { flag: 'wx', mode: 0o600 });
    if (agySettings) {
      try { fs.writeFileSync(settingsFile, JSON.stringify(agySessionSettings) + '\n', { flag: 'wx', mode: 0o600 }); }
      catch (error) {
        if (fs.readFileSync(ownedFile(file), 'utf8') === content) fs.unlinkSync(file);
        throw error;
      }
    }
  }
  return { file, policy, receipt, written: write, settingsFile, agySessionSettings };
}

export async function resolveReadBinding(home, cwd, coreDir = core) {
  const { generation, receiptVersion, ownedFile } = await releaseBinding(home, coreDir);
  const root = canonicalRoot(home, cwd);
  const file = ownedFile(projectBindingFile(home, root));
  const info = fs.statSync(file);
  assert((info.mode & 0o777) === 0o600 && info.size < 4096, 'Unsafe project binding receipt');
  const receipt = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (receipt?.kind === writeKind) {
    const writerSHA256 = sha256(fs.readFileSync(ownedFile(entrypoint)));
    assert.deepEqual(receipt, { kind: writeKind, generation, receiptVersion, root, writerSHA256 },
      'Writable project binding does not match the active release and writer');
    return { home, root, policy: policyFile(path.dirname(root)), localWrites: true };
  }
  assert.deepEqual(receipt, { kind, generation, receiptVersion, root }, 'Project binding does not match the active release');
  return { home, root, policy: policyFile(path.dirname(root)), readOnly: true };
}

function resolveWorkspaceBinding(home, cwd) {
  const { root, policy, policySHA256, engineSHA256 } = workspaceBinding;
  assert(path.isAbsolute(root) && canonicalRoot(home, cwd) === root, 'Local handoff is not enrolled for this project');
  const target = path.join(root, '.agents/aune-ticketing.local/handoff.mjs');
  assert(entrypoint === target && fs.realpathSync(target) === target, 'Local handoff must run from its canonical installed path');
  const st = fs.lstatSync(target);
  assert(st.isFile() && st.uid === process.getuid() && st.nlink === 1 && !(st.mode & 0o022), 'Unsafe local handoff executable');
  assert(typeof policy === 'string' && Buffer.byteLength(policy) < limit && sha256(policy) === policySHA256 &&
    /^[a-f0-9]{64}$/.test(engineSHA256), 'Invalid policy snapshot');
  return { home, root, embeddedPolicy: policy, localWrites: true };
}

function contentSections(markdown) {
  const headings = [...markdown.matchAll(/^#{1,6}[ \t]+(.+?)[ \t]*\r?$/gm)];
  const contents = new Map();
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    contents.set(h[1], contents.has(h[1]) ? '' : markdown.slice(h.index + h[0].length, headings[i + 1]?.index).trim());
  }
  return contents;
}

function readState(body) {
  const firstLine = body.get('Estado actual')?.split(/\r?\n/)[0].trim() ?? '';
  if (/\bbloquead[oa]\b/i.test(firstLine)) return 'blocked';
  if (/^(?:Estado:\s*)?borrador\b/i.test(firstLine)) return 'draft';
  if (/^(?:Estado:\s*)?listo[.]?$/i.test(firstLine)) return 'candidate';
  return 'unknown';
}

export function inspectVerdict(text, head) {
  if (text === undefined) return 'missing';
  const unstamped = text.replace(footer, '').trimEnd();
  const body = contentSections(unstamped);
  const legacyValidation = 'Criterios de aceptación y validación esperada';
  if (!sections.every(name => body.get(name) || (name === 'Validación esperada' &&
    !body.has(name) && body.get(legacyValidation)))) return 'incomplete';
  const state = readState(body);
  if (state === 'blocked' || state === 'draft') return state;
  if (state !== 'candidate' || !body.has('Validación esperada')) return 'unverified';
  const markers = [...text.matchAll(stamp)];
  if (markers.length !== 1 || text.match(footer)?.length !== 1 || !text.trimEnd().endsWith(markers[0][0])) return 'unverified';
  const [, base, digest] = markers[0];
  return base === head && digest === sha256(unstamped) ? 'ready' : 'stale';
}

function safeTarget(binding, ticket, name) {
  assert(/^[A-Z][A-Z0-9_]{0,24}-[0-9]{1,12}$/.test(ticket) && names.includes(name), 'Expected a concrete, literal ticket ID');
  const rel = path.join('tmp', ticket, name);
  const target = path.join(binding.root, rel);
  for (const file of [path.join(binding.root, 'tmp'), path.dirname(target), target]) {
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (st) assert(st.uid === process.getuid() && fs.realpathSync(file) === file &&
      (file === target ? st.isFile() && st.nlink === 1 && st.size <= limit : st.isDirectory()),
    'Ticket path is aliased or unsafe');
  }
  assert(!git(binding.root, binding.home, ['ls-files', '--', path.dirname(rel)]),
    'Ticket directory contains tracked files; no handoff write');
  const ignored = git(binding.root, binding.home, ['check-ignore', '--no-index', '--', rel], [0, 1]);
  assert(ignored === rel, 'Ticket artifacts must be ignored locally by Git');
  return target;
}

// Linux descriptor-relative paths: do not follow a replaced tmp or ticket
// symlink, and never write through an existing inode. Only this entrypoint
// exposes the sink, after checking the receipt, Git and transition.
function writeLocalArtifact(root, ticket, name, content) {
  const fdPath = fd => `/proc/self/fd/${fd}`;
  const directory = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
  const child = (fd, name) => {
    const target = path.join(fdPath(fd), name);
    try { fs.mkdirSync(target, { mode: 0o700 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    const opened = fs.openSync(target, directory);
    if (fs.fstatSync(opened).uid === process.getuid()) return opened;
    fs.closeSync(opened);
    throw new Error('Wrong local Ticketing directory owner');
  };
  const rootFd = fs.openSync(root, directory);
  try {
    const tmpFd = child(rootFd, 'tmp');
    try {
      const ticketFd = child(tmpFd, ticket);
      try {
        const target = path.join(fdPath(ticketFd), name);
        const scratch = path.join(fdPath(ticketFd), `.handoff-${randomBytes(16).toString('hex')}`);
        const checkExisting = () => {
          const st = fs.lstatSync(target, { throwIfNoEntry: false });
          assert(!st || (st.isFile() && st.uid === process.getuid() && st.nlink === 1 && st.size <= limit),
            'Unsafe local Ticketing artifact');
        };
        checkExisting();
        const fd = fs.openSync(scratch, 'wx', 0o600);
        try {
          try {
            fs.writeFileSync(fd, content, 'utf8');
            fs.fsyncSync(fd);
          } finally { fs.closeSync(fd); }
          checkExisting();
          fs.renameSync(scratch, target);
        } finally {
          try { fs.unlinkSync(scratch); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
      } finally { fs.closeSync(ticketFd); }
    } finally { fs.closeSync(tmpFd); }
  } finally { fs.closeSync(rootFd); }
}

export function operate(binding, action, ticket, supplied) {
  assert(!binding.readOnly || action === 'check', 'Project binding permits policy and check only');
  const name = action === 'result' ? names[1] : names[0];
  const target = safeTarget(binding, ticket, name);
  const head = git(binding.root, binding.home, ['rev-parse', '--verify', 'HEAD']);
  if (action === 'check') {
    const state = inspectVerdict(fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : undefined, head);
    return { state, file: path.relative(binding.root, target) };
  }
  assert(typeof supplied === 'string' && Buffer.byteLength(supplied) <= limit - 160 && !supplied.includes('\0'),
    'Expected bounded Markdown over stdin');
  assert(!/<private>|-----BEGIN [^\r\n]*PRIVATE KEY-----/i.test(supplied), 'Sensitive content refused');
  let content = supplied.replace(footer, '').trimEnd();
  const headings = contentSections(content);
  if (action === 'draft' || action === 'ready') {
    assert(sections.every(s => headings.get(s)), 'Required verdict sections missing');
    const state = inspectVerdict(content, head);
    if (action === 'ready') {
      assert(readState(headings) === 'candidate', 'Only a verdict explicitly marked Listo can be finalized');
      content += `\n\n<!-- ticketing-base:${head} body:${sha256(content)} -->`;
      assert(inspectVerdict(content, head) === 'ready');
    } else {
      assert(['draft', 'blocked'].includes(state), 'Use a draft or blocked state for the draft operation');
    }
  } else {
    assert(action === 'result' && resultSections.every(s => headings.get(s)), 'Required implementation result sections missing');
    const verdict = safeTarget(binding, ticket, 'verdict.md');
    assert(inspectVerdict(fs.existsSync(verdict) ? fs.readFileSync(verdict, 'utf8') : undefined, head) === 'ready',
      'A current ready verdict is required before recording implementation');
  }
  if (binding.localWrites) {
    writeLocalArtifact(binding.root, ticket, name, content + '\n');
  } else {
    const args = action === 'result' ? ['write', ticket, '--file=result-dev.md'] : ['verdict', ticket];
    const write = spawnSync('/usr/bin/python3', ['-B', binding.broker, 'helper', 'jira', ...args, '--content=' + content], {
      cwd: binding.root, env: env(binding.home), timeout: 10000, stdio: 'ignore',
    });
    assert(!write.error && write.status === 0, 'Approved local Ticketing broker refused the write (no fallback)');
  }
  assert(fs.readFileSync(safeTarget(binding, ticket, name), 'utf8') === content + '\n',
    'Could not confirm the handoff bytes after writing');
  return { state: action, file: path.relative(binding.root, target) };
}

async function main(args) {
  const mode = args[0] === '--project-binding';
  const [action, ticket, ...extra] = mode ? args.slice(1) : args;
  assert(extra.length === 0 && ['policy', 'check', 'draft', 'ready', 'result'].includes(action) &&
    (action === 'policy' ? ticket === undefined : ticket !== undefined),
  'Usage: node handoff.mjs [--project-binding] policy | (check|draft|ready|result) TICKET');
  assert(!workspaceBinding || !mode, 'Workspace-local handoff does not accept an external binding');
  const binding = workspaceBinding
    ? resolveWorkspaceBinding(os.homedir(), process.cwd())
    : await (mode ? resolveReadBinding : resolve)(os.homedir(), process.cwd());
  assert(!binding.readOnly || ['policy', 'check'].includes(action), 'Project binding permits policy and check only');
  if (action === 'policy') {
    process.stdout.write(binding.embeddedPolicy ?? fs.readFileSync(binding.policy, 'utf8'));
    return;
  }
  let payload;
  if (['draft', 'ready', 'result'].includes(action)) {
    const chunks = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      assert(size <= limit, 'Markdown input too large');
      chunks.push(chunk);
    }
    payload = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  }
  const output = operate(binding, action, ticket, payload);
  console.log(JSON.stringify(output));
  if (action === 'check' && output.state !== 'ready') process.exitCode = 3;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    console.error(`Ticketing: ${error.name === 'AssertionError' ? error.message : 'scope, policy or local artifact unavailable'}`);
    process.exitCode = 2;
  });
}
