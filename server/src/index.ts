// The Worker's entry point: only the default export (the routes are in app.ts).

import type { Env } from './env';
import { createApp } from './app';

const app = createApp();

export default {
  fetch: (req: Request, env: Env) => app.fetch(req, env),
  scheduled: (event: ScheduledController, env: Env) => app.scheduled(event, env),
} satisfies ExportedHandler<Env>;
