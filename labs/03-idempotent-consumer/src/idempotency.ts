import type pg from 'pg';
import type { PaymentCaptured } from './payments.ts';

export async function reserveMessage(
  pool: pg.Pool,
  key: string,
  candidate: PaymentCaptured,
): Promise<PaymentCaptured> {
  const { rowCount } = await pool.query(
    'INSERT INTO idempotency_keys (key, message) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
    [key, candidate],
  );

  if (rowCount === 1) return candidate;

  const { rows } = await pool.query<{ message: PaymentCaptured }>(
    'SELECT message FROM idempotency_keys WHERE key = $1',
    [key],
  );
  return rows[0].message;
}