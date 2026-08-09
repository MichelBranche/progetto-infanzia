# Branchefy v1.3.0

## Novità

- Chat con **foto, GIF e messaggi vocali** (storage privato + URL firmati)
- Ricerca **GIF Tenor** in chat (richiede `VITE_TENOR_API_KEY`)
- Badge **non letti** in lista messaggi e nella navigazione
- Indicatore **sta scrivendo…** in tempo reale
- Conferme di lettura **✓ / ✓✓**
- Risposta a messaggio specifico e fix chat “congelata”

## Migliorie

- Elimina conversazione (RPC)
- Media chat protetti: solo i membri della chat possono vederli

## Note

- Su Supabase applica le migration chat (`chat_reply_to`, `delete_chat_conversation`, `chat_media`, `chat_unread_receipts`, `chat_media_private`)
- Opzionale: `VITE_TENOR_API_KEY` su Vercel / GitHub Actions Secrets per la ricerca GIF
- Web e desktop sulla stessa versione
