'use strict';

const { registerMeetingPlugin } = require('../meeting-adapter-host.cjs');

function register(context) {
  return registerMeetingPlugin(context, 'zoom-meetings');
}

module.exports = { register };
