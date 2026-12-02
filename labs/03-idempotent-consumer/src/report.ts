import pg from 'pg';
import { config } from './config.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });

const { rows: balances } = await pool.query<{ account: string; balance_cents: string; entries: string }>(
  `SELECT account, SUM(amount_cents) AS balance_cents, COUNT(*) AS entries
     FROM ledger_entries GROUP BY account ORDER BY account`,
);
console.log('balances:');
console.table(balances);

const { rows: duplicated } = await pool.query<{ payment_id: string; entries: string }>(
  `SELECT payment_id, COUNT(*) AS entries
     FROM ledger_entries GROUP BY payment_id HAVING COUNT(*) <> 2 ORDER BY payment_id`,
);
console.log(duplicated.length === 0 ? 'every payment has exactly 2 entries' : 'payments without exactly 2 entries:');
if (duplicated.length > 0) console.table(duplicated);

await pool.end();
