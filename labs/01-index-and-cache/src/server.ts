import Fastify from 'fastify';

const app = Fastify({logger: true});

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
    const host = new URL(url).hostname;

    return reply.code(201).send({host});
})

await app.listen({ port: 3000, host: '0.0.0.0'});