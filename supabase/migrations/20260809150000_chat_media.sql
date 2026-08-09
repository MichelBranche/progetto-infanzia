-- Media in chat: immagini, GIF e messaggi vocali (Storage + colonne messaggio).

alter table public.chat_messages
  add column if not exists media_kind text not null default 'text'
    check (media_kind in ('text', 'image', 'gif', 'audio'));

alter table public.chat_messages
  add column if not exists media_path text;

alter table public.chat_messages
  add column if not exists media_mime text;

alter table public.chat_messages
  add column if not exists media_bytes integer
    check (media_bytes is null or (media_bytes > 0 and media_bytes <= 8388608));

alter table public.chat_messages
  add column if not exists media_duration_ms integer
    check (media_duration_ms is null or (media_duration_ms > 0 and media_duration_ms <= 180000));

alter table public.chat_messages
  drop constraint if exists chat_messages_media_consistency;

alter table public.chat_messages
  add constraint chat_messages_media_consistency check (
    (
      media_kind = 'text'
      and media_path is null
      and media_mime is null
      and media_bytes is null
      and media_duration_ms is null
    )
    or (
      media_kind in ('image', 'gif', 'audio')
      and media_path is not null
      and char_length(trim(media_path)) between 8 and 400
      and media_mime is not null
      and char_length(trim(media_mime)) between 3 and 100
    )
  );

create index if not exists chat_messages_media_path_idx
  on public.chat_messages (media_path)
  where media_path is not null;

-- Bucket privato: solo membri chat via URL firmati (vedi anche chat_media_private).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  false,
  8388608,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
    'audio/mpeg',
    'audio/wav'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat media read" on storage.objects;
create policy "chat media read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-media'
    and public.is_chat_member(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "chat media insert member" on storage.objects;
create policy "chat media insert member"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and public.is_chat_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[2] = (select auth.uid()::text)
  );

drop policy if exists "chat media update own" on storage.objects;
create policy "chat media update own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = (select auth.uid()::text)
  );

drop policy if exists "chat media delete own" on storage.objects;
create policy "chat media delete own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = (select auth.uid()::text)
  );

drop function if exists public.send_chat_message(uuid, text);
drop function if exists public.send_chat_message(uuid, text, uuid);
drop function if exists public.send_chat_message(uuid, text, uuid, text, text, text, integer, integer);

create function public.send_chat_message(
  conv_id uuid,
  message_body text,
  reply_to uuid default null,
  p_media_kind text default 'text',
  p_media_path text default null,
  p_media_mime text default null,
  p_media_bytes integer default null,
  p_media_duration_ms integer default null
)
returns public.chat_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  trimmed text := trim(coalesce(message_body, ''));
  kind text := lower(trim(coalesce(p_media_kind, 'text')));
  path text := nullif(trim(coalesce(p_media_path, '')), '');
  mime text := nullif(trim(coalesce(p_media_mime, '')), '');
  msg_row public.chat_messages;
  expected_prefix text;
begin
  if me is null then raise exception 'Non autenticato'; end if;
  if not public.is_chat_member(conv_id) then
    raise exception 'Non sei in questa conversazione';
  end if;

  if kind not in ('text', 'image', 'gif', 'audio') then
    raise exception 'Tipo media non valido';
  end if;

  if kind = 'text' then
    if char_length(trimmed) < 1 or char_length(trimmed) > 2000 then
      raise exception 'Messaggio non valido';
    end if;
    if path is not null or mime is not null or p_media_bytes is not null or p_media_duration_ms is not null then
      raise exception 'Messaggio testo non può avere allegati';
    end if;
  else
    if path is null or mime is null then
      raise exception 'Allegato mancante';
    end if;
    if char_length(trimmed) > 2000 then
      raise exception 'Didascalia troppo lunga';
    end if;
    if trimmed = '' then
      trimmed := case kind
        when 'image' then 'Foto'
        when 'gif' then 'GIF'
        else 'Messaggio vocale'
      end;
    end if;
    if p_media_bytes is not null and (p_media_bytes <= 0 or p_media_bytes > 8388608) then
      raise exception 'File troppo grande';
    end if;
    if kind = 'audio' then
      if p_media_duration_ms is not null
         and (p_media_duration_ms <= 0 or p_media_duration_ms > 180000) then
        raise exception 'Vocale troppo lungo (max 3 minuti)';
      end if;
      if mime not in ('audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav') then
        raise exception 'Formato audio non supportato';
      end if;
    elsif kind = 'gif' then
      if mime <> 'image/gif' then
        raise exception 'GIF non valida';
      end if;
      if p_media_duration_ms is not null then
        raise exception 'Durata non ammessa per questo media';
      end if;
    else
      if mime not in ('image/jpeg', 'image/png', 'image/webp') then
        raise exception 'Immagine non supportata';
      end if;
      if p_media_duration_ms is not null then
        raise exception 'Durata non ammessa per questo media';
      end if;
    end if;

    expected_prefix := conv_id::text || '/' || me::text || '/';
    if position(expected_prefix in path) <> 1 then
      raise exception 'Percorso allegato non valido';
    end if;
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

  insert into public.chat_messages (
    conversation_id,
    sender_id,
    body,
    reply_to_id,
    media_kind,
    media_path,
    media_mime,
    media_bytes,
    media_duration_ms
  )
  values (
    conv_id,
    me,
    trimmed,
    reply_to,
    kind,
    path,
    mime,
    p_media_bytes,
    p_media_duration_ms
  )
  returning * into msg_row;

  update public.chat_conversations
  set updated_at = now()
  where id = conv_id;

  return msg_row;
end;
$$;

revoke all on function public.send_chat_message(uuid, text, uuid, text, text, text, integer, integer) from public;
grant execute on function public.send_chat_message(uuid, text, uuid, text, text, text, integer, integer) to authenticated;
