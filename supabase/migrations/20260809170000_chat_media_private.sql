-- Chat media: bucket privato.
-- Solo i membri della conversazione possono ottenere URL firmati (RLS storage).

update storage.buckets
set public = false
where id = 'chat-media';
