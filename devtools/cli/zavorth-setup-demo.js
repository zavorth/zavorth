"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const ZavorthSetupDemoReadinessService_js_1 = require("../services/ZavorthSetupDemoReadinessService.js");
const args = process.argv.slice(2);
const service = new ZavorthSetupDemoReadinessService_js_1.ZavorthSetupDemoReadinessService();
const snapshot = service.buildSnapshot();
if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
}
else {
    process.stdout.write(service.renderText(snapshot));
}
//# sourceMappingURL=zavorth-setup-demo.js.map