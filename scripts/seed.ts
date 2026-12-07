import { pool } from "../src/lib/db.js";
import bcrypt from "bcryptjs";
async function main() {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const tenant = (
      await c.query(
        "INSERT INTO tenants(name) VALUES('Demo EV Operations') RETURNING id",
      )
    ).rows[0].id;
    const pass = await bcrypt.hash("DemoPass123!", 10);
    await c.query(
      "INSERT INTO users(tenant_id,email,password_hash,role) VALUES($1,$2,$3,$4)",
      [tenant, "operator@demo.ev", pass, "NETWORK_OPERATOR"],
    );
    const networks = [];
    for (let n = 1; n <= 3; n++)
      networks.push(
        (
          await c.query(
            "INSERT INTO networks(tenant_id,name) VALUES($1,$2) RETURNING id",
            [tenant, `Demo Network ${n}`],
          )
        ).rows[0].id,
      );
    const plan = (
      await c.query(
        "INSERT INTO membership_plans(tenant_id,name,monthly_fee,allowance_kwh,discount_percent) VALUES($1,$2,499,50,10) RETURNING id",
        [tenant, "Demo Plus"],
      )
    ).rows[0].id;
    const pricing = [];
    for (const network of networks)
      pricing.push(
        (
          await c.query(
            "INSERT INTO pricing_rules(tenant_id,network_id,version,price_per_kwh,session_fee,effective_from,timezone) VALUES($1,$2,1,18.5000,5,now()-interval '1 year','Asia/Kolkata') RETURNING id",
            [tenant, network],
          )
        ).rows[0].id,
      );
    const stations = [];
    for (let i = 0; i < 50; i++) {
      const net = networks[i % 3];
      const station = (
        await c.query(
          "INSERT INTO stations(tenant_id,network_id,name,location,api_key_hash) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [
            tenant,
            net,
            `Demo Station ${i + 1}`,
            JSON.stringify({
              city: ["Mumbai", "Pune", "Nashik"][i % 3],
              latitude: 19.07 + i / 100,
              longitude: 72.87 + i / 100,
            }),
            `demo-key-hash-${i + 1}`,
          ],
        )
      ).rows[0].id;
      stations.push({ id: station, network: net, price: pricing[i % 3] });
      for (let k = 1; k <= 3; k++)
        await c.query(
          "INSERT INTO connectors(tenant_id,station_id,connector_number,max_kw) VALUES($1,$2,$3,$4)",
          [tenant, station, k, k === 1 ? 7.4 : 22],
        );
    }
    const customers = [];
    for (let i = 0; i < 100; i++) {
      const customer = (
        await c.query(
          "INSERT INTO customers(tenant_id,name,email) VALUES($1,$2,$3) RETURNING id",
          [tenant, `Demo Customer ${i + 1}`, `customer${i + 1}@example.test`],
        )
      ).rows[0].id;
      customers.push(customer);
      await c.query(
        "INSERT INTO vehicles(tenant_id,customer_id,registration,make,model,battery_kwh) VALUES($1,$2,$3,$4,$5,60)",
        [
          tenant,
          customer,
          `EV${String(i + 1).padStart(4, "0")}`,
          "Demo Motors",
          "E1",
        ],
      );
      if (i < 50)
        await c.query(
          "INSERT INTO subscriptions(tenant_id,customer_id,plan_id,period_start,period_end) VALUES($1,$2,$3,date_trunc('month',now()),date_trunc('month',now())+interval '1 month')",
          [tenant, customer, plan],
        );
    }
    for (let i = 0; i < 1000; i++) {
      const station = stations[i % 50];
      const customer = customers[i % 100];
      const connector = (
        await c.query(
          "SELECT id FROM connectors WHERE station_id=$1 ORDER BY connector_number LIMIT 1",
          [station.id],
        )
      ).rows[0].id;
      const vehicle = (
        await c.query("SELECT id FROM vehicles WHERE customer_id=$1", [
          customer,
        ])
      ).rows[0].id;
      const started = new Date(Date.now() - (1000 - i) * 3600_000);
      const session = (
        await c.query(
          "INSERT INTO charging_sessions(tenant_id,customer_id,vehicle_id,connector_id,pricing_rule_id,pricing_snapshot,status,started_at,ended_at,total_energy_kwh) VALUES($1,$2,$3,$4,$5,$6,'COMPLETED',$7,$7::timestamptz+interval '30 minutes',10) RETURNING id",
          [
            tenant,
            customer,
            vehicle,
            connector,
            station.price,
            JSON.stringify({
              pricePerKwh: "18.5000",
              sessionFee: "5.00",
              timezone: "Asia/Kolkata",
            }),
            started,
          ],
        )
      ).rows[0].id;
      await c.query("UPDATE connectors SET status='AVAILABLE' WHERE id=$1", [
        connector,
      ]);
      await c.query(
        "INSERT INTO invoices(tenant_id,customer_id,session_id,amount,status) VALUES($1,$2,$3,190,'UNPAID')",
        [tenant, customer, session],
      );
      await c.query(
        "INSERT INTO ledger_transactions(tenant_id,customer_id,session_id,kind,amount,idempotency_key,description) VALUES($1,$2,$3,'CHARGE',190,$4,'Seeded session charge')",
        [tenant, customer, session, `seed-charge-${session}`],
      );
    }
    await c.query("COMMIT");
    console.log(
      JSON.stringify(
        {
          tenantId: tenant,
          networks: 3,
          stations: 50,
          connectors: 150,
          customers: 100,
          sessions: 1000,
          telemetryEventsToSimulate: 10000,
          operatorEmail: "operator@demo.ev",
          operatorPassword: "DemoPass123!",
        },
        null,
        2,
      ),
    );
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
