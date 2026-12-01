CREATE TABLE public.login_attempts (
    email citext PRIMARY KEY,
    window_started_at timestamptz NOT NULL,
    failures integer NOT NULL DEFAULT 0,

    CONSTRAINT login_attempts_failures_check CHECK (failures BETWEEN 0 AND 5)
);

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
