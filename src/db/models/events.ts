import type pg from 'pg';

export type NewEvent = {
  endpointId: string;
  externalId: string;
  headers: Record<string, unknown>;
  body: string;
};

/** Returns the new event's id, or undefined if (endpointId, externalId) was already stored. */
export const insertEvent = async (pool: pg.Pool, event: NewEvent): Promise<string | undefined> => {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO events (endpoint_id, external_id, headers, body)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint_id, external_id) DO NOTHING
     RETURNING id`,
    [event.endpointId, event.externalId, event.headers, event.body],
  );
  return rows[0]?.id;
};
