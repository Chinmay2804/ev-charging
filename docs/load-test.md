# Load test protocol

A reproducible k6 scenario is provided at `tests/load.js`. It targets 250 telemetry requests/second for 60 seconds, with a 500 ms p95 target and under 1% HTTP errors. Run it after creating a station API JWT and a valid station/session pair:

```bash
k6 run -e BASE_URL=http://localhost:8080 -e TOKEN="$TOKEN" -e STATION_ID="$STATION_ID" -e SESSION_ID="$SESSION_ID" tests/load.js
```

No benchmark result is claimed in this repository because no runtime benchmark has been executed in the target deployment environment. Record the k6 summary, API CPU/memory, PostgreSQL connection utilization, RabbitMQ ready/unacked message counts, worker throughput and DLQ depth when running it. Repeat with 1, 2 and 4 workers to demonstrate independent scaling.
