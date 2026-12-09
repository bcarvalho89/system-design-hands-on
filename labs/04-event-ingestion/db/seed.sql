-- Item 42 is the popular one; the rest spread over 10,000 items, across the last 30 days.
INSERT INTO views (item_id, viewed_at)
SELECT 42, now() - random() * interval '30 days'
FROM generate_series(1, 1000000);

INSERT INTO views (item_id, viewed_at)
SELECT 1 + floor(random() * 10000)::int, now() - random() * interval '30 days'
FROM generate_series(1, 4000000);

VACUUM ANALYZE views;

INSERT INTO item_views_hourly (item_id, hour, views)
SELECT item_id, date_trunc('hour', viewed_at), count(*)
FROM views
GROUP BY 1, 2;

VACUUM ANALYZE item_views_hourly;
