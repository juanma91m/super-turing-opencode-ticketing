import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { operate, resolve } from './handoff.mjs';

const ticketPattern = '^[A-Z][A-Z0-9_]{0,24}-[0-9]{1,12}$';
const identifier = new RegExp(ticketPattern);
const schema = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});
const tools = [
  {
    name: 'ticketing_policy', description: 'Read the shared AUNE handoff policy for this project.',
    inputSchema: schema({}), annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'ticketing_check',
    description: 'Check the local verdict for an explicitly selected ticket in this project. Returns status only, never the verdict body. Only ready permits continuing, after verifying the local plan and evidence.',
    inputSchema: schema({ ticket: { type: 'string', pattern: ticketPattern } }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];
const text = value => ({ content: [{ type: 'text', text: value }] });
const denied = () => ({
  ...text('Ticketing could not verify the exact project root, ticket, or local artifact. No action taken.'), isError: true,
});

async function main([root, ...extra]) {
  // The workspace must match the server's physical launch cwd. The CLI does
  // not grant authority from MCP arguments or model-provided root paths.
  assert(extra.length === 0 && root === process.cwd() && fs.realpathSync(root) === root);
  const home = os.homedir();
  const binding = await resolve(home, root);
  assert(binding.root === root);
  const server = new Server({ name: 'super-turing-ticketing-reader', version: '0.1.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const args = params.arguments ?? {};
      const keys = Object.keys(args);
      const isPolicy = params.name === 'ticketing_policy' && keys.length === 0;
      const isCheck = params.name === 'ticketing_check' && keys.length === 1 && keys[0] === 'ticket' &&
        typeof args.ticket === 'string' && !args.ticket.includes('\n') && !args.ticket.includes('\r') && identifier.test(args.ticket);
      if (!(isPolicy || isCheck)) return denied();
      const current = await resolve(home, root);
      if (current.root !== root) return denied();
      if (isPolicy) return text(fs.readFileSync(current.policy, 'utf8'));
      return text(JSON.stringify(operate(current, 'check', args.ticket)));
    } catch {
      return denied();
    }
  });
  await server.connect(new StdioServerTransport());
}

main(process.argv.slice(2)).catch(() => {
  console.error('Ticketing MCP refused: expected physical canonical product root as the server cwd.');
  process.exitCode = 2;
});
