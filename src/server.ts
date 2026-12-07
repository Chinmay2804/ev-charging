import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { api } from "./routes/api.js";
import { monitoring } from "./routes/monitoring.js";
import { logger } from "./lib/logger.js";
import { pool } from "./lib/db.js";
const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 300 }));
app.use((req, res, next) => {
  const id = req.header("x-correlation-id") ?? crypto.randomUUID();
  res.setHeader("x-correlation-id", id);
  logger.info(
    { correlationId: id, method: req.method, path: req.path },
    "request",
  );
  next();
});
const spec = {
  openapi: "3.0.3",
  info: {
    title: "EV Charging Network API",
    version: "1.0.0",
    description:
      "Multi-tenant charging sessions, telemetry ingestion and usage billing.",
  },
  servers: [{ url: "http://localhost:8080" }],
  paths: {
    "/health": { get: { summary: "Service health" } },
    "/auth/dev-token": {
      post: { summary: "Issue a development JWT (disable in production)" },
    },
    "/networks": {
      get: { summary: "List tenant networks" },
      post: { summary: "Create a network" },
    },
    "/stations/{stationId}/telemetry": {
      post: { summary: "Ingest station telemetry asynchronously" },
    },
    "/sessions": { post: { summary: "Start a charging session" } },
    "/sessions/{id}/{action}": {
      post: { summary: "Pause, resume or stop a session" },
    },
    "/reports/energy": { get: { summary: "Energy consumption report" } },
    "/reports/revenue": { get: { summary: "Ledger revenue report" } },
  },
};
app.use("/docs", swaggerUi.serve, swaggerUi.setup(spec));
app.use("/api/v1", api);
app.use("/api/v1/monitoring", monitoring);
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    logger.error({ err }, "unhandled request error");
    res.status(500).json({ error: "Internal server error" });
  },
);
const server = app.listen(Number(process.env.PORT ?? 8080), () =>
  logger.info({ port: process.env.PORT ?? 8080 }, "api listening"),
);
process.on("SIGTERM", () => server.close(() => pool.end()));
