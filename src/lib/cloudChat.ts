import { removeChatMedia, resolveChatMediaUrls, uploadChatMedia } from "./chatMedia";
import { getSupabase } from "./supabaseClient";
import type { WatchPartyInvitePayload } from "./cloudWatchPartyInvite";
import { buildWatchPartyInviteChatBody } from "./watchPartyInviteChatMessage";
import type {
  ChatConversation,
  ChatMediaKind,
  ChatMemberReadState,
  ChatMessage,
} from "../types/chat";

export const CHAT_UNREAD_CHANGED_EVENT = "branchefy:chat-unread-changed";

export function emitChatUnreadChanged() {
  window.dispatchEvent(new CustomEvent(CHAT_UNREAD_CHANGED_EVENT));
}

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  reply_to_id?: string | null;
  media_kind?: string | null;
  media_path?: string | null;
  media_mime?: string | null;
  media_bytes?: number | null;
  media_duration_ms?: number | null;
};

const MESSAGE_SELECT =
  "id, conversation_id, sender_id, body, created_at, reply_to_id, media_kind, media_path, media_mime, media_bytes, media_duration_ms";

function mapMessage(row: MessageRow): ChatMessage {
  const mediaKind = (row.media_kind as ChatMediaKind | null | undefined) ?? "text";
  const mediaPath = row.media_path ?? undefined;
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: row.created_at,
    replyToId: row.reply_to_id ?? undefined,
    mediaKind,
    mediaPath,
    mediaMime: row.media_mime ?? undefined,
    mediaBytes: row.media_bytes ?? undefined,
    mediaDurationMs: row.media_duration_ms ?? undefined,
  };
}

async function withSignedMediaUrls(messages: ChatMessage[]): Promise<ChatMessage[]> {
  const paths = messages
    .map((msg) => msg.mediaPath)
    .filter((path): path is string => Boolean(path));
  if (paths.length === 0) return messages;

  const urls = await resolveChatMediaUrls(paths);
  return messages.map((msg) => {
    if (!msg.mediaPath) return msg;
    const mediaUrl = urls.get(msg.mediaPath);
    return mediaUrl ? { ...msg, mediaUrl } : msg;
  });
}

function mapConversation(row: Record<string, unknown>): ChatConversation {
  const last = row.last_message as Record<string, unknown> | null | undefined;
  const peer = row.direct_peer as Record<string, unknown> | null | undefined;
  return {
    id: String(row.id),
    kind: row.kind as ChatConversation["kind"],
    title: row.title ? String(row.title) : undefined,
    watchPartyCode: row.watch_party_code ? String(row.watch_party_code) : undefined,
    updatedAt: String(row.updated_at),
    memberCount: Number(row.member_count ?? 0),
    unreadCount: Number(row.unread_count ?? 0),
    myLastReadAt: row.my_last_read_at ? String(row.my_last_read_at) : undefined,
    peerLastReadAt: row.peer_last_read_at ? String(row.peer_last_read_at) : undefined,
    lastMessage: last
      ? {
          id: String(last.id),
          body: String(last.body),
          senderId: String(last.sender_id),
          createdAt: String(last.created_at),
          mediaKind: last.media_kind
            ? (String(last.media_kind) as ChatMediaKind)
            : undefined,
        }
      : undefined,
    directPeer: peer
      ? {
          userId: String(peer.user_id),
          displayName: String(peer.display_name),
          avatarUrl: peer.avatar_url ? String(peer.avatar_url) : undefined,
          friendCode: peer.friend_code ? String(peer.friend_code) : undefined,
        }
      : undefined,
  };
}

export function openChatNavigation(conversationId: string) {
  sessionStorage.setItem("branchefy-pending-chat-id", conversationId);
  window.dispatchEvent(new CustomEvent("branchefy:open-chat"));
}

export async function consumePendingChatId(): Promise<string | null> {
  const id = sessionStorage.getItem("branchefy-pending-chat-id");
  if (id) sessionStorage.removeItem("branchefy-pending-chat-id");
  return id;
}

export async function listMyChats(): Promise<ChatConversation[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase.rpc("list_my_chats");
  if (error) throw new Error(error.message);

  const rows = Array.isArray(data) ? data : [];
  return rows.map((row) => mapConversation(row as Record<string, unknown>));
}

export async function deleteChatConversation(conversationId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const { error } = await supabase.rpc("delete_chat_conversation", {
    conv_id: conversationId,
  });
  if (error) throw new Error(error.message);
  emitChatUnreadChanged();
}

export async function markChatRead(conversationId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  const { error } = await supabase.rpc("mark_chat_read", {
    conv_id: conversationId,
  });
  if (error) {
    // Compat: RPC assente finché non è applicata la migration.
    if (/mark_chat_read|Could not find the function/i.test(error.message)) return;
    throw new Error(error.message);
  }
  emitChatUnreadChanged();
}

export async function fetchChatMemberReadStates(
  conversationId: string,
): Promise<ChatMemberReadState[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("chat_members")
    .select("user_id, last_read_at")
    .eq("conversation_id", conversationId);

  if (error) {
    if (/last_read_at/i.test(error.message)) return [];
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    userId: String(row.user_id),
    lastReadAt: row.last_read_at ? String(row.last_read_at) : undefined,
  }));
}

