PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS placements (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(site_id, slug)
);

CREATE TABLE IF NOT EXISTS ads (
  id TEXT PRIMARY KEY,
  advertiser TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  click_url TEXT NOT NULL,
  image_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active', 'paused')),
  starts_at TEXT,
  ends_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ad_targets (
  ad_id TEXT NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  placement_id TEXT NOT NULL REFERENCES placements(id) ON DELETE CASCADE,
  PRIMARY KEY(ad_id, placement_id)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ad_id TEXT NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  placement_id TEXT NOT NULL REFERENCES placements(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK(event_type IN ('impression', 'click')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ads_status_dates ON ads(status, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_events_ad_type ON events(ad_id, event_type);
