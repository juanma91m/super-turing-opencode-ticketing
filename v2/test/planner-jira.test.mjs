import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIRM, JIRA_WRITES, register } from '../plugins/planner-jira/guard.mjs';
import { ticketingContribution } from '../general.mjs';

const [create, edit] = JIRA_WRITES;
const site = 'https://synthetic.atlassian.net';
const generic = { cloudId: site, projectKey: 'TEST', issueType: 'Bug', summary: 'Synthetic' };

test('only direct planner proposals can reach one explicit, non-reusable confirmation per write', async () => {
  const approvals = [], hooks = {};
  let direct = { id: 'root', agent: 'planner' }, approved = false;
  await register({
    permission: { hook: (name, callback) => { hooks[name] = callback; },
      assert: request => { approvals.push(request); assert(approved, 'User refused'); } },
    tool: { hook: (name, callback) => { hooks[name] = callback; } },
    session: { get: () => direct },
  });
  for (const effect of ['allow', 'ask', 'deny']) {
    const event = { action: CONFIRM, effect };
    hooks.evaluate(event);
    assert.equal(event.effect, effect === 'deny' ? 'deny' : 'ask');
  }
  const run = (tool, input, agent = 'planner') => hooks['execute.before']({ agent, tool, input, sessionID: 'root' });
  await run('atlassian-rovo_getJiraIssue', generic);
  await assert.rejects(run(create, generic, 'master-dev'), /direct planner/);
  direct = { ...direct, parentID: 'parent' };
  await assert.rejects(run(create, generic), /Delegated/);
  delete direct.parentID;
  await assert.rejects(run(create, { ...generic, cloudId: 'https://synthetic.invalid/path' }), /Cloud site/);
  await assert.rejects(run(create, { ...generic, additional_fields: { project: 'OTHER' } }), /field edits/);
  await assert.rejects(run(edit, { cloudId: site, issueIdOrKey: '123', fields: { summary: 'Rename' } }), /issue key/);
  await assert.rejects(run(edit, { cloudId: site, issueIdOrKey: 'TEST-1', fields: { status: 'Done' } }), /field edits/);
  assert.equal(approvals.length, 0);
  await assert.rejects(run(create, generic), /User refused/);
  approved = true;
  await run(create, generic);
  await run(edit, { cloudId: site, issueIdOrKey: 'TEST-1', fields: { summary: 'Rename' } });
  assert(approvals.every(item => item.action === CONFIRM && item.save.length === 0));
  assert.equal(new Set(approvals.map(item => item.resources[0])).size, 3);
});

test('the composition keeps deny by default; opt-in admits two native actions and no generic executor', () => {
  const compose = plannerJiraWrites => {
    const agents = Object.fromEntries(['planner', 'code-reviewer', 'master-dev', 'documenter']
      .map(id => [id, { system: 'Unchanged', permissions: [{ action: 'edit', resource: '*', effect: 'deny' }] }]));
    const document = { plugins: [], permissions: [] };
    const metadata = {}, catalog = new Map();
    ticketingContribution({ server: { codemode: false }, plannerJiraWrites }).apply({
      version: 1, kind: 'general', config: '/synthetic/.config/opencode', agents, document, metadata,
      addConfig() {}, copyBundleTree() {}, addBundle() {}, appendInstructions() {}, manageTools() {},
      bundlePath: (_owner, file) => '/synthetic/' + file, readAsset: () => Buffer.alloc(0),
      closeTools: (pattern, names) => catalog.set(pattern, names),
    });
    return { agents, document, metadata, catalog };
  };
  const before = compose(false), after = compose(true);
  assert.equal(before.metadata.ticketing.mutations, false);
  assert.equal(after.metadata.ticketing.mutations, true);
  for (const role of ['code-reviewer', 'master-dev', 'documenter']) assert.deepEqual(after.agents[role], before.agents[role], role);
  assert.deepEqual(after.agents.planner.permissions.slice(before.agents.planner.permissions.length),
    [...JIRA_WRITES, CONFIRM].map(action => ({ action, resource: '*', effect: 'ask' })));
  assert.deepEqual(after.catalog.get('atlassian-rovo_*').filter(name => !before.catalog.get('atlassian-rovo_*').includes(name)), JIRA_WRITES);
  assert(after.document.plugins.includes('/synthetic/v2/plugins/planner-jira'));
  assert(after.document.permissions.some(rule => rule.action === CONFIRM && rule.effect === 'deny'));
});
