# tRPC

Status: done

Outside the course syllabus. Added on Nov 22 because job posts ask for it.

## Sources

- [tRPC documentation](https://trpc.io/docs)
- [tRPC Fastify adapter](https://trpc.io/docs/server/adapters/fastify)

## In my words

### 1. RPC and where tRPC sits next to REST, GraphQL and gRPC

RPC is talking to another machine as if it were a local function call, for example `getClient(42)`.

tRPC is RPC for TypeScript, where the client and the API live in the same repository (or share the same types package). Under the hood it's a plain HTTP + JSON request, such as `GET /trpc/user.byId?input=42`.

In gRPC the contract lives in the `.proto` file. In GraphQL it lives in the SDL schema, and in REST it lives in an API description like OpenAPI (optional). In tRPC the contract is the server's own TypeScript code, with no code generation.

Clients outside the repository, or written in a language other than TypeScript, can still call it (it's just HTTP), but they lose the types and depend on tRPC's internal wire format. That's why it doesn't fit a public API.

### 2. End-to-end types without code generation

The server does `export type AppRouter` and the client does `import type { AppRouter }`, so the client's TypeScript infers types from the server. After compilation, nothing from the server ends up in the client bundle.

When a field is renamed, the client gets a `tsc` error. With REST the error would be invisible (a blank screen, an empty field...). But this protection only holds at compile time: an old app keeps expecting the removed field. For that case there's expand/contract: serve both fields, then remove the one no longer used.

### 3. Router, procedures, input validation, context and middleware

A query reads and goes as `GET`. A mutation writes and goes as `POST`. A subscription is a stream from server to client, usually over SSE or WebSocket.

zod validates what comes from the network, which TypeScript can't see, and allows rules no type can express (regex, length, positive integer). tRPC reuses the input schema to infer the input type.

The context is created for each request (user, database). A middleware reads the context and can block the request or enrich the context.

A middleware placed before `.input()` answers 401 before the 400, because the chain runs in order: first who you are, then what you sent.

### 4. Limits: when not to use it

tRPC trades reach (any client, any language) for development speed (free types, no code generation). It works very well in-house and badly as a public product.

Say there's a Next.js app with its API and a plan to open the API to partners: keep tRPC for the in-house app and build a separate API for partners. Business rules stay the same because both APIs call the same service layer, so there's no need to maintain two implementations, and the partner API gets its own control over versioning, documentation and contract stability.

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| tRPC | End-to-end types with no codegen or contract file; a server change breaks the client build in the same pull request | TypeScript on both sides; the client must see the server's types (monorepo or a types package); wire format is internal, not a public contract; no OpenAPI out of the box; versioning is on you | One team, a TypeScript frontend (web or React Native) and a Node API in the same repo |
| REST + hand-written types | Any client, any language, readable with `curl`, HTTP caching | Client types are a copy: a rename on the server compiles fine and prints `undefined` | Public or partner APIs; clients you don't control |
| REST + OpenAPI codegen | Typed clients in many languages from one spec | A generation step to keep in sync; the spec can drift from the code | Partner APIs that need typed SDKs |
| gRPC | Language-neutral `.proto`, binary, streaming, deadlines | Codegen and `.proto` distribution; browsers need a proxy | Service-to-service calls across languages |
| GraphQL | The client picks the shape of the response | Schema, resolvers, N+1, hard HTTP caching | Many clients needing different shapes of the same data |
| Validate output too (`.output(z...)`) | An old client never gets a shape the server didn't mean to send | One more validation per response | Responses that leave the trust boundary to clients you can't update in lockstep |

## Where I've seen it

Measured in [the tRPC lab](../labs/trpc/README.md) on 2026-11-23, Node 26.13.0, `@trpc/server` 11.29.9, under WSL2. Each behavior seen once, by hand.

- Errors map to HTTP status: `NOT_FOUND` → 404, a zod failure → 400 `BAD_REQUEST`, a mutation called with `GET` → 405 with `allow: POST`.
- With `NODE_ENV` unset, every error response carried a `stack` with local file paths. tRPC defaults to dev mode unless `NODE_ENV` is `production` (checked in the library source).
- Renaming `name` to `fullName` on the server: `tsc` flagged the tRPC client twice and the hand-typed REST client not at all. At runtime both printed `undefined` on the read, and the tRPC create failed with 400, because only the input has a runtime schema.

## Self-check

1. What does the client import from the server, and what is left of it after compilation?
2. A partner's Kotlin app wants to call your tRPC API. Can it? What does it lose?
3. A field is renamed and the web deploys with the API, but last week's mobile app is still in use. What happens, and how do you ship the rename safely?
4. Why does a procedure need `.input(z...)` if tRPC already has end-to-end types?
5. What is the difference between `req.params as { id: number }` and a params schema?
6. Why does tRPC refuse a mutation over `GET`?
7. A middleware sits before `.input()`. A request has no token and a bad body. Which error comes back?
8. Where must `tsc --noEmit` run so a renamed field can't reach production?

## Open questions

- Subscriptions over SSE vs WebSocket in tRPC v11: how do they behave behind a load balancer with two instances (the problem from note 12)?
- How do batched calls (`httpBatchLink`) interact with HTTP caching of queries?
