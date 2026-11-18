import Fastify, { type FastifyServerOptions } from 'fastify';
import routes from './routes/index.ts';

type BuildAppOptions = {
    logger?: FastifyServerOptions['logger'];
};

export const buildApp = async ({ logger = false }: BuildAppOptions = {}) => {
    const app = Fastify({ logger });
    await app.register(routes);
    return app;
};
