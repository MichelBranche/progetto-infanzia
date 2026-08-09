import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Search, Sticker, X } from "lucide-react";
import {
  downloadChatGif,
  isGifSearchConfigured,
  searchChatGifs,
  type ChatGifResult,
} from "../../lib/chatGifs";

interface ChatGifPickerProps {
  disabled?: boolean;
  onPick: (blob: Blob) => void | Promise<void>;
}

export function ChatGifPicker({ disabled = false, onPick }: ChatGifPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ChatGifResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panelPos, setPanelPos] = useState<{ bottom: number; left: number } | null>(
    null,
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const configured = isGifSearchConfigured();

  const updatePanelPos = () => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setPanelPos({
      bottom: window.innerHeight - rect.top + 10,
      left,
    });
  };

  const close = () => {
    setOpen(false);
    setPanelPos(null);
  };

  const toggle = () => {
    if (disabled) return;
    if (open) {
      close();
      return;
    }
    updatePanelPos();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onResize = () => updatePanelPos();
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !configured) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      void searchChatGifs(query)
        .then((rows) => {
          if (!cancelled) setResults(rows);
        })
        .catch((err) => {
          if (!cancelled) {
            setResults([]);
            setError(err instanceof Error ? err.message : String(err));
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, query.trim() ? 280 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, query, configured]);

  const pick = async (gif: ChatGifResult) => {
    if (pickingId) return;
    setPickingId(gif.id);
    setError(null);
    try {
      const blob = await downloadChatGif(gif.gifUrl);
      await onPick(blob);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPickingId(null);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
          open
            ? "border-accent/40 bg-accent/15 text-accent"
            : "border-white/10 bg-white/[0.04] text-text-muted hover:bg-white/[0.08] hover:text-text-primary"
        }`}
        aria-label="Cerca GIF"
        title="GIF"
      >
        <Sticker className="h-4 w-4" strokeWidth={1.9} />
      </button>

      {open &&
        panelPos &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className="fixed z-[90] w-[min(340px,calc(100vw-16px))] overflow-hidden rounded-2xl border border-white/10 bg-[#121218] shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
            style={{ bottom: panelPos.bottom, left: panelPos.left }}
          >
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cerca GIF…"
                autoFocus
                disabled={!configured}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-text-primary outline-none placeholder:text-text-muted disabled:opacity-60"
              />
              <button
                type="button"
                onClick={close}
                className="rounded-full p-1 text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
                aria-label="Chiudi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {!configured ? (
              <p className="px-3 py-4 text-[12px] leading-relaxed text-text-muted">
                Per la ricerca GIF aggiungi in{" "}
                <code className="text-text-secondary">.env</code> la chiave{" "}
                <code className="text-text-secondary">VITE_GIPHY_API_KEY</code>{" "}
                (Giphy) oppure{" "}
                <code className="text-text-secondary">VITE_TENOR_API_KEY</code>{" "}
                (Tenor), poi riavvia l&apos;app. Puoi comunque caricare una GIF dal
                dispositivo.
              </p>
            ) : (
              <div className="max-h-[280px] overflow-y-auto p-2">
                {error && (
                  <p className="mb-2 rounded-lg bg-warm/10 px-2 py-1.5 text-[11px] text-warm">
                    {error}
                  </p>
                )}
                {loading && results.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-text-muted" />
                  </div>
                ) : results.length === 0 ? (
                  <p className="py-8 text-center text-[12px] text-text-muted">
                    Nessuna GIF trovata
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {results.map((gif) => (
                      <button
                        key={gif.id}
                        type="button"
                        disabled={Boolean(pickingId)}
                        onClick={() => void pick(gif)}
                        className="relative aspect-square overflow-hidden rounded-lg bg-black/40 transition-opacity hover:opacity-90 disabled:opacity-60"
                      >
                        <img
                          src={gif.previewUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                        {pickingId === gif.id && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                            <Loader2 className="h-4 w-4 animate-spin text-white" />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
