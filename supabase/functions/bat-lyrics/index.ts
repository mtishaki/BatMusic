import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

type LyricsRecord = {
  id?: number | null;
  trackName?: string | null;
  artistName?: string | null;
  albumName?: string | null;
  duration?: number | null;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
};

type UpstreamResult = { status: number; data: unknown; retryAfter: string | null };

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const MAX_BODY_BYTES = 8192;
const UPSTREAM_TIMEOUT_MS = 9000;

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, ...extraHeaders } });
}

function clean(value: unknown, max = 240): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validDuration(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 3600 ? Math.round(n) : undefined;
}

function normalizeRecord(value: unknown, source: string): Record<string, unknown> {
  const item = (typeof value === "object" && value !== null ? value : {}) as LyricsRecord;
  return {
    id: Number.isSafeInteger(item.id) ? item.id : null,
    trackName: clean(item.trackName),
    artistName: clean(item.artistName),
    albumName: clean(item.albumName),
    duration: typeof item.duration === "number" && Number.isFinite(item.duration) ? item.duration : null,
    instrumental: Boolean(item.instrumental),
    hasLyrics: Boolean(item.plainLyrics || item.syncedLyrics),
    syncedLyrics: null,
    plainLyrics: null,
    source,
  };
}

async function fetchJson(url: string): Promise<UpstreamResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "BatMusic/1.6 lyrics service" },
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }
    return { status: response.status, data, retryAfter: response.headers.get("retry-after") };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeSearchText(value: unknown): string {
  return clean(value, 240)
    .normalize("NFKC")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\\p{L}\\p{N}]+/gu, " ")
    .trim()
    .replace(/\\s+/g, " ");
}

function similarity(a: string, b: string): number {
  const left = normalizeSearchText(a);
  const right = normalizeSearchText(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) return 0.92;
  const aa = new Set(left.split(" "));
  const bb = new Set(right.split(" "));
  const intersection = [...aa].filter((token) => bb.has(token)).length;
  return (2 * intersection) / (aa.size + bb.size);
}

function candidateScore(item: Record<string, unknown>, trackName: string, artistName: string, query: string): number {
  const title = clean(item.trackName, 180);
  const artist = clean(item.artistName, 140);
  if (trackName && artistName) {
    return Math.round((similarity(title, trackName) * 0.68 + similarity(artist, artistName) * 0.32) * 100);
  }
  const combined = [title, artist].filter(Boolean).join(" ");
  return Math.round(similarity(combined, query) * 100);
}

function params(values: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) search.set(key, value);
  return search.toString();
}


type PublicSourceLink = { id: string; name: string; region: "iran" | "global"; url: string };

function buildSourceLinks(query: string): PublicSourceLink[] {
  const q = query.trim().slice(0, 180);
  const enc = encodeURIComponent(q);
  const sites = [
    { id: "ahangify", name: "آهنگیفای (آرشیو ایرانی)", region: "iran" as const, domain: "dtaraneh.net" },
    { id: "echooes", name: "پژواک", region: "iran" as const, domain: "echooes.ir" },
    { id: "textirani", name: "تکست ایرانی", region: "iran" as const, domain: "textirani.com" },
    { id: "linetext", name: "لاین تکست", region: "iran" as const, domain: "linetext.ir" },
    { id: "melotext", name: "ملوتکست", region: "iran" as const, domain: "melotext.ir" },
    { id: "genius", name: "Genius", region: "global" as const, domain: "genius.com" },
    { id: "musixmatch", name: "Musixmatch", region: "global" as const, domain: "musixmatch.com" },
    { id: "lyricscom", name: "Lyrics.com", region: "global" as const, domain: "lyrics.com" },
    { id: "azlyrics", name: "AZLyrics", region: "global" as const, domain: "azlyrics.com" },
    { id: "lrclib", name: "LRCLIB", region: "global" as const, domain: "lrclib.net" },
  ];
  return sites.map((site) => ({
    id: site.id,
    name: site.name,
    region: site.region,
    url: "https://www.google.com/search?q=" + encodeURIComponent('site:' + site.domain + ' "' + q + '" lyrics'),
  }));
}

function collectAhangifyItems(value: unknown, depth = 0, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (depth > 5 || out.length >= 30 || value === null || typeof value !== "object") return out;
  if (Array.isArray(value)) {
    for (const item of value) collectAhangifyItems(item, depth + 1, out);
    return out;
  }
  const obj = value as Record<string, unknown>;
  const title = clean(obj.trackName ?? obj.title ?? obj.name ?? obj.song ?? obj.music_name ?? obj.song_name, 180);
  const artist = clean(obj.artistName ?? obj.artist ?? obj.performer ?? obj.singer ?? obj.artist_name, 140);
  if (title && (artist || obj.id !== undefined || obj.track_id !== undefined)) out.push(obj);
  for (const [key, child] of Object.entries(obj)) {
    if (["lyrics", "text", "plainLyrics", "syncedLyrics", "content"].includes(key)) continue;
    if (child && typeof child === "object") collectAhangifyItems(child, depth + 1, out);
  }
  return out;
}

