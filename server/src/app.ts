import Fastify, { type FastifyReply } from 'fastify';
import type { ErrorResult } from '../../shared/api.ts';
import { ServiceError } from './errors.ts';
import { type FilterQuery, parseFilter } from './filter.ts';
import type { Importer } from './importer.ts';
import type { Services } from './services.ts';

type PositionQuery = { Querystring: { fen?: string } & FilterQuery };

export function buildApp({ explore, evaluate }: Services, importer: Importer) {
  const app = Fastify();

  app.get<PositionQuery>('/api/explorer', (request, reply) =>
    explore(request.query.fen, parseFilter(request.query), abortedWhenClosed(reply)),
  );
  app.get<PositionQuery>('/api/engine', (request, reply) =>
    evaluate(request.query.fen, abortedWhenClosed(reply)),
  );

  app.get<{ Querystring: { player?: string } }>('/api/chesscom', (request) =>
    importer.status(request.query.player),
  );
  app.post('/api/chesscom/import', (request) => importer.start(request.body));
  app.post('/api/chesscom/cancel', () => {
    importer.cancel();
    return {};
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ServiceError) {
      const result: ErrorResult = { code: error.code, message: error.message };
      return reply.status(error.status).send(result);
    }
    // The client has gone, so there is nobody to answer.
    if (reply.raw.destroyed) return reply.hijack();
    console.error(error);
    return reply.status(500).send({ message: 'Something went wrong on the server.' });
  });

  return app;
}

/** Stops work for positions the user has already moved past. */
function abortedWhenClosed(reply: FastifyReply): AbortSignal {
  const controller = new AbortController();
  reply.raw.once('close', () => controller.abort());
  return controller.signal;
}
