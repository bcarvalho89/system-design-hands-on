CREATE TABLE views (
  id bigserial PRIMARY KEY,
  item_id integer NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX views_item_id_idx ON views (item_id);