async function searchAhangify(query: string): Promise<Record<string, unknown>[]> {
  const url = "https://open.nestapi.ir/apis-1/search-ahangify?" + params({ q: query, type: "tracks", limit: "10" });
  try {
    const result = await fetchJson(url);
    if (result.status !== 200) return [];
    return collectAhangifyItems(result.data).slice(0, 10).map((item) => ({
      id: item.id ?? item.track_id ?? null,
      trackName: clean(item.trackName ?? item.title ?? item.name ?? item.song ?? item.music_name ?? item.song_name, 180),
      artistName: clean(item.artistName ?? item.artist ?? item.performer ?? item.singer ?? item.artist_name, 140),
      albumName: clean(item.albumName ?? item.album ?? item.album_name, 140),
      duration: null,
      instrumental: false,
      hasLyrics: null,
      lyricsAvailability: "unknown",
      source: "Ahangify / NestAPI",
      sourceUrl: "https://dtaraneh.net/",
    }));
  } catch {
    return [];
  }
}

async function searchAllProviders(query: string, trackName = "", artistName = "", albumName = ""): Promise<{
  tracks: Record<string, unknown>[];
  sources: PublicSourceLink[];
  providerStatus: Record<string, string>;
}> {
  const q = query || [trackName, artistName].filter(Boolean).join(" ");
  const lrclibUrl = "https://lrclib.net/api/search?" + (trackName
    ? params({ track_name: trackName, artist_name: artistName, album_name: albumName })
    : params({ q }));
  const [lrcResult, ahangifyTracks] = await Promise.all([
    fetchJson(lrclibUrl).catch(() => ({ status: 0, data: null, retryAfter: null } as UpstreamResult)),
    searchAhangify(q),
  ]);
  const lrcTracks = lrcResult.status === 200 && Array.isArray(lrcResult.data)
    ? lrcResult.data.slice(0, 20).map((item) => normalizeRecord(item, "LRCLIB"))
    : [];
  const all = [...lrcTracks, ...ahangifyTracks];
  const seen = new Set<string>();
  const tracks = all.filter((item) => {
    const key = normalizeSearchText(clean(item.trackName, 180)) + "|" + normalizeSearchText(clean(item.artistName, 140));
    if (!key.replace("|", "") || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((item) => ({
    ...item,
    matchScore: candidateScore(item, trackName, artistName, q),
    searchUrl: "https://www.google.com/search?q=" + encodeURIComponent(
      '"' + clean(item.trackName, 160) + '" ' + clean(item.artistName, 120) + " lyrics"
    ),
  })).sort((a, b) => Number(b.matchScore) - Number(a.matchScore)).slice(0, 20);
  return {
    tracks,
    sources: buildSourceLinks(q),
    providerStatus: {
      LRCLIB: lrcResult.status === 200 ? "ok" : lrcResult.status === 429 ? "rate_limited" : "unavailable",
      "Ahangify/NestAPI": ahangifyTracks.length ? "ok" : "no_results_or_unavailable",
      "Iranian and global site search": "links_ready",
    },
  };
}

function retryHeaders(value: string | null): Record<string, string> {
  return { "Retry-After": value || "30" };
}

async function fallbackPlainLyrics(
  artistName: string,
  trackName: string,
  albumName: string,
  duration: number | undefined,
): Promise<Record<string, unknown> | null> {
  const url = "https://api.lyrics.ovh/v1/" + encodeURIComponent(artistName) + "/" + encodeURIComponent(trackName);
  const result = await fetchJson(url);
  if (result.status !== 200 || typeof result.data !== "object" || result.data === null) return null;
  const lyrics = (result.data as Record<string, unknown>).lyrics;
  if (typeof lyrics !== "string" || !lyrics.trim()) return null;
  return {
    id: null, trackName, artistName, albumName, duration: duration ?? null,
    instrumental: false, syncedLyrics: null, plainLyrics: lyrics, source: "Lyrics.ovh",
  };
}

function upstreamError(result: UpstreamResult, requestId: string): Response {
  if (result.status === 429) {
    return jsonResponse({ ok: false, error: "lyrics_rate_limited", requestId }, 429, retryHeaders(result.retryAfter));
  }
  if (result.status === 404) return jsonResponse({ ok: false, error: "lyrics_not_found", requestId }, 404);
  return jsonResponse({ ok: false, error: "lyrics_provider_error", requestId }, 502);
}

serve(async (req: Request): Promise<Response> => {
  const requestId = crypto.randomUUID();
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method === "GET") {
    return jsonResponse({ ok: true, service: "bat-lyrics", providers: ["LRCLIB", "Lyrics.ovh"] });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "method_not_allowed", requestId }, 405, { Allow: "GET, POST, OPTIONS" });
  }
  if (!req.headers.get("apikey")) return jsonResponse({ ok: false, error: "missing_project_api_key", requestId }, 401);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return jsonResponse({ ok: false, error: "request_too_large", requestId }, 413);

  let rawBody: string;
  try { rawBody = await req.text(); } catch {
    return jsonResponse({ ok: false, error: "invalid_request_body", requestId }, 400);
  }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: "request_too_large", requestId }, 413);
  }

  let parsed: unknown;
  try { parsed = JSON.parse(rawBody); } catch {
    return jsonResponse({ ok: false, error: "invalid_json", requestId }, 400);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return jsonResponse({ ok: false, error: "invalid_request_body", requestId }, 400);
  }

  const body = parsed as Record<string, unknown>;
  const action = clean(body.action, 24).toLowerCase();
  const trackName = clean(body.trackName ?? body.track_name);
  const artistName = clean(body.artistName ?? body.artist_name);
  const albumName = clean(body.albumName ?? body.album_name);
  const duration = validDuration(body.duration);
  if (body.duration !== undefined && body.duration !== null && body.duration !== "" && duration === undefined) {
    return jsonResponse({ ok: false, error: "invalid_duration", requestId }, 400);
  }

  try {
    if (action === "getbyid") {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        return jsonResponse({ ok: false, error: "invalid_track_id", requestId }, 400);
      }
      const result = await fetchJson("https://lrclib.net/api/get/" + id);
      if (result.status !== 200) return upstreamError(result, requestId);
      const record = normalizeRecord(result.data, "LRCLIB");
      const query = [clean(record.trackName, 160), clean(record.artistName, 120)].filter(Boolean).join(" ");
      const sources = buildSourceLinks(query);
      return jsonResponse({ ok: true, ...record, track: record, sources, lyricsTextIncluded: false });
    }

    if (action === "search") {
      const searchText = clean(body.query);
      if (!trackName && !searchText) {
        return jsonResponse({ ok: false, error: "track_name_or_query_required", requestId }, 400);
      }
      const aggregated = await searchAllProviders(searchText || [trackName, artistName].filter(Boolean).join(" "), trackName, artistName, albumName);
      return jsonResponse({
        ok: true,
        source: "BatMusic Multi-Source Search v2",
        count: aggregated.tracks.length,
        tracks: aggregated.tracks,
        sources: aggregated.sources,
        providerStatus: aggregated.providerStatus,
        lyricsTextIncluded: false,
      });
    }

    if (action === "get") {
      if (!trackName || !artistName) {
        return jsonResponse({ ok: false, error: "track_name_and_artist_name_required", requestId }, 400);
      }
      const queryString = params({
        track_name: trackName, artist_name: artistName, album_name: albumName,
        duration: duration === undefined ? undefined : String(duration),
      });
      const result = await fetchJson("https://lrclib.net/api/get?" + queryString);
      if (result.status === 200) {
        const record = normalizeRecord(result.data, "LRCLIB");
        const sources = buildSourceLinks([trackName, artistName].filter(Boolean).join(" "));
        return jsonResponse({ ok: true, ...record, track: record, sources, lyricsTextIncluded: false });
      }
      if (result.status === 429) return upstreamError(result, requestId);
      if (result.status === 404) {
        const aggregated = await searchAllProviders([trackName, artistName].filter(Boolean).join(" "), trackName, artistName, albumName);
        return jsonResponse({
          ok: false, error: "lyrics_not_found_in_catalogs", requestId,
          tracks: aggregated.tracks, sources: aggregated.sources,
          providerStatus: aggregated.providerStatus, lyricsTextIncluded: false,
        }, 404);
      }
      return upstreamError(result, requestId);
    }

    return jsonResponse({
      ok: false, error: "unsupported_action",
      supportedActions: ["get", "search", "getById"], requestId,
    }, 400);
  } catch (error) {
    console.error("[bat-lyrics] upstream_failure", {
      requestId,
      timeout: error instanceof Error && error.name === "AbortError",
      error: error instanceof Error ? error.message.slice(0, 180) : "unknown",
    });
    return jsonResponse({ ok: false, error: "lyrics_provider_unavailable", requestId }, 502);
  }
});
