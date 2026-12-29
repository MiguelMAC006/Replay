import { buildApp } from './app.js';
import { migrate } from '../db/migrate.js';
import { createPool } from '../db/pool.js';
import { loadConfig } from '../shared/config.js';

const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const app = buildApp({ pool });

await migrate(config.DATABASE_URL, { info: (msg) => app.log.info(msg) });
await app.listen({ host: '0.0.0.0', port: config.PORT });

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await pool.end();
  process.exit(0);
};

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
