import Fastify, { type FastifyServerOptions } from 'fastify';
import crypto from 'node:crypto';
import pg from 'pg';
import Redis from "ioredis";
import { linkBodySchema } from './schemas.ts';
import { buildLinkRedisKey } from './helpers.ts';

type BuildAppOptions = {
    databaseURL: string;
    redisURL: string;
    originDelayMs?: number;
    logger?: FastifyServerOptions['logger'];
};

export const buildApp = async ({
    databaseURL,
    redisURL,
    originDelayMs = 0,
    logger = {
        level: 'info',
        redact: ['headers.authorization', 'headers["x-api-key"]']
    }
}: BuildAppOptions) => {
    const originDelaySeconds = originDelayMs / 1000;

    const inFlight: Map<string, Promise<string | null>> = new Map();

    const { Pool } = pg;

    const redis = new Redis(redisURL);

    const pool = new Pool({
        connectionString: databaseURL
    });

    const fetchUrlFromOrigin = async(slug: string): Promise<string | null> => {
        app.log.info({slug, origin: 'query'});

        const slugRedisKey = buildLinkRedisKey(slug);
        const res = await pool.query('SELECT pg_sleep($1), url FROM links WHERE slug = $2', [originDelaySeconds, slug]);

        if(res.rows.length > 0) {
            const urlFromDatabase = res.rows[0].url;

            try {
                await redis.set(slugRedisKey, urlFromDatabase, 'EX', 3600);

            } catch (e) {
                app.log.error(e);
            }

            return urlFromDatabase;
        }

        return null;
    };

    const app = Fastify({ logger });

    redis.on('ready', () => {
        app.log.info('Redis connected!')
    })

    app.get('/hello', async(req, reply) => {
        return {
            message: 'Hello'
        }
    });

    app.post('/links', { schema: linkBodySchema }, async(req, reply) => {
        const {url} = req.body as { url: string};

        const slug = crypto.randomBytes(10).toString('base64url');

        await pool.query('INSERT INTO links(slug, url) VALUES($1, $2)', [slug, url]);

        req.log.info({ slug }, 'slug created');

        return reply.code(201).send({slug});
    });

    app.patch('/links/:slug', { schema: linkBodySchema }, async(req, reply) => {
        const {url} = req.body as { url: string};
        const { slug } = req.params as { slug: string};

        const res = await pool.query('UPDATE links SET url = $1 WHERE slug = $2', [url, slug]);

        if(res.rowCount) {
            const slugRedisKey = buildLinkRedisKey(slug);

            try {
                await redis.del(slugRedisKey);
            } catch(e) {
                req.log.error(e);
            }

            return reply.code(204).send();
        }

        return reply.code(404).send({message: 'Link not found'});
    });

    app.get('/:slug', async(req, reply) => {
        const {slug} = req.params as { slug: string};
        const slugRedisKey = buildLinkRedisKey(slug);

        try {
            const urlFromRedis = await redis.get(slugRedisKey);

            if(urlFromRedis) {
                req.log.info({slug, cache: 'hit'});
                return reply.redirect(urlFromRedis, 302);
            }
        } catch (e) {
            req.log.error(e);
        }

        req.log.info({slug, cache: 'miss'});

        let urlPromise = inFlight.get(slugRedisKey);

        if(!urlPromise) {
            urlPromise = fetchUrlFromOrigin(slug).finally(() => inFlight.delete(slugRedisKey));

            inFlight.set(slugRedisKey, urlPromise);
        }

        const urlFromDatabase = await urlPromise;

        if(urlFromDatabase) {
            return reply.redirect(urlFromDatabase, 302);
        }

        return reply.code(404).send({message: 'Link not found'});
    });

    await pool.query(`
        CREATE TABLE IF NOT EXISTS links (
            slug            text PRIMARY KEY,
            url             text NOT NULL,
            created_at      timestamptz DEFAULT now() NOT NULL
        )
    `);

    app.addHook('onClose', async () => {
        await pool.end();
        await redis.quit();
    });

    return app;
};
