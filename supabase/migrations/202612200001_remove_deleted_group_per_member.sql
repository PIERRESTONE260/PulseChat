-- Allow each member to remove a deleted group from their own discussion list.
-- This only deletes that user's membership row; it does not affect other members.
DROP POLICY IF EXISTS "members_can_leave_deleted_groups" ON public.conversation_members;

CREATE POLICY "members_can_leave_deleted_groups"
ON public.conversation_members
FOR DELETE
TO authenticated
USING (
    user_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.conversations AS c
        WHERE c.id = conversation_members.conversation_id
          AND c.is_group = TRUE
          AND c.group_deleted_at IS NOT NULL
    )
);
