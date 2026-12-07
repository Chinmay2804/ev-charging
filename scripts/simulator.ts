
import { pool } from "../src/lib/db.js";
import { publishTelemetry } from "../src/lib/broker.js";

async function main() {
  try {
    const q = await pool.query(
      `SELECT
         cs.id AS session_id,
         cs.tenant_id,
         cs.started_at,
         cs.ended_at,
         co.station_id
       FROM charging_sessions cs
       JOIN connectors co ON co.id = cs.connector_id
       ORDER BY cs.created_at
       LIMIT 1000`,
    );

    let sent = 0;
    let duplicates = 0;

    for (const session of q.rows) {
      const start = new Date(session.started_at).getTime();
      const end = new Date(session.ended_at).getTime();

      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw new Error(`Invalid session timestamps: ${session.session_id}`);
      }

      const batch = Array.from({ length: 10 }, (_, i) => ({
        eventId: `sim-${session.session_id}-${i}`,
        sessionId: session.session_id,
        stationId: session.station_id,
        tenantId: session.tenant_id,
        occurredAt: new Date(
          start + ((end - start) * i) / 9,
        ).toISOString(),
        meterWh: 100000 + Math.round((i * 10000) / 9),
      }));

      // Randomize delivery order to test out-of-order processing.
      const shuffled = [...batch].sort(() => Math.random() - 0.5);

      for (const event of shuffled) {
        await publishTelemetry(event);
        sent++;

        // Deliberately publish occasional duplicate events.
        if (Math.random() < 0.12) {
          await publishTelemetry(event);
          sent++;
          duplicates++;
        }
      }
    }

    console.log({
      sessions: q.rows.length,
      uniqueEvents: q.rows.length * 10,
      duplicateEvents: duplicates,
      totalPublished: sent,
    });
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
