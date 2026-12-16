import { integer, pgTable, text } from 'drizzle-orm/pg-core';

export const orders = pgTable('orders', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  status: text('status').notNull().default('ready'),
  courierId: integer('courier_id')
});
