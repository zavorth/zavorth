#!/usr/bin/env tsx
import { ZavorthProviderCapabilityCatalogService } from '../src/domain/providers/application/services/ZavorthProviderCapabilityCatalogService.ts.js';

const asJson = process.argv.includes('--json');
const service = new ZavorthProviderCapabilityCatalogService();
const snapshot = service.buildSnapshot();

if (asJson) {
  console.log(JSON.stringify(snapshot, null, 2));
} else {
  console.log(service.renderText(snapshot));
}

if (snapshot.status === 'blocked') {
  process.exitCode = 1;
}
