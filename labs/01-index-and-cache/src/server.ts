import Fastify from 'fastify';
import crypto from 'node:crypto';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;

const { Pool } = pg;

const pool = new Pool({
    connectionString
});

const app = Fastify({
    logger: {
        level: 'info',
        redact: ['headers.authorization', 'headers["x-api-key"]']
    }
});

app.get('/hello', async(req, reply) => {
    return {
        message: 'Hello'
    }
});

app.post('/links', { schema: {body: {
    type: 'object',
    required: ['url'],
    properties: {
        url: {
            type: 'string',
            format: 'uri',
            pattern: "^http(s)?://"
        }
    }
}} }, async(req, reply) => {
    const {url} = req.body as { url: string}

    const slug = crypto.randomBytes(10).toString('base64url');

    await pool.query('INSERT INTO links(slug, url) VALUES($1, $2)', [slug, url]);
    
    req.log.info({ slug }, 'slug created');

    return reply.code(201).send({slug});
});

app.get('/:slug', async(req, reply) => {
    const {slug} = req.params as { slug: string}

    const res = await pool.query('SELECT url FROM links WHERE slug = $1', [slug]);

    if(res.rows.length > 0) {
        return reply.redirect(res.rows[0].url, 302)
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
});

await app.listen({ port: 3000, host: '0.0.0.0'});