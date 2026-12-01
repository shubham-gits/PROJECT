CREATE TABLE public.signups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id uuid NOT NULL REFERENCES public.shifts (id) ON DELETE RESTRICT,
    volunteer_id uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'active',
    created_by uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
    cancelled_by uuid REFERENCES public.users (id) ON DELETE RESTRICT,
    cancelled_at timestamptz,
    during tstzrange NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT signups_status_check CHECK (status IN ('active', 'cancelled')),
    CONSTRAINT signups_cancelled_at_check CHECK (status = 'cancelled' OR cancelled_at IS NULL),
    CONSTRAINT no_overlap EXCLUDE USING gist (
        volunteer_id WITH =,
        during WITH &&
    ) WHERE (status = 'active')
);

CREATE UNIQUE INDEX one_active_signup
    ON public.signups (shift_id, volunteer_id)
    WHERE status = 'active';

CREATE FUNCTION public.set_signup_window()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND NEW.shift_id = OLD.shift_id THEN
        NEW.during := OLD.during;
        RETURN NEW;
    END IF;

    SELECT tstzrange(starts_at, ends_at, '[)')
    INTO NEW.during
    FROM public.shifts
    WHERE id = NEW.shift_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE foreign_key_violation USING MESSAGE = 'Signup shift does not exist.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER set_signup_window
    BEFORE INSERT OR UPDATE OF shift_id, status, during ON public.signups
    FOR EACH ROW
    EXECUTE FUNCTION public.set_signup_window();

CREATE FUNCTION public.sync_shift_signup_windows()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    -- Fire set_signup_window for active signups so the exclusion constraint checks the new window.
    UPDATE public.signups
    SET during = during
    WHERE shift_id = NEW.id AND status = 'active';

    RETURN NEW;
END;
$$;

CREATE TRIGGER sync_shift_signup_windows
    AFTER UPDATE OF starts_at, ends_at ON public.shifts
    FOR EACH ROW
    WHEN (OLD.starts_at IS DISTINCT FROM NEW.starts_at OR OLD.ends_at IS DISTINCT FROM NEW.ends_at)
    EXECUTE FUNCTION public.sync_shift_signup_windows();
