-- Pulse STATUS: impose une durée de vie de 24 heures côté base de données.
-- Les valeurs envoyées par le navigateur ne peuvent plus prolonger un statut.
CREATE OR REPLACE FUNCTION public.enforce_user_status_24h_lifetime()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.created_at := now();
  NEW.expires_at := NEW.created_at + interval '24 hours';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_statuses_enforce_24h_lifetime ON public.user_statuses;

CREATE TRIGGER user_statuses_enforce_24h_lifetime
BEFORE INSERT ON public.user_statuses
FOR EACH ROW
EXECUTE FUNCTION public.enforce_user_status_24h_lifetime();

REVOKE ALL ON FUNCTION public.enforce_user_status_24h_lifetime() FROM PUBLIC, anon, authenticated;
