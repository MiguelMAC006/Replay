import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { loadConfig } from '../shared/config.js';

// Migrations are plain .sql files kept in src/db/migrations (also copied into the Docker image).
const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../src/db/migrations',
);

type Logger = { info: (msg: string) => void };

/**
 * Applies pending migrations. node-pg-migrate holds a Postgres advisory lock while it runs;
 * with `advisoryLockMode: 'wait'` concurrent starters queue instead of failing (SPEC §12).
 */
export const migrate = async (databaseUrl: string, logger?: Logger): Promise<string[]> => {
  const applied = await runner({
    databaseUrl,
    dir: migrationsDir,
    direction: 'up',
    migrationsTable: 'pgmigrations',
    advisoryLockMode: 'wait',
    log: (msg) => logger?.info(msg),
  });
  return applied.map((migration) => migration.name);
};

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { DATABASE_URL } = loadConfig();
  const applied = await migrate(DATABASE_URL, console);
  console.info(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'No migrations to run.');
}
