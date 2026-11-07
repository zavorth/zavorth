import type { PluginContext } from '@zavorth/plugin-sdk'

import { PersonasWorkspace } from '../../app/personas'

export default {
  id: 'zavorth-personas',
  name: 'Personas',
  description:
    'Personas — the native roster, home, habits, circles, and Forge surface. Ships with the app; disable here if unwanted.',
  register(ctx: PluginContext) {
    ctx.register({
      id: 'personas-pane',
      area: 'panes',
      title: 'Personas',
      data: {
        placement: 'left',
        width: '320px',
        collapsible: true,
      },
      render: () => <PersonasWorkspace />,
    })
  },
}
