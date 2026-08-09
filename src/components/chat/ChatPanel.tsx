import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ImagePlus,
  Loader2,
  Mic,
  Reply,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useConversationChat } from "../../hooks/useConversationChat";
import {
  CHAT_AUDIO_MAX_MS,
  classifyChatMediaFile,
  formatAudioDuration,
  pickRecorderMimeType,
} from "../../lib/chatMedia";
import { subscribeChatMemberReads } from "../../lib/cloudChat";
import {
  createChatTypingSession,
  formatTypingLabel,
  type ChatTypingSession,
} from "../../lib/chatTyping";
import {
  formatChatMessagePreview,
  parseWatchPartyInviteChatBody,
} from "../../lib/watchPartyInviteChatMessage";
import type { ChatKind, ChatMemberReadState, ChatMessage } from "../../types/chat";
import { ChatAudioBubble } from "./ChatAudioBubble";
import { ChatEmojiPicker } from "./ChatEmojiPicker";
import { ChatGifPicker } from "./ChatGifPicker";
import { ChatWatchPartyInviteBubble } from "./ChatWatchPartyInviteBubble";

interface ChatPanelProps {
  conversationId: string | null;
  currentUserId?: string;
  currentUserDisplayName?: string;
  chatKind?: ChatKind;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
  onDeleteChat?: () => void | Promise<void>;
  deletingChat?: boolean;
  canDeleteChat?: boolean;
  onBack?: () => void;
  /** Notifica il numero di messaggi caricati (per badge "non letti" esterni). */
  onActivity?: (count: number) => void;
}

type PendingImage = {
  file: File;
  kind: "image" | "gif";
  mime: string;
  previewUrl: string;
};

function previewBody(msg: Pick<ChatMessage, "body" | "mediaKind">): string {
  if (msg.mediaKind && msg.mediaKind !== "text") {
    return formatChatMessagePreview(msg.body, msg.mediaKind);
  }
  const invite = parseWatchPartyInviteChatBody(msg.body);
  if (invite) return formatChatMessagePreview(msg.body);
  const trimmed = msg.body.replace(/\s+/g, " ").trim();
  return trimmed.length > 90 ? `${trimmed.slice(0, 90)}…` : trimmed;
}

function ReplyQuote({
  author,
  body,
  mine,
  compact,
}: {
  author: string;
  body: string;
  mine?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={`mb-1.5 rounded-lg border-l-2 px-2 py-1 ${
        mine
          ? "border-accent/70 bg-black/20"
          : "border-white/25 bg-black/25"
      } ${compact ? "text-[11px]" : "text-[12px]"}`}
    >
      <p className="font-medium text-accent/90">{author}</p>
      <p className="mt-0.5 line-clamp-2 text-text-muted">{body}</p>
    </div>
  );
}

function isDefaultMediaCaption(body: string, kind: ChatMessage["mediaKind"]): boolean {
  const trimmed = body.trim();
  if (kind === "image") return trimmed === "Foto";
  if (kind === "gif") return trimmed === "GIF";
  if (kind === "audio") return trimmed === "Messaggio vocale";
  return false;
}

function messageIsReadByOthers(
  msg: ChatMessage,
  currentUserId: string | undefined,
  memberReads: ChatMemberReadState[],
  chatKind?: ChatKind,
): boolean {
  if (!currentUserId || msg.senderId !== currentUserId) return false;
  const msgAt = Date.parse(msg.createdAt);
  if (!Number.isFinite(msgAt)) return false;

  const others = memberReads.filter((m) => m.userId !== currentUserId);
  if (others.length === 0) return false;

  if (chatKind === "direct") {
    const peer = others[0];
    if (!peer?.lastReadAt) return false;
    return Date.parse(peer.lastReadAt) >= msgAt;
  }

  // Gruppi / watch party: ✓✓ solo se tutti gli altri hanno letto.
  return others.every(
    (peer) => peer.lastReadAt && Date.parse(peer.lastReadAt) >= msgAt,
  );
}

