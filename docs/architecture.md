# Architecture and correctness notes

## Event ingestion path
1. A station-authenticated request is validated and associated with a station, tenant and session. Production station auth should use per-station HMAC/API credentials; this starter's JWT role is a development convenience.
2. API publishes a persistent message to RabbitMQ and returns HTTP 202. For strict publish durability, the API should persist an outbox row in the same transaction as the accepted event, then a publisher relay confirms broker delivery. The schema includes the outbox table; relay implementation is a next hardening step.
3. Workers use `prefetch` for bounded in-flight work. The unique `telemetry_events.event_id` key makes redelivery idempotent.
4. A worker locks a transaction boundary, validates tenant/station/session ownership, stores the event, sorts the session's event-time readings and recomputes cumulative energy. A late event therefore causes deterministic recomputation rather than incremental double counting.
5. Meter readings are cumulative Wh registers. A reading that decreases relative to the previous valid event-time reading is marked invalid and surfaced for investigation; it is not silently subtracted.

## Billing invariants
- PostgreSQL NUMERIC columns store money and energy. The service uses integer paise for the basic charge calculation.
- A session snapshots its pricing rule at start. Pricing changes do not rewrite prior sessions.
- Stopping a session creates/updates its invoice and inserts a uniquely keyed charge ledger row in one transaction. Ledger rows are append-only by application convention; corrections must be new `ADJUSTMENT` rows.
- The partial unique index prevents more than one ACTIVE or PAUSED session per connector under concurrent requests.

## Known scope boundaries
This is a runnable engineering starter, not a claim of complete production compliance. Peak/off-peak interval splitting, subscription allowance reservation/consumption, payment provider webhook verification, HMAC station credentials, full outbox relay, RBAC resource scopes for every role, OCPP protocol handling, Prometheus metrics, and automated alert rules are extension points. The current simple charge calculation applies the session's base kWh rate; it does not yet prorate energy across peak windows. Do not represent these as completed features in an interview.
