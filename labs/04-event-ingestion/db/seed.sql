-- Item 42 is the popular one; the rest spread over 10,000 items, across the last 30 days.
INSERT INTO views (item_id, viewed_at)
SELECT 42, now() - random() * interval '30 days'
FROM generate_series(1, 1000000);

INSERT INTO views (item_id, viewed_at)
SELECT 1 + floor(random() * 10000)::int, now() - random() * interval '30 days'
FROM generate_series(1, 4000000);

VACUUM ANALYZE views;
