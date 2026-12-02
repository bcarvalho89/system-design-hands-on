# AWS and serverless, in concept

Status: done

Outside the course syllabus. Added on Nov 20 because job posts ask for it.

## Sources

- [AWS Lambda developer guide](https://docs.aws.amazon.com/lambda/latest/dg/welcome.html)
- [Amazon SQS developer guide](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html)

## In my words

### 1. What I studied, mapped to AWS

- API Gateway: the HTTP edge of Fastify (routes).
- Lambda: a function that runs when an event arrives (the Worker).
- SQS: a queue, each message processed by one consumer (BullMQ).
- SNS: pub/sub, delivers a copy to each subscriber (lessons 12 and 13).
- S3: file storage. It holds the originals; a CDN (CloudFront) keeps copies close to the user.

With SQS the DLQ is only configuration, and the message moves by itself. In BullMQ I had to write the handler. A subscriber may miss a message because of a failure, so SNS + SQS is common: each subscriber has its own copy of the message, waiting in its own queue to be processed.

### 2. How Lambda runs: one request per environment, cold starts, limits

Lambda runs in an execution environment, like a mini container with the code and Node. In the default model, each environment handles one request at a time.

50 requests at the same time, each waiting 200 ms for the database:

- Fastify: 1 process. All 50 wait for the database together, and the event loop stays free.
- Lambda: 50 environments, each one idle until the database answers its own request.

There is a cold start cost, the wait to create a new environment: download the code, start Node and run the code outside the handler.

### 3. Database connections

Each environment opens its own pool, and environments don't share memory. Postgres allows 100 connections by default. The fix is a connection pooler (RDS Proxy or PgBouncer) that lends a few real connections to many environments.

Behind a pooler in transaction mode, everything you need has to fit between `BEGIN` and `COMMIT`.

### 4. Cost at volume and when not to use it

Lambda charges per call and per GB-second (memory × time running).

Avoid Lambda when traffic is high and constant, the work takes more than 15 min, latency has to be low (cold start), or the process holds a long connection.

It fits irregular traffic, peaks, event-driven tasks and a small team with no servers to look after.

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Lambda | Scales by itself; nothing to pay when idle | Cold starts; one request per environment in the default model; 15 min limit | Irregular or event-driven work |
| Container, always on | Many requests per process, shared pool, steady latency | Paid while idle; scaling is mine to set up | High, constant traffic |
| SNS alone | Simple fan-out | No queue for a subscriber to drain at its own pace | Short, loss-tolerant notifications |
| SNS + SQS | Each subscriber has its own queue, retries and DLQ | More pieces; at-least-once, so consumers must be idempotent | Several systems need the same event |
| API Gateway → Lambda | The client gets the result right away | Excess load is throttled and the client sees an error | The caller needs the answer now |
| SQS → Lambda | Excess load waits in the queue | The result comes later | The work can be asynchronous |
| Connection pooler in transaction mode | Few real connections serve many clients | Session state is unreliable (session advisory locks, `SET`); does not speed up the database | Many short-lived clients |
| Reserved concurrency | Guarantees a share for a function and caps it | That share is not available to other functions | Protecting the database or a critical function |

## Where I've seen it

Nothing was deployed or measured on AWS. The closest thing I ran is lab 03 with BullMQ: redelivery after a crash, a duplicate skipped through `processed_messages`, 5 attempts with backoff, and a DLQ handler.

Estimates worked out in the session:

- 2,000 req/s × 0.2 s = 400 environments, under the default limit of 1,000 per region. If the database slows down to 1 s, it needs 2,000, and about 1,000 req/s are throttled.
- 400 environments × 1 connection against `max_connections = 100`: about 300 are left without one. Behind a pooler, 20 connections × 200 transactions/s (5 ms each) = 4,000/s; at 1 s each, only 20/s.
- 512 MB for 100 ms: about US$ 1 per million calls (US$ 0.83 compute + 0.20 calls), from list prices recalled for us-east-1 and not checked, without API Gateway, database or traffic. Against a hypothetical container at US$ 150 a month, break-even is near 150M calls a month (~58 req/s).

## Self-check

- Which AWS service maps to each piece of lab 03?
- Why put SQS behind SNS instead of subscribing the function directly?
- What happens when the visibility timeout ends before the work does, and which piece of lab 03 keeps the ledger right? What does it not protect?
- 2,000 req/s at 200 ms: how many environments? And at 1 s?
- What happens to the excess with API Gateway in front, and with SQS in front?
- What is the difference between the 15 min limit and the time an environment stays warm?
- Why is a session advisory lock unsafe behind a pooler in transaction mode, and why is `pg_advisory_xact_lock` safe?
- Why does `recordPayment` work behind PgBouncer in transaction mode?
- Invoice PDFs at 5,000 a day, checkout at 800 req/s all day: Lambda or container for each, and why?

## Open questions

- How long are real cold starts for a Node function, and how much does provisioned concurrency cost to avoid them?
- Lambda with SQS processes batches: how do partial batch failures work?
- How does RDS Proxy pinning show up in practice?
- Current list prices, checked against the AWS calculator.
