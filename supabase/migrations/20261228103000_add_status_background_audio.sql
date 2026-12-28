-- PULSE STATUS: attach optional background audio to the same photo status.
-- A photo + music pair remains one row in public.user_statuses.
ALTER TABLE public.user_statuses
    ADD COLUMN IF NOT EXISTS audio_url TEXT;

COMMENT ON COLUMN public.user_statuses.audio_url IS
    'Optional private Storage path for background audio attached to this same status photo.';
