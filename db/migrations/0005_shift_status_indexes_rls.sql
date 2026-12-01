-- Evaluate the underlying tables' row-level security as the caller.
CREATE VIEW public.shift_status WITH (security_invoker = true) AS
SELECT
    shifts.*,
    signup_counts.active_count AS signup_count,
    CASE
        WHEN shifts.closed_at IS NOT NULL THEN 'closed'
        WHEN signup_counts.active_count = 0 THEN 'open'
        WHEN signup_counts.active_count < shifts.required_headcount THEN 'partial'
        ELSE 'filled'
    END AS state
FROM public.shifts
CROSS JOIN LATERAL (
    SELECT count(*) AS active_count
    FROM public.signups
    WHERE signups.shift_id = shifts.id AND signups.status = 'active'
) AS signup_counts
WHERE shifts.deleted_at IS NULL;

CREATE INDEX signups_active_shift_idx
    ON public.signups (shift_id)
    WHERE status = 'active';

CREATE INDEX signups_active_volunteer_idx
    ON public.signups (volunteer_id)
    WHERE status = 'active';

CREATE INDEX shifts_starts_at_idx
    ON public.shifts (starts_at);

CREATE INDEX shift_events_shift_created_at_idx
    ON public.shift_events (shift_id, created_at);

CREATE INDEX program_members_user_idx
    ON public.program_members (user_id);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_dismissals ENABLE ROW LEVEL SECURITY;
