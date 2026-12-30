import Fastify from 'fastify';

export interface AppConfig {
  lichessToken: string | undefined;
}

export function buildApp(config: AppConfig) {
  const app = Fastify();

  // Reports only whether a token exists; the token itself must never reach the client.
  app.get('/api/health', async () => ({
    ok: true,
    lichessTokenConfigured: Boolean(config.lichessToken),
  }));

  return app;
}
