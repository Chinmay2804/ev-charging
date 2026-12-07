# Interview walkthrough: station reconnect storm

1. A station buffers readings locally during an outage. When connectivity returns, it submits a batch. Each reading keeps its original `occurredAt` and stable `eventId`.
2. The API validates that the station, tenant and session are related, then publishes each event to RabbitMQ. HTTP 202 means accepted for asynchronous processing, not billed.
3. RabbitMQ can redeliver after worker crashes. `telemetry_events.event_id UNIQUE` makes duplicate delivery harmless.
4. Worker transactions lock the session row. This serializes recomputation for one session while allowing different sessions to process concurrently.
5. All readings for that session are sorted by event time and stable event ID. The worker validates monotonic cumulative meter registers and calculates `last - first`; it does not sum repeated cumulative readings.
6. If a valid earlier event arrives late, the complete ordered set is recalculated. Energy is derived from the canonical event set, not from message arrival order.
7. Session stop creates an invoice and a uniquely keyed ledger charge in one database transaction. Repeating stop cannot create a second charge because invoice session uniqueness and ledger idempotency key protect it.
8. If later evidence requires a correction, insert a new `ADJUSTMENT` ledger row referencing the original transaction. Never edit the old transaction.

## Important caveat to explain honestly

This implementation is the core demonstrator. Production hardening still requires a transactional outbox relay, authenticated station batch signatures, retention and replay policies, full peak/off-peak energy segmentation, and an integration suite that kills workers during commits. Do not claim the outbox relay or full OCPP protocol is already implemented.
