VoltMesh Telemetry UI update

Contains:
- Updated src/App.tsx to render the Telemetry page when selected in the existing sidebar.
- New src/components/dashboard/TelemetryPage.tsx
- New src/hooks/useTelemetry.ts
- New src/types/telemetry.ts

Apply these files to the frontend project root, merging the src directory and replacing src/App.tsx.
The update uses the existing src/lib/api.ts Axios client and these backend endpoints:
GET /api/v1/telemetry/stats
GET /api/v1/telemetry?page=...&limit=...&status=...

No backend changes are included in this ZIP. No existing Infrastructure or Overview components are replaced.
