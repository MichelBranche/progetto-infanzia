import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useCloudAccount } from "./CloudAccountContext";
import {
  CHAT_UNREAD_CHANGED_EVENT,
  listMyChats,
  subscribeIncomingChatMessages,
} from "../lib/cloudChat";

interface ChatUnreadContextValue {
  totalUnread: number;
  unreadByConversation: Record<string, number>;
  refreshUnread: () => Promise<void>;
}

const ChatUnreadContext = createContext<ChatUnreadContextValue | null>(null);

export function ChatUnreadProvider({ children }: { children: ReactNode }) {
  const { profile } = useCloudAccount();
  const [unreadByConversation, setUnreadByConversation] = useState<
    Record<string, number>
  >({});

  const refreshUnread = useCallback(async () => {
    if (!profile) {
      setUnreadByConversation({});
      return;
    }
    try {
      const chats = await listMyChats();
      const next: Record<string, number> = {};
      for (const chat of chats) {
        const n = chat.unreadCount ?? 0;
        if (n > 0) next[chat.id] = n;
      }
      setUnreadByConversation(next);
    } catch {
      // ignore transient errors
    }
  }, [profile]);

  useEffect(() => {
    void refreshUnread();
  }, [refreshUnread]);

  useEffect(() => {
    if (!profile) return;

    const onChanged = () => {
      void refreshUnread();
    };
    window.addEventListener(CHAT_UNREAD_CHANGED_EVENT, onChanged);

    const unsub = subscribeIncomingChatMessages(() => {
      window.setTimeout(() => void refreshUnread(), 250);
    });

    const poll = window.setInterval(() => {
      void refreshUnread();
    }, 60_000);

    return () => {
      window.removeEventListener(CHAT_UNREAD_CHANGED_EVENT, onChanged);
      unsub();
      window.clearInterval(poll);
    };
  }, [profile, refreshUnread]);

  const totalUnread = useMemo(
    () => Object.values(unreadByConversation).reduce((sum, n) => sum + n, 0),
    [unreadByConversation],
  );

  const value = useMemo(
    () => ({ totalUnread, unreadByConversation, refreshUnread }),
    [totalUnread, unreadByConversation, refreshUnread],
  );

  return (
    <ChatUnreadContext.Provider value={value}>{children}</ChatUnreadContext.Provider>
  );
}

export function useChatUnread() {
  const ctx = useContext(ChatUnreadContext);
  if (!ctx) {
    return {
      totalUnread: 0,
      unreadByConversation: {} as Record<string, number>,
      refreshUnread: async () => {},
    };
  }
  return ctx;
}