export function ChatPanel({
  conversationId,
  currentUserId,
  currentUserDisplayName,
  chatKind,
  title,
  subtitle,
  compact = false,
  className = "",
  onDeleteChat,
  deletingChat = false,
  canDeleteChat = false,
  onBack,
  onActivity,
}: ChatPanelProps) {
  const { messages, loading, sending, error, send, sendMedia } = useConversationChat(
    conversationId,
    Boolean(conversationId),
  );
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [typingNames, setTypingNames] = useState<string[]>([]);
  const [memberReads, setMemberReads] = useState<ChatMemberReadState[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartedAtRef = useRef(0);
  const recordTimerRef = useRef<number | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const typingSessionRef = useRef<ChatTypingSession | null>(null);

  const typingLabel = formatTypingLabel(typingNames);

  const messagesById = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const msg of messages) map.set(msg.id, msg);
    return map;
  }, [messages]);

  const focusInput = () => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, conversationId, pendingImage, recording]);

  useEffect(() => {
    onActivity?.(messages.length);
  }, [messages.length, onActivity]);

  useEffect(() => {
    setDraft("");
    setReplyTo(null);
    setTypingNames([]);
    setMemberReads([]);
    setPendingImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    stopRecording(true);
    focusInput();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset solo al cambio chat
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId || !currentUserId) {
      typingSessionRef.current?.destroy();
      typingSessionRef.current = null;
      return;
    }
    typingSessionRef.current?.destroy();
    typingSessionRef.current = createChatTypingSession({
      conversationId,
      myUserId: currentUserId,
      myDisplayName: currentUserDisplayName?.trim() || "Qualcuno",
      onPeersChange: setTypingNames,
    });
    return () => {
      typingSessionRef.current?.destroy();
      typingSessionRef.current = null;
    };
  }, [conversationId, currentUserId, currentUserDisplayName]);

  useEffect(() => {
    if (!conversationId) return;
    return subscribeChatMemberReads(conversationId, setMemberReads);
  }, [conversationId]);

  useEffect(() => {
    return () => {
      stopRecording(true);
      if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replyAuthorLabel = (msg: ChatMessage) => {
    if (currentUserId && msg.senderId === currentUserId) return "Tu";
    return title?.trim() || "Messaggio";
  };

  const startReply = (msg: ChatMessage) => {
    setReplyTo(msg);
    focusInput();
  };

  const insertEmoji = (emoji: string) => {
    const input = inputRef.current;
    if (!input) {
      setDraft((current) => current + emoji);
      return;
    }
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      input.focus();
      const caret = start + emoji.length;
      input.setSelectionRange(caret, caret);
    });
  };

  const clearPendingImage = () => {
    setPendingImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  };

  const onPickFile = (file: File | undefined) => {
    if (!file) return;
    try {
      const classified = classifyChatMediaFile(file);
      if (classified.kind === "audio") {
        void sendMedia({
          file,
          mime: classified.mime,
          kind: "audio",
          replyToId: replyTo?.id ?? null,
        }).then(() => {
          setReplyTo(null);
          focusInput();
        });
        return;
      }
      clearPendingImage();
      setPendingImage({
        file,
        kind: classified.kind,
        mime: classified.mime,
        previewUrl: URL.createObjectURL(file),
      });
      focusInput();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    }
  };

  const stopRecording = (discard = false) => {
    if (recordTimerRef.current != null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      if (discard) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
      }
      try {
        recorder.stop();
      } catch {
        /* ignore */
      }
    }
    mediaRecorderRef.current = null;
    recordStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordStreamRef.current = null;
    setRecording(false);
    setRecordMs(0);
    if (discard) recordChunksRef.current = [];
  };

  const startRecording = async () => {
    if (sending || recording || pendingImage) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      window.alert("Il microfono non è disponibile su questo dispositivo.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const chunks = recordChunksRef.current;
        recordChunksRef.current = [];
        const durationMs = Date.now() - recordStartedAtRef.current;
        stream.getTracks().forEach((track) => track.stop());
        recordStreamRef.current = null;
        setRecording(false);
        setRecordMs(0);
        if (recordTimerRef.current != null) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        if (chunks.length === 0 || durationMs < 400) return;
        const blob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });
        const replyId = replyTo?.id ?? null;
        void sendMedia({
          file: blob,
          mime: blob.type || "audio/webm",
          kind: "audio",
          durationMs: Math.min(durationMs, CHAT_AUDIO_MAX_MS),
          replyToId: replyId,
        })
          .then(() => {
            setReplyTo(null);
            focusInput();
          })
          .catch(() => focusInput());
      };

      recorder.start(250);
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - recordStartedAtRef.current;
        setRecordMs(elapsed);
        if (elapsed >= CHAT_AUDIO_MAX_MS) {
          stopRecording(false);
        }
      }, 200);
    } catch {
      window.alert("Permesso microfono negato o non disponibile.");
      stopRecording(true);
    }
  };

  const canSendText = draft.trim().length > 0 && !sending && !recording;
  const canSendImage = Boolean(pendingImage) && !sending && !recording;

  const handleSend = async () => {
    if (pendingImage) {
      if (sending) return;
      const pending = pendingImage;
      const caption = draft.trim();
      const replyId = replyTo?.id ?? null;
      setDraft("");
      setReplyTo(null);
      clearPendingImage();
      focusInput();
      try {
        await sendMedia({
          file: pending.file,
          mime: pending.mime,
          kind: pending.kind,
          caption,
          replyToId: replyId,
        });
        focusInput();
      } catch {
        setDraft(caption);
        if (replyId) setReplyTo(messagesById.get(replyId) ?? null);
        setPendingImage({
          ...pending,
          previewUrl: URL.createObjectURL(pending.file),
        });
        focusInput();
      }
      return;
    }

    if (!canSendText) return;
    const text = draft;
    const replyId = replyTo?.id ?? null;
    setDraft("");
    setReplyTo(null);
    focusInput();
    try {
      await send(text, replyId);
      focusInput();
    } catch {
      setDraft(text);
      if (replyId) {
        const restored = messagesById.get(replyId) ?? null;
        setReplyTo(restored);
      }
      focusInput();
    }
  };

  if (!conversationId) {
    return (
      <div className={`flex items-center justify-center rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 text-[13px] text-text-muted ${className}`}>
        Seleziona una conversazione
      </div>
    );
  }

  return (
    <div
      className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0a0a0e]/80 ${
        compact
          ? "h-[min(42vh,360px)]"
          : className
            ? ""
            : "h-[min(62vh,560px)]"
      } ${className}`}
    >
      {(onBack || title || subtitle || (canDeleteChat && onDeleteChat)) && (
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
          <div className="flex min-w-0 items-start gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-text-secondary transition-colors hover:bg-white/[0.08] hover:text-text-primary lg:hidden"
                aria-label="Torna alle conversazioni"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.85} />
              </button>
            )}
            <div className="min-w-0">
            {title && (
              <p className="font-display text-[14px] font-medium text-text-primary">{title}</p>
            )}
            {typingLabel ? (
              <p className="mt-0.5 text-[11px] text-accent">{typingLabel}</p>
            ) : (
              subtitle && <p className="mt-0.5 text-[11px] text-text-muted">{subtitle}</p>
            )}
            </div>
          </div>
          {canDeleteChat && onDeleteChat && (
            <button
              type="button"
              onClick={() => void onDeleteChat()}
              disabled={deletingChat}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-text-muted transition-colors hover:border-warm/30 hover:bg-warm/10 hover:text-warm disabled:opacity-50"
              aria-label="Elimina chat"
              title="Elimina chat"
            >
              {deletingChat ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" strokeWidth={1.85} />
              )}
            </button>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {loading && messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-text-muted" />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-text-muted">
            Nessun messaggio. Scrivi il primo!
          </p>
        ) : (
          <ul className="space-y-2">
            {messages.map((msg) => {
              const mine = currentUserId && msg.senderId === currentUserId;
              const invite = parseWatchPartyInviteChatBody(msg.body);
              const parent = msg.replyToId
                ? messagesById.get(msg.replyToId)
                : undefined;
              const mediaKind =
                msg.mediaKind && msg.mediaKind !== "text" ? msg.mediaKind : undefined;
              const showCaption =
                mediaKind != null &&
                msg.body.trim().length > 0 &&
                !isDefaultMediaCaption(msg.body, mediaKind);
              return (
                <li key={msg.id} className={`group flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`flex max-w-[85%] items-end gap-1 ${mine ? "flex-row-reverse" : "flex-row"}`}>
                    <div
                      className={`rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed ${
                        invite
                          ? mine
                            ? "border border-accent/20 bg-accent/10 text-text-primary"
                            : "border border-violet-400/20 bg-violet-400/10 text-text-primary"
                          : mine
                            ? "bg-accent/20 text-text-primary"
                            : "bg-white/[0.06] text-text-secondary"
                      }`}
                    >
                      {parent && (
                        <ReplyQuote
                          author={replyAuthorLabel(parent)}
                          body={previewBody(parent)}
                          mine={Boolean(mine)}
                          compact
                        />
                      )}
                      {invite ? (
                        <ChatWatchPartyInviteBubble payload={invite} mine={Boolean(mine)} />
                      ) : mediaKind === "audio" && msg.mediaUrl ? (
                        <ChatAudioBubble
                          src={msg.mediaUrl}
                          durationMs={msg.mediaDurationMs}
                          compact={compact}
                        />
                      ) : (mediaKind === "image" || mediaKind === "gif") && msg.mediaUrl ? (
                        <div>
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(msg.mediaUrl!)}
                            className="block overflow-hidden rounded-xl"
                          >
                            <img
                              src={msg.mediaUrl}
                              alt={mediaKind === "gif" ? "GIF" : "Foto"}
                              className="max-h-64 max-w-full object-contain"
                              loading="lazy"
                            />
                          </button>
                          {showCaption && (
                            <p className="mt-1.5 whitespace-pre-wrap break-words">{msg.body}</p>
                          )}
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                      )}
                      <p className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-60">
                        <span>
                          {new Date(msg.createdAt).toLocaleTimeString("it-IT", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {mine && (
                          messageIsReadByOthers(
                            msg,
                            currentUserId,
                            memberReads,
                            chatKind,
                          ) ? (
                            <CheckCheck
                              className="h-3.5 w-3.5 text-sky-300"
                              strokeWidth={2.2}
                              aria-label="Letto"
                            />
                          ) : (
                            <Check
                              className="h-3.5 w-3.5"
                              strokeWidth={2.2}
                              aria-label="Inviato"
                            />
                          )
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startReply(msg)}
                      className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-text-muted opacity-100 transition-opacity hover:bg-white/[0.08] hover:text-text-primary sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label="Rispondi"
                      title="Rispondi"
                    >
                      <Reply className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <p className="border-t border-warm/20 bg-warm/10 px-4 py-2 text-[12px] text-warm">
          {error}
        </p>
      )}

      {replyTo && (
        <div className="flex items-start gap-2 border-t border-white/[0.06] bg-white/[0.03] px-3 pt-2.5">
          <div className="min-w-0 flex-1">
            <ReplyQuote
              author={replyAuthorLabel(replyTo)}
              body={previewBody(replyTo)}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              focusInput();
            }}
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
            aria-label="Annulla risposta"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pendingImage && (
        <div className="flex items-center gap-3 border-t border-white/[0.06] bg-white/[0.03] px-3 py-2">
          <img
            src={pendingImage.previewUrl}
            alt="Anteprima"
            className="h-14 w-14 rounded-lg object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-text-primary">
              {pendingImage.kind === "gif" ? "GIF pronta" : "Foto pronta"}
            </p>
            <p className="text-[11px] text-text-muted">Aggiungi una didascalia opzionale</p>
          </div>
          <button
            type="button"
            onClick={clearPendingImage}
            className="flex h-8 w-8 items-center justify-center rounded-full text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
            aria-label="Rimuovi allegato"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {typingLabel && (compact || !(title || subtitle || onBack)) && (
        <p className="border-t border-white/[0.06] px-4 py-1.5 text-[11px] text-accent">
          {typingLabel}
        </p>
      )}

      {recording && (
        <div className="flex items-center gap-3 border-t border-warm/20 bg-warm/10 px-3 py-2">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-warm" />
          <p className="flex-1 text-[12px] text-warm">
            Registrazione… {formatAudioDuration(recordMs)}
          </p>
          <button
            type="button"
            onClick={() => stopRecording(true)}
            className="rounded-full px-2 py-1 text-[11px] text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-warm/40 bg-warm/20 text-warm"
            aria-label="Invia vocale"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        </div>
      )}

      <form
        className="flex items-center gap-1.5 border-t border-white/[0.06] p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
      >
        <ChatEmojiPicker onSelect={insertEmoji} disabled={sending || recording} />
        <ChatGifPicker
          disabled={sending || recording}
          onPick={async (blob) => {
            const replyId = replyTo?.id ?? null;
            await sendMedia({
              file: blob,
              mime: "image/gif",
              kind: "gif",
              caption: draft.trim(),
              replyToId: replyId,
            });
            setDraft("");
            setReplyTo(null);
            focusInput();
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(event) => {
            onPickFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={sending || recording}
          onClick={() => fileInputRef.current?.click()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-text-muted transition-colors hover:bg-white/[0.08] hover:text-text-primary disabled:opacity-50"
          aria-label="Invia foto o GIF dal dispositivo"
          title="Foto / GIF file"
        >
          <ImagePlus className="h-4 w-4" strokeWidth={1.9} />
        </button>
        <button
          type="button"
          disabled={sending || Boolean(pendingImage)}
          onClick={() => {
            if (recording) stopRecording(false);
            else void startRecording();
          }}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
            recording
              ? "border-warm/40 bg-warm/15 text-warm"
              : "border-white/10 bg-white/[0.04] text-text-muted hover:bg-white/[0.08] hover:text-text-primary"
          }`}
          aria-label={recording ? "Ferma e invia vocale" : "Registra vocale"}
          title="Vocale"
        >
          <Mic className="h-4 w-4" strokeWidth={1.9} />
        </button>
        <input
          ref={inputRef}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (event.target.value.trim()) {
              typingSessionRef.current?.notifyTyping();
            }
          }}
          placeholder={
            pendingImage
              ? "Didascalia (opzionale)…"
              : replyTo
                ? "Rispondi…"
                : "Scrivi un messaggio…"
          }
          maxLength={2000}
          disabled={recording}
          className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/25 px-4 py-2.5 text-[13px] text-text-primary outline-none placeholder:text-text-muted focus:border-accent/40 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!(canSendText || canSendImage)}
          onClick={(event) => {
            event.preventDefault();
            void handleSend();
          }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-text-primary text-void shadow-[0_4px_16px_rgba(0,0,0,0.28)] transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/10 disabled:text-text-muted disabled:opacity-100 disabled:shadow-none"
          aria-label="Invia messaggio"
        >
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" strokeWidth={2.1} />
          )}
        </button>
      </form>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
          role="presentation"
        >
          <button
            type="button"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"
            onClick={() => setLightboxUrl(null)}
            aria-label="Chiudi"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt=""
            className="max-h-[90vh] max-w-[min(92vw,900px)] object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
