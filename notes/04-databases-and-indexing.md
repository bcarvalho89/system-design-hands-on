# Databases and indexing

Status: doing

## Sources

- [Slides](https://docs.google.com/presentation/d/1m7KH8I6O-XBlxcSahNXwN9karKU6vN-jZXl4D8jZcgE/edit?usp=drive_link) by Matheus Fidelis
- Matheus Fidelis, [Databases](https://fidelissauro.dev/databases/)
- PostgreSQL docs: [Index types](https://www.postgresql.org/docs/17/indexes-types.html), [Using EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html), [pg_trgm](https://www.postgresql.org/docs/17/pgtrgm.html), [Cumulative statistics (`pg_stat_user_indexes`)](https://www.postgresql.org/docs/17/monitoring-stats.html#MONITORING-PG-STAT-ALL-INDEXES-VIEW)
- Martin Kleppmann, *Designing Data-Intensive Applications*, chapter 3 (B-trees, LSM-trees, column storage), optional

## In my words

### Pages and full scans

A page is an 8 KB block, the smallest unit Postgres reads and writes. To read one row, it has to bring in the whole page that holds it. With no index, a lookup is a full scan: Postgres reads every page of the table, and it doesn't stop when it finds the row, because nothing says there isn't another one with the same value. The cost grows with the table. In the lab, 1M rows took 15,424 pages and 40 ms. At 100M rows that would be about 1.5M pages (12 GB) and around 4 s (estimate, linear), probably worse, since that no longer fits in memory.

### B-tree

A B-tree lookup barely slows down as the table grows because it reads very few pages. Each node is an 8 KB page with roughly 300 keys, so each extra level multiplies by 300 how many keys the tree can hold. With 1M rows the tree has 3 levels and a lookup reads 4 pages (3 in the index, 1 in the table). At 100M rows it gains just one level: 5 pages. The 300 isn't a setting, it comes from the key size: 8 KB divided by the size of one entry (key, pointer to the row, header). In the lab, 1M keys over 2,745 pages is about 364 per page. A long key fits fewer entries per page, so the tree gets deeper and bigger, which is why the B-tree on `url` was 109 MB.

### Hash vs B-tree

A hash index is good at exact lookups (`=`): in the lab it read 3 pages against the B-tree's 4. But hashing scatters the keys, so neighbours like `abc` and `abd` end up far apart. That means no ranges and no `ORDER BY`: `BETWEEN` with only the hash index turned into a full scan. In Postgres a hash index also can't be `UNIQUE` or back a primary key. The slug stays a B-tree because it must be unique, and one page less isn't worth losing that.

### Write cost

A new row goes to the end of the table: a sequential write, to the same page, which is already in memory. Each index stores an entry (key plus a pointer to the row) in a leaf of its B-tree; the root and inner nodes only point the way. With random keys (`md5`, a long URL, a random date), each entry lands on an unpredictable leaf, once in each of the 3 indexes. The 246 MB of indexes don't fit in 128 MB of `shared_buffers` (the RAM Postgres keeps for cached pages), so many leaves come from disk, and full leaves split in two, leaving pages half empty. That's why it wasn't 3 times slower: it's 3 random writes, many of them going to disk, against 1 sequential one. In the lab: 10.6 s to 114.4 s, about 10.8 times.

### LSM-tree

An LSM-tree avoids random writes. A write goes to an append-only log on disk (for crash recovery) and into a sorted structure in memory, the memtable. When the memtable fills up, it is written to disk in one go as a sorted, immutable file, an SSTable. Writes are always sequential, which is why Cassandra and RocksDB take so much write throughput. Since SSTables never change, a `DELETE` is a new write too: a tombstone, a marker that says "this key is gone". Reads have to check the memtable and then several SSTables, newest first, so they cost more than a B-tree lookup. Compaction runs in the background, merging SSTables, keeping the newest version of each key and dropping tombstoned data. Until it runs, deleted data still takes disk space and reads still step over the tombstones.

### Row vs column storage

Row storage keeps all columns of one row together on the same page. That suits the redirect: find one row by `slug` and read it whole, in one page. Column storage keeps each column in its own file. That suits a report like "clicks per day over the last year": it reads only the `created_at` column instead of every column of every row, and a column of similar values compresses well. The other way round, each storage is bad: a report on row storage reads the whole table, and one-record lookups or writes on column storage touch one file per column. Rows for transactions and point lookups (OLTP), columns for analytics (OLAP).

### Inverted index

A B-tree is sorted from the first character, so it can find a prefix (`LIKE 'abc%'`) but not text in the middle (`LIKE '%abc%'`): there's no place in the order to start, so Postgres falls back to a full scan. In the lab that was 15,424 pages and 76 ms, with the B-tree on `url` ignored. An inverted index flips the direction: instead of row → content, it maps each piece of content to the rows that have it. `pg_trgm` splits the text into trigrams (3-character pieces), and a GIN index maps each trigram to its rows. A search intersects the lists for the trigrams in the pattern: 56 index pages, 1 table page, 3.3 ms. The cost: the GIN index was 135 MB, bigger than the table, took 27.5 s to build, and makes writes heavier. For real full-text search, with ranking and stemming, a search engine like Elasticsearch is the same idea taken further.

### Which database for which job

- Account balances: a relational database (Postgres). It needs ACID transactions, so a transfer never leaves money half moved.
- Server metrics kept for 30 days: a time-series database (TimescaleDB, Prometheus). Heavy, append-only writes, queries by time range, and old data dropped by chunk.
- A catalog of very different products: a document database (MongoDB), or Postgres with a JSONB column for the attributes that vary, if the rest of the data is relational.
- "People you may know": a graph database (Neo4j). The question is about relationships a few hops away, which turns into many costly joins in SQL.
- The shortener's redirect at 100k requests per second: a key-value store (Redis) in front of the main database. It's a lookup by key with no joins, and the hot links stay in memory.
- Event or log ingestion at high volume: a wide-column store on an LSM-tree (Cassandra), for sequential writes.
- Reports over a lot of history: a columnar database (ClickHouse, BigQuery).

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| No index | Fastest writes, no extra space | Every lookup reads the whole table | Tiny tables, or columns nobody filters on |
| B-tree | Equality, range, `ORDER BY`, prefix, `UNIQUE`; height barely grows with the table | Every write also updates the index, at a random leaf page | The default for almost every column you filter or join on |
| Hash index (Postgres) | One page less than a B-tree on equality, small entries for long keys | No range, no ordering, no `UNIQUE` | Rarely. Equality only, on long keys, with no uniqueness needed |
| GIN with trigrams (`pg_trgm`) | `LIKE '%x%'` without a full scan | Slow to build, bigger than the table, heavier writes | Substring search on a column where a search engine would be overkill |
| LSM-tree (Cassandra, RocksDB) | Sequential writes, very high write throughput | Reads may check several files; deletes are tombstones until compaction | Write-heavy ingestion: events, logs, metrics |
| Row storage | Read or write one whole record in one place | Aggregates read every column of every row | Transactions and point lookups (OLTP) |
| Column storage | Aggregates read only the columns they need, and compress well | Reading or writing one record touches every column file | Reports and analytics over many rows (OLAP) |
| JSONB column in a relational table | Flexible attributes, one database to run | No type checks inside the JSON unless added by hand | Some fields vary per row, but most of the data is relational |

## Where I've seen it

Measured on my machine under WSL2 with Docker Compose (Postgres 17.11, default `shared_buffers` of 128 MB), on 2026-11-11. One run each with `psql`. These runs show the mechanism and are not benchmarks.

Table `pages_demo`: 1M rows, a short text `slug` and a URL of about 84 characters.

| Experiment | Plan | Pages read | Time |
| --- | --- | --- | --- |
| `slug = ?`, no index | Parallel Seq Scan | 15,424 (the whole table) | 40 ms |
| `slug = ?`, B-tree | Index Scan | 4 | 0.069 ms |
| `slug = ?`, hash index | Index Scan | 3 | 0.058 ms |
| `slug BETWEEN ...`, hash index only | Parallel Seq Scan | 15,424 | 32.7 ms |
| `url LIKE '%x%'`, B-tree on `url` | Parallel Seq Scan (index ignored) | 15,424 | 76 ms |
| `url LIKE '%x%'`, GIN with trigrams | Bitmap Index Scan + Bitmap Heap Scan | 56 index + 1 table | 3.3 ms |

"Pages read" is `shared hit + read` from `EXPLAIN (ANALYZE, BUFFERS)`.

- The table took 15,424 pages (121 MB), not the 12,200 that 100 bytes per row predicts. Each row also carries a tuple header of about 24 bytes and a 4-byte line pointer.
- The B-tree on `slug` has `root_level = 2` (`bt_metap`), so 3 levels, and 2,745 pages. With about 300 keys per node, 3 levels reach 27M keys and 4 levels reach 8.1 billion.
- Index sizes: B-tree on `slug` 2,745 pages; hash on `slug` 4,098 pages (32 MB); B-tree on `url` 109 MB; GIN on `url` 135 MB, bigger than the table.
- Build time: B-tree on `url` 7.6 s, GIN on `url` 27.5 s.
- `CREATE UNIQUE INDEX ... USING hash` fails with `access method "hash" does not support unique indexes`.

Write cost, 1M rows with random keys (`md5` slug, long URL, random `created_at`), timed with `\timing`:

| Table | `INSERT` time | Total size |
| --- | --- | --- |
| No index | 10.6 s | 150 MB |
| 3 B-tree indexes (`slug`, `url`, `created_at`) | 114.4 s | 396 MB |

About 10.8 times slower, not 3 times. The table gets appends at the end. Each index gets a write at a random leaf, the 246 MB of indexes don't fit in 128 MB of shared buffers, and leaf splits leave pages half full.

## Self-check

Answer out loud, then write short answers here.

1. Why does a lookup with no index get slower as the table grows, while a B-tree lookup barely changes? Use the page counts.
2. A table goes from 1M to 100M rows. Roughly how many pages does a B-tree lookup read before and after?
3. Why is the link shortener's `slug` a B-tree and not a hash index in Postgres?
4. Adding 3 indexes made inserts almost 11 times slower, not 3 times. Why?
5. In an LSM-tree, how does a `DELETE` work if SSTables are never changed? What does that cost?
6. Why does `LIKE '%abc%'` ignore a B-tree, and what fixes it?
7. How do you find an index nobody uses, and what three things do you check before dropping it?
8. For each, pick a kind of database and say why in one sentence: account balances, server metrics with 30-day retention, a catalog with very different products, "people you may know", the shortener's redirect at 100k requests per second.

## Open questions

- How does a B-tree with sequential keys (bigint identity, UUIDv7) compare with random keys (`md5`, UUIDv4) on insert time and index size?
- How much does `fillfactor` on an index change the page splits seen in the write test?
