# Network protocols

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1yKxfR3ZzDpFw-FtnilhLvdKhHKVVJqVUtsi4BvMaUeI/edit?usp=drive_link) and [article](https://fidelissauro.dev/protocolos-de-rede/) by Matheus Fidelis

## In my words

Steps between typing the URL and getting the response, and the cost of each one in RTTs:

- DNS: variable, 0 if cached and several trips if not
- TCP: 1 RTT
- TLS: 1 RTT
- Request travels to the server: 1/2 RTT
- Server processing: variable
- Response travels back: 1/2 RTT

TCP: transport protocol that sends packets and waits for confirmation. If something is lost, it resends and delivers in order. Example: a file download.

UDP: transport protocol that sends packets and doesn't wait for confirmation. If something is lost, it ignores it. Example: a video call.

HTTP/1.1: one request at a time per connection. The next one only starts when the previous one finishes. A lost packet stalls only that connection.

HTTP/2: many requests (streams) per connection. A lost packet stalls every stream, but the connection stays open.

HTTP/3: QUIC. One connection like HTTP/2, with isolated failures like HTTP/1.1. One connection carries many requests (streams), and a lost packet makes only its own stream wait.

L4 load balancer: goes up to OSI layer 4. It only reads IP and port and doesn't know the content or how to open it. Faster, uses less CPU.

L7 load balancer: goes up to layer 7 (application). It can see the method, URLs and headers and routes based on the content. Example: send `/api/*` to one group of servers and `/images/*` to another. The cost is that it has to decrypt TLS to read the request.

TLS has three guarantees: authenticity (it is who it says it is), confidentiality (nobody can read it) and integrity (nobody can change it). When the server's certificate has expired, authenticity is lost, so the server never gets to process the request: the client aborts in the handshake.

A domain name has to be translated into an IP. When you access a domain, the DNS resolver translates it into the server's IP. When the answer isn't cached, it asks the hierarchy: root (`.`), TLD (`.dev`), then the authoritative server, which returns the IP.

With a high DNS TTL, there are fewer lookups because the IP stays cached until it expires. The cost is that an IP change can take a long time to reach everyone.

With a low DNS TTL, the resolver does the full lookup more often. The benefit is that an IP change shows up quickly, at the cost of more queries.

## Trade-offs

| Option | Pick it when | What I give up |
| --- | --- | --- |
| TCP | Every byte must arrive, in order (file download) | A lost packet holds back everything behind it until it is resent |
| UDP | Late data is useless (video call) | No delivery or ordering guarantee |
| HTTP/1.1 | Few concurrent requests, simple clients | One request at a time per connection; parallel requests need more connections, each paying for TCP + TLS |
| HTTP/2 | Many concurrent requests on a reliable network | One lost packet stalls every stream on the connection |
| HTTP/3 | Many concurrent requests on a lossy network (mobile) | More CPU, and a fallback to HTTP/2 where UDP is blocked |
| L4 load balancer | Routing by IP and port is enough, and speed matters | Can't route by path, method or headers |
| L7 load balancer | Routing depends on the request (`/api/*` vs `/images/*`) | Slower, more CPU, and it has to decrypt TLS |
| High DNS TTL | The IP rarely changes | An IP change takes long to reach everyone |
| Low DNS TTL | An IP change is coming (migration) | More full lookups |

## Where I've seen it

Measured with `curl -w` timing variables against the article page, on my machine under WSL2, on 2026-11-09. Machine: AMD Ryzen 5 5500 (6 cores, 12 threads) and 16 GB of RAM, with WSL2 limited to 8 GB; home internet connection. A few runs only, so these show the mechanism and are not a benchmark.

- **Where the time goes:** 5 requests on new connections took 18 to 461 ms in DNS, about 9 to 14 ms in TCP and 18 to 33 ms in TLS. The total went from 75 to 534 ms for the same page.
- **Connection reuse:** 3 requests in one `curl` command took 524, 20 and 16 ms. The last two opened no connection and paid no DNS, TCP or TLS.
- **HTTP/1.1 vs HTTP/2:** 6 parallel requests opened 6 connections in HTTP/1.1 and 1 in HTTP/2.
- **DNS round-robin:** the site has 4 `A` records with a TTL of 600 s, returned in varying order.
- **Certificate check:** `curl` against `expired.badssl.com` stops in the TLS handshake and never sends the `GET`.

## Self-check

1. Walk through what happens between typing a URL and getting the response. What does each step cost in RTTs?
2. RTT is 80 ms and the server takes 10 ms. How long does a call take on a new HTTPS connection, and on a reused one?
3. Why can HTTP/2 be worse than HTTP/1.1 on a lossy network, and how does HTTP/3 fix it?
4. What can an L7 load balancer do that an L4 one can't, and what does it cost?
5. You must move a service with a 24-hour DNS TTL to a new IP. What are the steps to avoid downtime?
6. Which responses should a client retry: 400, 429, 503? How?

## Open questions

- Why was DNS so slow and unstable here (18 to 461 ms)? It may be the WSL resolver or short-lived caches. Not confirmed.
- Was the first 208 ms wait a CDN cache miss? Later responses showed `X-Cache: HIT`, which fits but doesn't prove it.
