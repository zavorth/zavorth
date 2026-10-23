#!/usr/bin/env node
import { ZavorthControlSetupChecklistService } from '../src/services/ZavorthControlSetupChecklistService.js';

const args = process.argv.slice(2);
const service = new ZavorthControlSetupChecklistService();
const snapshot = service.buildSnapshot();

if (args.includes('--json')) {
  console.log(JSON.stringify(snapshot, null, 2));
} else {
  console.log(service.renderText(snapshot));
}
