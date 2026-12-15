CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, host TEXT, path TEXT, status INTEGER, ip TEXT, country TEXT, region TEXT, city TEXT, asn INTEGER, org TEXT, ua TEXT, ref TEXT, lang TEXT, kind TEXT, js INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS visits_ts ON visits (ts);
CREATE INDEX IF NOT EXISTS visits_host_ts ON visits (host, ts);
CREATE TABLE IF NOT EXISTS names (ip TEXT PRIMARY KEY, ptr TEXT, ts INTEGER);
