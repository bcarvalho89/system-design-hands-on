# CAP, PACELC, ACID and BASE

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1vN_Ls9l0OT0babRJHrqO109O1MEXX4voOI1j9qbL5mA/edit?usp=drive_link) by Matheus Fidelis
- Matheus Fidelis, [Teorema CAP](https://fidelissauro.dev/teorema-cap/)
- Matheus Fidelis, [PACELC](https://fidelissauro.dev/pacelc/)
- Matheus Fidelis, [Databases](https://fidelissauro.dev/databases/) (ACID and BASE sections)
- system-design-primer, [Consistency patterns](https://github.com/donnemartin/system-design-primer#consistency-patterns) and [Availability vs consistency](https://github.com/donnemartin/system-design-primer#availability-vs-consistency)
- Martin Kleppmann, [Please stop calling databases CP or AP](https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html) (optional, after the basics)

## In my words

### CAP

CAP stands for Consistency, Availability and Partition tolerance.

In distributed systems, it is often said that you pick 2 of these 3 properties. But partition tolerance is not optional, because we can't know when a network failure will happen.

So CA is only possible when there are no replicas. In every other case, during a partition you have to choose between returning old data (A) or not returning the data at all (C).

### PACELC

An evolution of CAP that adds an "else": when there is no partition, there is still a choice to make, between latency and consistency.

### ACID

Atomicity: a transaction completes entirely, or on failure nothing of it is applied. It never completes halfway.

Consistency: the database goes from one consistent state to another. The transaction follows the column rules in the schema, such as NULL and INT, and aborts according to the rules defined. This doesn't rule out bugs in the code.

Isolation: with transactions running at the same time, what one transaction sees of the others depends on the isolation level. In Read Committed, it can see inconsistent results caused by other transactions. In Repeatable Read, it takes a "snapshot" of the database at the transaction's first query to keep things consistent.

Durability: before answering a commit, the database writes the change to the WAL (a file on disk). If the process dies, it replays the WAL when it starts again. Everything that was committed comes back, and whatever was not committed is discarded.

### BASE

Basically Available: the system maximizes availability, but doesn't guarantee the data is always available.

Soft state: data can manage itself and change without any external action.

Eventual consistency: replicated data becomes consistent eventually, because there is a sync delay between the primary and a replica.

### The two Cs

Consistency in CAP and consistency in ACID are not the same thing. In CAP, every node of the database shows the same data. In ACID, it is the validation of the transaction at commit time.


## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Favor consistency during a partition | Reads never return a value older than the latest write | Requests fail while the partition lasts | A stale answer costs more than an error (balances, stock) |
| Favor availability during a partition | Requests keep getting answers | Answers can be stale, and replicas can disagree | A stale answer costs less than an error (feeds, counters, dashboards) |
| Favor latency when there's no partition | Writes return without waiting for replicas | A replica can lag, and a failover can lose recent writes | Losing or delaying the latest writes is acceptable |
| Favor consistency when there's no partition | Replicas confirm before the write returns | Every write pays the round trip to the replica | Confirmed writes must survive losing the primary |
| Read Committed | Fewer aborted transactions, no snapshot held for long | A multi-query report can mix before and after states | Single-statement reads and short transactions |
| Repeatable Read | One stable snapshot for the whole transaction | Older snapshot, and concurrent updates can abort the transaction | Reports and anything reading several rows that must add up |

## Where I've seen it

Measured on my machine under WSL2 with Docker Compose (Postgres 17.11, Redis 8.10.3, primary and replica on the same host), on 2026-11-10. These runs show the mechanism and are not benchmarks.

Postgres, A = 100, B = 0, one run each with `psql`:

| Experiment | Result |
| --- | --- |
| Debit in autocommit, then disconnect | A = 70, B = 0 |
| Debit inside `BEGIN`, then disconnect without `COMMIT` | A = 100, B = 0 |
| Transfer that breaks `CHECK (saldo >= 0)`, then `COMMIT` | `COMMIT` answered `ROLLBACK`, balances unchanged |
| Read twice in Read Committed around another commit | 100, then 70 |
| Read twice in Repeatable Read around another commit | 70, then 70, and 40 after its own `COMMIT` |
| `SIGKILL` with one committed and one uncommitted write | Log showed automatic recovery; committed write kept, uncommitted write gone |

`SIGKILL` kills the process while the OS stays up, so that run does not cover a power loss.

Redis primary and replica, network cut with `docker network disconnect`, one run each:

| `replica-serve-stale-data` | Replica answer during the partition | After the network came back |
| --- | --- | --- |
| `yes` (default) | Old value | New value |
| `no` | `MASTERDOWN` error | New value |

Write latency with no partition, 1,000 writes in sequence with `redis-cli` inside the primary container, `time`, 3 runs:

| Round | Time (same in all 3 runs) |
| --- | --- |
| `SET` | 0.14 s |
| `SET` + `WAIT 1 1000` | 0.38 s |

About 2.7 times slower with almost no network between the nodes. The 1000 in `WAIT` is a timeout: the command returns as soon as the replica confirms.

## Self-check

Answer out loud, then write short answers here.

1. Why is "pick 2 of 3" a misleading way to describe CAP?
2. What does PACELC add that CAP doesn't cover?
3. A user changes their password and is redirected to a page that reads from a replica. What can go wrong, and how would you fix it?
4. MongoDB with `w: majority` and `readConcern: majority`: where does it sit in PACELC? And with `w: 1` and reads from secondaries?
5. Is a single Postgres instance "CA"? Why is that question a bit off?
6. In the link shortener, which data needs strong consistency and which can be eventual? Why?
7. ACID's C and CAP's C: are they the same thing?

## Open questions

- How much does waiting for a replica cost in Postgres (`synchronous_commit`), measured with real network latency between the nodes?
