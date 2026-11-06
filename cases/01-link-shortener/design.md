# Case: Link shortener

- Statement: [BASICO_ENCURTADOR_DE_LINKS.md](https://github.com/bcarvalho89/linuxtips-curso-descomplicando-o-system-design/blob/main/cases/BASICO_ENCURTADOR_DE_LINKS.md) (Portuguese)
- Level: basic
- Date: 
- Time spent: 45 min (timed) + review

## The problem, in short

A small marketing agency wants short links for its clients' local campaigns. Clients create a short link through an API, visitors get redirected to the original URL, and the agency wants daily click counts per link. Load starts small (a few dozen clients, up to a few thousand clicks a day), with a fast redirect, strong consistency on the redirect lookup, and click stats that can lag. The follow-up asks how the design changes at 100, 1,000, 10,000 and 100,000 requests per second.

Read the original for the full requirement list before starting the clock.

## 1. Requirements

### Functional

### Non-functional

### Out of scope

## 2. Estimates

<!-- Mark every number as an estimate and show the math. Do it for each load level. -->

| Load | Redirects/s | Creates/s | Storage per year | Notes |
| --- | --- | --- | --- | --- |
| MVP | | | | |
| 100 TPS | | | | |
| 1,000 TPS | | | | |
| 10,000 TPS | | | | |
| 100,000 TPS | | | | |

## 3. API

## 4. Data model

## 5. High-level design

![diagram](diagram.png)

<!-- Keep the redirect path and the click-stats path separate. -->

## 6. Deep dives

<!-- Slug generation and collisions. 301 vs 302 and what it does to click counts. Cache. -->

## 7. Bottlenecks and scaling

<!-- What changes at each load level? -->

## 8. Failure modes

| Failure | Impact | Mitigation |
| --- | --- | --- |
| | | |

## 9. What I got wrong

<!-- Fill in after the review and the comparison with the reference. -->
