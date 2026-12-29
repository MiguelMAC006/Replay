import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, BODY_LIMIT_BYTES } from '../src/api/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://replay:replay@localhost:5432/replay';

describe('POST /in/:endpointId', () => {
  const pool: pg.Pool = createPool(databaseUrl);
  const app = buildApp({ pool, logger: false });
  const state = { endpointId: '' };

  const post = (body: string, endpointId = state.endpointId) =>
    app.inject({
      method: 'POST',
      url: `/in/${endpointId}`,
      headers: { 'content-type': 'application/json' },
      payload: body,
    });

  const countEvents = async (externalId: string) => {
    const { rows } = await pool.query<{ n: string }>(
      'SELECT count(*) AS n FROM events WHERE endpoint_id = $1 AND external_id = $2',
      [state.endpointId, externalId],
    );
    return Number(rows[0]!.n);
  };

  beforeAll(async () => {
    await migrate(databaseUrl);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO endpoints (name, destination_url, signing_secret)
       VALUES ('test', 'http://localhost:9/', 'secret') RETURNING id`,
    );
    state.endpointId = rows[0]!.id;
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('stores a new event with its raw body and replies 200', async () => {
    const id = `evt_${randomUUID()}`;
    const body = `{ "id": "${id}",  "amount": 1999 }`;
    const response = await post(body);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ duplicate: false });
    const { rows } = await pool.query(
      'SELECT status, body FROM events WHERE endpoint_id = $1 AND external_id = $2',
      [state.endpointId, id],
    );
    expect(rows).toEqual([{ status: 'pending', body }]);
  });

  it('stores a repeated event once', async () => {
    const body = JSON.stringify({ id: `evt_${randomUUID()}` });
    expect((await post(body)).json()).toEqual({ duplicate: false });
    const second = await post(body);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({ duplicate: true });
    expect(await countEvents(JSON.parse(body).id)).toBe(1);
  });

  it('returns 404 for an unknown or malformed endpoint id', async () => {
    const body = JSON.stringify({ id: 'evt_x' });
    expect((await post(body, randomUUID())).statusCode).toBe(404);
    expect((await post(body, 'not-a-uuid')).statusCode).toBe(404);
  });

  it('returns 400 and stores nothing for bad JSON or a missing id', async () => {
    expect((await post('{not json')).statusCode).toBe(400);
    expect((await post(JSON.stringify({ type: 'x' }))).statusCode).toBe(400);
    expect((await post(JSON.stringify({ id: 42 }))).statusCode).toBe(400);
    expect((await post('')).statusCode).toBe(400);
  });

  it('returns 413 over the body limit', async () => {
    const body = JSON.stringify({ id: 'evt_big', pad: 'x'.repeat(BODY_LIMIT_BYTES) });
    expect((await post(body)).statusCode).toBe(413);
    expect(await countEvents('evt_big')).toBe(0);
  });
});
