import "dotenv/config";
export const config = {
  port: Number(process.env.PORT ?? 8080),
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgres://evcharge:evcharge@localhost:5432/evcharge",
  amqpUrl: process.env.AMQP_URL ?? "amqp://evcharge:evcharge@localhost:5672",
  jwtSecret: process.env.JWT_SECRET ?? "local-development-secret-change-me",
  retryLimit: Number(process.env.TELEMETRY_RETRY_LIMIT ?? 5),
};
