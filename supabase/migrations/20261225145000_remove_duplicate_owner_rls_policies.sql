-- Remove only duplicate authenticated policies whose public-role counterparts
-- already enforce the exact same owner predicate. Public policies also apply
-- to authenticated users; auth.uid() remains null for anonymous requests.
DROP POLICY IF EXISTS "Modification de son propre profil uniquement" ON public.profiles;

DROP POLICY IF EXISTS "Ajout à ses propres favoris" ON public.user_favorites;
DROP POLICY IF EXISTS "Lecture de ses propres favoris" ON public.user_favorites;
DROP POLICY IF EXISTS "Suppression de ses propres favoris" ON public.user_favorites;

DROP POLICY IF EXISTS "Création de ses propres stickers" ON public.user_stickers;
DROP POLICY IF EXISTS "Suppression de ses propres stickers" ON public.user_stickers;
