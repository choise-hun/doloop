CREATE TABLE instrument_practice_settings (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app_id TEXT NOT NULL CHECK (app_id = 'ulevelp'),
    revision INTEGER NOT NULL CHECK (revision > 0),
    preferences JSONB NOT NULL CHECK (jsonb_typeof(preferences) = 'object'),
    PRIMARY KEY (user_id, app_id)
);

ALTER TABLE instrument_practice_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON instrument_practice_settings FROM PUBLIC;

DO $$
DECLARE role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('REVOKE ALL ON instrument_practice_settings FROM %I', role_name);
        END IF;
    END LOOP;
END $$;
