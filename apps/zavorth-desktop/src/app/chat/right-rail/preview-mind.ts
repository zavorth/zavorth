import { $busy } from '@/store/session'

import { nudgeOverlay } from './preview-nudge'

let isCurrentTurnBusy = $busy.get()

$busy.subscribe(isBusy => {
  if (isBusy === isCurrentTurnBusy) {
    return
  }

  isCurrentTurnBusy = isBusy
  nudgeOverlay(isBusy ? 'think' : 'rest')
})
