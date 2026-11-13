import Fastify from 'fastify';
import crypto from 'node:crypto';
import pg from 'pg';
import Redis from "ioredis";
import { linkBodySchema } from './schemas.ts';
import { buildLinkRedisKey } from './helpers.ts';

const databaseURL = process.env.DATABASE_URL;
const redisURL = process.env.REDIS_URL;
const originDelaySeconds = process.env.ORIGIN_DELAY_MS ? Number(process.env.ORIGIN_DELAY_MS) / 1000 : 0;

if(!redisURL) {
    throw new Error('Please provide the redis URL');
}

const inFlight: Map<string, Promise<string | null>> = new Map();

const { Pool } = pg;

const redis = new Redis(redisURL);

const pool = new Pool({
    connectionString: databaseURL
});

const app = Fastify({
    logger: {
        level: 'info',
        redact: ['headers.authorization', 'headers["x-api-key"]']
    }
});

redis.on('connect', () => {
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

await app.listen({ port: 3000, host: '0.0.0.0'});