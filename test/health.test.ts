import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/api/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://replay:replay@localhost:5432/replay';

describe('bootstrap', () => {
  const pool: pg.Pool = createPool(databaseUrl);
  const app = buildApp({ pool, logger: false });

  beforeAll(async () => {
    await migrate(databaseUrl);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('GET /health returns ok', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('creates the schema from SPEC §5', async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1)
       ORDER BY table_name`,
      [['attempts', 'endpoints', 'events']],
    );
    expect(rows.map((row) => row.table_name)).toEqual(['attempts', 'endpoints', 'events']);
  });
});
