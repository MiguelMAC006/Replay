import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().optional(),
  ADMIN_TOKEN: z.string().min(1),
  MAX_ATTEMPTS: z.coerce.number().int().min(1).default(8),
  ALLOW_PRIVATE_DESTINATIONS: booleanString,
});

export type Config = z.infer<typeof schema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  if (result.data.NODE_ENV === 'production' && result.data.ALLOW_PRIVATE_DESTINATIONS) {
    throw new Error('ALLOW_PRIVATE_DESTINATIONS must be false in production');
  }
  return result.data;
};
