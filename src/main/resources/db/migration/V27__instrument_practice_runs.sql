CREATE TABLE instrument_practice_runs (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app_id TEXT NOT NULL CHECK (app_id = 'ulevelp'),
    id UUID NOT NULL,
    date DATE NOT NULL,
    seconds INTEGER NOT NULL CHECK (seconds BETWEEN 0 AND 86400),
    PRIMARY KEY (user_id, app_id, id)
);

CREATE INDEX instrument_practice_runs_week ON instrument_practice_runs (user_id, app_id, date);
ALTER TABLE instrument_practice_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON instrument_practice_runs FROM PUBLIC;

DO $$
DECLARE role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('REVOKE ALL ON instrument_practice_runs FROM %I', role_name);
        END IF;
    END LOOP;
END $$;
