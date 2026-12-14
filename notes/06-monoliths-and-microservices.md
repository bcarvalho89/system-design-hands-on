# Monoliths and microservices

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1jXQ5mPBDYjWg7imHVf50eDz0YYWcSi_d9MHtRUqfZMQ/edit?usp=drive_link) by Matheus Fidelis
- Matheus Fidelis, [Monolitos e microsserviços](https://fidelissauro.dev/monolitos-microservicos/)

## In my words

### Monolith vs microservices

A monolith is one program with one deploy and usually one database, and its parts call each other with function calls. Microservices split it into one program per business capability, each with its own deploy and ideally its own database, and the calls go over the network.

Splitting a module out gives it a clear scope and makes it harder for modules to interfere with each other. Clear boundaries alone don't need a split, though: a monolith with well-separated modules has them too. What only the split gives is a separate deploy, separate scaling and a failure that stays in one service.

That gain disappears when the service still depends on something shared. A service is only isolated up to the first resource it shares with another one. Example: reports move to their own service on another machine but keep using the same Postgres server as checkout. A heavy report query takes the database CPU, and checkout gets slow just like before, even if the two use different tables. Services that are split on paper but tied by a database or by a coordinated deploy are a distributed monolith: the cost of the network without the isolation.

Ways to take the heavy query away from checkout, when a few minutes of lag are fine:

- Cache: the query runs less often, but a miss still runs it on the primary, and every filter is a different key.
- Read replica: the query uses another machine's CPU. The cost is one more piece to run and eventual consistency, and the report is still tied to checkout's schema.
- Its own database, fed by events: isolated in CPU and schema. It costs the most to build and run.

### What the split costs

Splitting doesn't make a system more resilient by itself. If the services call each other synchronously and one of them fails, the whole chain fails. Three costs, separate from each other:

- Latency: a function call becomes a network call, and calls in sequence add up.
- Availability: the request needs every service in the chain to answer, so the availabilities multiply. Three services at 99.9% give 0.999³ ≈ 99.7%. Shortcut: add the failures, 3 × 0.1% = 0.3%. In a 30-day month that is about 130 minutes down instead of 43, and no single service got worse. (Assumes independent failures, no retry and no fallback.)
- Consistency: each service has its own database, so there is no single `COMMIT` or `ROLLBACK` for all of them.

To shorten the chain, ask of each call: does the request need this answer to continue? If not, it goes to a queue. A confirmation email at 99% inside the synchronous chain would take it from 99.7% to 98.7%; in a queue, the order closes and the email goes out later. Publishing to the queue is also a call that can fail, so the event is saved in the same transaction as the order (outbox).

For consistency, example: stock reserves one unit and commits, then payment refuses the card. The unit is held for an order that doesn't exist. A lock doesn't help: it stops two people from changing the same thing at the same time, and it doesn't undo a commit. The way out is a compensation, a new operation that cancels the effect, like cancelling a hotel booking when the flight falls through: the reservation goes from `reserved` to `released`, or to `confirmed` if the payment is approved. An `expires_at` on the reservation covers a checkout that dies halfway. This sequence of steps with compensations is a saga (lesson 19).

### Where to draw the lines

Draw the line along the business, not along technical layers. A bounded context is a part of the business where each word has one meaning, with its own rules and data. "Product" is photos and a description in the catalog, a quantity in stock, and weight and size in delivery. When a word changes meaning, a line probably passes there.

What changes together stays together. Example: adding a gift message to an order. If the services are screens, rules and data, all three change and have to be deployed in order. If they are catalog, checkout and delivery, only checkout changes.

Conway's Law: a system ends up copying the way the teams that build it communicate. Separate frontend, backend and database teams tend to produce the cut by layers. So choosing the services is also choosing who owns what.

A modular monolith is one program with one deploy, divided inside along the same business lines. A module doesn't read another module's tables, it calls its public functions (`catalog.getPrice(id)`). Mistakes are cheap: moving a line between modules is a refactor, while between services it means migrating data and API contracts.

For a new shop with 4 developers and little traffic I would start with a modular monolith instead of 8 services. I would split a module out when its load or its failures start to hurt the rest and it needs isolation, or when the team grows and a squad owns that area and needs its own deploy.

## Trade-offs

| Option | Pick it when | What I give up |
| --- | --- | --- |
| Monolith | Small team, new product, boundaries still unknown | Parts can't be deployed, scaled or fail separately |
| Modular monolith | Same, and the business areas are getting clear | Same as above, plus the discipline to keep the boundaries |
| Microservices | A part needs its own deploy, scale or failure isolation, and a team owns it | Local calls, a single transaction, simple operation and debugging |

Before splitting, try the cheaper steps: a read replica, a queue, or the same code with two entry points (API and worker).

## Where I've seen it

- Labs 03 and 04 in this repo: API and worker share the code and the database but run as separate processes. They deploy and scale apart, and still share Postgres.
- From the article: Istio went from microservices back to a single unit because it was easier to run, and Shopify is a reference for the modular monolith.

## Self-check

- What does a split give that a well-divided monolith doesn't?
- Reports move to their own service but share Postgres with checkout. What happens during a heavy report, and what are three ways out?
- What is a distributed monolith? Give two things that cause one.
- Three services at 99.9% are called in sequence. What is the availability of the request? What if an email service at 99% joins the chain?
- How do you decide if a call is synchronous or goes to a queue?
- Stock is reserved and committed, then payment refuses. Why doesn't a lock help, and what does?
- What is a bounded context? Use the word "product" as the example.
- Why is cutting services by technical layer a problem?
- 4 developers, a new product, and the CTO wants 8 microservices. What do you recommend, and what would make you split the first module?

## Open questions

- How are API contracts versioned so that two services can deploy independently? Expand/contract migrations come in lab 11.
- How is one request followed across services? Tracing comes in lab 07 and lesson 28.
- From the article, not covered in the blocks: the ubiquitous language of Domain-Driven Design, and anemic domain models (objects that only hold data, with no behavior).
- How do you enforce module boundaries in a Node monolith? NestJS modules in lab 05 are a first look.
