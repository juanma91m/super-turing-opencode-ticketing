// Run by the operator, not the agent. Dry-run unless --write is explicit.
import os from 'node:os';
import { provisionReadBinding } from './handoff.mjs';

const args = process.argv.slice(2);
if (new Set(args).size !== args.length || args.some(a => !['--write', '--local-writes', '--agy-settings'].includes(a))) {
  console.error('Run from the exact approved Git root: node provision-read-binding.mjs [--local-writes] [--agy-settings] [--write]');
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(await provisionReadBinding(os.homedir(), process.cwd(), {
      write: args.includes('--write'), localWrites: args.includes('--local-writes'), agySettings: args.includes('--agy-settings'),
    })));
  } catch (error) {
    const reason = error.code === 'EEXIST' ? 'binding already exists; no replacement made' : 'project or release could not be verified';
    console.error(`Ticketing: ${reason}.`);
    process.exitCode = 2;
  }
}
