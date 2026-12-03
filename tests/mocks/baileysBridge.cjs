'use strict';

/**
 * Jest's CommonJS runtime refuses to require ESM; the pinned Node 22/24
 * releases provide native require(esm). The first-party WhatsApp plugin is
 * plain CommonJS and requires this package directly, so load the real ESM
 * build through Node's own loader instead of a behavioural mock.
 */

const path = require('node:path');
const { createRequire } = require('node:module');

const nativeRequire = createRequire(path.join(process.cwd(), 'package.json'));

module.exports = nativeRequire('@whiskeysockets/baileys');
