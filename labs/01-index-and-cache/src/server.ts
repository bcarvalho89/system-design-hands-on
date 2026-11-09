import Fastify from 'fastify';

const app = Fastify({logger: true});

app.get('/hello', async(req, res) => {
    return {
        message: 'Hello'
    }
})

await app.listen({ port: 3000, host: '127.0.0.1'});