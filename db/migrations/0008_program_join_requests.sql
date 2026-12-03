CREATE TABLE public.program_join_requests (
    program_id uuid NOT NULL REFERENCES public.programs (id) ON DELETE CASCADE,
    volunteer_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    declined_at timestamptz,
    PRIMARY KEY (program_id, volunteer_id)
);

CREATE INDEX program_join_requests_pending_idx
    ON public.program_join_requests (created_at) WHERE declined_at IS NULL;

ALTER TABLE public.program_join_requests ENABLE ROW LEVEL SECURITY;
