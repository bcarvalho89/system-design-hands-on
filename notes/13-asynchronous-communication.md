# Asynchronous communication

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1fRU-WxzzxUx6opkfi9iSUq9S4bxSOeHxhf86AiSiL-Q/edit?usp=sharing) by Matheus Fidelis
- Matheus Fidelis, [Mensageria, eventos, streaming e arquitetura assíncrona](https://fidelissauro.dev/mensageria-eventos-streaming/)

## In my words

### Why async: decoupling a slow or failing step

With asynchronous operations the client doesn't wait for the result. It can leave a "message in the queue" asking for an action to be done when possible, at the worker's own pace. If the service at the end goes down, the client isn't stuck waiting on it.

Producer: whoever puts the message in the queue (the application). Broker: the system that manages the queue (RabbitMQ, Kafka, etc.). Consumer: whoever takes the message off the queue and does the work.

Load leveling is the queue absorbing the difference when the producer sends faster than the consumer can handle (a 2k/s peak against 500/s). To know how long that wait is, use wait = depth / outgoing rate. With 900k in the queue and a net outgoing rate of 400/s, the wait is 2,250 s. In monitoring, an alarm would watch the age of the oldest message in the queue, which shows when there is a delay.

The price is eventual consistency. You know the action was accepted, but not yet whether it was done.

### Messages and events, queues and topics

A message is an order to a known recipient. It uses an imperative verb: Generate, Send...

An event is a notice that something happened. It uses the past tense: Changed, received... Whoever publishes it doesn't know who consumes it, so a new consumer can join without touching the producer.

In a queue, each message goes to a single consumer. Several consumers on the same queue split the work.

In a topic (pub/sub), each event goes to every subscriber, and each one gets its own copy (one to N, fan-out).

Rule for spreading work across replicas: fan-out between groups, queue within a group.

### Ack, delivery guarantees and idempotent consumers

An ack is the notice the consumer sends to the broker saying "done, you can delete this message". Until the ack arrives, the message is pending; if the consumer dies, the broker delivers it again.

Ack before the work = at-most-once: if the consumer dies halfway, the message is already gone and the work never happens (lost, and silently). Work before the ack = at-least-once: if it dies halfway, the message comes back and the work happens again (duplicated). In the Redis Streams lab this gave 0 emails in the first case and 2 in the second.

Exactly-once delivery doesn't exist between systems that fail. In practice you use at-least-once plus an idempotent consumer: the message can arrive twice, but the effect happens once.

An idempotent consumer checks a business key (e.g. `email:confirmation:order:42`, not the message id) before acting. The catch is the order: mark then act loses; act then mark duplicates; act and mark in the same database transaction happens exactly once. When the effect is external (payment gateway, email provider), pass the key to it as an idempotency key, or pick which failure is less bad.

The criterion is cost of losing × cost of duplicating: a card charge is at-least-once with idempotency (it can't be lost or charged twice); a view counter can be at-most-once (the number is approximate, losing one changes nothing).

### Retries and dead letter queues

Backoff: wait longer and longer between tries to give the service time to come back (exponential). Jitter adds a random amount to that wait so many consumers don't reconnect at the same instant.

DLQ (dead letter queue): when the tries run out (the maximum), the message leaves the main queue and goes to a separate queue for investigation, and if appropriate it is re-enqueued after the problem is fixed. Without a DLQ, the message is discarded when the tries run out. The DLQ size must be monitored, because in a healthy system it should be almost empty.

Without these limits, a failing message goes back to the head of the queue and is retried right away. A message at the head of the queue blocks every message behind it (head-of-line blocking). In the lab, with immediate retries the broken message was tried 4,489 times in 5 s and the one behind it never ran; with 4 tries and a 100/200/400 ms backoff, the one behind ran at 7 ms and the broken one went to the DLQ at 706 ms.

Sending messages from the DLQ back to the main queue is called a redrive, and it should be rate limited.

Retries cover transient errors and the DLQ holds the permanent ones. If transient errors end up in the DLQ, the backoff window is too short. A transient error is when the provider is down for a while; a permanent one (a poison message) is a bug or broken JSON that will always fail.

### Kafka: partitions, consumer groups, ordering and replay

Unlike queues, Kafka treats messages as a log (events) where nothing is removed until the retention policy kicks in. To track whether an event was read and processed, the consumer commits how far it has read: one offset per group and per partition.

Events can be partitioned: events with the same key always land in the same partition, in the order they arrived. Order is only guaranteed within a partition, never across the whole topic.

There is no limit on groups: each group gets every event, with its own offset. The limit is inside a group: each partition is read by at most one consumer in the group, so the number of consumers working at the same time in a group is at most the number of partitions.

Spare consumers sit idle, and if a consumer goes down another one is assigned its partition. While that reassignment happens, every other partition stops being processed too (the classic, eager protocol; in the lab with kafkajs, about 7 s with nothing processed). The cooperative protocol moves only the affected partition.

Events can be reprocessed (replay) in two ways: a new group with `fromBeginning` (only when the group has no saved offset), or resetting the offset of an existing group (`--to-earliest`, `--to-datetime`).

The number of partitions is set at creation, with headroom. Changing it later changes `hash % N` and can break per-key ordering.

### AMQP and MQTT, batch and streaming

AMQP is an open messaging protocol, and RabbitMQ is the best-known broker that implements it. It is a real queue: after the ack, the message is deleted.

What sets RabbitMQ apart is that the producer doesn't send straight to a queue; it sends to a sorting center (exchange) along with a routing key (a label). Each queue is tied to the exchange by a binding. The exchange looks at the label and copies the message to every queue whose binding matches.

Exchange types. Direct: the label must equal the binding exactly. Topic: the binding accepts patterns with words separated by dots, where `*` is exactly one word and `#` is zero or more (`pedido.pago` doesn't match `pedido.pago.*`; `pedido.#` matches everything under `pedido`). Fanout: ignores the label and copies to every bound queue.

RabbitMQ fits processing messages and removing them after the ack, with no storage, and when messages need to be routed to their own queues.

Kafka fits messages that should be treated as events and need a retention period, several groups reading the same event, high volume and the option to reprocess.

MQTT is a lightweight pub/sub made for devices with little battery and a poor network, like sensors, cars and card machines. The client keeps a TCP connection open to the broker and publishes to hierarchical topics separated by `/`, with wildcards `+` (one level) and `#` (the rest).

Retained message: the broker keeps the last message of a topic and delivers it right away to whoever subscribes later. Shared subscription: several subscribers split the messages; it is MQTT's consumer group.

MQTT QoS: 0 is at-most-once (can lose). 1 is at-least-once (can duplicate). 2 is exactly one delivery, but only between client and broker, not end to end. A temperature sensor sending every 1 s uses QoS 0 (the next reading comes right after); an "unlock the door" command uses QoS 1.

A command that can be redelivered should carry the desired state ("unlock": repeating it changes nothing), not a relative action ("toggle" twice locks the door again: duplicating turns into losing). If it can't be absolute, send a command id so the target discards repeats.

Batch and streaming: this is about when to process, not how to transport.

Batch accumulates and processes from time to time. It is simple and cheap, but the result is as old as the batch (the overnight report).

Streaming processes each event as it arrives. Latency is seconds, but it costs more and is more complex (fraud detection).

Micro-batch is the middle ground, with small, frequent batches (the clicks in the link shortener).

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Async through a queue | The caller answers fast; a peak waits in the queue instead of failing; a slow or down consumer doesn't break the caller | Eventual consistency (accepted ≠ done); another system to run and monitor (depth, age of the oldest message) | The caller doesn't need the result to continue |
| Queue (competing consumers) | Work is split across replicas; each task runs once per queue | One consumer per message; a new reader means a new queue | Commands: one known job per message |
| Topic (pub/sub) | New consumers join without touching the producer | Each group gets a copy to store and process | Events that several systems react to |
| Ack after the work (at-least-once) | Nothing is lost when a consumer dies | Duplicates: the consumer must be idempotent | Almost always; required for money and anything that can't be lost |
| Ack before the work (at-most-once) | No duplicates, no idempotency code | A crash loses the message silently | Approximate data where one loss doesn't matter (view counters, sensor readings) |
| Retry with backoff, jitter and a cap, then DLQ | Transient errors heal; a poison message stops blocking the queue | Delay for the retried message; a DLQ to watch and redrive | Always. Size the backoff window to cover a typical outage |
| RabbitMQ (AMQP) | Routing by key (direct, topic, fanout); message deleted after ack | No replay; reading means consuming | Task queues with routing, where a message has no value after it is done |
| Kafka | Retention and replay; many groups on the same log; high volume; per-key ordering | Parallelism capped by partitions; partition count hard to change; rebalances pause the group (eager) | Event streams read by several teams, reprocessing after a bug fix |
| MQTT | Light enough for devices on a bad network; QoS per message; retained last value | QoS 2 only covers client to broker; not a log | IoT: sensors, vehicles, device commands |
| Batch | Simple and cheap | Results as old as the batch | Reports, billing, anything that can wait hours |
| Streaming | Results in seconds | State in memory, ordering and reprocessing are harder; costs more | Fraud detection, live recommendations |

## Where I've seen it

Measured on my machine under WSL2 with Node 26.13.0, on 2026-11-18 and 2026-11-19. Every broker ran in a single local Docker container, one run each. These runs show the mechanism and are not benchmarks.

Redis Streams (`redis:8-alpine`, `ioredis` v5), one `OrderPaid` event and an email service with three replicas:

| Setup | Emails sent |
| --- | --- |
| All three replicas in one consumer group | 1 |
| One consumer group per replica | 3 |

Ack order, Redis Streams, the "email" being an `INCR`, each step its own process:

| Order | After the consumer dies and restarts | Emails |
| --- | --- | --- |
| Work, die, ack | 1 pending message found and redelivered | 2 |
| Ack, die, work | 0 pending | 0 |

Retries, an in-memory queue with messages A, B (broken JSON) and C, about 1 ms per try, 5 s run:

| Policy | B tried | C processed | Where B ended |
| --- | --- | --- | --- |
| Back to the head right away, no limit | 4,489 times | never | still blocking the queue |
| 4 tries, backoff 100/200/400 ms, back to the tail | 4 times | at 7 ms | DLQ at 706 ms |

Kafka (`apache/kafka:4.1.0`, one KRaft node, `kafkajs` v2.2.4), topic with 3 partitions, a group of 5 consumers, one event every 500 ms with keys `order-0` to `order-5`, the owner of partition 0 stopped at 10 s:

| What | Result |
| --- | --- |
| Consumers with a partition | 3 of 5; 2 idle |
| Processing between 10.06 s and 17.02 s | none, on any partition (eager rebalance) |
| Who took partition 0 | an idle consumer, from offset 6, where the old owner had committed |
| `order-2` | always partition 0, offsets 0, 2, 4, 6, 8, 10 |
| Sent / processed | 35 / 35 |

Replay on the same topic:

| Step | Events read |
| --- | --- |
| New group `analytics` with `fromBeginning` | 35 |
| Same group again | 0 |
| After `kafka-consumer-groups.sh --reset-offsets --to-earliest` | 35 |

RabbitMQ (`rabbitmq:4.1-management`, `amqplib` v0.10.9), topic exchange with bindings `nota-fiscal` → `pedido.pago.*`, `antifraude` → `pedido.*.br`, `data-lake` → `pedido.#`:

| Routing key | Queues that got it |
| --- | --- |
| `pedido.pago.br` | antifraude, data-lake, nota-fiscal |
| `pedido.cancelado.br` | antifraude, data-lake |
| `pedido.pago` | data-lake |
| `pedido.pago.br.pix` | data-lake |

## Self-check

Answer out loud, then write short answers here.

1. A checkout sends a confirmation email. What do you gain by doing it through a queue, and what do you give up?
2. A 10-minute peak brings 2,000 orders/s against a consumer that handles 500/s, then traffic drops to 100/s. How deep is the queue at the end of the peak, and how long until it is empty?
3. Which two metrics would you alert on for a queue, and why isn't depth alone enough?
4. Command or event: "generate the invoice PDF for order 42" and "user 7 changed their email". Queue or topic for each?
5. An `OrderPaid` event and an email service with three replicas. When are 1 email and when are 3 emails sent?
6. What do at-most-once and at-least-once mean, and which ack order produces each?
7. Why doesn't exactly-once delivery exist, and what do you use instead?
8. An idempotent consumer marks the key and sends the email. Which order loses, which duplicates, and which happens once?
9. Payment charge and view counter: which guarantee for each, and why?
10. What is a poison message, and what happens to the queue if failures go back to the head with no limit?
11. 4 tries with 1 s, 2 s and 4 s backoff, and the email provider is down for 10 minutes at 200 emails/s. Where are the emails, how many, and what would you change?
12. What is a redrive, and why rate limit it?
13. What is the difference between a Kafka log and a RabbitMQ queue when a consumer reads a message?
14. 3 partitions and 5 consumers in one group. How many work? What happens when one stops?
15. Where is ordering guaranteed in Kafka, and how do you keep all events of one order in sequence?
16. A new group with `fromBeginning` reads everything; a second run reads nothing. Why? How do you reprocess last week after a bug fix?
17. 6 partitions, 20 ms per event, 600 events/s. Can the group keep up? How fast does the lag grow, and why is adding partitions not free?
18. Topic exchange: which bindings match `pedido.pago`, given `pedido.pago.*` and `pedido.#`?
19. Invoice PDFs with a separate queue for large orders, and clicks at 50k/s read by three teams with replay: RabbitMQ or Kafka for each?
20. MQTT QoS 0, 1 and 2: what does each guarantee, and why doesn't QoS 2 make the whole flow exactly-once?
21. Why is "unlock" safe to deliver twice and "toggle" is not?
22. Batch, streaming and micro-batch: give an example of each and what each one costs.

## Open questions

- The article also covers FIFO and LIFO, the document, command and event message types, event-driven architecture, and Kafka replication (replication factor, partition leader, producer `acks`). Not covered in the lesson blocks; the article was read on Nov 30, with nothing added here.
- How do BullMQ retries, backoff and failed jobs map to the retry and DLQ ideas here? (Lab 03.)
- How long does a rebalance take with the cooperative protocol, measured on the same setup?
- Where does the idempotency key live when the consumer's effect is a write to Postgres versus a call to an external provider? (Lab 03.)
