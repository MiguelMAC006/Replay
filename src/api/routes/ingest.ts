import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { ingest } from '../controllers/ingest.js';

export const ingestRoutes = async (app: FastifyInstance, { pool }: { pool: pg.Pool }) => {
  // Keep the raw body byte-exact: it is stored as-is and signed by the sender. Scoped to this plugin.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'string' }, (_request, body, done) => done(null, body));
  app.post('/in/:endpointId', ingest(pool));
};
