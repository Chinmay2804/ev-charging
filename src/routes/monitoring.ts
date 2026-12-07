
import { Router } from "express";
import { Redis } from "ioredis";

import { pool } from "../lib/db.js";
import { channel } from "../lib/broker.js";
import { authenticate, allow } from "../middleware/auth.js";

export const monitoring = Router();

const operatorAccess = [
  "SUPER_ADMIN",
  "NETWORK_OPERATOR",
  "STATION_MANAGER",
] as const;

monitoring.use(authenticate);
monitoring.use(allow(...operatorAccess));

function tenantScope(req: Parameters<typeof authenticate>[0]) {
  return req.actor!.tenantId;
}

// GET /monitoring/overview
monitoring.get("/overview", async (req, res, next) => {
  try {
    const tenantId = tenantScope(req);

    if (!tenantId && req.actor!.role !== "SUPER_ADMIN") {
      return res.status(403).json({ error: "Tenant required" });
    }

    const [stations, connectors, sessions, telemetry, billing] =
      await Promise.all([
        pool.query(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
             COUNT(*) FILTER (WHERE status = 'PAUSED')::int AS paused,
             COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
             COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
             COALESCE(SUM(total_energy_kwh), 0)::numeric(14,3)::text AS total_energy_kwh
           FROM charging_sessions
           WHERE ($1::uuid IS NULL OR tenant_id = $1)`,
          [tenantId],
        ),

        pool.query(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE status = 'AVAILABLE')::int AS available,
             COUNT(*) FILTER (WHERE status = 'OCCUPIED')::int AS occupied,
             COUNT(*) FILTER (WHERE status = 'FAULTED')::int AS faulted
           FROM connectors
           WHERE ($1::uuid IS NULL OR tenant_id = $1)`,
          [tenantId],
        ),

        pool.query(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
             COUNT(*) FILTER (WHERE status = 'PAUSED')::int AS paused,
             COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
             COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed
           FROM charging_sessions
           WHERE ($1::uuid IS NULL OR tenant_id = $1)`,
          [tenantId],
        ),

        pool.query(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE processing_status = 'PROCESSED')::int AS processed,
             COUNT(*) FILTER (WHERE processing_status = 'PENDING')::int AS pending,
             COUNT(*) FILTER (WHERE processing_status = 'REJECTED')::int AS rejected
           FROM telemetry_events
           WHERE ($1::uuid IS NULL OR tenant_id = $1)`,
          [tenantId],
        ),

        pool.query(
          `SELECT
             COUNT(*)::int AS invoices,
             COALESCE(SUM(amount), 0)::numeric(14,2) AS invoiced_amount,
             COUNT(*) FILTER (WHERE status = 'PAID')::int AS paid,
             COUNT(*) FILTER (WHERE status = 'UNPAID')::int AS unpaid,
             COUNT(*) FILTER (WHERE status = 'REFUNDED')::int AS refunded
           FROM invoices
           WHERE ($1::uuid IS NULL OR tenant_id = $1)`,
          [tenantId],
        ),
      ]);

    res.json({
      stations: stations.rows[0],
      connectors: connectors.rows[0],
      sessions: sessions.rows[0],
      telemetry: telemetry.rows[0],
      billing: billing.rows[0],
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// GET /monitoring/stations
monitoring.get("/stations", async (req, res, next) => {
  try {
    const tenantId = tenantScope(req);

    if (!tenantId && req.actor!.role !== "SUPER_ADMIN") {
      return res.status(403).json({ error: "Tenant required" });
    }

    const result = await pool.query(
      `SELECT
         s.id,
         s.name,
         s.status,
         s.location,
         s.last_heartbeat_at,
         n.name AS network_name,
         COUNT(c.id)::int AS connector_count,
         COUNT(c.id) FILTER (WHERE c.status = 'AVAILABLE')::int AS available,
         COUNT(c.id) FILTER (WHERE c.status = 'OCCUPIED')::int AS occupied,
         COUNT(c.id) FILTER (WHERE c.status = 'FAULTED')::int AS faulted
       FROM stations s
       LEFT JOIN networks n ON n.id = s.network_id
       LEFT JOIN connectors c ON c.station_id = s.id
       WHERE ($1::uuid IS NULL OR s.tenant_id = $1)
       GROUP BY s.id, n.name
       ORDER BY s.created_at DESC`,
      [tenantId],
    );

    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET /monitoring/sessions
monitoring.get("/sessions", async (req, res, next) => {
  try {
    const tenantId = tenantScope(req);

    if (!tenantId && req.actor!.role !== "SUPER_ADMIN") {
      return res.status(403).json({ error: "Tenant required" });
    }

    const result = await pool.query(
      `SELECT
         cs.id,
         cs.status,
         cs.started_at,
         cs.ended_at,
         cs.total_energy_kwh,
         cs.total_amount,
         cu.name AS customer_name,
         s.name AS station_name,
         c.connector_number
       FROM charging_sessions cs
       JOIN customers cu ON cu.id = cs.customer_id
       JOIN connectors c ON c.id = cs.connector_id
       JOIN stations s ON s.id = c.station_id
       WHERE ($1::uuid IS NULL OR cs.tenant_id = $1)
       ORDER BY cs.started_at DESC
       LIMIT 100`,
      [tenantId],
    );

    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET /monitoring/telemetry
monitoring.get("/telemetry", async (req, res, next) => {
  try {
    const tenantId = tenantScope(req);

    if (!tenantId && req.actor!.role !== "SUPER_ADMIN") {
      return res.status(403).json({ error: "Tenant required" });
    }

    const [summary, recent] = await Promise.all([
      pool.query(
        `SELECT
           processing_status,
           COUNT(*)::int AS total
         FROM telemetry_events
         WHERE ($1::uuid IS NULL OR tenant_id = $1)
         GROUP BY processing_status`,
        [tenantId],
      ),

      pool.query(
        `SELECT
           event_id,
           station_id,
           session_id,
           occurred_at,
           meter_wh,
           processing_status,
           error,
           received_at,
           processed_at
         FROM telemetry_events
         WHERE ($1::uuid IS NULL OR tenant_id = $1)
         ORDER BY received_at DESC
         LIMIT 50`,
        [tenantId],
      ),
    ]);

    res.json({
      summary: summary.rows,
      recent: recent.rows,
    });
  } catch (error) {
    next(error);
  }
});

// GET /monitoring/queues
monitoring.get("/queues", async (_req, res, next) => {
  try {
    const ch = await channel();

    const names = [
      "telemetry.ingest",
      "telemetry.retry",
      "telemetry.dead-letter",
    ];

    const queues = await Promise.all(
      names.map(async (name) => {
        const info = await ch.checkQueue(name);

        return {
          name,
          messages: info.messageCount,
          consumers: info.consumerCount,
        };
      }),
    );

    res.json(queues);
  } catch (error) {
    next(error);
  }
});

// GET /monitoring/health
monitoring.get("/health", async (_req, res) => {
  const health = {
    database: "unknown",
    redis: "unknown",
    rabbitmq: "unknown",
  };

  try {
    await pool.query("SELECT 1");
    health.database = "healthy";
  } catch {
    health.database = "unhealthy";
  }

  const redis = new Redis(
    process.env.REDIS_URL ?? "redis://localhost:6379",
    {
      lazyConnect: true,
      connectTimeout: 1500,
      maxRetriesPerRequest: 1,
    },
  );

  try {
    await redis.connect();
    await redis.ping();
    health.redis = "healthy";
  } catch {
    health.redis = "unhealthy";
  } finally {
    redis.disconnect();
  }

  try {
    const ch = await channel();
    await ch.checkQueue("telemetry.ingest");
    await ch.checkQueue("telemetry.retry");
    await ch.checkQueue("telemetry.dead-letter");
    health.rabbitmq = "healthy";
  } catch {
    health.rabbitmq = "unhealthy";
  }

  const healthy = Object.values(health).every(
    (status) => status === "healthy",
  );

  res.status(healthy ? 200 : 503).json({
    status: healthy ? "healthy" : "degraded",
    services: health,
    timestamp: new Date().toISOString(),
  });
});

// GET /monitoring/billing
monitoring.get("/billing", async (req, res, next) => {
  try {
    const tenantId = tenantScope(req);

    if (!tenantId && req.actor!.role !== "SUPER_ADMIN") {
      return res.status(403).json({ error: "Tenant required" });
    }

    const [invoices, ledger] = await Promise.all([
      pool.query(
        `SELECT
           id,
           customer_id,
           session_id,
           amount,
           status,
           created_at
         FROM invoices
         WHERE ($1::uuid IS NULL OR tenant_id = $1)
         ORDER BY created_at DESC
         LIMIT 50`,
        [tenantId],
      ),

      pool.query(
        `SELECT
           id,
           customer_id,
           session_id,
           invoice_id,
           kind,
           amount,
           currency,
           description,
           created_at
         FROM ledger_transactions
         WHERE ($1::uuid IS NULL OR tenant_id = $1)
         ORDER BY created_at DESC
         LIMIT 50`,
        [tenantId],
      ),
    ]);

    res.json({
      invoices: invoices.rows,
      ledger: ledger.rows,
    });
  } catch (error) {
    next(error);
  }
});
