import type { FastifyPluginAsync } from "fastify";

import { users } from '../users.ts';

export const userSchema = {
    params: {
        type: 'object',
        properties: {
            id: { type: 'integer' },
        }
    }
}

export const routes: FastifyPluginAsync = async (app) => {
    app.get('/users/:id', {schema: userSchema}, (req, reply) => {
        const {id} = req.params as { id: number};

         const userFound = users.get(id);

        if(userFound) {
            return reply.code(200).send(userFound);
        }

        return reply.code(404).send({message: 'User not found'});
    })
}