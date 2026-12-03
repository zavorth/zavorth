'use strict';

const { registerMeetingPlugin } = require('../meeting-adapter-host.cjs');

function register(context) {
  return registerMeetingPlugin(context, 'teams-meetings');
}

module.exports = { register };
