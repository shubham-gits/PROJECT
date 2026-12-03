ALTER TABLE public.users ADD COLUMN activity_alerts_read_at timestamptz;

CREATE INDEX shift_events_recent_signups_idx ON public.shift_events (created_at)
    WHERE type = 'signup';
CREATE INDEX programs_created_at_idx ON public.programs (created_at);
CREATE INDEX program_members_created_at_idx ON public.program_members (created_at);
