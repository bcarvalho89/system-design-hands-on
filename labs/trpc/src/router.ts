import z from "zod";
import { publicProcedure, router } from "./trpc.ts";
import { TRPCError } from "@trpc/server";
import { users } from "./users.ts";


export const appRouter = router({
  user: {
    byId: publicProcedure.input(
      z.object({
        id: z.number(),
      }),
    ).query((opts) => {
        const userFound = users.get(opts.input.id);

        if(userFound) {
            return userFound
        }

        throw new TRPCError({code: 'NOT_FOUND'});
    }),
    create: publicProcedure.input(
      z.object({
        name: z.string().min(1),
      }),
    ).mutation((opts) => {
        const usersLenght = users.size;
        const newUser = {
            id: usersLenght + 1,
            name: opts.input.name
        }

        users.set(newUser.id, newUser);
    
        return newUser;
    }),
  }
});

export type AppRouter = typeof appRouter;

