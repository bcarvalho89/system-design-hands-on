import { drizzle } from 'drizzle-orm/node-postgres';

export function createDb(databaseUrl: string, { logger = false } = {}) {
  return drizzle(databaseUrl, { logger });
}

export type Db = ReturnType<typeof createDb>;
