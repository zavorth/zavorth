import { readFromDisk, declaredButUnread } from './genuinely-unused-package.js';
import { describe, concretely, HINT } from './prose-not-a-type.js';

console.log(
  String(readFromDisk('x')),
  declaredButUnread,
  describe('probe'),
  String(concretely(2)),
  HINT,
);