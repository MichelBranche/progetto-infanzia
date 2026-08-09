import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { formatAudioDuration } from "../../lib/chatMedia";

interface ChatAudioBubbleProps {
  src: string;
  durationMs?: number;
  compact?: boolean;
}

export function ChatAudioBubble({ src, durationMs, compact }: ChatAudioBubbleProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [totalMs, setTotalMs] = useState(durationMs ?? 0);

  useEffect(() => {
    const audio = new Audio(src);
    audio.preload = "metadata";
    audioRef.current = audio;

    const onLoaded = () => {
      setReady(true);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalMs(Math.round(audio.duration * 1000));
      }
    };
    const onTime = () => setCurrentMs(Math.round(audio.currentTime * 1000));
    const onEnded = () => {
      setPlaying(false);
      setCurrentMs(0);
      audio.currentTime = 0;
    };
    const onError = () => setReady(false);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audioRef.current = null;
    };
  }, [src]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    try {
      await audio.play();
      setPlaying(true);
      setReady(true);
    } catch {
      setPlaying(false);
    }
  };

  const progress = totalMs > 0 ? Math.min(1, currentMs / totalMs) : 0;
  const labelMs = playing || currentMs > 0 ? currentMs : totalMs || durationMs || 0;

  return (
    <div className={`flex items-center gap-2 ${compact ? "min-w-[160px]" : "min-w-[200px]"}`}>
      <button
        type="button"
        onClick={() => void toggle()}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/25 text-text-primary transition-colors hover:bg-black/40"
        aria-label={playing ? "Pausa" : "Riproduci vocale"}
      >
        {!ready && !playing ? (
          <Loader2 className="h-4 w-4 animate-spin opacity-70" />
        ) : playing ? (
          <Pause className="h-4 w-4" strokeWidth={2.1} />
        ) : (
          <Play className="h-4 w-4 translate-x-0.5" strokeWidth={2.1} />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-accent/80 transition-[width] duration-100"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <p className="mt-1 text-[11px] tabular-nums opacity-70">
          {formatAudioDuration(labelMs)}
        </p>
      </div>
    </div>
  );
}
