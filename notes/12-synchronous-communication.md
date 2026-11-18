# Synchronous communication

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1q1_Ca_i1q24VSL5qBpyhI4a06XK3k8wqBhd1mwtcHGA/edit?usp=sharing) by Matheus Fidelis
- Matheus Fidelis, [Padrões de comunicação síncronos](https://fidelissauro.dev/padroes-de-comunicacao-sincronos/)

## In my words

### Synchronous calls: latency and availability in a chain

A synchronous call is one where the client waits until it gets a response. The call time covers the whole chain, like service A -> service B -> service C. If service C takes 500 ms to return, service A finishes in 500 ms plus the way back through B, so C < B < A. If C hangs, the whole chain hangs, because while they wait, A and B are using resources (sockets and memory). Under heavy traffic, requests pile up and A goes down with no visible bug. This is called a cascading failure.

To keep the chain from hanging, set a timeout (Node's `fetch` defaults to 5 minutes) at the call's p99 plus some slack. In the example above, the timeout from B to C should be about 1000 ms and from A to B about 1500 ms. Each caller in the chain carries the timeout of its own call, and the caller at the top of the chain gets the largest one.

In long chains availability gets diluted: 99% per service across 3 services is 0.99³ (0.99 × 0.99 × 0.99), about 97%. That is why long chains are dangerous and should be avoided.

`fetch` only rejects the promise when the call never gets an HTTP response: network failure, connection refused, abort or timeout.

### REST: resources, methods, status codes and idempotency

REST (Representational State Transfer) is not a protocol but a style for designing APIs over HTTP. It rests on two things:

- Resource: what the API exposes, identified by a URI. `/orders`, `/orders/42`, `/orders/42/items`.
- HTTP method: the verb (action) on the resource.

Status codes by family: 2xx worked, 4xx client-side error (400 invalid, 401 not authenticated, 403 no permission, 404 does not exist) and 5xx server error (500 bug, 502 the service downstream answered badly, 503 overload or maintenance, 504 the service downstream did not answer in time).

Idempotency means that repeating an operation N times leaves the system in the same state as doing it once. By the spec, GET, PUT and DELETE are idempotent. POST is not, and PATCH depends on the implementation. This matters because with a POST, after a timeout for example, the client will try again and create N entries for the same request. The fix is for the client to send an `Idempotency-Key` header, which the server uses to avoid the duplicate. With PUT this does not happen, because the client sends the ID, and retries just overwrite the content.

Requests should also be stateless: the client sends everything the server needs to do the operation (headers, auth, body, etc.). In a distributed setup, the retry may land on another instance.

### Polling and webhooks

Polling checks every so often whether an operation changed status. Many calls. Useful fraction ≈ polling interval ÷ average time until it changes. The rest is waste, and shortening the interval to find out sooner multiplies the waste.

With a webhook, the application is notified when the operation changes status. Just one call. With a webhook, the responsibility moves to the receiving server, not the partner. So some care is needed: be idempotent, have a public URL, and check an HMAC signature of the body. What covers an outage of the endpoint is the partner's retry + backoff over a long window, plus reconciliation by polling on the server as plan B.

### RPC, gRPC and Protocol Buffers

RPC (Remote Procedure Call) calls a function that runs on another machine as if it were local. It hides the network from whoever writes the code, but the machines still talk over it.

gRPC (Google's RPC framework): the contract lives in a `.proto` file. From it, at build time, the client and server code is generated. At run time, each message is serialized to binary (protobuf: field number + value), smaller and cheaper to read than JSON. It runs over HTTP/2, which allows several calls at once over the same TCP connection (multiplexing) and streaming in both directions.

The binary carries the field number, not the name: renaming is safe, changing the number or the type breaks. To remove a field: mark it deprecated, wait for clients to migrate, delete it and mark the number as `reserved`.

The most common pattern is REST outside (external clients, browser) and gRPC inside (service <> service communication).

### WebSockets

A protocol that keeps a TCP connection open for communication. The client asks the server to switch protocols (`Upgrade` header, 101) and after that the server has two-way communication.

WebSocket fits when information needs to be "instant" without the client making many requests. When the client asks and waits for the answer (like clicking a button to load some data), WebSocket loses its point.

Because WebSocket runs on the server and each connection is state held in a single process, with multiple instances each connected client only talks to its own instance, and when that instance goes down, all its clients disconnect. Pub/sub solves the multiple-instance problem, and exponential backoff + jitter on the client handles a dropped connection.

Whatever was sent while the client was disconnected is lost. The client reconnects saying the last message it saw, and the server fetches the rest.

### GraphQL, and mixing protocols

In REST the server decides the shape of the response, which causes over-fetching (too much data comes back) and under-fetching (I need several calls to build one screen). In GraphQL the client decides: it asks for exactly the fields it wants, in one call, on one endpoint (`POST /graphql`).

Parts: the schema (SDL) is the contract and says what exists; a query reads, a mutation writes, a subscription pushes updates (usually over WebSocket); each field has a resolver, a function that fetches the data from its source (database, REST, gRPC). GraphQL does not remove the calls, it only moves where they happen: the cascade leaves the phone (~100 ms per round trip) and goes inside the datacenter (~1 ms).

N+1: listing 50 orders with each one's customer runs 1 query for the list + 50 from the customer resolver = 51. Pagination limits N but does not remove the multiplier. DataLoader collects the ids requested in the same event loop turn and runs a single query (`WHERE id = ANY($1)`), dropping duplicates: I measured 51 → 2 with 50 orders and 1,001 → 2 with 1,000.

Costs: errors come back with 200 and an `errors` field in the body (sometimes with partial data); HTTP/CDN caching gets hard because everything is a POST to the same URL (persisted queries help); the client can build an expensive or malicious query (limit depth and cost).

Mixing: REST outside (external clients, browser), gRPC inside (service <> service), and GraphQL as a layer in front of the sources when screens need tailored responses (BFF).

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Synchronous call | Simple; the caller knows the result right away | Latency adds up along the chain; availability multiplies down (0.99³ ≈ 97%); a hung dependency holds sockets and memory upstream | The caller needs the answer to continue, and the chain is short |
| Explicit timeout per hop (budget) | A hung dependency fails fast instead of piling up requests | Too tight and normal requests fail; the top of the chain must have the largest value | Always. Size it at p99 plus slack, larger at the top |
| `POST` with a server-generated id | Simple to create resources | A retry after a timeout creates duplicates | Only with an `Idempotency-Key` when the client retries |
| `PUT` with a client-chosen id | Retries are safe: they overwrite the same resource | The client must generate ids (UUID) | The client can name the resource |
| Polling | Simple; works behind any firewall; the client controls the pace | Most calls return nothing new (useful fraction ≈ interval ÷ time until change); average delay is half the interval | Few clients, slow changes, or as a reconciliation job behind a webhook |
| Webhook | One call per change; near-zero delay | Receiver needs a public URL, an idempotent handler, signature checks; an outage relies on the sender's retries | Server-to-server notifications from a partner |
| REST + JSON | Readable, testable with `curl`, works everywhere, HTTP caching and CDNs for free | Larger payloads; fixed response shape (over- and under-fetching); no enforced contract | Public APIs, browsers, partners you don't control |
| gRPC + protobuf | Small binary messages, generated typed clients, HTTP/2 multiplexing and streaming, deadlines travel with the call | Needs `.proto` distribution and versioning; not readable by hand (`grpcurl`); browsers need gRPC-Web and a proxy | Service-to-service calls where you control both sides |
| WebSocket | Server pushes at any time; tiny frame overhead; no polling waste | One open connection per client is state on one instance: needs pub/sub across instances, reconnect with backoff and jitter, resume from the last seen message; load balancer only spreads new connections | Chat, live dashboards, quotes, games: the server must push without being asked |
| GraphQL | The client picks the shape; one round trip from the device; one schema over many sources | N+1 unless resolvers batch (DataLoader); errors with 200; HTTP caching is hard; clients can send expensive queries | Many screens or clients needing different shapes of the same data (BFF) |

## Where I've seen it

Measured on my machine under WSL2 with Node 26.13.0, on 2026-11-17 and 2026-11-18. Every server ran locally, in one process or a few processes on `localhost`, so network cost is close to zero. These runs show the mechanism and are not benchmarks.

Chain of three `node:http` services (A → B → C), C taking 300 ms, measured with `curl -w '%{time_total}'`, 3 runs:

| Run | `curl` total | C | B | A |
| --- | --- | --- | --- | --- |
| 1st | 337 ms | 302 ms | 312 ms | 333 ms |
| 2nd | 306 ms | 301 ms | 303 ms | 305 ms |
| 3rd | 305 ms | 301 ms | 302 ms | 304 ms |

The first run paid about 30 ms more for new connections; after that, `fetch` reused keep-alive connections.

Same chain with C hung, 1 run each:

| Setup | Result |
| --- | --- |
| No explicit timeout | 502 after 300.8 s (`UND_ERR_HEADERS_TIMEOUT`, the default `headersTimeout` of Node's `fetch`) |
| `AbortSignal.timeout`: B → C 800 ms, A → B 1200 ms, without checking `res.ok` | Failed in 838 ms, but the status was 200: `fetch` resolves on a 502 |
| Same timeouts, checking `res.ok` | 502 in 825 ms |

Retries with a 500 ms client timeout, 3 tries, against a handler that takes 1 s and writes even if the client gives up (1 run each):

| Method | Orders stored |
| --- | --- |
| `POST /orders` (server-generated id) | 3 |
| `PUT /orders/abc-1` (client-chosen id) | 1, written 3 times |

WebSocket server with the `ws` package (v8), 1 run:

| Step | Result |
| --- | --- |
| `curl` with `Upgrade: websocket` headers | `101 Switching Protocols` with `Sec-WebSocket-Accept`; the server counted 1 open connection until `Ctrl+C`, then 0 |
| Two instances (3001: two clients, 3002: one client), a message sent on 3001 | Both clients on 3001 got it, including the sender; the client on 3002 got nothing |
| `Ctrl+C` on instance 3001 | Both its clients got `connection closed` at the same time |

GraphQL N+1, with the `graphql` (v16) and `dataloader` (v2) packages and an in-memory fake database that counts queries, 1 run each:

| Orders listed | Queries without DataLoader | Queries with DataLoader |
| --- | --- | --- |
| 50 | 51 | 2 |
| 1,000 | 1,001 | 2 |

## Self-check

Answer out loud, then write short answers here.

1. Service C takes 300 ms and sits behind A and B. Roughly how long does a call to A take, and why?
2. Three services in a chain each have 99% availability. What is the chain's availability? And with 10?
3. What is a cascading failure? How does one hung service take down the services that call it?
4. How do you choose the timeout for each hop in a chain, and which hop gets the largest value?
5. When does Node's `fetch` reject its promise, and when does it resolve even though the call failed?
6. What is the difference between 502, 503 and 504?
7. Which HTTP methods are idempotent by spec? Is a `DELETE` that returns 204 and then 404 still idempotent?
8. A client times out on a `POST /orders` and retries. What can go wrong, and how do you fix it? Why does a `PUT` with a client id not have this problem?
9. Why does REST ask for stateless requests?
10. 10,000 pending payments, 30 s on average until paid, polling every 2 s. How many requests per second, and what fraction is useful? How many with a webhook?
11. Your webhook endpoint is down for 10 minutes. What keeps you from losing events?
12. What does the `.proto` file produce at build time, and what travels over the network at run time?
13. A field in a `.proto` changes its number from 3 to 4, and 3 is reused for another string field. What happens to a client that did not regenerate its code?
14. Give two reasons not to expose gRPC directly to browsers or external partners.
15. How does a WebSocket connection start, and what changes after the server's response?
16. A chat runs on two instances behind a load balancer. What breaks, and what fixes it? What happens to connected users during a deploy?
17. Stock quotes every second, user sign-up, account statement: which ones should use WebSocket, and why?
18. What problems of REST does GraphQL solve, and who decides the shape of the response?
19. A query lists 50 orders with each customer's name. How many database queries run with naive resolvers? Why doesn't pagination fix it, and what does DataLoader do?
20. Name two costs of GraphQL that REST does not have.

## Open questions

- How should a client pick retry delays (exponential backoff with jitter), and how many retries are too many when every hop in a chain also retries? (Lesson 21, Nov 19.)
- How does the server store an `Idempotency-Key`: what is the key's scope, how long is it kept, and what does a second request see while the first is still running? (Lab 03.)
- How does a deadline travel with a gRPC call, and how is it different from setting a timeout on each hop by hand?
- How many open WebSocket connections can one Node instance hold, and what runs out first: file descriptors, memory or CPU? (Lab 08.)
- When does a BFF in REST (lesson 9) beat GraphQL for the same job?
