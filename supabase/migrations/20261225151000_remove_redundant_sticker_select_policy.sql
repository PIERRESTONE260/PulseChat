-- Authenticated users already receive all visible stickers through
-- "Lecture des stickers visibles" (USING true). The public-role owner
-- policy adds no access for authenticated users and is false for anon
-- because auth.uid() is NULL, so it is redundant.
drop policy if exists stickers_select_own on public.user_stickers;
