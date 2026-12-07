import { Router } from "express";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { pool, tx } from "../lib/db.js";
import { publishTelemetry } from "../lib/broker.js";
import { authenticate, allow } from "../middleware/auth.js";
import { calculateCharge } from "../services/pricing.js";
export const api = Router();

api.post("/auth/dev-token", async (_req, res) => {
  // Demo authentication is available only in explicit development mode.
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.DEMO_AUTH_ENABLED !== "true"
  ) {
    return res.status(404).json({ error: "Not found" });
  }

  const config = z
    .object({
      userId: z.string().uuid(),
      tenantId: z.string().uuid(),
      jwtSecret: z.string().min(32),
    })
    .safeParse({
      userId: process.env.DEMO_USER_ID,
      tenantId: process.env.DEMO_TENANT_ID,
      jwtSecret: process.env.JWT_SECRET,
    });

  if (!config.success) {
    return res.status(503).json({
      error: "Demo authentication is not configured correctly.",
    });
  }

  const token = jwt.sign(
    {
      id: config.data.userId,
      tenantId: config.data.tenantId,
      role: "NETWORK_OPERATOR",
    },
    config.data.jwtSecret,
    { expiresIn: "8h" },
  );

  res.json({ token });
});
api.get("/networks", authenticate, async (req, res) => {
  const a = req.actor!;
  const q =
    a.role === "SUPER_ADMIN"
      ? await pool.query("SELECT * FROM networks ORDER BY created_at DESC")
      : await pool.query(
          "SELECT * FROM networks WHERE tenant_id=$1 ORDER BY created_at DESC",
          [a.tenantId],
        );
  res.json(q.rows);
});
api.post(
  "/networks",
  authenticate,
  allow("SUPER_ADMIN", "NETWORK_OPERATOR"),
  async (req, res) => {
    const b = z.object({ name: z.string().min(2) }).safeParse(req.body);
    if (!b.success) return res.status(400).json({ error: b.error.flatten() });
    if (!req.actor!.tenantId)
      return res.status(400).json({ error: "Tenant required" });
    const q = await pool.query(
      "INSERT INTO networks(tenant_id,name) VALUES($1,$2) RETURNING *",
      [req.actor!.tenantId, b.data.name],
    );
    res.status(201).json(q.rows[0]);
  },
);
api.get(
  "/telemetry",
  authenticate,
  allow("SUPER_ADMIN", "NETWORK_OPERATOR", "STATION_MANAGER"),
  async (req, res) => {
    const query = z
      .object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        status: z.enum(["PENDING", "PROCESSED", "REJECTED"]).optional(),
      })
      .safeParse(req.query);

    if (!query.success) {
      return res.status(400).json({ error: query.error.flatten() });
    }

    const actor = req.actor!;

    if (!actor.tenantId && actor.role !== "SUPER_ADMIN") {
      return res.status(400).json({ error: "Tenant required" });
    }

    const conditions: string[] = [];
    const values: unknown[] = [];

    if (actor.tenantId) {
      values.push(actor.tenantId);
      conditions.push(`tenant_id = $${values.length}`);
    }

    if (query.data.status) {
      values.push(query.data.status);
      conditions.push(`processing_status = $${values.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const offset = (query.data.page - 1) * query.data.limit;

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM telemetry_events
       ${where}`,
      values,
    );

    const rowsResult = await pool.query(
      `SELECT
         event_id,
         session_id,
         station_id,
         occurred_at,
         meter_wh,
         received_at,
         processed_at,
         processing_status,
         error
       FROM telemetry_events
       ${where}
       ORDER BY received_at DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, query.data.limit, offset],
    );

    res.json({
      data: rowsResult.rows,
      pagination: {
        page: query.data.page,
        limit: query.data.limit,
        total: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / query.data.limit),
      },
    });
  },
);

api.get(
  "/telemetry/stats",
  authenticate,
  allow("SUPER_ADMIN", "NETWORK_OPERATOR", "STATION_MANAGER"),
  async (req, res) => {
    const actor = req.actor!;

    if (!actor.tenantId && actor.role !== "SUPER_ADMIN") {
      return res.status(400).json({ error: "Tenant required" });
    }

    const result = await pool.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (
           WHERE processing_status = 'PROCESSED'
         )::int AS processed,
         COUNT(*) FILTER (
           WHERE processing_status = 'PENDING'
         )::int AS pending,
         COUNT(*) FILTER (
           WHERE processing_status = 'REJECTED'
         )::int AS rejected
       FROM telemetry_events
       ${actor.tenantId ? "WHERE tenant_id = $1" : ""}`,
      actor.tenantId ? [actor.tenantId] : [],
    );

    res.json(result.rows[0]);
  },
);
api.get(
  "/sessions/active",
  authenticate,
  allow("NETWORK_OPERATOR", "STATION_MANAGER", "SUPER_ADMIN"),
  async (req, res) => {
    const tenantId = req.actor!.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: "Tenant required" });
    }

    const result = await pool.query(
      `SELECT
         cs.id,
         cs.status,
         cs.started_at,
         cs.total_energy_kwh,
         st.id AS station_id,
         st.name AS station_name
       FROM charging_sessions cs
       JOIN connectors c ON c.id = cs.connector_id
       JOIN stations st ON st.id = c.station_id
       WHERE cs.tenant_id = $1
         AND cs.status IN ('ACTIVE', 'PAUSED')
       ORDER BY cs.started_at DESC`,
      [tenantId],
    );

    res.json(result.rows);
  },
);
api.post(
  "/stations/:stationId/telemetry",
  authenticate,
  allow("STATION_API_CLIENT", "NETWORK_OPERATOR", "SUPER_ADMIN"),
  async (req, res) => {
    const b = z
      .object({
        eventId: z.string().min(8),
        sessionId: z.string().uuid(),
        occurredAt: z.string().datetime(),
        meterWh: z.number().int().nonnegative(),
      })
      .safeParse(req.body);
    if (!b.success) return res.status(400).json({ error: b.error.flatten() });
    const station = await pool.query(
      "SELECT id,tenant_id FROM stations WHERE id=$1",
      [req.params.stationId],
    );
    if (!station.rowCount)
      return res.status(404).json({ error: "Station not found" });
    const s = station.rows[0];
    if (
      req.actor!.role !== "SUPER_ADMIN" &&
      req.actor!.tenantId !== s.tenant_id
    )
      return res.status(404).json({ error: "Station not found" });
    const session = await pool.query(
      "SELECT id FROM charging_sessions WHERE id=$1 AND tenant_id=$2 AND connector_id IN(SELECT id FROM connectors WHERE station_id=$3)",
      [b.data.sessionId, s.tenant_id, s.id],
    );
    if (!session.rowCount)
      return res.status(404).json({ error: "Session not found for station" });
    const event = { ...b.data, stationId: s.id, tenantId: s.tenant_id };
    await publishTelemetry(event);
    res.status(202).json({ accepted: true, eventId: b.data.eventId });
  },
);
api.post(
  "/sessions",
  authenticate,
  allow("NETWORK_OPERATOR", "STATION_MANAGER", "CUSTOMER", "SUPER_ADMIN"),
  async (req, res) => {
    const b = z
      .object({
        customerId: z.string().uuid(),
        vehicleId: z.string().uuid().optional(),
        connectorId: z.string().uuid(),
      })
      .safeParse(req.body);
    if (!b.success) return res.status(400).json({ error: b.error.flatten() });
    const tenant = req.actor!.tenantId;
    if (!tenant) return res.status(400).json({ error: "Tenant required" });
    try {
      const row = await tx(async (c) => {
        const conn = await c.query(
          "SELECT c.*,s.network_id FROM connectors c JOIN stations s ON s.id=c.station_id WHERE c.id=$1 AND c.tenant_id=$2 FOR UPDATE",
          [b.data.connectorId, tenant],
        );
        if (!conn.rowCount || conn.rows[0].status !== "AVAILABLE")
          throw new Error("Connector unavailable");
        const customer = await c.query(
          "SELECT id FROM customers WHERE id=$1 AND tenant_id=$2",
          [b.data.customerId, tenant],
        );
        if (!customer.rowCount) throw new Error("Customer not found");
        const p = await c.query(
          "SELECT * FROM pricing_rules WHERE tenant_id=$1 AND (network_id=$2 OR network_id IS NULL) AND effective_from<=now() AND (effective_to IS NULL OR effective_to>now()) ORDER BY network_id NULLS LAST,version DESC LIMIT 1",
          [tenant, conn.rows[0].network_id],
        );
        if (!p.rowCount) throw new Error("No active pricing rule");
        const pr = p.rows[0];
        const snapshot = {
          pricePerKwh: String(pr.price_per_kwh),
          peakPricePerKwh: pr.peak_price_per_kwh
            ? String(pr.peak_price_per_kwh)
            : null,
          peakStart: pr.peak_start,
          peakEnd: pr.peak_end,
          sessionFee: String(pr.session_fee),
          timezone: pr.timezone,
          version: pr.version,
        };
        const q = await c.query(
          "INSERT INTO charging_sessions(tenant_id,customer_id,vehicle_id,connector_id,pricing_rule_id,pricing_snapshot) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
          [
            tenant,
            b.data.customerId,
            b.data.vehicleId ?? null,
            b.data.connectorId,
            pr.id,
            snapshot,
          ],
        );
        await c.query("UPDATE connectors SET status='OCCUPIED' WHERE id=$1", [
          b.data.connectorId,
        ]);
        return q.rows[0];
      });
      res.status(201).json(row);
    } catch (e) {
      res.status(409).json({
        error: e instanceof Error ? e.message : "Could not start session",
      });
    }
  },
);
api.post(
  "/sessions/:id/:action",
  authenticate,
  allow("NETWORK_OPERATOR", "STATION_MANAGER", "CUSTOMER", "SUPER_ADMIN"),
  async (req, res) => {
    const action = req.params.action;
    if (!["pause", "resume", "stop"].includes(action))
      return res.status(404).json({ error: "Unknown action" });
    try {
      const result = await tx(async (c) => {
        const s = await c.query(
          "SELECT * FROM charging_sessions WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
          [req.params.id, req.actor!.tenantId],
        );
        if (!s.rowCount) throw new Error("Session not found");
        const session = s.rows[0];
        if (action === "pause") {
          if (session.status !== "ACTIVE")
            throw new Error("Only active sessions can pause");
          await c.query(
            "UPDATE charging_sessions SET status='PAUSED' WHERE id=$1",
            [session.id],
          );
          await c.query(
            "INSERT INTO session_pauses(session_id,started_at) VALUES($1,now())",
            [session.id],
          );
        } else if (action === "resume") {
          if (session.status !== "PAUSED")
            throw new Error("Only paused sessions can resume");
          await c.query(
            "UPDATE charging_sessions SET status='ACTIVE' WHERE id=$1",
            [session.id],
          );
          await c.query(
            "UPDATE session_pauses SET ended_at=now() WHERE session_id=$1 AND ended_at IS NULL",
            [session.id],
          );
        } else {
          if (!["ACTIVE", "PAUSED"].includes(session.status))
            throw new Error("Session is not active");
          await c.query(
            "UPDATE charging_sessions SET status='COMPLETED',ended_at=now() WHERE id=$1",
            [session.id],
          );
          await c.query(
            "UPDATE session_pauses SET ended_at=now() WHERE session_id=$1 AND ended_at IS NULL",
            [session.id],
          );
          await c.query(
            "UPDATE connectors SET status='AVAILABLE' WHERE id=$1 AND status='OCCUPIED'",
            [session.connector_id],
          );
          const fresh = await c.query(
            "SELECT total_energy_kwh,pricing_snapshot FROM charging_sessions WHERE id=$1",
            [session.id],
          );
          const snap = fresh.rows[0].pricing_snapshot;
          const amount = calculateCharge(
            Number(fresh.rows[0].total_energy_kwh),
            Number(snap.pricePerKwh),
            Number(snap.sessionFee),
          );
          await c.query(
            "UPDATE charging_sessions SET total_amount=$2 WHERE id=$1",
            [session.id, amount],
          );
          const invoice = await c.query(
            "INSERT INTO invoices(tenant_id,customer_id,session_id,amount) VALUES($1,$2,$3,$4) ON CONFLICT(session_id) DO UPDATE SET amount=EXCLUDED.amount RETURNING *",
            [session.tenant_id, session.customer_id, session.id, amount],
          );
          await c.query(
            "INSERT INTO ledger_transactions(tenant_id,customer_id,session_id,invoice_id,kind,amount,idempotency_key,description) VALUES($1,$2,$3,$4,'CHARGE',$5,$6,'Charging session charge') ON CONFLICT(idempotency_key) DO NOTHING",
            [
              session.tenant_id,
              session.customer_id,
              session.id,
              invoice.rows[0].id,
              amount,
              `session-charge:${session.id}`,
            ],
          );
        }
        return {
          id: session.id,
          action,
          status:
            action === "stop"
              ? "COMPLETED"
              : action === "pause"
                ? "PAUSED"
                : "ACTIVE",
        };
      });
      res.json(result);
    } catch (e) {
      res.status(409).json({
        error: e instanceof Error ? e.message : "Session action failed",
      });
    }
  },
);
api.get(
  "/reports/energy",
  authenticate,
  allow("SUPER_ADMIN", "NETWORK_OPERATOR", "STATION_MANAGER"),
  async (req, res) => {
    const q = await pool.query(
      "SELECT date_trunc($2,started_at) bucket,round(sum(total_energy_kwh),3) energy_kwh,count(*) sessions FROM charging_sessions WHERE tenant_id=$1 AND status='COMPLETED' GROUP BY 1 ORDER BY 1",
      [
        req.actor!.tenantId,
        ["hour", "day", "week", "month"].includes(String(req.query.granularity))
          ? String(req.query.granularity)
          : "day",
      ],
    );
    res.json(q.rows);
  },
);
api.get(
  "/reports/revenue",
  authenticate,
  allow("SUPER_ADMIN", "NETWORK_OPERATOR"),
  async (req, res) => {
    const q = await pool.query(
      "SELECT date_trunc('day',created_at) day,sum(amount) FILTER(WHERE kind IN('CHARGE','ADJUSTMENT')) charges,sum(amount) FILTER(WHERE kind='PAYMENT') payments,sum(amount) FILTER(WHERE kind='REFUND') refunds FROM ledger_transactions WHERE tenant_id=$1 GROUP BY 1 ORDER BY 1",
      [req.actor!.tenantId],
    );
    res.json(q.rows);
  },
);
api.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({
      status: "ok",
      database: "up",
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ status: "degraded", database: "down" });
  }
});

