
import { pool } from "../src/lib/db.js";
import { publishTelemetry } from "../src/lib/broker.js";

const events = [
  {
    eventId: "worker-outage-test-001",
    meterWh: 100000,
  },
  {
    eventId: "worker-outage-test-002",
    meterWh: 105000,
  },
  {
    eventId: "worker-outage-test-003",
    meterWh: 110000,
  },
];

async function main() {
  try {
    const sessionId = "88430379-5771-4fde-ae5b-f5ed4333f60e";

    const result = await pool.query(
      `SELECT cs.tenant_id, co.station_id, cs.started_at
       FROM charging_sessions cs
       JOIN connectors co ON co.id = cs.connector_id
       WHERE cs.id = $1`,
      [sessionId],
    );

    if (!result.rowCount) {
      throw new Error("Test session not found");
    }

    const session = result.rows[0];

    for (const event of events) {
      await publishTelemetry({
        ...event,
        sessionId,
        tenantId: session.tenant_id,
        stationId: session.station_id,
        occurredAt: new Date(
          new Date(session.started_at).getTime() + 1000,
        ).toISOString(),
      });
    }

    console.log("Published test events:", events.length);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
