CREATE TABLE IF NOT EXISTS poe2builder_public_builds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT UNIQUE NOT NULL,
  pobb_url TEXT NOT NULL,
  build_name TEXT NOT NULL,
  author TEXT,
  class_name TEXT,
  ascendancy_name TEXT,
  popularity TEXT,
  ehp TEXT,
  dps TEXT,
  tags TEXT DEFAULT '[]',
  source_url TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poe2builder_public_builds_source_id ON poe2builder_public_builds(source_id);

CREATE TABLE IF NOT EXISTS poe2builder_user_builds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_name TEXT NOT NULL,
  build_name TEXT NOT NULL,
  build_data TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poe2builder_user_builds_account ON poe2builder_user_builds(account_name);