api.post(
  "/invoices/:id/pay",
  authenticate,
  allow("CUSTOMER", "NETWORK_OPERATOR", "SUPER_ADMIN"),
  async (req, res) => {
    const key = req.header("idempotency-key");
    if (!key)
      return res.status(400).json({ error: "Idempotency-Key header required" });
    try {
      const result = await tx(async (c) => {
        const inv = await c.query(
          "SELECT * FROM invoices WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
          [req.params.id, req.actor!.tenantId],
        );
        if (!inv.rowCount) throw new Error("Invoice not found");
        const old = await c.query(
          "SELECT * FROM payments WHERE idempotency_key=$1",
          [key],
        );
        if (old.rowCount) return old.rows[0];
        const success = !String(req.query.simulate ?? "success").includes(
          "fail",
        );
        const p = await c.query(
          "INSERT INTO payments(tenant_id,invoice_id,provider_ref,idempotency_key,amount,status) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
          [
            inv.rows[0].tenant_id,
            inv.rows[0].id,
            `fake_${key}`,
            key,
            inv.rows[0].amount,
            success ? "SUCCEEDED" : "FAILED",
          ],
        );
        if (success) {
          await c.query("UPDATE invoices SET status='PAID' WHERE id=$1", [
            inv.rows[0].id,
          ]);
          await c.query(
            "INSERT INTO ledger_transactions(tenant_id,customer_id,invoice_id,kind,amount,idempotency_key,description) VALUES($1,$2,$3,'PAYMENT',$4,$5,'Simulated payment') ON CONFLICT(idempotency_key) DO NOTHING",
            [
              inv.rows[0].tenant_id,
              inv.rows[0].customer_id,
              inv.rows[0].id,
              inv.rows[0].amount,
              `payment:${key}`,
            ],
          );
        }
        return p.rows[0];
      });
      res.json(result);
    } catch (e) {
      res
        .status(409)
        .json({ error: e instanceof Error ? e.message : "Payment failed" });
    }
  },
);
api.post(
  "/payments/:id/refund",
  authenticate,
  allow("NETWORK_OPERATOR", "SUPER_ADMIN"),
  async (req, res) => {
    const key = req.header("idempotency-key");
    if (!key)
      return res.status(400).json({ error: "Idempotency-Key header required" });
    try {
      const result = await tx(async (c) => {
        const p = await c.query(
          "SELECT p.*,i.customer_id FROM payments p JOIN invoices i ON i.id=p.invoice_id WHERE p.id=$1 AND p.tenant_id=$2 FOR UPDATE",
          [req.params.id, req.actor!.tenantId],
        );
        if (!p.rowCount) throw new Error("Payment not found");
        const prior = await c.query(
          "SELECT * FROM ledger_transactions WHERE idempotency_key=$1",
          [`refund:${key}`],
        );
        if (prior.rowCount) return prior.rows[0];
        if (p.rows[0].status !== "SUCCEEDED")
          throw new Error("Only successful payments can be refunded");
        const amount = Number(req.body.amount ?? p.rows[0].amount);
        if (
          !Number.isFinite(amount) ||
          amount <= 0 ||
          amount > Number(p.rows[0].amount)
        )
          throw new Error("Invalid refund amount");
        const l = await c.query(
          "INSERT INTO ledger_transactions(tenant_id,customer_id,invoice_id,kind,amount,idempotency_key,reference_id,description) VALUES($1,$2,$3,'REFUND',$4,$5,$6,'Simulated payment refund') RETURNING *",
          [
            p.rows[0].tenant_id,
            p.rows[0].customer_id,
            p.rows[0].invoice_id,
            -amount,
            `refund:${key}`,
            p.rows[0].id,
          ],
        );
        if (amount === Number(p.rows[0].amount))
          await c.query("UPDATE invoices SET status='REFUNDED' WHERE id=$1", [
            p.rows[0].invoice_id,
          ]);
        return l.rows[0];
      });
      res.json(result);
    } catch (e) {
      res
        .status(409)
        .json({ error: e instanceof Error ? e.message : "Refund failed" });
    }
  },
);
