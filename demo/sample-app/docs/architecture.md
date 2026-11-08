# Architecture

- One Vue app, no router: `App.vue` switches between views.
- `src/auth/session.ts` holds the current user in a ref. It is fake: no network.
- `src/utils` holds pure helpers. Components import them directly.
- Dates are stored as ISO strings (`yyyy-mm-dd`) and formatted only for display.
