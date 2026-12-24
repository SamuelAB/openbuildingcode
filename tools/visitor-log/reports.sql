CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new', sender TEXT, about TEXT, jurisdiction TEXT, municipality TEXT, article TEXT, what TEXT NOT NULL, evidence TEXT, fix TEXT, role TEXT, email TEXT, page TEXT);
CREATE INDEX IF NOT EXISTS reports_ts ON reports (ts);
CREATE INDEX IF NOT EXISTS reports_status ON reports (status);
