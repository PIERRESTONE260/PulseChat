create table if not exists public.user_status_polls (
 id uuid primary key default gen_random_uuid(),
 status_id uuid not null unique references public.user_statuses(id) on delete cascade,
 question text not null check (char_length(trim(question)) between 1 and 180),
 created_at timestamptz not null default now()
);
create table if not exists public.user_status_poll_options (
 id uuid primary key default gen_random_uuid(),
 poll_id uuid not null references public.user_status_polls(id) on delete cascade,
 label text not null check (char_length(trim(label)) between 1 and 80),
 position integer not null default 0, unique(poll_id,position)
);
create table if not exists public.user_status_poll_votes (
 poll_id uuid not null references public.user_status_polls(id) on delete cascade,
 option_id uuid not null references public.user_status_poll_options(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 voted_at timestamptz not null default now(), primary key(poll_id,user_id)
);
alter table public.user_status_polls enable row level security;
alter table public.user_status_poll_options enable row level security;
alter table public.user_status_poll_votes enable row level security;
drop policy if exists "status poll visible to status viewers" on public.user_status_polls;
create policy "status poll visible to status viewers" on public.user_status_polls for select to authenticated using (exists(select 1 from public.user_statuses s where s.id=status_id and s.expires_at>now() and (s.user_id=auth.uid() or public.can_view_statuses_of(s.user_id))));
drop policy if exists "status owner creates poll" on public.user_status_polls;
create policy "status owner creates poll" on public.user_status_polls for insert to authenticated with check (exists(select 1 from public.user_statuses s where s.id=status_id and s.user_id=auth.uid() and s.expires_at>now()));
drop policy if exists "poll options visible to viewers" on public.user_status_poll_options;
create policy "poll options visible to viewers" on public.user_status_poll_options for select to authenticated using (exists(select 1 from public.user_status_polls p join public.user_statuses s on s.id=p.status_id where p.id=poll_id and s.expires_at>now() and (s.user_id=auth.uid() or public.can_view_statuses_of(s.user_id))));
drop policy if exists "status owner creates poll options" on public.user_status_poll_options;
create policy "status owner creates poll options" on public.user_status_poll_options for insert to authenticated with check (exists(select 1 from public.user_status_polls p join public.user_statuses s on s.id=p.status_id where p.id=poll_id and s.user_id=auth.uid() and s.expires_at>now()));
create or replace function public.get_user_status_poll_results(p_poll_id uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_owner uuid; v_total integer; v_options jsonb; v_uid uuid:=auth.uid();
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 select s.user_id into v_owner from public.user_status_polls p join public.user_statuses s on s.id=p.status_id where p.id=p_poll_id and s.expires_at>now();
 if v_owner is null then raise exception 'Poll unavailable'; end if;
 if v_owner<>v_uid and not public.can_view_statuses_of(v_owner) then raise exception 'Not allowed'; end if;
 select count(*) into v_total from public.user_status_poll_votes where poll_id=p_poll_id;
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'votes',coalesce(v.cnt,0),'percent',case when v_total=0 then 0 else round(coalesce(v.cnt,0)::numeric*100/v_total)::integer end) order by o.position),'[]'::jsonb)
 into v_options from public.user_status_poll_options o left join (select option_id,count(*)::integer cnt from public.user_status_poll_votes where poll_id=p_poll_id group by option_id) v on v.option_id=o.id where o.poll_id=p_poll_id;
 return jsonb_build_object('options',v_options,'total',v_total,'my_vote',(select option_id from public.user_status_poll_votes where poll_id=p_poll_id and user_id=v_uid));
end $$;
create or replace function public.cast_user_status_poll_vote(p_poll_id uuid,p_option_id uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_owner uuid; v_uid uuid:=auth.uid();
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 select s.user_id into v_owner from public.user_status_polls p join public.user_statuses s on s.id=p.status_id where p.id=p_poll_id and s.expires_at>now();
 if v_owner is null then raise exception 'Poll unavailable'; end if;
 if v_owner<>v_uid and not public.can_view_statuses_of(v_owner) then raise exception 'Not allowed'; end if;
 if not exists(select 1 from public.user_status_poll_options where id=p_option_id and poll_id=p_poll_id) then raise exception 'Invalid option'; end if;
 insert into public.user_status_poll_votes(poll_id,option_id,user_id) values(p_poll_id,p_option_id,v_uid) on conflict(poll_id,user_id) do update set option_id=excluded.option_id,voted_at=now();
 return public.get_user_status_poll_results(p_poll_id);
end $$;
revoke all on function public.get_user_status_poll_results(uuid) from public,anon;
revoke all on function public.cast_user_status_poll_vote(uuid,uuid) from public,anon;
grant execute on function public.get_user_status_poll_results(uuid) to authenticated;
grant execute on function public.cast_user_status_poll_vote(uuid,uuid) to authenticated;
grant select,insert on public.user_status_polls to authenticated;
grant select,insert on public.user_status_poll_options to authenticated;
revoke all on public.user_status_poll_votes from anon,authenticated;
