# CAP, PACELC, ACID and BASE

Status: todo (lesson 3, planned for 2026-11-11)

## Sources

- Matheus Fidelis, [Teorema CAP](https://fidelissauro.dev/teorema-cap/)
- Matheus Fidelis, [PACELC](https://fidelissauro.dev/pacelc/)
- Matheus Fidelis, [Databases](https://fidelissauro.dev/databases/) (ACID and BASE sections)
- system-design-primer, [Consistency patterns](https://github.com/donnemartin/system-design-primer#consistency-patterns) and [Availability vs consistency](https://github.com/donnemartin/system-design-primer#availability-vs-consistency)
- Martin Kleppmann, [Please stop calling databases CP or AP](https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html) (optional, after the basics)

## In my words

<!-- Write after reading, without looking at the sources. -->

### CAP

### PACELC

### ACID

### BASE

## Trade-offs

<!-- For each: what do I gain, what do I give up, when would I pick it? -->

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Favor consistency during a partition | | | |
| Favor availability during a partition | | | |
| Favor latency when there's no partition | | | |

## Where I've seen it

<!-- MongoDB with different read/write concerns, Postgres with replicas, a cache in front of a DB... -->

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
