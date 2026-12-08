import pg from 'pg';

const ROWS = Number(process.argv[2] ?? 500);
const ITEM_ID = 999_999;

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

async function timed(label: string, run: () => Promise<void>) {
  const start = performance.now();
  await run();
  const ms = performance.now() - start;
  console.log(`${label}: ${ms.toFixed(1)} ms total, ${(ms / ROWS).toFixed(2)} ms per row`);
}

await timed(`${ROWS} INSERTs, one row each`, async () => {
  for (let i = 0; i < ROWS; i++) {
    await pool.query('INSERT INTO views (item_id) VALUES ($1)', [ITEM_ID]);
  }
});

await timed(`1 INSERT with ${ROWS} rows`, async () => {
  const placeholders = Array.from({ length: ROWS }, (_, i) => `($${i + 1})`).join(', ');
  await pool.query(`INSERT INTO views (item_id) VALUES ${placeholders}`, Array(ROWS).fill(ITEM_ID));
});

await pool.query('DELETE FROM views WHERE item_id = $1', [ITEM_ID]);
await pool.end();
