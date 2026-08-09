export type ChatGifResult = {
  id: string;
  previewUrl: string;
  gifUrl: string;
  width: number;
  height: number;
};

type GifProvider = "giphy" | "tenor";

function giphyKey(): string | undefined {
  return import.meta.env.VITE_GIPHY_API_KEY?.trim() || undefined;
}

function tenorKey(): string | undefined {
  return import.meta.env.VITE_TENOR_API_KEY?.trim() || undefined;
}

function activeProvider(): GifProvider | null {
  if (giphyKey()) return "giphy";
  if (tenorKey()) return "tenor";
  return null;
}

export function isGifSearchConfigured(): boolean {
  return activeProvider() !== null;
}

export function gifSearchProviderLabel(): "Giphy" | "Tenor" | null {
  const provider = activeProvider();
  if (provider === "giphy") return "Giphy";
  if (provider === "tenor") return "Tenor";
  return null;
}

/* ---------- Giphy ---------- */

type GiphyImage = {
  url?: string;
  width?: string;
  height?: string;
};

type GiphyItem = {
  id?: string;
  images?: {
    fixed_width?: GiphyImage;
    fixed_width_small?: GiphyImage;
    downsized?: GiphyImage;
    original?: GiphyImage;
  };
};

async function giphyGet(path: string, params: Record<string, string>): Promise<GiphyItem[]> {
  const key = giphyKey();
  if (!key) throw new Error("Configura VITE_GIPHY_API_KEY per cercare GIF.");

  const url = new URL(`https://api.giphy.com/v1/gifs/${path}`);
  url.searchParams.set("api_key", key);
  url.searchParams.set("limit", "24");
  url.searchParams.set("rating", "g");
  url.searchParams.set("lang", "it");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Giphy non disponibile (${res.status})`);
  }
  const json = (await res.json()) as { data?: GiphyItem[] };
  return Array.isArray(json.data) ? json.data : [];
}

function mapGiphy(rows: GiphyItem[]): ChatGifResult[] {
  const out: ChatGifResult[] = [];
  for (const row of rows) {
    const images = row.images;
    const gif = images?.downsized ?? images?.original ?? images?.fixed_width;
    const preview =
      images?.fixed_width_small ?? images?.fixed_width ?? images?.downsized ?? gif;
    if (!row.id || !gif?.url || !preview?.url) continue;
    out.push({
      id: `giphy-${row.id}`,
      previewUrl: preview.url,
      gifUrl: gif.url,
      width: Number(gif.width) || Number(preview.width) || 0,
      height: Number(gif.height) || Number(preview.height) || 0,
    });
  }
  return out;
}

/* ---------- Tenor ---------- */

type TenorMediaFormat = {
  url?: string;
  dims?: number[];
};

type TenorResult = {
  id?: string;
  media_formats?: {
    tinygif?: TenorMediaFormat;
    nanogif?: TenorMediaFormat;
    gif?: TenorMediaFormat;
    mediumgif?: TenorMediaFormat;
  };
};

async function tenorGet(path: string, params: Record<string, string>): Promise<TenorResult[]> {
  const key = tenorKey();
  if (!key) throw new Error("Configura VITE_TENOR_API_KEY per cercare GIF.");

  const url = new URL(`https://tenor.googleapis.com/v2/${path}`);
  url.searchParams.set("key", key);
  url.searchParams.set("client_key", "branchefy_chat");
  url.searchParams.set("contentfilter", "high");
  url.searchParams.set("media_filter", "gif,tinygif,nanogif,mediumgif");
  url.searchParams.set("locale", "it_IT");
  url.searchParams.set("limit", "24");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Tenor non disponibile (${res.status})`);
  }
  const json = (await res.json()) as { results?: TenorResult[] };
  return Array.isArray(json.results) ? json.results : [];
}

function mapTenor(rows: TenorResult[]): ChatGifResult[] {
  const out: ChatGifResult[] = [];
  for (const row of rows) {
    const formats = row.media_formats;
    const gif = formats?.gif ?? formats?.mediumgif;
    const preview = formats?.tinygif ?? formats?.nanogif ?? gif;
    if (!row.id || !gif?.url || !preview?.url) continue;
    out.push({
      id: `tenor-${row.id}`,
      previewUrl: preview.url,
      gifUrl: gif.url,
      width: gif.dims?.[0] ?? preview.dims?.[0] ?? 0,
      height: gif.dims?.[1] ?? preview.dims?.[1] ?? 0,
    });
  }
  return out;
}

/* ---------- Public API ---------- */

export async function searchChatGifs(query: string): Promise<ChatGifResult[]> {
  const provider = activeProvider();
  if (!provider) {
    throw new Error(
      "Configura VITE_GIPHY_API_KEY (Giphy) oppure VITE_TENOR_API_KEY (Tenor).",
    );
  }

  const q = query.trim();
  if (provider === "giphy") {
    if (!q) return mapGiphy(await giphyGet("trending", {}));
    return mapGiphy(await giphyGet("search", { q }));
  }

  if (!q) return mapTenor(await tenorGet("featured", {}));
  return mapTenor(await tenorGet("search", { q }));
}

export async function downloadChatGif(gifUrl: string): Promise<Blob> {
  const res = await fetch(gifUrl);
  if (!res.ok) throw new Error("Impossibile scaricare la GIF");
  const blob = await res.blob();
  if (!blob.type.includes("gif") && blob.size > 0) {
    return new Blob([blob], { type: "image/gif" });
  }
  return blob.type ? blob : new Blob([blob], { type: "image/gif" });
}
