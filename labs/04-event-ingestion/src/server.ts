import pg from 'pg';
import { buildApp } from './app.ts';
import { config } from './config.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const app = await buildApp({ pool, logger: true });

await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });
