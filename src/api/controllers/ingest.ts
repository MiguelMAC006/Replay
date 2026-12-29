import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { findEndpoint } from '../../db/models/endpoints.js';
import { insertEvent } from '../../db/models/events.js';
import * as view from '../views/ingest.js';

type IngestRequest = FastifyRequest<{ Params: { endpointId: string }; Body: string | undefined }>;

const readExternalId = (body: string): string | undefined => {
  try {
    const parsed: unknown = JSON.parse(body);
    const id = (parsed as { id?: unknown } | null)?.id;
    return typeof id === 'string' && id !== '' ? id : undefined;
  } catch {
    return undefined;
  }
};

// SPEC §6.1. Week 1 skips the signature check and the queue job (SPEC §11).
export const ingest = (pool: pg.Pool) => async (request: IngestRequest, reply: FastifyReply) => {
  const { endpointId } = request.params;
  const endpoint = z.uuid().safeParse(endpointId).success ? await findEndpoint(pool, endpointId) : undefined;
  if (!endpoint) return reply.code(404).send(view.error('unknown endpoint'));

  const body = request.body ?? '';
  const externalId = readExternalId(body);
  if (!externalId) return reply.code(400).send(view.error('body must be JSON with a string "id"'));

  const eventId = await insertEvent(pool, { endpointId, externalId, headers: request.headers, body });
  return reply.code(200).send(eventId ? view.accepted() : view.duplicate());
};
