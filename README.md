# VoltMesh — EV Charging Network & Usage-Based Billing Platform

VoltMesh is a multi-tenant EV charging platform built with Node.js, TypeScript, PostgreSQL, Redis, and RabbitMQ. It provides APIs and a monitoring dashboard for managing charging networks, stations, customers, charging sessions, telemetry ingestion, pricing, and usage-based billing.

The project demonstrates asynchronous event processing, tenant isolation, role-based access control, reliable telemetry handling, and billing workflows.

## Features

- **Multi-tenant architecture:** Tenant-scoped data access and role-based permissions.
- **Infrastructure management:** Networks, charging stations, and connectors.
- **Customer management:** Customers, vehicles, and subscriptions.
- **Charging sessions:** Session lifecycle management, including pause, resume, and stop operations.
- **Telemetry ingestion:** Asynchronous ingestion through RabbitMQ.
- **Reliable processing:** Retry queues, dead-letter queues, and duplicate-event handling.
- **Dynamic pricing:** Pricing rules and session pricing snapshots.
- **Usage-based billing:** Invoices, ledger transactions, and revenue reporting.
- **Monitoring:** API, database, Redis, RabbitMQ, and telemetry monitoring.
- **Dashboard:** React-based interface for infrastructure and telemetry monitoring.
- **API documentation:** Swagger UI.

## Tech Stack

| Component | Technology |
|---|---|
| Backend | Node.js, TypeScript, Express |
| Frontend | React, Vite, TypeScript |
| Database | PostgreSQL 16 |
| Cache | Redis 7 |
| Message Broker | RabbitMQ 3.13 |
| API Documentation | Swagger UI |
| Containerization | Docker, Docker Compose |
| Testing | Vitest |

## Architecture

```text
                 React Dashboard
                  localhost:5173
                        |
                        | /api
                        v
                  Express API
                  localhost:8080
                        |
          +-------------+-------------+
          |             |             |
          v             v             v
      PostgreSQL      Redis        RabbitMQ
                                    |
                              telemetry.ingest
                                    |
                                    v
                              Worker Service
                                    |
                         +----------+----------+
                         |                     |
                         v                     v
                   PostgreSQL          Retry / DLQ
```

Telemetry events are accepted by the API and published to RabbitMQ. Background workers process the events asynchronously and persist the results in PostgreSQL. Failed messages can be retried and eventually routed to a dead-letter queue.

## Prerequisites

Install the following before running the project:

- Node.js 22 or later
- npm
- Docker
- Docker Compose

## Getting Started

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd ev-charge-platform
```

### 2. Configure environment variables

Create a `.env` file in the project root:

```env
PORT=8080
JWT_SECRET=replace-with-a-long-random-secret

DATABASE_URL=postgres://evcharge:evcharge@localhost:5432/evcharge
REDIS_URL=redis://localhost:6379
AMQP_URL=amqp://evcharge:evcharge@localhost:5672
```

Use a strong, private JWT secret. Never commit `.env` or real credentials to GitHub.

### 3. Start backend dependencies and services

```bash
docker compose up --build -d
```

This starts PostgreSQL, Redis, RabbitMQ, the API, and the worker service.

Check the running containers:

```bash
docker compose ps
```

View logs:

```bash
docker compose logs -f api
docker compose logs -f worker
```

### 4. Seed demo data

After the database is healthy, run:

```bash
npm install
npm run seed
```

The seeder creates the demo tenant, networks, stations, connectors, customers, vehicles, subscriptions, charging sessions, invoices, and ledger transactions.

**Demo operator account**

| Field | Value |
|---|---|
| Email | `operator@demo.ev` |
| Password | `DemoPass123!` |

The seeder prints the generated tenant ID. Retrieve the operator's user ID and tenant ID with:

```bash
docker compose exec postgres psql -U evcharge -d evcharge -c "SELECT id, tenant_id, role FROM users WHERE email = 'operator@demo.ev';"
```

The seeder is intended for initial database setup. Avoid running it repeatedly against an already seeded database.

### 5. Start the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the dashboard:

http://localhost:5173

The Vite development server proxies `/api` requests to the backend at `http://localhost:8080`.

### 6. Generate a development JWT

The development token endpoint is:

`POST http://localhost:8080/api/v1/auth/dev-token`

Example using Git Bash:

```bash
USER_ID="your-user-uuid"
TENANT_ID="your-tenant-uuid"

curl -X POST http://localhost:8080/api/v1/auth/dev-token \
  -H "Content-Type: application/json" \
  -d "{\"id\":\"$USER_ID\",\"tenantId\":\"$TENANT_ID\",\"role\":\"NETWORK_OPERATOR\"}"
```

Copy the returned token into the dashboard login screen.

> **Security note:** This endpoint is intended only for local development. It currently accepts caller-supplied user IDs, tenant IDs, and roles. Do not expose it in a public production deployment.

### 7. Generate telemetry data

Run the telemetry simulator from the API container:

```bash
docker compose exec api node dist/scripts/simulator.js
```

The simulator generates charging-session telemetry and exercises the asynchronous processing pipeline, including duplicate event submissions.

## Application URLs

| Service | URL |
|---|---|
| Frontend Dashboard | http://localhost:5173 |
| Backend API | http://localhost:8080 |
| API Health | http://localhost:8080/api/v1/health |
| Monitoring Health | http://localhost:8080/api/v1/monitoring/health |
| Swagger UI | http://localhost:8080/docs |
| RabbitMQ Management | http://localhost:15672 |

RabbitMQ management credentials for local development:

- Username: `evcharge`
- Password: `evcharge`

## Useful Commands

### Backend

```bash
npm run dev
npm run worker
npm run build
npm run typecheck
npm test
npm run seed
npm run simulate
```

### Frontend

```bash
cd frontend

npm run dev
npm run build
npm run lint
npm run preview
```

### Docker

```bash
docker compose up --build -d
docker compose ps
docker compose logs -f
docker compose stop worker
docker compose start worker
docker compose down
```

To remove the database volume and reset the local database completely:

```bash
docker compose down -v
```

**Warning:** This permanently deletes the local PostgreSQL data.

## Project Structure

```text
ev-charge-platform/
├── db/
│   └── schema.sql
├── frontend/
│   ├── src/
│   ├── package.json
│   └── vite.config.ts
├── scripts/
│   ├── seed.ts
│   └── simulator.ts
├── src/
│   ├── lib/
│   │   ├── broker.ts
│   │   └── db.ts
│   ├── routes/
│   │   ├── api.ts
│   │   └── monitoring.ts
│   ├── services/
│   │   ├── pricing.ts
│   │   └── telemetry.ts
│   ├── server.ts
│   └── worker.ts
├── docker-compose.yml
├── Dockerfile
├── package.json
└── README.md
```

## Testing

Run backend tests:

```bash
npm test
```

Run TypeScript checks:

```bash
npm run typecheck
```

Build the backend:

```bash
npm run build
```

Build and lint the frontend:

```bash
cd frontend
npm run build
npm run lint
```

## Notes

- PostgreSQL schema initialization through Docker Compose runs automatically when the database volume is first created.
- Removing the database volume resets the database and allows the initialization script to run again.
- The demo credentials and RabbitMQ credentials are for local development only.
- The development JWT endpoint must be secured or disabled before production use.
