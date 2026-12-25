-- PulseChat: remove a duplicate index on conversation_members(user_id).
-- Keep idx_conv_members_user; both indexes covered the same column.
drop index if exists public.idx_conv_members_user_id;
