import { buildApp } from './app.ts';
import { config } from './config.ts';
import { createDb } from './db.ts';

const db = createDb(config.databaseUrl, { logger: true });
const app = await buildApp({ db });

await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });
