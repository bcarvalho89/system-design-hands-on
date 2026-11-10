import Fastify from 'fastify';
import crypto from 'node:crypto';

const app = Fastify({
    logger: {
        level: 'info',
        redact: ['headers.authorization', 'headers["x-api-key"]']
    }
});

const links: Map<string, string> = new Map();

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

    req.log.info({ slug }, 'slug created');

    links.set(slug, url)

    return reply.code(201).send({slug});
});

app.get('/:slug', async(req, reply) => {
    const {slug} = req.params as { slug: string}
    const requestedLink = links.get(slug);

    if(requestedLink) {
        return reply.redirect(requestedLink, 302)
    }

    return reply.code(404).send({message: 'Link not found'});
})

await app.listen({ port: 3000, host: '0.0.0.0'});