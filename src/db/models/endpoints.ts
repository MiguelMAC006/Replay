import type pg from 'pg';

export type Endpoint = { id: string; signing_secret: string };

export const findEndpoint = async (pool: pg.Pool, id: string): Promise<Endpoint | undefined> => {
  const { rows } = await pool.query<Endpoint>('SELECT id, signing_secret FROM endpoints WHERE id = $1', [id]);
  return rows[0];
};
