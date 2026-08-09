import { getSupabase } from "./supabaseClient";
import type { ChatMediaKind } from "../types/chat";

export const CHAT_MEDIA_BUCKET = "chat-media";
export const CHAT_MEDIA_MAX_BYTES = 8 * 1024 * 1024;
export const CHAT_AUDIO_MAX_MS = 180_000;
/** TTL URL firmati: solo utenti autenticati membri della chat possono generarli. */
export const CHAT_MEDIA_SIGNED_TTL_SEC = 60 * 60;
/** Rinnova un po' prima della scadenza per evitare media rotti a metà visualizzazione. */
const SIGNED_URL_REFRESH_BUFFER_MS = 5 * 60 * 1000;

const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const GIF_MIME = "image/gif";
const AUDIO_MIME = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
  "audio/wav",
]);

type SignedCacheEntry = { url: string; expiresAt: number };

const signedUrlCache = new Map<string, SignedCacheEntry>();

function extForMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "audio/webm":
      return "webm";
    case "audio/mp4":
      return "m4a";
    case "audio/ogg":
      return "ogg";
    case "audio/mpeg":
      return "mp3";
    case "audio/wav":
      return "wav";
    default:
      return "bin";
  }
}

export function classifyChatMediaFile(file: File): {
  kind: Exclude<ChatMediaKind, "text">;
  mime: string;
} {
  const mime = (file.type || "").toLowerCase().split(";")[0]?.trim() ?? "";
  if (mime === GIF_MIME) return { kind: "gif", mime };
  if (IMAGE_MIME.has(mime)) return { kind: "image", mime };
  if (AUDIO_MIME.has(mime)) return { kind: "audio", mime };
  throw new Error("Formato non supportato. Usa foto, GIF o audio.");
}

function cachedSignedUrl(mediaPath: string): string | null {
  const entry = signedUrlCache.get(mediaPath);
  if (!entry) return null;
  if (entry.expiresAt - SIGNED_URL_REFRESH_BUFFER_MS <= Date.now()) {
    signedUrlCache.delete(mediaPath);
    return null;
  }
  return entry.url;
}

function rememberSignedUrl(mediaPath: string, url: string, ttlSec: number) {
  signedUrlCache.set(mediaPath, {
    url,
    expiresAt: Date.now() + ttlSec * 1000,
  });
}

/** URL firmato a scadenza: richiede sessione + membership chat (RLS). */
export async function resolveChatMediaUrl(mediaPath: string): Promise<string | null> {
  const path = mediaPath.trim();
  if (!path) return null;

  const cached = cachedSignedUrl(path);
  if (cached) return cached;

  const map = await resolveChatMediaUrls([path]);
  return map.get(path) ?? null;
}

export async function resolveChatMediaUrls(
  mediaPaths: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(mediaPaths.map((p) => p.trim()).filter(Boolean))];
  if (unique.length === 0) return out;

  const missing: string[] = [];
  for (const path of unique) {
    const cached = cachedSignedUrl(path);
    if (cached) out.set(path, cached);
    else missing.push(path);
  }
  if (missing.length === 0) return out;

  const supabase = getSupabase();
  if (!supabase) return out;

  const { data, error } = await supabase.storage
    .from(CHAT_MEDIA_BUCKET)
    .createSignedUrls(missing, CHAT_MEDIA_SIGNED_TTL_SEC);

  if (error) {
    console.warn("[chatMedia] signed urls failed:", error.message);
    return out;
  }

  for (const row of data ?? []) {
    if (!row.path || !row.signedUrl || row.error) continue;
    rememberSignedUrl(row.path, row.signedUrl, CHAT_MEDIA_SIGNED_TTL_SEC);
    out.set(row.path, row.signedUrl);
  }

  return out;
}

export async function uploadChatMedia(opts: {
  conversationId: string;
  file: Blob;
  mime: string;
  kind: Exclude<ChatMediaKind, "text">;
}): Promise<{ path: string; bytes: number; mime: string; kind: Exclude<ChatMediaKind, "text"> }> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Cloud non configurato");

  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) throw new Error("Accedi al tuo account cloud");

  const mime = opts.mime.toLowerCase().split(";")[0]?.trim() ?? "";
  if (opts.kind === "gif" && mime !== GIF_MIME) {
    throw new Error("GIF non valida");
  }
  if (opts.kind === "image" && !IMAGE_MIME.has(mime)) {
    throw new Error("Immagine non supportata");
  }
  if (opts.kind === "audio" && !AUDIO_MIME.has(mime)) {
    throw new Error("Formato audio non supportato");
  }

  const bytes = opts.file.size;
  if (bytes <= 0) throw new Error("File vuoto");
  if (bytes > CHAT_MEDIA_MAX_BYTES) {
    throw new Error("File troppo grande (max 8 MB)");
  }

  const path = `${opts.conversationId}/${userId}/${crypto.randomUUID()}.${extForMime(mime)}`;
  const { error } = await supabase.storage.from(CHAT_MEDIA_BUCKET).upload(path, opts.file, {
    upsert: false,
    contentType: mime,
    cacheControl: "private, max-age=3600",
  });
  if (error) throw new Error(error.message);

  return { path, bytes, mime, kind: opts.kind };
}

export async function removeChatMedia(path: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !path.trim()) return;
  signedUrlCache.delete(path.trim());
  await supabase.storage.from(CHAT_MEDIA_BUCKET).remove([path]);
}

export function formatAudioDuration(ms: number | undefined): string {
  if (!ms || ms <= 0) return "0:00";
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}
