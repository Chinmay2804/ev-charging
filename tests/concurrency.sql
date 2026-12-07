-- Run after seeding. In two psql sessions, race inserts for the same connector.
-- The partial unique index one_live_session_per_connector must allow only one.
BEGIN;
INSERT INTO charging_sessions(tenant_id,customer_id,connector_id,pricing_rule_id,pricing_snapshot)
SELECT c.tenant_id,c.id,co.id,p.id,'{"pricePerKwh":"1.00","sessionFee":"0"}'::jsonb
FROM customers c CROSS JOIN connectors co JOIN pricing_rules p ON p.tenant_id=c.tenant_id
LIMIT 1;
COMMIT;
