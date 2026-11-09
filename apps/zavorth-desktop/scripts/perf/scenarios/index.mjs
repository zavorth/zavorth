import coldStart from './cold-start.mjs'
import firstToken from './first-token.mjs'
import idleCost from './idle-cost.mjs'
import keystroke from './keystroke.mjs'
import liveWindow from './live-window.mjs'
import multitab from './multitab.mjs'
import profileSwitch from './profile-switch.mjs'
import renderChurn from './render-churn.mjs'
import rightPane from './right-pane.mjs'
import sessionLoad from './session-load.mjs'
import sessionSwitch from './session-switch.mjs'
import streamHistory from './stream-history.mjs'
import stream from './stream.mjs'
import submit from './submit.mjs'
import transcript from './transcript.mjs'

export const SCENARIOS = {
  [stream.name]: stream,
  [streamHistory.name]: streamHistory,
  [keystroke.name]: keystroke,
  [transcript.name]: transcript,
  [multitab.name]: multitab,
  [liveWindow.name]: liveWindow,
  [renderChurn.name]: renderChurn,
  [rightPane.name]: rightPane,
  [idleCost.name]: idleCost,
  [coldStart.name]: coldStart,
  [firstToken.name]: firstToken,
  [submit.name]: submit,
  [sessionLoad.name]: sessionLoad,
  [sessionSwitch.name]: sessionSwitch,
  [profileSwitch.name]: profileSwitch
}

export const CI_SCENARIOS = Object.values(SCENARIOS)
  .filter(scenario => scenario.tier === 'ci')
  .map(scenario => scenario.name)
