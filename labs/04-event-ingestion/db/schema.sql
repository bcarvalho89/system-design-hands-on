CREATE TABLE views (
  id bigserial PRIMARY KEY,
  event_id uuid UNIQUE,
  item_id integer NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX views_item_id_idx ON views (item_id);

CREATE TABLE item_views_hourly (
  item_id integer NOT NULL,
  hour    timestamptz NOT NULL,
  views   bigint NOT NULL,
  PRIMARY KEY (item_id, hour)
);
