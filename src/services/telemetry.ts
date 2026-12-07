
import { tx } from "../lib/db.js";
import { calculateCharge } from "./pricing.js";
import { logger } from "../lib/logger.js";

export interface TelemetryEvent {
  eventId: string;
  stationId: string;
  sessionId: string;
  tenantId: string;
  occurredAt: string;
  meterWh: number;
}

interface SessionRow {
  id: string;
  tenant_id: string;
  customer_id: string;
  connector_id: string;
  status: string;
  started_at: Date;
  ended_at: Date | null;
  total_energy_kwh: string;
  pricing_snapshot: {
    pricePerKwh: string;
    sessionFee: string;
  };
}

interface MeterReading {
  event_id: string;
  meter_wh: string;
}

function formatEnergy(energyWh: bigint): string {
  const whole = energyWh / 1000n;
  const fraction = energyWh % 1000n;

  return `${whole}.${fraction.toString().padStart(3, "0")}`;
}

export async function processEvent(event: TelemetryEvent): Promise<void> {
  if (
    !event.eventId ||
    !event.stationId ||
    !event.sessionId ||
    !event.tenantId ||
    !Number.isInteger(event.meterWh) ||
    event.meterWh < 0 ||
    !Number.isFinite(Date.parse(event.occurredAt))
  ) {
    throw new Error("Invalid telemetry event");
  }

  await tx(async (client) => {
    // Lock the session to prevent concurrent telemetry updates.
    const sessionResult = await client.query<SessionRow>(
      `SELECT
         cs.id,
         cs.tenant_id,
         cs.customer_id,
         cs.connector_id,
         cs.status,
         cs.started_at,
         cs.ended_at,
         cs.total_energy_kwh,
         cs.pricing_snapshot
       FROM charging_sessions cs
       JOIN connectors c ON c.id = cs.connector_id
       JOIN stations s ON s.id = c.station_id
       WHERE cs.id = $1
         AND cs.tenant_id = $2
         AND s.id = $3
         AND s.tenant_id = $2
       FOR UPDATE OF cs`,
      [event.sessionId, event.tenantId, event.stationId],
    );

    if (!sessionResult.rowCount) {
      throw new Error("Session or station not found for tenant");
    }

    const session = sessionResult.rows[0];
    const occurredAt = new Date(event.occurredAt);

    if (!["ACTIVE", "PAUSED", "COMPLETED"].includes(session.status)) {
      throw new Error(`Cannot process telemetry for ${session.status} session`);
    }

    if (occurredAt < new Date(session.started_at)) {
      throw new Error("Telemetry occurred before session started");
    }

    if (
      session.status === "COMPLETED" &&
      session.ended_at &&
      occurredAt > new Date(session.ended_at)
    ) {
      throw new Error("Telemetry occurred after session ended");
    }

    // Insert the event. A duplicate event_id is ignored.
    const inserted = await client.query(
      `INSERT INTO telemetry_events (
         event_id,
         tenant_id,
         station_id,
         session_id,
         occurred_at,
         meter_wh,
         raw_payload
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING id`,
      [
        event.eventId,
        event.tenantId,
        event.stationId,
        event.sessionId,
        occurredAt,
        event.meterWh,
        JSON.stringify(event),
      ],
    );

    if (!inserted.rowCount) {
      logger.debug(
        { eventId: event.eventId },
        "Duplicate telemetry event ignored",
      );
      return;
    }

    // Recalculate using all readings in chronological order.
    // This supports events arriving out of order.
    const readingsResult = await client.query<MeterReading>(
      `SELECT event_id, meter_wh
       FROM telemetry_events
       WHERE session_id = $1
         AND processing_status IN ('PENDING', 'PROCESSED')
       ORDER BY occurred_at ASC, meter_wh ASC, event_id ASC`,
      [session.id],
    );

    const readings = readingsResult.rows;

    // Meter registers must never decrease chronologically.
    for (let i = 1; i < readings.length; i++) {
      if (
        BigInt(readings[i].meter_wh) <
        BigInt(readings[i - 1].meter_wh)
      ) {
        await client.query(
          `UPDATE telemetry_events
           SET processing_status = 'REJECTED',
               error = 'Meter register decreased compared with chronological reading',
               processed_at = now()
           WHERE event_id = $1`,
          [event.eventId],
        );

        logger.warn(
          { eventId: event.eventId },
          "Telemetry rejected due to decreasing meter register",
        );

        return;
      }
    }

    const firstReading = BigInt(readings[0].meter_wh);
    const lastReading = BigInt(readings[readings.length - 1].meter_wh);

    const energyWh = lastReading - firstReading;
    const energyKwh = formatEnergy(energyWh);

    // Update the session's total energy.
    await client.query(
      `UPDATE charging_sessions
       SET total_energy_kwh = $2
       WHERE id = $1`,
      [session.id, energyKwh],
    );

    // Mark the current event as processed.
    await client.query(
      `UPDATE telemetry_events
       SET processing_status = 'PROCESSED',
           processed_at = now(),
           error = NULL
       WHERE event_id = $1`,
      [event.eventId],
    );

    // A completed session may already have an invoice.
    // Late telemetry must correct the invoice using an adjustment,
    // rather than modifying an existing ledger transaction.
    if (session.status === "COMPLETED") {
      const snapshot = session.pricing_snapshot;

      const correctedAmount = calculateCharge(
        Number(energyKwh),
        Number(snapshot.pricePerKwh),
        Number(snapshot.sessionFee),
      );

      const invoiceResult = await client.query(
        `SELECT id, amount
         FROM invoices
         WHERE session_id = $1
         FOR UPDATE`,
        [session.id],
      );

      if (invoiceResult.rowCount) {
        const invoice = invoiceResult.rows[0];

        const previousAmount = Number(invoice.amount);
        const difference = Number(
          (Number(correctedAmount) - previousAmount).toFixed(2),
        );

        if (difference !== 0) {
          await client.query(
            `INSERT INTO ledger_transactions (
               tenant_id,
               customer_id,
               session_id,
               invoice_id,
               kind,
               amount,
               idempotency_key,
               description
             )
             VALUES ($1, $2, $3, $4, 'ADJUSTMENT', $5, $6, $7)
             ON CONFLICT (idempotency_key) DO NOTHING`,
            [
              session.tenant_id,
              session.customer_id,
              session.id,
              invoice.id,
              difference.toFixed(2),
              `telemetry-adjustment:${event.eventId}`,
              "Invoice correction from late telemetry",
            ],
          );

          await client.query(
            `UPDATE invoices
             SET amount = $2
             WHERE id = $1`,
            [invoice.id, correctedAmount],
          );

          await client.query(
            `UPDATE charging_sessions
             SET total_amount = $2
             WHERE id = $1`,
            [session.id, correctedAmount],
          );
        }
      }
    }

    logger.info(
      {
        eventId: event.eventId,
        sessionId: session.id,
        energyKwh,
      },
      "Telemetry event processed successfully",
    );
  });
}
