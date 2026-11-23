import Fastify, { type FastifyServerOptions } from 'fastify';
import { fastifyTRPCPlugin, type FastifyTRPCPluginOptions } from '@trpc/server/adapters/fastify';
import { appRouter, type AppRouter } from './router.ts';
import { routes } from './routes/users.ts';

type BuildAppOptions = {
    logger?: FastifyServerOptions['logger'];
};

export const buildApp = async ({ logger = false }: BuildAppOptions = {}) => {
    // Batched calls put every procedure name in the URL path; Fastify's default limit is 100 chars.
    const app = Fastify({ logger, routerOptions: { maxParamLength: 5000 } });
    await app.register(fastifyTRPCPlugin, {
        prefix: '/trpc',
        trpcOptions: { router: appRouter } satisfies FastifyTRPCPluginOptions<AppRouter>['trpcOptions'],
    });


    await app.register(routes);
    return app;
};
