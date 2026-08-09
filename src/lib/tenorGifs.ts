export type TenorGifResult = {
  id: string;
  previewUrl: string;
  gifUrl: string;
  width: number;
  height: number;
};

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

function apiKey(): string | undefined {
  const key = import.meta.env.VITE_TENOR_API_KEY?.trim();
  return key || undefined;
}

export function isTenorConfigured(): boolean {
  return Boolean(apiKey());
}

async function tenorGet(path: string, params: Record<string, string>): Promise<TenorResult[]> {
  const key = apiKey();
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

function mapResults(rows: TenorResult[]): TenorGifResult[] {
  const out: TenorGifResult[] = [];
  for (const row of rows) {
    const formats = row.media_formats;
    const gif = formats?.gif ?? formats?.mediumgif;
    const preview = formats?.tinygif ?? formats?.nanogif ?? gif;
    if (!row.id || !gif?.url || !preview?.url) continue;
    out.push({
      id: row.id,
      previewUrl: preview.url,
      gifUrl: gif.url,
      width: gif.dims?.[0] ?? preview.dims?.[0] ?? 0,
      height: gif.dims?.[1] ?? preview.dims?.[1] ?? 0,
    });
  }
  return out;
}

export async function searchTenorGifs(query: string): Promise<TenorGifResult[]> {
  const q = query.trim();
  if (!q) return fetchFeaturedTenorGifs();
  return mapResults(await tenorGet("search", { q }));
}

export async function fetchFeaturedTenorGifs(): Promise<TenorGifResult[]> {
  return mapResults(await tenorGet("featured", {}));
}

export async function downloadTenorGif(gifUrl: string): Promise<Blob> {
  const res = await fetch(gifUrl);
  if (!res.ok) throw new Error("Impossibile scaricare la GIF");
  const blob = await res.blob();
  if (!blob.type.includes("gif") && blob.size > 0) {
    return new Blob([blob], { type: "image/gif" });
  }
  return blob.type ? blob : new Blob([blob], { type: "image/gif" });
}
