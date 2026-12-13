import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

type Role = "system" | "user" | "assistant";
type ChatMessage = { role: Role; content: string };
type ProviderResult = { provider: "groq" | "openrouter"; model: string; content: string };

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const DEFAULT_SYSTEM_PROMPT =
  "You are BatAI, the built-in smart music assistant of BatMusic. " +
  "Reply in the user's language (Persian when the user writes Persian, otherwise English). " +
  "Be helpful, accurate, concise, and follow the requested output format.";

const GROQ_DEFAULT_MODEL = "llama-3.3-70b-versatile";
const OPENROUTER_DEFAULT_MODEL = "openrouter/free";
const DEFAULT_MAX_TOKENS = 1024;
const MAX_MAX_TOKENS = 4096;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 16000;
const PROVIDER_TIMEOUT_MS = 15000;
const AUTH_TIMEOUT_MS = 5000;
const RATE_LIMIT_PER_MINUTE = 20;

function jsonResponse(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, ...extraHeaders },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeLogError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/(key|token|authorization)(["'\s:=]+)[^,\s"']+/gi, "$1$2[REDACTED]")
    .slice(0, 240);
}

function getMaxTokens(value: unknown): number {
  if (value === undefined || value === null || value === "") return DEFAULT_MAX_TOKENS;
  const numberValue = Number(value);
  if (!Number.isInteger(numberValue) || numberValue < 64 || numberValue > MAX_MAX_TOKENS) {
    throw new Error("invalid_max_tokens");
  }
  return numberValue;
}

function normalizeMessages(body: Record<string, unknown>): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (Array.isArray(body.messages)) {
    if (body.messages.length === 0 || body.messages.length > MAX_MESSAGES) {
      throw new Error("invalid_messages_count");
    }
    for (const raw of body.messages) {
      if (!isRecord(raw)) throw new Error("invalid_message");
      const role = raw.role;
      const content = raw.content;
      if (role !== "system" && role !== "user" && role !== "assistant") {
        throw new Error("invalid_message_role");
      }
      if (typeof content !== "string" || content.length > MAX_MESSAGE_CHARS) {
        throw new Error("invalid_message_content");
      }
      if (content.trim()) messages.push({ role, content: content.trim() });
    }
  } else {
    const system = typeof body.system === "string" && body.system.trim()
      ? body.system.trim()
      : DEFAULT_SYSTEM_PROMPT;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (system.length > MAX_MESSAGE_CHARS || prompt.length > MAX_MESSAGE_CHARS) {
      throw new Error("message_too_long");
    }
    messages.push({ role: "system", content: system });
    if (prompt) messages.push({ role: "user", content: prompt });
  }

  if (typeof body.system === "string" && body.system.trim() && Array.isArray(body.messages) &&
    !messages.some((message) => message.role === "system")) {
    if (body.system.length > MAX_MESSAGE_CHARS) throw new Error("message_too_long");
    messages.unshift({ role: "system", content: body.system.trim() });
  }

  if (!messages.some((message) => message.role === "user" && message.content.trim())) {
    throw new Error("empty_prompt");
  }
  return messages;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = PROVIDER_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}


type Actor = { id: string; serviceRole: boolean };

function trimTrailingSlashes(value: string): string {
  let result = value;
  while (result.endsWith("/")) result = result.slice(0, -1);
  return result;
}

async function resolveActor(req: Request, body: Record<string, unknown>): Promise<Actor | null> {
  const authorization = req.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (serviceKey && token === serviceKey) {
    const suppliedActor = typeof body.actor_id === "string" ? body.actor_id.trim() : "";
    const actorId = suppliedActor && suppliedActor.length <= 160 ? suppliedActor : "shared";
    return { id: "service:" + actorId, serviceRole: true };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !anonKey) return null;

  try {
    const response = await fetchWithTimeout(
      trimTrailingSlashes(supabaseUrl) + "/auth/v1/user",
      { method: "GET", headers: { apikey: anonKey, Authorization: "Bearer " + token } },
      AUTH_TIMEOUT_MS,
    );
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    const user: unknown = await response.json();
    if (!isRecord(user) || typeof user.id !== "string" || !user.id) return null;
    return { id: "user:" + user.id, serviceRole: false };
  } catch {
    return null;
  }
}

async function consumeRateLimit(actorId: string): Promise<boolean> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) throw new Error("rate_limit_not_configured");

  const response = await fetchWithTimeout(
    trimTrailingSlashes(supabaseUrl) + "/rest/v1/rpc/consume_bat_ai_rate_limit",
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: "Bearer " + serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_actor_key: actorId, p_limit: RATE_LIMIT_PER_MINUTE }),
    },
    AUTH_TIMEOUT_MS,
  );
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("rate_limit_request_failed");
  }
  const result: unknown = await response.json();
  if (!isRecord(result) || typeof result.allowed !== "boolean") {
    throw new Error("rate_limit_invalid_response");
  }
  return result.allowed;
}

function extractContent(data: unknown): string {
  if (!isRecord(data) || !Array.isArray(data.choices)) return "";
  const first = data.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) return "";
  const content = first.message.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      return isRecord(part) && typeof part.text === "string" ? part.text : "";
    }).filter(Boolean).join("\n").trim();
  }
  return "";
}

