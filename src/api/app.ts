import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type pg from 'pg';
import { ingestRoutes } from './routes/ingest.js';

export type AppDeps = {
  pool: pg.Pool;
  logger?: FastifyServerOptions['logger'];
};

export const BODY_LIMIT_BYTES = 256 * 1024;

export const buildApp = ({ pool, logger = true }: AppDeps): FastifyInstance => {
  const app = Fastify({
    bodyLimit: BODY_LIMIT_BYTES,
    logger:
      logger === true
        ? {
            // SPEC §9: never log secrets.
            redact: ['req.headers.authorization', 'req.headers["x-replay-signature"]'],
          }
        : logger,
  });

  app.get('/health', async (_request, reply) => {
    await pool.query('SELECT 1');
    return reply.send({ status: 'ok' });
  });

  app.register(ingestRoutes, { pool });

  return app;
};
