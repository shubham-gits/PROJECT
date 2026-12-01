CREATE TABLE public.shift_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id uuid NOT NULL REFERENCES public.shifts (id) ON DELETE RESTRICT,
    type text NOT NULL,
    actor_id uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
    volunteer_id uuid REFERENCES public.users (id) ON DELETE RESTRICT,
    from_state text,
    to_state text,
    signup_id uuid REFERENCES public.signups (id) ON DELETE RESTRICT,
    note text,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT shift_events_type_check CHECK (
        type IN ('created', 'updated', 'signup', 'cancellation', 'state_changed', 'closed', 'note')
    ),
    CONSTRAINT shift_events_states_check CHECK (
        CASE WHEN type = 'state_changed' THEN
            from_state IS NOT NULL AND to_state IS NOT NULL
            AND from_state IN ('open', 'partial', 'filled', 'closed')
            AND to_state IN ('open', 'partial', 'filled', 'closed')
        ELSE
            from_state IS NULL AND to_state IS NULL
        END
    )
);

CREATE FUNCTION public.forbid_shift_event_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Shift events are append-only.';
END;
$$;

CREATE TRIGGER events_immutable
    BEFORE UPDATE OR DELETE ON public.shift_events
    FOR EACH ROW
    EXECUTE FUNCTION public.forbid_shift_event_change();

CREATE TRIGGER events_no_truncate
    BEFORE TRUNCATE ON public.shift_events
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.forbid_shift_event_change();

CREATE TABLE public.alert_dismissals (
    shift_id uuid PRIMARY KEY REFERENCES public.shifts (id) ON DELETE RESTRICT,
    dismissed_by uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
    dismissed_at timestamptz NOT NULL DEFAULT now()
);
