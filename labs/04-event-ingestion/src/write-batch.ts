import type pg from "pg";
import type { ViewEvent } from "./views.ts";

export async function writeBatch(pool: pg.Pool, events: ViewEvent[]) {
  const itemIds = events.map((event) => event.itemId);
  const viewedAts = events.map((event) => event.viewedAt);
  const eventIds = events.map((event) => event.eventId);

  await pool.query(
    `WITH inserted AS (
     INSERT INTO views (event_id, item_id, viewed_at)
     SELECT * FROM unnest($1::uuid[], $2::int[], $3::timestamptz[])
     ON CONFLICT (event_id) DO NOTHING
     RETURNING item_id, viewed_at
   )
   INSERT INTO item_views_hourly (item_id, hour, views)
   SELECT item_id, date_trunc('hour', viewed_at), count(*)
   FROM inserted
   GROUP BY 1, 2
   ON CONFLICT (item_id, hour) DO UPDATE SET views = item_views_hourly.views + EXCLUDED.views`,
    [eventIds, itemIds, viewedAts],
  );
}
