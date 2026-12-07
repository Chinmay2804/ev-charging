
import type { ConsumeMessage } from "amqplib";

import { channel } from "./lib/broker.js";
import { TELEMETRY_QUEUE } from "./constants.js";
import {
  processEvent,
  type TelemetryEvent,
} from "./services/telemetry.js";
import { logger } from "./lib/logger.js";

const RETRY_QUEUE = "telemetry.retry";

function readNonNegativeInt(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number(value);

  return (
    value !== undefined &&
    Number.isSafeInteger(parsed) &&
    parsed >= 0
  )
    ? parsed
    : fallback;
}

const BATCH_SIZE = Math.max(
  1,
  readNonNegativeInt(process.env.TELEMETRY_BATCH_SIZE, 100),
);

const RETRY_LIMIT = readNonNegativeInt(
  process.env.TELEMETRY_RETRY_LIMIT,
  5,
);

function parseEvent(content: Buffer): TelemetryEvent {
  const event: unknown = JSON.parse(content.toString());

  if (
    typeof event !== "object" ||
    event === null ||
    !("eventId" in event) ||
    !("stationId" in event) ||
    !("sessionId" in event) ||
    !("tenantId" in event) ||
    !("occurredAt" in event) ||
    !("meterWh" in event)
  ) {
    throw new Error("Invalid telemetry event payload");
  }

  const payload = event as TelemetryEvent;

  if (
    typeof payload.eventId !== "string" ||
    !payload.eventId ||
    typeof payload.stationId !== "string" ||
    !payload.stationId ||
    typeof payload.sessionId !== "string" ||
    !payload.sessionId ||
    typeof payload.tenantId !== "string" ||
    !payload.tenantId ||
    typeof payload.occurredAt !== "string" ||
    !Number.isSafeInteger(payload.meterWh) ||
    payload.meterWh < 0 ||
    !Number.isFinite(Date.parse(payload.occurredAt))
  ) {
    throw new Error("Invalid telemetry event fields");
  }

  return payload;
}

async function startWorker(): Promise<void> {
  const ch = await channel();

  ch.prefetch(BATCH_SIZE);

  await ch.consume(
    TELEMETRY_QUEUE,
    async (msg: ConsumeMessage | null) => {
      if (!msg) return;

      try {
        const event = parseEvent(msg.content);

        await processEvent(event);

        ch.ack(msg);

        logger.debug(
          { eventId: event.eventId },
          "Telemetry event processed",
        );
      } catch (error) {
        logger.error({ error }, "Telemetry processing failed");

        const retryCount = Number(
          msg.properties.headers?.["x-retry-count"] ?? 0,
        );

        if (
          !Number.isSafeInteger(retryCount) ||
          retryCount < 0 ||
          retryCount >= RETRY_LIMIT
        ) {
          logger.error(
            {
              retryCount,
              messageId: msg.properties.messageId,
            },
            "Telemetry event moved to dead-letter queue",
          );

          ch.nack(msg, false, false);
          return;
        }

        try {
          ch.sendToQueue(RETRY_QUEUE, msg.content, {
            persistent: true,
            contentType: "application/json",
            headers: {
              ...msg.properties.headers,
              "x-retry-count": retryCount + 1,
            },
            messageId: msg.properties.messageId,
            correlationId: msg.properties.correlationId,
          });

          await ch.waitForConfirms();

          ch.ack(msg);

          logger.warn(
            { retryCount: retryCount + 1 },
            "Telemetry event scheduled for retry",
          );
        } catch (publishError) {
          logger.error(
            { publishError },
            "Failed to publish telemetry retry",
          );

          ch.nack(msg, false, true);
        }
      }
    },
    { noAck: false },
  );

  logger.info(
    {
      queue: TELEMETRY_QUEUE,
      batchSize: BATCH_SIZE,
      retryLimit: RETRY_LIMIT,
    },
    "Telemetry worker consuming",
  );
}

startWorker().catch((error) => {
  logger.error({ error }, "Worker startup failed");
  process.exitCode = 1;
});
