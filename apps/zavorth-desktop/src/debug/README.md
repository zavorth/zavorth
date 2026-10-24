# Zavorth Desktop Diagnostics

Internal development diagnostic hooks for tracing render behavior and nanostores reactivity churn:

- `window.__RENDER_COUNTS__`: Tracks component re-renders classified by props, hook state, context, and wasted renders.
- `window.__ATOM_CHURN__`: Tracks notifications and wasted value emissions across reactive state stores.
- `window.__PERF_LIVE__`: Real-time interaction profiler measuring FPS, frame timings, and long frames during gestures.
- `window.__RIGHT_PANE_PERF__`: Targeted performance metrics for workspace panes and virtualized tree views.