export function subscribeChatMemberReads(
  conversationId: string,
  onChange: (states: ChatMemberReadState[]) => void,
): () => void {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  const refresh = () => {
    void fetchChatMemberReadStates(conversationId)
      .then(onChange)
      .catch(() => {});
  };

  refresh();

  const channel = supabase
    .channel(`chat-members-${conversationId}-${crypto.randomUUID()}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "chat_members",
        filter: `conversation_id=eq.${conversationId}`,
      },
      () => refresh(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function deleteWatchPartyChat(roomCode: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  const { error } = await supabase.rpc("delete_watch_party_chat", {
    lookup_code: roomCode.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
}

export async function openDirectChat(otherUserId: string): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const { data, error } = await supabase.rpc("open_direct_chat", {
    other_user_id: otherUserId,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function createGroupChat(
  title: string,
  memberIds: string[],
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const { data, error } = await supabase.rpc("create_group_chat", {
    chat_title: title.trim(),
    member_ids: memberIds,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function ensureWatchPartyChat(roomCode: string): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const { data, error } = await supabase.rpc("ensure_watch_party_chat", {
    lookup_code: roomCode.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return String(data);
}

/**
 * Ultimi `limit` messaggi in ordine cronologico (vecchio → nuovo).
 * Importante: con ascending+limit PostgREST restituisce i *primi* N, non gli ultimi.
 */
export async function fetchChatMessages(
  conversationId: string,
  limit = 120,
): Promise<ChatMessage[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("chat_messages")
    .select(MESSAGE_SELECT)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Compat: colonne media / reply_to assenti finché non sono applicate le migration.
    if (/media_kind|media_path|reply_to_id/i.test(error.message)) {
      const fallback = await supabase
        .from("chat_messages")
        .select("id, conversation_id, sender_id, body, created_at, reply_to_id")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (fallback.error) {
        const bare = await supabase
          .from("chat_messages")
          .select("id, conversation_id, sender_id, body, created_at")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: false })
          .limit(limit);
        if (bare.error) throw new Error(bare.error.message);
        return withSignedMediaUrls((bare.data ?? []).map(mapMessage).reverse());
      }
      return withSignedMediaUrls((fallback.data ?? []).map(mapMessage).reverse());
    }
    throw new Error(error.message);
  }

  return withSignedMediaUrls((data ?? []).map(mapMessage).reverse());
}

export async function sendWatchPartyInviteChatMessage(
  otherUserId: string,
  payload: WatchPartyInvitePayload,
): Promise<string> {
  const conversationId = await openDirectChat(otherUserId);
  await sendChatMessage(conversationId, buildWatchPartyInviteChatBody(payload));
  return conversationId;
}

export type SendChatMediaInput = {
  file: Blob;
  mime: string;
  kind: Exclude<ChatMediaKind, "text">;
  caption?: string;
  durationMs?: number;
  replyToId?: string | null;
};

export async function sendChatMessage(
  conversationId: string,
  body: string,
  replyToId?: string | null,
): Promise<ChatMessage> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const trimmed = body.trim();
  if (!trimmed) throw new Error("Scrivi un messaggio");

  const payload: {
    conv_id: string;
    message_body: string;
    reply_to?: string | null;
  } = {
    conv_id: conversationId,
    message_body: trimmed,
  };
  if (replyToId?.trim()) {
    payload.reply_to = replyToId.trim();
  }

  const { data, error } = await supabase.rpc("send_chat_message", payload);
  if (error) throw new Error(error.message);
  return mapMessage(data as MessageRow);
}

export async function sendChatMediaMessage(
  conversationId: string,
  input: SendChatMediaInput,
): Promise<ChatMessage> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const uploaded = await uploadChatMedia({
    conversationId,
    file: input.file,
    mime: input.mime,
    kind: input.kind,
  });

  const payload = {
    conv_id: conversationId,
    message_body: (input.caption ?? "").trim(),
    reply_to: input.replyToId?.trim() || null,
    p_media_kind: uploaded.kind,
    p_media_path: uploaded.path,
    p_media_mime: uploaded.mime,
    p_media_bytes: uploaded.bytes,
    p_media_duration_ms:
      uploaded.kind === "audio" && input.durationMs && input.durationMs > 0
        ? Math.round(input.durationMs)
        : null,
  };

  const { data, error } = await supabase.rpc("send_chat_message", payload);
  if (error) {
    await removeChatMedia(uploaded.path).catch(() => {});
    throw new Error(error.message);
  }
  const [enriched] = await withSignedMediaUrls([mapMessage(data as MessageRow)]);
  return enriched;
}

export function subscribeChatMessages(
  conversationId: string,
  onMessage: (message: ChatMessage) => void,
): () => void {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`chat-${conversationId}-${crypto.randomUUID()}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const mapped = mapMessage(payload.new as MessageRow);
        void withSignedMediaUrls([mapped]).then(([enriched]) => {
          onMessage(enriched);
        });
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeIncomingChatMessages(
  onMessage: (message: ChatMessage) => void,
): () => void {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`chat-incoming-${crypto.randomUUID()}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
      },
      (payload) => {
        // Alert/badge: non serve l'URL firmato del media.
        onMessage(mapMessage(payload.new as MessageRow));
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function chatDisplayTitle(chat: ChatConversation): string {
  if (chat.kind === "direct") {
    return chat.directPeer?.displayName ?? "Amico";
  }
  if (chat.kind === "watch_party") {
    return chat.title ?? `Stanza ${chat.watchPartyCode ?? ""}`;
  }
  return chat.title ?? "Gruppo";
}
