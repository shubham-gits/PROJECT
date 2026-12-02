CREATE TABLE public.shift_waitlist (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shift_id uuid NOT NULL REFERENCES public.shifts (id) ON DELETE CASCADE,
    volunteer_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT shift_waitlist_unique UNIQUE (shift_id, volunteer_id)
);

CREATE INDEX shift_waitlist_volunteer_idx ON public.shift_waitlist (volunteer_id);
ALTER TABLE public.shift_waitlist ENABLE ROW LEVEL SECURITY;

CREATE VIEW public.shift_waitlist_priority WITH (security_invoker = true) AS
SELECT entries.shift_id, entries.volunteer_id,
       row_number() OVER (PARTITION BY entries.shift_id ORDER BY entries.id) AS position
FROM public.shift_waitlist AS entries
JOIN public.shifts AS shifts ON shifts.id = entries.shift_id
JOIN public.program_members AS members ON members.program_id = shifts.program_id
    AND members.user_id = entries.volunteer_id
JOIN public.users AS users ON users.id = entries.volunteer_id AND users.role = 'volunteer'
WHERE shifts.deleted_at IS NULL AND shifts.closed_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.signups AS signups
    WHERE signups.volunteer_id = entries.volunteer_id AND signups.status = 'active'
      AND signups.during && tstzrange(shifts.starts_at, shifts.ends_at, '[)')
);
