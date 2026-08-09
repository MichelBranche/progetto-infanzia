import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "./supabaseClient";

export type ChatTypingPayload = {
  userId: string;
  displayName: string;
  at: number;
};

const PEER_TTL_MS = 3500;

function typingChannelName(conversationId: string): string {
  return `chat-typing:${conversationId}`;
}

export type ChatTypingSession = {
  notifyTyping: () => void;
  destroy: () => void;
};

/**
 * Un solo canale Realtime broadcast per conversazione:
 * invia "sto scrivendo" e ascolta i peer.
 */
export function createChatTypingSession(opts: {
  conversationId: string;
  myUserId: string;
  myDisplayName: string;
  onPeersChange: (displayNames: string[]) => void;
}): ChatTypingSession {
  const supabase = getSupabase();
  const peers = new Map<string, { name: string; expiresAt: number }>();
  let channel: RealtimeChannel | null = null;
  let pruneTimer: number | null = null;
  let lastSentAt = 0;

  const emitPeers = () => {
    const now = Date.now();
    const names: string[] = [];
    for (const [id, info] of peers) {
      if (info.expiresAt <= now) peers.delete(id);
      else names.push(info.name);
    }
    opts.onPeersChange(names);
  };

  if (supabase && opts.conversationId && opts.myUserId) {
    channel = supabase
      .channel(typingChannelName(opts.conversationId), {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const body = payload as ChatTypingPayload;
        if (!body?.userId || body.userId === opts.myUserId) return;
        peers.set(body.userId, {
          name: body.displayName?.trim() || "Qualcuno",
          expiresAt: Date.now() + PEER_TTL_MS,
        });
        emitPeers();
      })
      .subscribe();

    pruneTimer = window.setInterval(emitPeers, 1000);
  }

  return {
    notifyTyping: () => {
      if (!channel) return;
      const now = Date.now();
      if (now - lastSentAt < 1200) return;
      lastSentAt = now;
      void channel.send({
        type: "broadcast",
        event: "typing",
        payload: {
          userId: opts.myUserId,
          displayName: opts.myDisplayName,
          at: now,
        } satisfies ChatTypingPayload,
      });
    },
    destroy: () => {
      if (pruneTimer != null) window.clearInterval(pruneTimer);
      pruneTimer = null;
      peers.clear();
      opts.onPeersChange([]);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
      channel = null;
    },
  };
}

export function formatTypingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} sta scrivendo…`;
  if (names.length === 2) return `${names[0]} e ${names[1]} stanno scrivendo…`;
  return "Stanno scrivendo…";
}
