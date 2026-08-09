export type ChatKind = "direct" | "group" | "watch_party";

export type ChatMediaKind = "text" | "image" | "gif" | "audio";

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  /** Messaggio a cui si risponde (stile WhatsApp). */
  replyToId?: string;
  mediaKind?: ChatMediaKind;
  mediaPath?: string;
  mediaMime?: string;
  mediaBytes?: number;
  mediaDurationMs?: number;
  /** URL pubblico risolto lato client (non dal DB). */
  mediaUrl?: string;
}

export interface ChatPeer {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  friendCode?: string;
}

export interface ChatConversation {
  id: string;
  kind: ChatKind;
  title?: string;
  watchPartyCode?: string;
  updatedAt: string;
  lastMessage?: {
    id: string;
    body: string;
    senderId: string;
    createdAt: string;
    mediaKind?: ChatMediaKind;
  };
  memberCount: number;
  unreadCount?: number;
  myLastReadAt?: string;
  /** Solo chat dirette: quando l'altro ha letto. */
  peerLastReadAt?: string;
  directPeer?: ChatPeer;
}

export interface ChatMemberReadState {
  userId: string;
  lastReadAt?: string;
}
