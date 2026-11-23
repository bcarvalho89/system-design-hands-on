# tRPC lab

Outside the course syllabus. Theory in [notes/trpc.md](../../notes/trpc.md).

## Question

What does tRPC actually check, and when? If a field is renamed on the server, who finds out: the compiler, the server at runtime, or nobody? And how does the same rename behave in a REST client typed by hand?

## Run it

```bash
npm install
npm start              # Fastify on :3000, tRPC under /trpc, REST under /users
npm run client         # typed tRPC client
npm run rest-client    # fetch with a hand-written interface
npm run typecheck      # tsc --noEmit
npm test
```

Node strips types when it runs `.ts` files and never checks them, so `npm run client` runs even when `npm run typecheck` fails.

## Layout

- `src/users.ts`: the in-memory user store, shared by both APIs.
- `src/router.ts`: `user.byId` (query) and `user.create` (mutation), inputs validated with zod. Exports `AppRouter`, the type the client imports.
- `src/routes/users.ts`: the same read as REST, `GET /users/:id`, with a Fastify params schema.
- `src/client.ts`, `src/rest-client.ts`: the two clients.

## Results

Node 26.13.0, `@trpc/server` 11.29.9, zod 4.6.7, Fastify 5.12.8, on WSL2. Each behavior seen once, by hand, on Nov 23.

Raw HTTP calls with `curl`, no tRPC client:

| Call | Status |
| --- | --- |
| `GET /trpc/user.byId?input={"id":1}` | 200 |
| `GET /trpc/user.byId?input={"id":99}` | 404 `NOT_FOUND` |
| `POST /trpc/user.create` with `{"name":""}` | 400 `BAD_REQUEST` (zod `too_small`) |
| `GET /trpc/user.create` | 405 `METHOD_NOT_SUPPORTED`, `allow: POST` |
| `GET /users/abc` | 400 (Fastify params schema) |

With `NODE_ENV` unset, every tRPC error response carried a `stack` with local file paths: tRPC runs in dev mode unless `NODE_ENV` is `production`.

Renaming `name` to `fullName` on the server only:

| Client | `tsc --noEmit` | At runtime |
| --- | --- | --- |
| tRPC | 2 errors: the read of `user.name` and the `{ name }` input | read printed `undefined`; create failed with 400, because the input has a zod schema and the output does not |
| REST with `interface User` written by hand | no errors | printed `undefined` |

Two mistakes along the way, kept because they show the same point:

- `req.params as { id: number }` compiled, but the param arrives as the string `"1"`, so `Map.get` missed and every call returned 404. A type assertion checks nothing at runtime. Declaring the schema under `params` (not `querystring`) made Fastify convert it.
- After the rename, the first REST run still printed `Ana`: the server had not been restarted. An old process serving old code is the server-side version of an old app still in use.
