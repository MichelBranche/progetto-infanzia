-- Risposte a messaggio specifico (stile WhatsApp).

alter table public.chat_messages
  add column if not exists reply_to_id uuid
    references public.chat_messages (id) on delete set null;

create index if not exists chat_messages_reply_to_idx
  on public.chat_messages (reply_to_id)
  where reply_to_id is not null;

drop function if exists public.send_chat_message(uuid, text);
drop function if exists public.send_chat_message(uuid, text, uuid);

create function public.send_chat_message(
  conv_id uuid,
  message_body text,
  reply_to uuid default null
)
returns public.chat_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  trimmed text := trim(message_body);
  msg_row public.chat_messages;
begin
  if me is null then raise exception 'Non autenticato'; end if;
  if char_length(trimmed) < 1 or char_length(trimmed) > 2000 then
    raise exception 'Messaggio non valido';
  end if;
  if not public.is_chat_member(conv_id) then
    raise exception 'Non sei in questa conversazione';
  end if;

  if reply_to is not null then
    if not exists (
      select 1
      from public.chat_messages m
      where m.id = reply_to
        and m.conversation_id = conv_id
    ) then
      raise exception 'Messaggio di risposta non valido';
    end if;
  end if;

  insert into public.chat_messages (conversation_id, sender_id, body, reply_to_id)
  values (conv_id, me, trimmed, reply_to)
  returning * into msg_row;

  update public.chat_conversations
  set updated_at = now()
  where id = conv_id;

  return msg_row;
end;
$$;

revoke all on function public.send_chat_message(uuid, text, uuid) from public;
grant execute on function public.send_chat_message(uuid, text, uuid) to authenticated;
