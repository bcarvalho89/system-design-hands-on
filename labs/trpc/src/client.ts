import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { AppRouter } from './router.ts';

const client = createTRPCClient<AppRouter>({
    links: [
        httpBatchLink({
            url: 'http://127.0.0.1:3000/trpc'
        })
    ]
});

client.user.byId.query({id: 1}).then(user => {
    console.log(user.name);
});

client.user.create.mutate({name: 'Bruno'}).then(user => {
    console.log(user);
})