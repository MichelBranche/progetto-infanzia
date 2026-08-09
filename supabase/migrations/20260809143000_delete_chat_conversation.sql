-- RPC mancante in produzione: elimina chat diretta/gruppo.

create or replace function public.delete_chat_conversation(conv_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  conv_kind text;
  conv_creator uuid;
begin
  if me is null then
    raise exception 'Non autenticato';
  end if;
  if not public.is_chat_member(conv_id) then
    raise exception 'Non sei in questa conversazione';
  end if;

  select kind, created_by into conv_kind, conv_creator
  from public.chat_conversations
  where id = conv_id;

  if conv_kind is null then
    return;
  end if;

  if conv_kind = 'watch_party' then
    raise exception 'La chat della watch party si chiude con la stanza';
  end if;

  -- Diretta: elimina tutta la conversazione (cascade su messaggi/membri).
  if conv_kind = 'direct' then
    delete from public.chat_conversations where id = conv_id;
    return;
  end if;

  -- Gruppo: il creatore elimina tutto; gli altri escono.
  if conv_creator = me then
    delete from public.chat_conversations where id = conv_id;
  else
    delete from public.chat_members
    where conversation_id = conv_id and user_id = me;
    if not exists (
      select 1 from public.chat_members where conversation_id = conv_id
    ) then
      delete from public.chat_conversations where id = conv_id;
    end if;
  end if;
end;
$$;

revoke all on function public.delete_chat_conversation(uuid) from public;
grant execute on function public.delete_chat_conversation(uuid) to authenticated;
