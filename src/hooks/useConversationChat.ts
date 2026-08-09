import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchChatMessages,
  markChatRead,
  sendChatMediaMessage,
  sendChatMessage,
  subscribeChatMessages,
  type SendChatMediaInput,
} from "../lib/cloudChat";
import { setChatViewActive } from "../lib/activeChatView";
import type { ChatMessage } from "../types/chat";

function appendUnique(prev: ChatMessage[], msg: ChatMessage): ChatMessage[] {
  if (prev.some((m) => m.id === msg.id)) return prev;
  return [...prev, msg];
}

export function useConversationChat(conversationId: string | null, active = true) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;

  const refresh = useCallback(async (opts?: { silent?: boolean }) => {
    const id = conversationIdRef.current;
    if (!id) {
      setMessages([]);
      return;
    }
    const silent = opts?.silent ?? false;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const rows = await fetchChatMessages(id);
      // Evita di applicare un refresh obsoleto dopo cambio conversazione.
      if (conversationIdRef.current !== id) return;
      setMessages(rows);
    } catch (err) {
      if (conversationIdRef.current !== id) return;
      setError(err instanceof Error ? err.message : String(err));
      // Non svuotare la chat su errore: altrimenti sembra "frizzata"/vuota.
    } finally {
      if (!silent && conversationIdRef.current === id) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!active || !conversationId) {
      if (!conversationId) setMessages([]);
      return;
    }
    void refresh({ silent: false });
  }, [active, conversationId, refresh]);

  useEffect(() => {
    if (!active || !conversationId) return;
    setChatViewActive(conversationId, true);
    return () => setChatViewActive(conversationId, false);
  }, [active, conversationId]);

  useEffect(() => {
    if (!active || !conversationId) return;
    void markChatRead(conversationId).catch(() => {});
  }, [active, conversationId, messages.length]);

  useEffect(() => {
    if (!active || !conversationId) return;

    // Realtime: append del messaggio (niente full-refresh che poteva tornare
    // ai soli 80 più vecchi e far sparire i nuovi).
    const unsub = subscribeChatMessages(conversationId, (msg) => {
      if (msg.conversationId !== conversationIdRef.current) return;
      setMessages((prev) => appendUnique(prev, msg));
      void markChatRead(conversationId).catch(() => {});
    });

    // Safety net se il canale Realtime cade: poll leggero.
    const poll = window.setInterval(() => {
      void refresh({ silent: true });
    }, 45_000);

    return () => {
      unsub();
      window.clearInterval(poll);
    };
  }, [active, conversationId, refresh]);

  const send = useCallback(
    async (body: string, replyToId?: string | null) => {
      if (!conversationId) return;
      setSending(true);
      setError(null);
      try {
        const msg = await sendChatMessage(conversationId, body, replyToId);
        setMessages((prev) => appendUnique(prev, msg));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setSending(false);
      }
    },
    [conversationId],
  );

  const sendMedia = useCallback(
    async (input: SendChatMediaInput) => {
      if (!conversationId) return;
      setSending(true);
      setError(null);
      try {
        const msg = await sendChatMediaMessage(conversationId, input);
        setMessages((prev) => appendUnique(prev, msg));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setSending(false);
      }
    },
    [conversationId],
  );

  return { messages, loading, sending, error, refresh, send, sendMedia };
}
