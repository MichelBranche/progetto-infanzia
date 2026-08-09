-- Non letti + conferme di lettura (last_read_at su chat_members).

alter table public.chat_members
  add column if not exists last_read_at timestamptz;

comment on column public.chat_members.last_read_at is
  'Ultima volta che l''utente ha aperto/letto la conversazione. Null = mai letta.';

create index if not exists chat_members_last_read_idx
  on public.chat_members (conversation_id, last_read_at);

alter table public.chat_members replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_members'
  ) then
    alter publication supabase_realtime add table public.chat_members;
  end if;
end;
$$;

create or replace function public.mark_chat_read(conv_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Non autenticato'; end if;
  if not public.is_chat_member(conv_id) then
    raise exception 'Non sei in questa conversazione';
  end if;

  update public.chat_members
  set last_read_at = greatest(coalesce(last_read_at, '-infinity'::timestamptz), now())
  where conversation_id = conv_id
    and user_id = me;
end;
$$;

revoke all on function public.mark_chat_read(uuid) from public;
grant execute on function public.mark_chat_read(uuid) to authenticated;

create or replace function public.list_my_chats()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Non autenticato'; end if;
  perform public.purge_inactive_watch_party_chats();
  return coalesce((
    select json_agg(row_to_json(t) order by t.updated_at desc)
    from (
      select
        c.id,
        c.kind,
        c.title,
        c.watch_party_code,
        c.updated_at,
        (
          select json_build_object(
            'id', m.id,
            'body', m.body,
            'sender_id', m.sender_id,
            'created_at', m.created_at,
            'media_kind', m.media_kind
          )
          from public.chat_messages m
          where m.conversation_id = c.id
          order by m.created_at desc
          limit 1
        ) as last_message,
        (select count(*)::int from public.chat_members cm2 where cm2.conversation_id = c.id) as member_count,
        (
          select count(*)::int
          from public.chat_messages m
          where m.conversation_id = c.id
            and m.sender_id <> me
            and m.created_at > coalesce(cm.last_read_at, '-infinity'::timestamptz)
        ) as unread_count,
        cm.last_read_at as my_last_read_at,
        (
          case
            when c.kind = 'direct' then (
              select cm_peer.last_read_at
              from public.chat_members cm_peer
              where cm_peer.conversation_id = c.id
                and cm_peer.user_id <> me
              limit 1
            )
            else null
          end
        ) as peer_last_read_at,
        (
          select json_build_object(
            'user_id', p.id,
            'display_name', p.display_name,
            'avatar_url', p.avatar_url,
            'friend_code', p.friend_code
          )
          from public.chat_direct_pairs dp
          join public.cloud_profiles p
            on p.id = case when dp.user_a = me then dp.user_b else dp.user_a end
          where dp.conversation_id = c.id
          limit 1
        ) as direct_peer
      from public.chat_conversations c
      join public.chat_members cm on cm.conversation_id = c.id
      where cm.user_id = me
        and (
          c.kind <> 'watch_party'
          or (
            c.watch_party_code is not null
            and exists (
              select 1
              from public.watch_party_rooms r
              where upper(r.code) = c.watch_party_code
                and r.is_active = true
            )
          )
        )
    ) t
  ), '[]'::json);
end;
$$;

revoke all on function public.list_my_chats() from public;
grant execute on function public.list_my_chats() to authenticated;
