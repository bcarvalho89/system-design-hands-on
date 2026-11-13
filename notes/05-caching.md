# Caching

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1tf6W9P-yyh0odoo2RheTotPwEuDnYQhccbCAacuFwFw/edit?usp=sharing) by Matheus Fidelis
- Matheus Fidelis, [Caching](https://fidelissauro.dev/caching/)
- Redis docs: [Key eviction](https://redis.io/docs/latest/develop/reference/eviction/), [`EXPIRE` and `TTL`](https://redis.io/docs/latest/commands/ttl/), [`redis-benchmark`](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/)
- AWS whitepaper, [Caching patterns](https://docs.aws.amazon.com/whitepapers/latest/database-caching-strategies-using-redis/caching-patterns.html)

## In my words

### Cache, hit, miss and hit rate
- A cache is a layer holding a temporary copy of any slow or expensive source, such as a database, another API or a disk. For a while it answers reads, which takes load off the source. The source is still the source of truth, and depending on the policy in place, the cache can be invalidated.
- A hit is when a read gets the data from the cache, without going to the database.
- A miss is when a read can't get the data from the cache and has to go to the database for it.
- Hit rate is how often the cache has the data. Example: hits 800 / (hits 800 + misses 200) => hit rate = 0.8 => 80%.

### Cache-aside
The cache sits beside (aside) the source, not in front of it. The application decides whether a read comes from the cache or from the source. What defines cache-aside is what happens after a miss: the application fetches the data from the source and saves it in the cache on the way back.
A stampede is what happens during the window while the data is being written to the cache. Reads during that window go straight to the source. With an expensive or heavy query, rate × time can drive up the number of requests to the source.

### TTL, stale data and invalidation
- TTL is how long a key stays in the cache before it is removed automatically. A key with a 1h TTL is removed 1h after it was written.
- Stale data is data that has gone old in the cache because the source changed. When the TTL runs out, the key disappears from the cache. The data only goes back in on the next read, or when the application invalidates it (see below).
- Invalidation is when the application tells the cache that a piece of data is no longer valid (stale) and asks for it to be removed. On the next read, the data goes back into the cache, already up to date.
Writing cache keys with a TTL is recommended, but its length is a trade-off around how often the data changes. To keep data from going stale in the cache, the application first does the update/delete and only then removes the data from the cache. This reduces stale data but doesn't eliminate it, because there is a race between the database transaction and removing the key from the cache. That's why the TTL stays as a safety net.

### Eviction (what leaves when the cache is full)
It's how the cache removes keys when the available memory fills up, following one of these rules:
- LRU: removes the keys whose last access was longest ago.
- LFU: removes the keys that were used the least.
- FIFO: removes keys in the order they were created, oldest first.
- Random: the cache picks a key at random to remove.
- Redis default, `noeviction`: when the cache's memory is full, it stops accepting writes, which can cause errors on the application side.

For a cache, LRU is the usual choice. Plain LFU suffers from old popularity, and Redis handles that by lowering the counter over time.

### Write-through and write-behind
They are ways of keeping the source and the cache in sync:
- Default, cache-aside: the application updates the database and then deletes the cache key. Trade-off: the first read after the write is a miss and goes to the source.
- Write-through: writes to the database and the cache in the same operation. 1,000 requests means 1,000 writes to the database and to the cache. Trade-off: if the write succeeds in the cache but not in the database, the data is inconsistent.
- Write-behind: writes only to the cache and responds. A separate process writes to the database every X seconds or every X operations. At 1,000 requests per second with a database write every 10 seconds, that's one write carrying 10,000 operations. Trade-off: in that 10-second window, those 10,000 operations may never be written if something fails.

Write-through works well when the data is read again right after the write and needs a warm cache.
Write-behind works well for a large flow of writes where losing part of the count is not a problem.

If some data is critical, don't cache it; read it straight from the source. Example: a bank account balance.

### Where the cache lives
- Local: right inside the application, like a `Map` in the API. Several application instances (replicas) mean several different caches. If one replica removes an entry, the others keep serving the stale data.
- Distributed: like Redis. The cache is centralized and every replica reads from the same place. One more service to maintain.
- CDN: many servers spread around the world. It trades fresh data for latency. Clearing data from a CDN needs a purge, and propagating it to every server can take a while.

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Cache-aside | Simple; only data someone reads gets cached; the app keeps working (slower) if the cache is down | First read after a write or expiry is a miss; stampede on hot keys; a rare race can put a stale value back | The default for read-heavy data, like the shortener's redirect |
| Write-through | Cache is warm right after a write, so the next read is a hit | Every write costs two writes; cache and database can diverge if one fails; caches data nobody reads | Data read right after it is written, and read often (a profile you just edited) |
| Write-behind | Fast writes; many writes collapse into one database write | Writes still in the cache are lost if it dies before the flush | High-volume writes where losing a few seconds is fine (click and view counters) |
| No cache, read from the source | Always correct | Full load on the database | Data used to decide something critical (an account balance before a withdrawal) |
| Short TTL | Data is stale for less time | More misses, more load on the source | Data that changes often, or is costly when stale |
| Long TTL | Higher hit rate | Stale for longer when invalidation misses | Data that rarely changes (a short link's URL) |
| `noeviction` | Nothing is ever dropped | Writes fail with `OOM` when memory is full | Redis holding data that must not vanish (queues, sessions), not a cache |
| `allkeys-lru` | Keeps what was used recently; good general default | Approximate; a one-off scan can push out hot keys | Most caches |
| `allkeys-lfu` | Keeps keys that are used a lot, steadily | Needs counter decay, or old popularity stays forever | A stable set of hot keys plus lots of one-off reads |
| Local cache (in-process `Map`) | No network hop, fastest | One cache per replica: invalidation reaches only one, lost on restart, competes with app memory | Tiny, rarely changing data, or a short-TTL first level in front of Redis |
| Distributed cache (Redis) | One copy for all replicas; one `DEL` invalidates everywhere | Network round trip, one more service to run, the app must survive it being down | Shared cache for an API with several replicas |
| CDN | Requests don't reach your servers; latency close to the user | Invalidation is a purge that takes time to propagate | Static assets and public responses that change rarely |

## Where I've seen it

Measured on my machine under WSL2 with Docker Compose (Redis 8.10.3, Postgres 17.11), on 2026-11-13. One run each, with each benchmark tool running inside its own container. These runs show the mechanism and are not benchmarks.

Single-key read latency, 1 client, one request at a time:

| Read | Tool | Average latency | Throughput |
| --- | --- | --- | --- |
| Redis `GET` | `redis-benchmark -c 1 -n 100000 -t get` | 0.093 ms (p50 0.095, p99 0.151) | 9,737 req/s |
| Postgres `SELECT url FROM links WHERE slug = ?` (primary key, 1M rows) | `pgbench -c 1 -T 10` | 0.153 ms | 6,539 tps |

- Only about 1.6 times faster. With one client, the network round trip dominates both. The big wins are elsewhere: an expensive query (the same lookup with no index took 40 ms in lesson 4, about 400 times slower than the Redis read), load taken off the database, and steadier latency under concurrency.

Expiry, with `redis-cli`:

- `SET ... EX 5`, then `TTL` returns 5. After 6 seconds, `TTL` returns -2 (the key no longer exists) and `GET` returns nil.
- `SET` with no `EX`, then `TTL` returns -1: the key exists and never expires. `DEL` returns 1 and the next `GET` returns nil.

Eviction, with `maxmemory 3mb` and 30,000 `SET`s of 100-byte values piped through `redis-cli --pipe`:

| Policy | Result |
| --- | --- |
| `noeviction` (the default) | 21,219 of 30,000 writes failed; 8,781 keys stored; the next `SET` returned `OOM command not allowed when used memory > 'maxmemory'` |
| `allkeys-lru` | 3,000 more writes with 0 errors; 8,351 keys stored; `evicted_keys:3431` |

## Self-check

Answer out loud, then write short answers here.

1. Write the hit rate formula. With 800 hits and 200 misses, what is the hit rate?
2. With 1,000 requests per second, how many reach the database at a 90% hit rate, and at a 99% hit rate? Why does the miss rate matter more than the hit rate?
3. Redis was only 1.6 times faster than a primary key lookup in Postgres. Why use a cache at all, then?
4. Walk through a cache-aside read, on a hit and on a miss.
5. What is a cache stampede? A hot key gets 2,000 requests per second and the query to rebuild it takes 300 ms. How many queries reach the database when the key expires?
6. To remove a link, why update the database first and delete the cache key second? What can still go wrong, and what limits the damage?
7. What does `TTL` return for a key with no expiry, and for a missing key? Why is a cache key with no expiry a risk?
8. What happens with Redis's default eviction policy when memory is full, and why is that bad for a cache-aside read path?
9. A QR code link gets 50 reads a day; a link that went viral yesterday got 1M reads and none today. Which one leaves first with LRU, and with LFU?
10. Pick a write pattern for each and say why: a click counter, a user profile, an account balance.
11. Three API replicas each keep a local cache. A link is removed through replica 1. What do users see, and how would you fix it?

## Open questions

- How do p99 latency and Postgres CPU change with and without the cache under concurrency (autocannon, many connections)? To measure in lab 01.
- How much does the stampede fix cut database queries when a hot key expires? To measure in lab 01.
- When is a two-level cache (short-TTL local `Map` in front of Redis) worth its extra invalidation work?
