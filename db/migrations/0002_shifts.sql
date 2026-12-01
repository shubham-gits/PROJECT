CREATE TABLE public.shifts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    program_id uuid NOT NULL REFERENCES public.programs (id) ON DELETE RESTRICT,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    duration_minutes integer NOT NULL,
    location text NOT NULL,
    required_headcount integer NOT NULL,
    closed_at timestamptz,
    closed_by uuid REFERENCES public.users (id) ON DELETE RESTRICT,
    deleted_at timestamptz,
    created_by uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT shifts_duration_positive CHECK (duration_minutes > 0),
    CONSTRAINT shifts_headcount_positive CHECK (required_headcount > 0),
    CONSTRAINT shifts_end_matches_duration CHECK (
        ends_at = starts_at + duration_minutes * interval '1 minute'
    )
);

CREATE UNIQUE INDEX shifts_program_start_unique
    ON public.shifts (program_id, starts_at)
    WHERE deleted_at IS NULL;
