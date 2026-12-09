import { Plugin } from '@opencode/plugin';
import { register } from './guard.mjs';

export default Plugin.define({ id: 'opencode-ticketing.planner-jira', setup: register });
