
import amqp, {
  type ConfirmChannel,
  type ChannelModel,
} from "amqplib";
import { config } from "./config.js";
import { DLQ, TELEMETRY_QUEUE } from "../constants.js";

let connection: ChannelModel | undefined;
let channelInstance: ConfirmChannel | undefined;
let connectionPromise: Promise<ConfirmChannel> | undefined;

export async function channel(): Promise<ConfirmChannel> {
  if (channelInstance) {
    return channelInstance;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    connection = await amqp.connect(config.amqpUrl);

    const ch = await connection.createConfirmChannel();

    await ch.assertExchange("ev.events", "topic", {
      durable: true,
    });

    await ch.assertQueue(DLQ, {
      durable: true,
    });

    await ch.assertQueue("telemetry.retry", {
      durable: true,
      arguments: {
        "x-message-ttl": 5000,
        "x-dead-letter-exchange": "ev.events",
        "x-dead-letter-routing-key": "telemetry.received",
      },
    });

    await ch.assertQueue(TELEMETRY_QUEUE, {
      durable: true,
      arguments: {
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": DLQ,
      },
    });

    await ch.bindQueue(
      TELEMETRY_QUEUE,
      "ev.events",
      "telemetry.received",
    );

    channelInstance = ch;

    connection.on("close", () => {
      connection = undefined;
      channelInstance = undefined;
      connectionPromise = undefined;
    });

    ch.on("close", () => {
      channelInstance = undefined;
      connectionPromise = undefined;
    });

    return ch;
  })();

  try {
    return await connectionPromise;
  } catch (error) {
    connectionPromise = undefined;
    connection = undefined;
    channelInstance = undefined;
    throw error;
  }
}

function waitForDrain(ch: ConfirmChannel): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      ch.removeListener("drain", onDrain);
      ch.removeListener("close", onClose);
      ch.removeListener("error", onError);
    };

    const onDrain = () => {
      cleanup();
      resolve();
    };

    const onClose = () => {
      cleanup();
      reject(new Error("RabbitMQ channel closed before drain"));
    };

    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    ch.once("drain", onDrain);
    ch.once("close", onClose);
    ch.once("error", onError);
  });
}

export async function publishTelemetry(payload: unknown): Promise<void> {
  const ch = await channel();

  const accepted = ch.publish(
    "ev.events",
    "telemetry.received",
    Buffer.from(JSON.stringify(payload)),
    {
      persistent: true,
      contentType: "application/json",
    },
  );

  if (!accepted) {
    await waitForDrain(ch);
  }

  await ch.waitForConfirms();
}