async function callOpenAICompatible(
  provider: "groq" | "openrouter",
  model: string,
  messages: ChatMessage[],
  maxTokens: number,
): Promise<ProviderResult | null> {
  const keyName = provider === "groq" ? "GROQ_API_KEY" : "OPENROUTER_API_KEY";
  const key = Deno.env.get(keyName);
  if (!key) return null;

  const url = provider === "groq"
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const headers: Record<string, string> = {
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://batmusic.app";
    headers["X-Title"] = "BatMusic AI";
  }

  try {
    const response = await fetchWithTimeout(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages, temperature: 0.35, max_tokens: maxTokens }),
    });

    if (!response.ok) {
      const retryAfter = response.headers.get("retry-after");
      console.warn("[bat-ai] provider_rejected", {
        provider,
        status: response.status,
        retryAfter,
      });
      await response.body?.cancel().catch(() => undefined);
      return null;
    }

    const data: unknown = await response.json();
    const content = extractContent(data);
    if (!content) {
      console.warn("[bat-ai] provider_empty_content", { provider, model });
      return null;
    }

    const actualModel = isRecord(data) && typeof data.model === "string" ? data.model : model;
    return { provider, model: actualModel, content };
  } catch (error) {
    console.warn("[bat-ai] provider_request_failed", {
      provider,
      timeout: error instanceof Error && error.name === "AbortError",
      error: safeLogError(error),
    });
    return null;
  }
}

serve(async (req: Request): Promise<Response> => {
  const requestId = crypto.randomUUID();

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

  if (req.method === "GET") {
    return jsonResponse({
      ok: true,
      providers: {
        groq: Boolean(Deno.env.get("GROQ_API_KEY")),
        openrouter: Boolean(Deno.env.get("OPENROUTER_API_KEY")),
      },
    });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed", requestId }, 405, { Allow: "GET, POST, OPTIONS" });
  }

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "request_too_large", requestId }, 413);
  }

  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: "request_too_large", requestId }, 413);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "invalid_json", requestId }, 400);
    }
    if (!isRecord(parsed)) return jsonResponse({ error: "invalid_request_body", requestId }, 400);

    const messages = normalizeMessages(parsed);
    const actor = await resolveActor(req, parsed);
    if (!actor) return jsonResponse({ error: "unauthorized", requestId }, 401);

    const maxTokens = getMaxTokens(parsed.max_tokens);
    const requestedProvider = typeof parsed.provider === "string" ? parsed.provider.trim().toLowerCase() : "auto";
    if (!["auto", "groq", "openrouter"].includes(requestedProvider)) {
      return jsonResponse({ error: "invalid_provider", allowed: ["auto", "groq", "openrouter"], requestId }, 400);
    }

    let rateAllowed = false;
    try {
      rateAllowed = await consumeRateLimit(actor.id);
    } catch (error) {
      console.error("[bat-ai] rate_limit_unavailable", { requestId, error: safeLogError(error) });
      return jsonResponse({ error: "temporarily_unavailable", requestId }, 503);
    }
    if (!rateAllowed) {
      return jsonResponse({ error: "rate_limit_exceeded", requestId }, 429, { "Retry-After": "60" });
    }

    const requestedModel = typeof parsed.model === "string" ? parsed.model.trim() : "";
    if (requestedModel.length > 160 || (requestedModel && !/^[A-Za-z0-9._:/-]+$/.test(requestedModel))) {
      return jsonResponse({ error: "invalid_model", requestId }, 400);
    }

    const groqModel = Deno.env.get("GROQ_MODEL") || GROQ_DEFAULT_MODEL;
    const openRouterModel = Deno.env.get("OPENROUTER_MODEL") || OPENROUTER_DEFAULT_MODEL;
    const preferredProvider = requestedProvider === "auto" ? "groq" : requestedProvider;
    const order: Array<"groq" | "openrouter"> = preferredProvider === "groq"
      ? ["groq", "openrouter"]
      : ["openrouter", "groq"];

    console.info("[bat-ai] request_started", {
      requestId,
      preferredProvider,
      configured: {
        groq: Boolean(Deno.env.get("GROQ_API_KEY")),
        openrouter: Boolean(Deno.env.get("OPENROUTER_API_KEY")),
      },
    });

    for (const provider of order) {
      const model = requestedModel && provider === preferredProvider
        ? requestedModel
        : provider === "groq" ? groqModel : openRouterModel;
      const result = await callOpenAICompatible(provider, model, messages, maxTokens);
      if (result) {
        const fallback = provider !== preferredProvider;
        console.info("[bat-ai] request_succeeded", {
          requestId,
          provider: result.provider,
          model: result.model,
          fallback,
        });
        return jsonResponse({
          provider: result.provider,
          model: result.model,
          fallback,
          choices: [{ message: { content: result.content } }],
        });
      }
    }

    console.error("[bat-ai] all_providers_failed", { requestId });
    return jsonResponse({
      error: "no_ai_provider_available",
      message: "All configured AI providers failed. Please retry shortly.",
      requestId,
    }, 503);
  } catch (error) {
    const code = error instanceof Error ? error.message : "request_failed";
    const validationErrors = new Set([
      "invalid_max_tokens",
      "invalid_messages_count",
      "invalid_message",
      "invalid_message_role",
      "invalid_message_content",
      "message_too_long",
      "empty_prompt",
    ]);
    const status = validationErrors.has(code) ? 400 : 500;
    console.warn("[bat-ai] request_rejected", { requestId, code: safeLogError(error) });
    return jsonResponse({ error: status === 400 ? code : "internal_error", requestId }, status);
  }
});
