type Obj = Record<string, unknown>;
type Lang = "fa" | "en" | "es" | "de" | "ar";
type User = { id: number; is_bot?: boolean; username?: string; first_name?: string; last_name?: string; language_code?: string };
type Message = {
  message_id: number;
  chat: { id: number; type: string };
  from?: User;
  text?: string;
  caption?: string;
  audio?: { file_id: string; file_unique_id: string; duration?: number; title?: string; performer?: string; file_name?: string; mime_type?: string; file_size?: number };
  voice?: { file_id: string; file_unique_id: string; duration?: number; mime_type?: string; file_size?: number };
  document?: { file_id: string; file_unique_id: string; file_name?: string; mime_type?: string; file_size?: number };
  video?: { file_id: string; file_unique_id: string; duration?: number; file_name?: string; mime_type?: string; file_size?: number };
  video_note?: { file_id: string; file_unique_id: string; duration?: number; file_size?: number };
  animation?: { file_id: string; file_unique_id: string; duration?: number; file_name?: string; mime_type?: string; file_size?: number };
  reply_to_message?: Message;
};
type Callback = { id: string; from: User; message?: Message; data?: string };
type Update = { update_id: number; message?: Message; callback_query?: Callback };

type DenoRuntimeLike = {
  env: { get(name: string): string | undefined };
  serve?: (handler: (req: Request) => Response | Promise<Response>) => unknown;
};

type EdgeRuntimeLike = {
  waitUntil?: (promise: Promise<unknown>) => void;
};

const denoRuntime = (globalThis as unknown as { Deno?: DenoRuntimeLike }).Deno;
const edgeRuntime = (globalThis as unknown as { EdgeRuntime?: EdgeRuntimeLike }).EdgeRuntime;

function getEnv(name: string): string {
  return denoRuntime?.env?.get(name) || "";
}

const URL_BASE = getEnv("SUPABASE_URL").replace(/\/+$/, "");
const SERVICE = getEnv("SUPABASE_SERVICE_ROLE_KEY");
const TOKEN = getEnv("TELEGRAM_BOT_TOKEN");
const SECRET = getEnv("TELEGRAM_WEBHOOK_SECRET");
const API = "https://api.telegram.org/bot" + TOKEN;
const GIFT_XP = 25;

const SUPPORTED_LANGS: Lang[] = ["fa", "en", "es", "de", "ar"];
const userLangCache = new Map<number, Lang>();

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function str(v: unknown, n = 160): string {
  return typeof v === "string" ? v.trim().slice(0, n) : "";
}
function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function esc(v: unknown): string {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
function normalizeLang(code?: string): Lang | null {
  const c = (code || "").toLowerCase().trim();
  if (c.startsWith("fa")) return "fa";
  if (c.startsWith("en")) return "en";
  if (c.startsWith("es")) return "es";
  if (c.startsWith("de")) return "de";
  if (c.startsWith("ar")) return "ar";
  return null;
}
function getUserLang(u?: User): Lang {
  if (u?.id && userLangCache.has(u.id)) {
    return userLangCache.get(u.id) || "en";
  }
  return normalizeLang(u?.language_code) || "en";
}
function setUserLang(tid: number | undefined, lang: Lang): void {
  if (tid && tid > 0) userLangCache.set(tid, lang);
}
function t(
  u: User | undefined,
  texts: { fa: string; en: string; es?: string; de?: string; ar?: string },
): string {
  const lang = getUserLang(u);
  if (lang === "fa") return texts.fa;
  if (lang === "es" && texts.es) return texts.es;
  if (lang === "de" && texts.de) return texts.de;
  if (lang === "ar" && texts.ar) return texts.ar;
  return texts.en;
}
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, range",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
function secretEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function fetchTimeout(url: string, init: RequestInit = {}, ms = 8500): Promise<Response> {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: c.signal });
  } finally {
    clearTimeout(timer);
  }
}
async function db(path: string, init: RequestInit = {}): Promise<unknown> {
  const r = await fetchTimeout(URL_BASE + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: "Bearer " + SERVICE,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const raw = await r.text();
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = raw;
  }
  if (!r.ok) {
    console.error("[bat-telegram-bot] db_error", { status: r.status });
    throw new Error("database_error");
  }
  return data;
}
async function dbCount(path:string):Promise<number>{
  const r=await fetchTimeout(URL_BASE+"/rest/v1/"+path,{
    method:"HEAD",
    headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE,Prefer:"count=exact",Range:"0-0"},
  });
  if(!r.ok) throw new Error("database_count_error");
  const range=r.headers.get("content-range")||"";
  const total=Number(range.split("/")[1]);
  return Number.isFinite(total)?total:0;
}
// Fetch every matching row in stable pages. Privacy settings must never be truncated by LIMIT.
async function dbAll(path:string,pageSize=1000):Promise<unknown[]>{
  const rows:unknown[]=[];
  for(let offset=0;;offset+=pageSize){
    const page=await db(path,{headers:{Range:`${offset}-${offset+pageSize-1}`}});
    if(!Array.isArray(page)) throw new Error("database_page_invalid");
    rows.push(...page);
    if(page.length<pageSize) break;
  }
  return rows;
}
async function rpc(name: string, args: Obj): Promise<unknown> {
  return await db("rpc/" + name, { method: "POST", body: JSON.stringify(args) });
}
async function awardXP(
  userId: string, source: "bot" | "miniapp" | "maui_app", actionType: string,
  amount: number, dedupKey: string, dailyCap: number, meta: Obj = {},
): Promise<Obj> {
  const result = await rpc("award_xp_event", {
    p_user_id: userId, p_source: source, p_action_type: actionType,
    p_amount: amount, p_dedup_key: dedupKey, p_daily_cap_count: dailyCap, p_meta: meta,
  });
  return isObj(result) ? result : { ok: false, reason: "award_failed" };
}
function utcDayKey(): string { return new Date().toISOString().slice(0, 10); }
async function tg(method: string, payload: Obj): Promise<unknown> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchTimeout(
        API + "/" + method,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
        9000,
      );
      lastStatus = r.status;
      const d: unknown = await r.json().catch(() => null);
      if (r.ok && isObj(d) && d.ok === true) return d.result;
      if (r.status === 429 && attempt === 0) {
        await sleep(350);
        continue;
      }
      break;
    } catch {
      if (attempt === 0) {
        await sleep(250);
        continue;
      }
      break;
    }
  }
  console.error("[bat-telegram-bot] telegram_error", { method, status: lastStatus });
  throw new Error("telegram_api_error");
}
const REQUIRED_CHANNELS = [
  { id: "@Plylistbluee", url: "https://t.me/Plylistbluee", key: "plylistbluee" },
  { id: "@metyart", url: "https://t.me/metyart", key: "metyart" },
] as const;

type MembershipResult = { ok: boolean; unavailable: boolean; first: boolean; second: boolean };

async function checkRequiredMembership(telegramUserId: number): Promise<MembershipResult> {
  try {
    const results = await Promise.all(REQUIRED_CHANNELS.map(async (channel) => {
      const member = await tg("getChatMember", { chat_id: channel.id, user_id: telegramUserId });
      if (!isObj(member)) return false;
      const status = str(member.status, 32).toLowerCase();
      return status === "creator" || status === "administrator" || status === "member" ||
        (status === "restricted" && member.is_member === true);
    }));
    return { ok: results.every(Boolean), unavailable: false, first: results[0], second: results[1] };
  } catch {
    return { ok: false, unavailable: true, first: false, second: false };
  }
}

async function recordTelegramBotUser(
  u: User, chatType: string, membership: MembershipResult,
): Promise<void> {
  try {
    await db("telegram_bot_users?on_conflict=telegram_user_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        telegram_user_id: u.id,
        telegram_username: u.username || null,
        first_name: str(u.first_name, 128) || null,
        last_name: str(u.last_name, 128) || null,
        language_code: str(u.language_code, 16) || null,
        last_seen_at: new Date().toISOString(),
        last_chat_type: chatType,
        is_member_plylistbluee: membership.first,
        is_member_metyart: membership.second,
        updated_at: new Date().toISOString(),
      }),
    });

    // Notify the admin once, when a Telegram account first appears in a private bot chat.
    if (chatType === "private") {
      const claimed = await db("telegram_bot_join_alerts?on_conflict=telegram_user_id", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({ telegram_user_id: u.id }),
      });
      const newAlert = Array.isArray(claimed) && claimed.length > 0;
      let pending = newAlert;
      if (!newAlert) {
        const rows = await db("telegram_bot_join_alerts?select=telegram_user_id,notification_sent_at&telegram_user_id=eq." + u.id + "&limit=1");
        pending = Array.isArray(rows) && isObj(rows[0]) && !rows[0].notification_sent_at;
      }
      if (pending) {
        const username = str(u.username, 64);
        const displayName = [str(u.first_name, 128), str(u.last_name, 128)].filter(Boolean).join(" ");
        const usernameLine = username
          ? "\\n🔗 نام کاربری: <a href=\"https://t.me/" + encodeURIComponent(username) + "\">@" + esc(username) + "</a>"
          : "\\n🔗 نام کاربری: ندارد";
        const alertText =
          "🦇 <b>عضو جدید BatMusic Bot</b>\\n\\n" +
          "👤 نام: <b>" + esc(displayName || "بدون نام") + "</b>" +
          usernameLine + "\\n🆔 شناسه تلگرام: <code>" + u.id + "</code>" +
          "\\n🌐 زبان: " + esc(str(u.language_code, 16) || "نامشخص") +
          "\\n🕒 زمان: " + new Date().toISOString();
        try {
          await say(BROADCAST_ADMIN_ID, alertText);
          await db("telegram_bot_join_alerts?telegram_user_id=eq." + u.id, {
            method: "PATCH",
            body: JSON.stringify({ notification_sent_at: new Date().toISOString() }),
          });
        } catch (notifyError) {
          console.error("[bat-telegram-bot] admin_join_notification_failed", {
            telegramUserId: u.id,
            code: notifyError instanceof Error ? notifyError.message : "unknown",
          });
        }
      }
    }
  } catch {
    // User analytics must never block the membership gate or existing bot commands.
    console.error("[bat-telegram-bot] user_registry_write_failed", { telegramUserId: u.id });
  }
}

async function sendMembershipPrompt(chat: number, u: User, unavailable = false): Promise<void> {
  const message = unavailable
    ? t(u, {
      fa: "⚠️ در حال حاضر امکان بررسی عضویت وجود ندارد. مدیر ربات باید آن را در هر دو کانال عضوِ مدیر کند. کمی بعد دوباره بررسی کن.",
      en: "⚠️ Membership verification is temporarily unavailable. The bot must be an administrator in both channels. Please try again later.",
    })
    : t(u, {
      fa: "🦇 <b>برای استفاده از BatMusic Bot ابتدا عضو هر دو کانال شو:</b>\n\n۱) کانال Playlist Blue\n۲) کانال Metyart\n\nبعد از عضویت، روی «بررسی عضویت» بزن.",
      en: "🦇 <b>Join both channels before using BatMusic Bot:</b>\n\n1) Playlist Blue\n2) Metyart\n\nAfter joining, tap “Check membership”.",
    });
  await say(chat, message, [
    [{ text: "📢 عضویت در Playlist Blue", url: "https://t.me/Plylistbluee" }],
    [{ text: "📢 عضویت در Metyart", url: "https://t.me/metyart" }],
    [{ text: "🔄 بررسی عضویت", callback_data: "membership:check" }],
  ]);
}

async function ensureAutomaticTelegramAccount(chat: number, chatType: string, u: User, incomingText = ""): Promise<void> {
  if (chatType !== "private" || chat !== u.id) return;
  const command = incomingText.trim().match(/^\/([a-z_]+)(?:@\w+)?/i)?.[1]?.toLowerCase() || "";
  // Preserve the existing account-linking and explicit registration flows.
  if (command === "link" || command === "register") return;
  if (await linked(u.id)) return;
  await registerTelegramAccount(chat, chatType, u);
}

function buildMainReplyKeyboard(): Obj {
  return {
    keyboard: [
      ["🎧 باز کردن BatMusic"],
      ["🎁 هدیه روزانه", "🏆 برترین‌ها"],
      ["🎵 آهنگ‌های من", "📊 امتیاز و استریک"],
      ["🤖 هوش مصنوعی BatAI", "📜 متن آهنگ"],
      ["👤 حساب و رمز ورود", "❓ راهنما"],
      ["🔗 اتصال اکانت"],
      ["📋 منوها و مینی‌اپ"],
    ],
    resize_keyboard: true,
    is_persistent: true,
    one_time_keyboard: false,
  };
}
async function say(chat: number, text: string, keyboard?: unknown[][], replyToMessageId?: number): Promise<void> {
  const p: Obj = {
    chat_id: chat,
    text: text.slice(0, 3900),
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (keyboard) p.reply_markup = { inline_keyboard: keyboard };
  if (Number.isSafeInteger(replyToMessageId) && Number(replyToMessageId) > 0) {
    p.reply_to_message_id = replyToMessageId;
    p.allow_sending_without_reply = true;
  }
  await tg("sendMessage", p);
}
async function sendMyketAndPin(chat: number, text: string): Promise<void> {
  const sent = await tg("sendMessage", {
    chat_id: chat,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [[{
        text: "📥 دانلود BatMusic از مایکت",
        url: "https://myket.ir/app/com.companyname.batmusic",
      }]],
    },
  });
  const messageId = isObj(sent) ? num(sent.message_id) : 0;
  if (messageId > 0) {
    try {
      await tg("pinChatMessage", {
        chat_id: chat,
        message_id: messageId,
        disable_notification: true,
      });
    } catch (error) {
      console.error("[bat-telegram-bot] myket_message_pin_failed", {
        chatId: chat,
        messageId,
        code: error instanceof Error ? error.message.slice(0, 80) : "unknown",
      });
    }
  }
}
async function configureMiniAppMenuButton(chat: number): Promise<void> {
  try {
    await tg("setChatMenuButton", {
      chat_id: chat,
      menu_button: { type: "web_app", text: "BatMusic", web_app: { url: "https://mtishaki.github.io/BatMusic/telegram-miniapp/" } },
    });
  } catch {
    // The inline launch button remains available if the optional shortcut fails.
  }
}
async function sayWithMainReplyKeyboard(chat: number, text: string): Promise<void> {
  await tg("sendMessage", {
    chat_id: chat, text: text.slice(0, 3900), parse_mode: "HTML",
    disable_web_page_preview: true, reply_markup: buildMainReplyKeyboard(),
  });
}
async function showAccountConnect(chat: number, u: User): Promise<void> {
  const userId = await linked(u.id);
  if (userId) {
    await say(chat, t(u, {
      fa: "✅ حساب BatMusic شما از قبل متصل است. برای تغییر حساب ابتدا دستور <code>/unlink</code> را بفرست و سپس دوباره این دکمه را بزن.",
      en: "✅ Your BatMusic account is already linked. To switch accounts, send <code>/unlink</code> first, then tap this button again.",
    }), [[{ text: "🎧 باز کردن BatMusic", web_app: { url: "https://mtishaki.github.io/BatMusic/telegram-miniapp/" } }]]);
    return;
  }
  await say(chat, t(u, {
    fa: "🔗 <b>اتصال حساب BatMusic</b>\n۱) مینی‌اپ را از دکمه زیر باز کن.\n۲) در صفحه اصلی روی «اتصال اکانت» بزن.\n۳) کد ۶ رقمی اپ BatMusic را وارد کن.\n\nهمچنین می‌توانی کد را با دستور <code>/link 123456</code> ارسال کنی.",
    en: "🔗 <b>Connect your BatMusic account</b>\n1) Open the Mini App below.\n2) Tap “Connect account”.\n3) Enter the 6-digit code from the BatMusic app.\n\nYou can also send <code>/link 123456</code>.",
  }), [[{ text: "🔗 اتصال در مینی‌اپ", web_app: { url: "https://mtishaki.github.io/BatMusic/telegram-miniapp/" } }]]);
}

async function showMiniAppLaunch(chat: number): Promise<void> {
  await say(chat, "🎧 <b>برای اجرای BatMusic روی دکمه زیر بزن:</b>", [
    [{ text: "🚀 اجرای BatMusic", web_app: { url: "https://mtishaki.github.io/BatMusic/telegram-miniapp/" } }],
    [{ text: "⌨️ نمایش دوباره کیبورد پایین", callback_data: "keyboard:show" }],
  ]);
}
async function showInlineMenu(chat: number, u: User): Promise<void> {
  // Switching to inline mode explicitly removes the persistent reply keyboard.
  await tg("sendMessage", {
    chat_id: chat,
    text: "⌨️ حالت منوها و دکمه مینی‌اپ فعال شد.",
    reply_markup: { remove_keyboard: true },
  });
  const inlineMenu = [
    ...menu(u),
    [{ text: "⌨️ نمایش دوباره کیبورد پایین", callback_data: "keyboard:show" }],
  ];
  await say(chat, "🦇 <b>منوی اصلی BatMusic</b>\\nاز دکمه‌های زیر استفاده کن:", inlineMenu);
}
async function answer(id: string, text?: string): Promise<void> {
  try {
    const p: Obj = { callback_query_id: id };
    if (text) p.text = text.slice(0, 180);
    await tg("answerCallbackQuery", p);
  } catch {
    // Ignore expired callback query
  }
}
function languageKeyboard(u?: User): unknown[][] {
  const cur = getUserLang(u);
  const mark = (l: Lang, label: string) => (cur === l ? "✅ " + label : label);
  return [
    [
      { text: mark("fa", "🇮🇷 فارسی"), callback_data: "lang:fa" },
      { text: mark("en", "🇬🇧 English"), callback_data: "lang:en" },
    ],
    [
      { text: mark("es", "🇪🇸 Español"), callback_data: "lang:es" },
      { text: mark("de", "🇩🇪 Deutsch"), callback_data: "lang:de" },
    ],
    [
      { text: mark("ar", "🇸🇦 العربية"), callback_data: "lang:ar" },
    ],
  ];
}
function menu(u?: User): unknown[][] {
  return [
    [{ text: "🎧 باز کردن BatMusic", web_app: { url: "https://mtishaki.github.io/BatMusic/telegram-miniapp/" } }],
    [
      {
        text: t(u, { fa: "👤 پروفایل", en: "👤 Profile", es: "👤 Perfil", de: "👤 Profil", ar: "👤 الملف الشخصي" }),
        callback_data: "m:profile",
      },
      {
        text: t(u, { fa: "⭐ امتیاز XP", en: "⭐ XP", es: "⭐ XP", de: "⭐ XP", ar: "⭐ نقاط XP" }),
        callback_data: "m:xp",
      },
    ],
    [
      {
        text: t(u, { fa: "💎 اشتراک", en: "💎 Premium", es: "💎 Premium", de: "💎 Premium", ar: "💎 اشتراك" }),
        callback_data: "m:premium",
      },
      {
        text: t(u, { fa: "🛍️ فروشگاه", en: "🛍️ Shop", es: "🛍️ Tienda", de: "🛍️ Shop", ar: "🛍️ المتجر" }),
        callback_data: "m:shop",
      },
    ],
    [
      {
        text: t(u, { fa: "🎁 هدیه روزانه", en: "🎁 Daily gift", es: "🎁 Regalo diario", de: "🎁 Tägliches Geschenk", ar: "🎁 هدية يومية" }),
        callback_data: "m:gift",
      },
      {
        text: t(u, { fa: "🏆 برترین‌ها", en: "🏆 Leaderboard", es: "🏆 Ranking", de: "🏆 Bestenliste", ar: "🏆 المتصدرون" }),
        callback_data: "m:leaderboard",
      },
    ],
    [
      {
        text: t(u, { fa: "🎵 کتابخانه من", en: "🎵 My tracks", es: "🎵 Mis pistas", de: "🎵 Meine Songs", ar: "🎵 مكتبتي" }),
        callback_data: "m:tracks",
      },
      {
        text: t(u, { fa: "🌐 تغییر زبان", en: "🌐 Language", es: "🌐 Idioma", de: "🌐 Sprache", ar: "🌐 اللغة" }),
        callback_data: "m:lang",
      },
    ],
  ];
}
async function linked(tid: number): Promise<string | null> {
  const rows = await db("telegram_accounts?select=user_id&telegram_user_id=eq." + tid + "&limit=1");
  return Array.isArray(rows) && rows[0] && isObj(rows[0]) ? str(rows[0].user_id, 64) || null : null;
}
async function needLink(chat: number, u: User): Promise<string | null> {
  const id = await linked(u.id);
  if (!id) {
    await say(
      chat,
      t(u, {
        fa: "ابتدا حساب BatMusic را متصل کن.\n۱) داخل اپ کد اتصال ۶ رقمی بساز.\n۲) ارسال کن: <code>/link 123456</code>",
        en: "Link your BatMusic account first. Generate a 6-digit code in the app, then send <code>/link 123456</code>.",
        es: "Vincula primero tu cuenta de BatMusic. Genera un código de 6 dígitos en la app y envía <code>/link 123456</code>.",
        de: "Verbinde zuerst dein BatMusic-Konto. Erstelle einen 6-stelligen Code in der App und sende <code>/link 123456</code>.",
        ar: "اربط حساب BatMusic أولاً. أنشئ رمزاً من 6 أرقام داخل التطبيق ثم أرسل <code>/link 123456</code>.",
      }),
    );
  }
  return id;
}
async function profile(id: string): Promise<Obj | null> {
  const rows = await db(
    "profiles?select=id,username,display_name,email,avatar_url,header_url,followers_count,following_count,xp_total,xp_balance,xp,level,is_vip,subscription_type,subscription_expires_at,vip_plan,vip_expires_at,equipped_theme,equipped_badge,referred_by&id=eq." +
      encodeURIComponent(id) +
      "&limit=1",
  );
  return Array.isArray(rows) && rows[0] && isObj(rows[0]) ? rows[0] : null;
}
async function askLanguage(chat: number, u?: User): Promise<void> {
  await say(
    chat,
    "🦇 <b>BatMusic Bot</b>\n\n" +
      "لطفاً زبان خود را انتخاب کنید / Please choose your language:\n" +
      "Elige tu idioma / Wähle deine Sprache / اختر لغتك",
    languageKeyboard(u),
  );
}
async function start(chat: number, u?: User, showLangPicker = true): Promise<void> {
  if (showLangPicker) {
    await askLanguage(chat, u);
  }
  const welcomeText = t(u, {
      fa: "🦇 <b>به BatMusic Bot خوش آمدی!</b>\n\nاتصال حساب: <code>/link کد</code>\nتغییر زبان: <code>/lang</code>\nراهنما: <code>/help</code>\n\nفایل صوتی یا ویس بفرست یا فوروارد کن تا در کتابخانه ابری ذخیره شود.",
      en: "🦇 <b>Welcome to BatMusic Bot!</b>\n\nLink account: <code>/link code</code>\nChange language: <code>/lang</code>\nHelp: <code>/help</code>\n\nSend or forward audio to save it in your cloud library.",
      es: "🦇 <b>¡Bienvenido a BatMusic Bot!</b>\n\nVincular cuenta: <code>/link código</code>\nIdioma: <code>/lang</code>\nAyuda: <code>/help</code>\n\nEnvía o reenvía audio para guardarlo en tu biblioteca en la nube.",
      de: "🦇 <b>Willkommen bei BatMusic Bot!</b>\n\nKonto verknüpfen: <code>/link code</code>\nSprache: <code>/lang</code>\nHilfe: <code>/help</code>\n\nSende oder leite Audio weiter, um es in deiner Cloud-Bibliothek zu speichern.",
      ar: "🦇 <b>مرحباً بك في BatMusic Bot!</b>\n\nربط الحساب: <code>/link رمز</code>\nاللغة: <code>/lang</code>\nالمساعدة: <code>/help</code>\n\nأرسل أو أعد توجيه ملف صوتي لحفظه في مكتبتك السحابية.",
    });
  if (u && chat === u.id) {
    await configureMiniAppMenuButton(chat);
    await sayWithMainReplyKeyboard(chat, welcomeText);
    await sendMyketAndPin(chat, "📥 <b>نسخه اندروید BatMusic را از مایکت دریافت کن:</b>");
  }
  else {
    await say(chat, welcomeText);
    await sendMyketAndPin(chat, "📥 <b>دانلود برنامه BatMusic:</b>");
  }
}
async function setLangCommand(chat: number, u: User, arg: string): Promise<void> {
  const parsed = normalizeLang(arg);
  if (!parsed || !SUPPORTED_LANGS.includes(parsed)) {
    await askLanguage(chat, u);
    return;
  }
  setUserLang(u.id, parsed);
  const updatedUser: User = { ...u, language_code: parsed };
  await say(
    chat,
    t(updatedUser, {
      fa: "✅ زبان ربات روی <b>فارسی</b> تنظیم شد.",
      en: "✅ Bot language set to <b>English</b>.",
      es: "✅ Idioma del bot establecido en <b>Español</b>.",
      de: "✅ Bot-Sprache auf <b>Deutsch</b> gesetzt.",
      ar: "✅ تم ضبط لغة البوت على <b>العربية</b>.",
    })
  );
}
async function help(chat: number, u?: User): Promise<void> {
  await say(
    chat,
    t(u, {
      fa: "<b>دستورات BatMusic</b>\n/start — شروع و انتخاب زبان\n/lang — تغییر زبان\n/link کد — اتصال حساب\n/register — ساخت حساب\n/credentials — ایمیل ورود\n/reset_password — بازنشانی رمز\n/unlink — قطع اتصال\n/profile — پروفایل\n/xp — امتیاز\n/streak — استمرار روزانه\n/gift — هدیه روزانه\n/premium — اشتراک\n/shop — فروشگاه\n/leaderboard — برترین‌ها\n/tracks — کتابخانه\n/search نام — جستجو\n/play شناسه — ارسال آهنگ\n/lyrics آهنگ - خواننده — متن آهنگ\nساخت متن — ثبت متن آهنگ (در ریپلای آهنگ)\n/ai پرسش — فقط در پاسخ به پیام ربات",
      en: "<b>BatMusic commands</b>\n/start — Start & language\n/lang — Change language\n/link code — Link account\n/register — Create account\n/credentials — Login email\n/reset_password — Reset password\n/unlink — Unlink\n/profile — Profile\n/xp — XP\n/streak — Daily streak\n/gift — Daily gift\n/premium — Premium\n/shop — Shop\n/leaderboard — Leaderboard\n/tracks — Library\n/search name — Search\n/play ID — Send track\n/lyrics song - artist — Lyrics\n/submitlyrics — submit lyrics (reply to audio)\n/ai prompt — only as a reply to the bot",
      es: "<b>Comandos de BatMusic</b>\n/start — Inicio e idioma\n/lang — Cambiar idioma\n/link código — Vincular cuenta\n/unlink — Desvincular\n/profile — Perfil\n/xp — XP\n/streak — Racha diaria\n/gift — Regalo diario\n/premium — Premium\n/shop — Tienda\n/leaderboard — Ranking\n/tracks — Biblioteca\n/search nombre — Buscar\n/play ID — Enviar pista\n/lyrics canción - artista — Letra\n/ai consulta — Asistente IA",
      de: "<b>BatMusic-Befehle</b>\n/start — Start & Sprache\n/lang — Sprache ändern\n/link code — Konto verknüpfen\n/unlink — Trennen\n/profile — Profil\n/xp — XP\n/streak — Tages-Serie\n/gift — Tagesgeschenk\n/premium — Premium\n/shop — Shop\n/leaderboard — Bestenliste\n/tracks — Bibliothek\n/search name — Suchen\n/play ID — Song senden\n/lyrics song - artist — Songtext\n/ai frage — KI-Assistent",
      ar: "<b>أوامر BatMusic</b>\n/start — البدء واللغة\n/lang — تغيير اللغة\n/link رمز — ربط الحساب\n/unlink — إلغاء الربط\n/profile — الملف الشخصي\n/xp — نقاط XP\n/streak — السلسلة اليومية\n/gift — الهدية اليومية\n/premium — اشتراك\n/shop — المتجر\n/leaderboard — المتصدرون\n/tracks — المكتبة\n/search اسم — بحث\n/play معرف — إرسال أغنية\n/lyrics أغنية - فنان — كلمات\n/ai سؤال — مساعد ذكي",
    })
  );
}
async function link(chat: number, u: User, code: string): Promise<void> {
  if (!/^[0-9]{6}$/.test(code)) {
    await say(chat, t(u, {
      fa: "کد باید دقیقاً ۶ رقم باشد.",
      en: "The code must contain exactly 6 digits.",
      es: "El código debe tener exactamente 6 dígitos.",
      de: "Der Code muss genau 6 Ziffern enthalten.",
      ar: "يجب أن يتكون الرمز من 6 أرقام بالضبط.",
    }));
    return;
  }
  const r = await rpc("telegram_consume_link_code", {
    p_code: code,
    p_telegram_user_id: u.id,
    p_telegram_username: u.username || null,
  });
  if (!isObj(r) || r.ok !== true) {
    const why = isObj(r) ? str(r.reason) : "";
    const msg =
      why === "telegram_already_linked"
        ? t(u, {
            fa: "این حساب تلگرام به حساب BatMusic دیگری متصل است.",
            en: "This Telegram account is linked to another BatMusic account.",
          })
        : why === "account_already_linked"
        ? t(u, {
            fa: "این حساب BatMusic به تلگرام دیگری متصل است.",
            en: "This BatMusic account is already linked to another Telegram account.",
          })
        : t(u, {
            fa: "کد نامعتبر یا منقضی شده است. کد جدید بساز.",
            en: "Invalid or expired code. Generate a new code.",
            es: "Código no válido o caducado. Genera un nuevo código.",
            de: "Ungültiger oder abgelaufener Code. Erstelle einen neuen Code.",
            ar: "الرمز غير صالح أو منتهي الصلاحية. أنشئ رمزاً جديداً.",
          });
    await say(chat, msg);
    return;
  }
  try {
    const userId = await linked(u.id);
    if (userId) {
      await awardXP(userId, "bot", "onboarding", 50, "onboarding", 0, { method: "link" });
      await rpc("complete_telegram_referral", { p_telegram_user_id: u.id, p_invitee_profile_id: userId });
    }
  } catch { console.error("[bat-telegram-bot] link_rewards_failed", { telegramUserId: u.id }); }
  await say(
    chat,
    t(u, {
      fa: "✅ حساب متصل شد. XP، سطح، VIP و موجودی فروشگاه حفظ شده‌اند.",
      en: "✅ Account linked. Your XP, level, VIP, and shop inventory are unchanged.",
    })
  );
}
async function unlink(chat: number, u: User): Promise<void> {
  await db("telegram_accounts?telegram_user_id=eq." + u.id, { method: "DELETE" });
  await say(
    chat,
    t(u, {
      fa: "اتصال قطع شد؛ آهنگ‌های ذخیره‌شده حذف نشدند.",
      en: "Account unlinked. Your saved Telegram tracks were kept.",
    }),
  );
}
async function showProfile(chat: number, u: User): Promise<void> {
  const id = await needLink(chat, u);
  if (!id) return;
  const p = await profile(id);
  if (!p) {
    await say(chat, t(u, { fa: "پروفایل BatMusic پیدا نشد.", en: "BatMusic profile not found." }));
    return;
  }
  const xp = num(p.xp_total, num(p.xp));
  const expiry = str(p.vip_expires_at || p.subscription_expires_at);
  const active = p.is_vip === true && (!expiry || Date.parse(expiry) > Date.now());
  await say(
    chat,
    "🦇 <b>" +
      esc(p.display_name || p.username || "BatMusic User") +
      "</b>\n\n⭐ XP: <b>" +
      xp.toLocaleString("en-US") +
      "</b>\n🏅 Level: <b>" +
      num(p.level, 1) +
      "</b>\n💎 VIP: <b>" +
      (active ? t(u, { fa: "فعال", en: "Active" }) : t(u, { fa: "غیرفعال", en: "Inactive" })) +
      "</b>\n📦 Plan: <b>" +
      esc(p.vip_plan || p.subscription_type || "free") +
      "</b>"
  );
}
async function showXp(chat: number, u: User): Promise<void> {
  const id = await needLink(chat, u);
  if (!id) return;
  const p = await profile(id);
  if (!p) throw new Error("profile_missing");
  await say(
    chat,
    "⭐ <b>BatMusic XP</b>\n\nTotal XP: <b>" +
      num(p.xp_total, num(p.xp)).toLocaleString("en-US") +
      "</b>\nLevel: <b>" +
      num(p.level, 1) +
      "</b>",
  );
}
async function premium(chat: number, u: User): Promise<void> {
  const id = await needLink(chat, u);
  if (!id) return;
  const p = await profile(id);
  if (!p) throw new Error("profile_missing");
  const expiry = str(p.vip_expires_at || p.subscription_expires_at);
  const active = p.is_vip === true && (!expiry || Date.parse(expiry) > Date.now());
  await say(
    chat,
    "💎 <b>BatMusic Premium</b>\n\nStatus: <b>" +
      (active ? "Active" : "Inactive") +
      "</b>\nPlan: <b>" +
      esc(p.vip_plan || p.subscription_type || "free") +
      "</b>\nExpires: <b>" +
      esc(expiry || "—") +
      "</b>\n\n" +
      t(u, {
        fa: "خرید اشتراک از داخل اپلیکیشن BatMusic انجام می‌شود.",
        en: "Purchases are completed inside the BatMusic app.",
      }),
  );
}
async function shop(chat: number, u: User): Promise<void> {
  const rows = await db("shop_items?select=title_fa,title_en,xp_price,category&order=category.asc&limit=10");
  if (!Array.isArray(rows) || !rows.length) {
    await say(chat, t(u, { fa: "فروشگاه خالی است.", en: "The shop is empty." }));
    return;
  }
  const isFa = getUserLang(u) === "fa";
  const lines = [t(u, { fa: "🛍️ <b>فروشگاه BatMusic</b>", en: "🛍️ <b>BatMusic Shop</b>" })];
  for (const x of rows) {
    if (isObj(x)) {
      const title = isFa ? (x.title_fa || x.title_en) : (x.title_en || x.title_fa);
      lines.push("• <b>" + esc(title) + "</b> — " + num(x.xp_price).toLocaleString("en-US") + " XP");
    }
  }
  lines.push(t(u, { fa: "\nخرید از داخل اپلیکیشن انجام می‌شود.", en: "\nPurchases are made in the app." }));
  await say(chat, lines.join("\n"));
}
async function leaderboard(chat: number, u: User): Promise<void> {
  const rows = await db("profiles?select=id,username,display_name,xp_total&order=xp_total.desc&limit=20");
  if (!Array.isArray(rows) || !rows.length) {
    await say(chat, t(u, { fa: "جدول برترین‌ها خالی است.", en: "Leaderboard is empty." }));
    return;
  }
  const ids = rows
    .filter(isObj)
    .map((x) => str(x.id, 64))
    .filter((id) => isUuid(id));
  const settings = ids.length
    ? await db("user_settings?select=user_id,leaderboard_visibility&user_id=in.(" + ids.join(",") + ")")
    : [];
  const hidden = new Set<string>();
  if (Array.isArray(settings)) {
    for (const s of settings) {
      if (isObj(s) && s.leaderboard_visibility === false) hidden.add(str(s.user_id, 64));
    }
  }
  const lines = [t(u, { fa: "🏆 <b>برترین بازیکنان</b>", en: "🏆 <b>BatMusic Leaderboard</b>" })];
  let rank = 0;
  for (const x of rows) {
    if (!isObj(x) || hidden.has(str(x.id, 64))) continue;
    rank++;
    lines.push(rank + ". <b>" + esc(x.display_name || x.username || "Player") + "</b> — " + num(x.xp_total).toLocaleString("en-US") + " XP");
    if (rank === 10) break;
  }
  await say(chat, lines.join("\n"));
}
async function gift(chat: number, u: User): Promise<void> {
  const id = await needLink(chat, u);
  if (!id) return;
  const r = await rpc("telegram_claim_daily_gift", { p_telegram_user_id: u.id, p_xp: GIFT_XP });
  if (!isObj(r)) throw new Error("gift_failed");
  if (r.ok === true) {
    await say(
      chat,
      t(u, {
        fa: "🎁 <b>هدیه روزانه دریافت شد!</b>\n\n+" +
          num(r.xp_awarded) +
          " XP\n🔥 استمرار: " +
          num(r.streak_days) +
          " روز\n⭐ کل XP: " +
          num(r.xp_total).toLocaleString("en-US"),
        en: "🎁 <b>Daily gift claimed!</b>\n\n+" +
          num(r.xp_awarded) +
          " XP\n🔥 Streak: " +
          num(r.streak_days) +
          " days\n⭐ Total XP: " +
          num(r.xp_total).toLocaleString("en-US"),
      }),
    );
  } else if (r.reason === "already_claimed") {
    await say(
      chat,
      t(u, {
        fa: "هدیه امروز قبلاً دریافت شده است. 🔥 استمرار: " + num(r.streak_days) + " روز",
        en: "You already claimed today's gift. 🔥 Streak: " + num(r.streak_days) + " days",
      }),
    );
  } else {
    await say(chat, t(u, { fa: "دریافت هدیه روزانه فعلاً در دسترس نیست.", en: "Daily gift unavailable. Please try again later." }));
  }
}
async function streak(chat: number, u: User): Promise<void> {
  const id = await needLink(chat, u);
  if (!id) return;
  const rows = await db(
    "telegram_daily_claims?select=claim_date,streak_days&telegram_user_id=eq." + u.id + "&order=claim_date.desc&limit=1",
  );
  const x = Array.isArray(rows) && rows[0] && isObj(rows[0]) ? rows[0] : null;
  const date = x ? str(x.claim_date, 20) : "";
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const count = x && (date === today || date === yesterday) ? num(x.streak_days) : 0;
  await say(
    chat,
    t(u, {
      fa: "🔥 <b>استمرار روزانه: " + count + " روز</b>\nآخرین دریافت: " + (date || "ثبت نشده") + "\nدریافت با /gift",
      en: "🔥 <b>Daily streak: " + count + " days</b>\nLast claim: " + (date || "Never") + "\nClaim with /gift",
    }),
  );
}
async function saveAudio(chat: number, u: User, m: Message): Promise<void> {
  let file = "";
  let unique = "";
  let title = "Audio";
  let artist = "Unknown artist";
  let duration: number | null = null;
  let kind = "audio";
  let mime: string | null = null;
  let filename: string | null = null;

  if (m.audio) {
    file = m.audio.file_id;
    unique = m.audio.file_unique_id;
    title = str(m.audio.title || m.audio.file_name, 180) || "Audio";
    artist = str(m.audio.performer, 120) || "Unknown artist";
    duration = num(m.audio.duration) || null;
    mime = str(m.audio.mime_type, 80) || null;
    filename = str(m.audio.file_name, 180) || null;
  } else if (m.voice) {
    file = m.voice.file_id;
    unique = m.voice.file_unique_id;
    title = "Voice message";
    artist = u.username ? "@" + u.username : "Telegram user";
    duration = num(m.voice.duration) || null;
    mime = str(m.voice.mime_type, 80) || "audio/ogg";
    kind = "voice";
  } else if (m.document) {
    const name = str(m.document.file_name, 180);
    const type = str(m.document.mime_type, 80).toLowerCase();
    if (!type.startsWith("audio/") && !/\.(mp3|m4a|aac|ogg|opus|flac|wav|wma)$/i.test(name)) {
      await say(
        chat,
        t(u, {
          fa: "این سند فایل صوتی نیست؛ فایل صوتی یا ویس بفرست.",
          en: "This document is not an audio file. Send audio or a voice message.",
        }),
      );
      return;
    }
    file = m.document.file_id;
    unique = m.document.file_unique_id;
    title = name || "Audio document";
    mime = type || null;
    filename = name || null;
    kind = "document";
  } else {
    return;
  }

  await db("telegram_user_tracks?on_conflict=telegram_user_id,telegram_file_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      telegram_user_id: u.id,
      title: title.slice(0, 180),
      artist: artist.slice(0, 120),
      duration,
      media_type: kind,
      telegram_file_id: file,
      telegram_unique_id: unique,
      mime_type: mime,
      file_name: filename,
    }),
  });

  try {
    const userId = await linked(u.id);
    if (userId) await awardXP(userId, "bot", "cloud_track_saved", 10, "cloud_track_saved:" + unique, 5, { file_unique_id: unique });
  } catch (error) {
    console.error("[bat-telegram-bot] cloud_xp_failed", { telegramUserId: u.id });
  }
  await say(
    chat,
    t(u, {
      fa: "☁️ <b>در کتابخانه ابری ذخیره شد!</b>\n\n🎵 " +
        esc(title) +
        "\n👤 " +
        esc(artist) +
        "\n\nبرای مشاهده فهرست آهنگ‌ها از /tracks استفاده کن.",
      en: "☁️ <b>Saved to your cloud library!</b>\n\n🎵 " +
        esc(title) +
        "\n👤 " +
        esc(artist) +
        "\n\nUse /tracks to view your saved tracks.",
    }),
  );
}
async function tracks(chat: number, u: User, term = ""): Promise<void> {
  const params = new URLSearchParams({
    select: "id,title,artist,duration,media_type",
    telegram_user_id: "eq." + u.id,
    order: "created_at.desc",
    limit: "10",
  });
  if (term) {
    const q = term.replace(/[(),*]/g, " ");
    params.set("or", "(title.ilike.*" + q + "*,artist.ilike.*" + q + "*)");
  }
  const rows = await db("telegram_user_tracks?" + params.toString());
  if (!Array.isArray(rows) || !rows.length) {
    await say(
      chat,
      term
        ? t(u, { fa: "آهنگی با این مشخصات پیدا نشد.", en: "No matching tracks found." })
        : t(u, { fa: "کتابخانه شما خالی است. ابتدا یک فایل صوتی بفرست یا فوروارد کن.", en: "Your library is empty. Send an audio file first." }),
    );
    return;
  }
  const buttons: unknown[][] = [];
  for (const x of rows) {
    if (isObj(x)) {
      const trackId = str(x.id, 36);
      if (!isUuid(trackId)) continue;
      buttons.push([
        {
          text: ("▶ " + str(x.title, 40) + " — " + str(x.artist, 22)).slice(0, 60),
          callback_data: "track:" + trackId,
        },
      ]);
    }
  }
  await say(
    chat,
    t(u, {
      fa: "🎵 <b>کتابخانه ابری شما</b>\nروی یک آهنگ بزن تا دوباره ارسال شود:",
      en: "🎵 <b>Your cloud library</b>\nTap a track to send it again:",
    }),
    buttons,
  );
}
async function play(chat: number, tid: number, id: string, u?: User): Promise<void> {
  if (!isUuid(id)) {
    await say(
      chat,
      t(u, {
        fa: "از /tracks استفاده کن و روی آهنگ بزن یا /play همراه با شناسه را بفرست.",
        en: "Use /tracks and tap a track, or /play followed by its ID.",
      }),
    );
    return;
  }
  const rows = await db(
    "telegram_user_tracks?select=title,artist,media_type,telegram_file_id&telegram_user_id=eq." +
      tid +
      "&id=eq." +
      id +
      "&limit=1",
  );
  if (!Array.isArray(rows) || !rows[0] || !isObj(rows[0])) {
    await say(chat, t(u, { fa: "آهنگ پیدا نشد.", en: "Track not found." }));
    return;
  }
  const x = rows[0];
  const voice = x.media_type === "voice";
  const payload: Obj = { chat_id: chat };
  payload[voice ? "voice" : "audio"] = x.telegram_file_id;
  if (!voice) {
    payload.title = str(x.title, 64);
    payload.performer = str(x.artist, 64);
  }
  await tg(voice ? "sendVoice" : "sendAudio", payload);
  try {
    const userId = await linked(tid);
    if (userId) await rpc("award_play_track_xp", { p_user_id: userId, p_track_id: id, p_source: "bot" });
  } catch {
    console.error("[bat-telegram-bot] play_xp_failed", { telegramUserId: tid });
  }
}
async function callFunction(name: "bat-ai" | "bat-lyrics", body: Obj): Promise<unknown> {
  const r = await fetchTimeout(
    URL_BASE + "/functions/v1/" + name,
    {
      method: "POST",
      headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    name === "bat-ai" ? 19000 : 11500,
  );
  const raw = await r.text();
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  if (!r.ok) throw new Error(name + "_unavailable");
  return data;
}
function extractLyricsTracks(result: unknown): Obj[] {
  if (!isObj(result)) return [];
  if (Array.isArray(result.tracks)) return result.tracks.filter(isObj);
  if (Array.isArray(result.results)) return result.results.filter(isObj);
  if (isObj(result.data) && Array.isArray(result.data.tracks)) return result.data.tracks.filter(isObj);
  if (typeof result.trackName === "string" || typeof result.plainLyrics === "string" || typeof result.syncedLyrics === "string") {
    return [result];
  }
  if (isObj(result.track)) return [result.track];
  return [];
}
async function findRightsClearedLyrics(trackName: string, artistName: string): Promise<string> {
  if (!trackName.trim() || !artistName.trim()) return "";
  const trackKey = trackName.trim().toLocaleLowerCase() + "|" + artistName.trim().toLocaleLowerCase();
  const query = new URLSearchParams({
    select: "lyrics_text,rights_status",
    track_key: "eq." + trackKey,
    rights_status: "in.(public_domain,licensed,permission_granted)",
    is_active: "eq.true",
    limit: "1",
  });
  const rows = await db("bat_licensed_lyrics?" + query.toString());
  if (!Array.isArray(rows) || !isObj(rows[0])) return "";
  const status = str(rows[0].rights_status, 40);
  if (!["public_domain", "licensed", "permission_granted"].includes(status)) return "";
  return str(rows[0].lyrics_text, 12000);
}

function splitEscapedLyrics(value: string, maxLength = 3000): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const character of value) {
    const encoded = esc(character);
    if (current.length + encoded.length > maxLength && current) {
      chunks.push(current);
      current = "";
    }
    current += encoded;
  }
  if (current) chunks.push(current);
  return chunks;
}

function googleLyricsSearchUrl(query: string): string {
  const cleanQuery = query.trim().slice(0, 180) || "song lyrics";
  const search = cleanQuery + ' (lyrics OR "متن آهنگ" OR "متن ترانه")';
  return "https://www.google.com/search?q=" + encodeURIComponent(search);
}
async function sendLyricsGoogleFallback(
  chat: number, u: User, query: string, replyToMessageId?: number,
): Promise<void> {
  const cleanQuery = query.trim().slice(0, 180);
  if (!cleanQuery) {
    await say(chat, t(u, {
      fa: "متن آهنگ پیدا نشد. لطفاً نام آهنگ یا خواننده را بفرست تا لینک جست‌وجوی دقیق بسازم.",
      en: "Lyrics were not found. Please send the song title or artist so I can create a precise search link.",
    }), undefined, replyToMessageId);
    return;
  }
  await say(chat, t(u, {
    fa: "🎵 متن آهنگ در منابع متصل BatMusic پیدا نشد. از دکمه زیر برای جست‌وجوی آن در گوگل استفاده کن:",
    en: "🎵 BatMusic could not find the lyrics in its connected sources. Use the button below to search Google:",
  }), [[{
    text: "🔎 جست‌وجوی متن در گوگل",
    url: googleLyricsSearchUrl(cleanQuery),
  }]], replyToMessageId);
}


function normalizeLyricsKey(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 180);
}
function lyricsTrackSignature(title: string, artist: string): string {
  return normalizeLyricsKey(title) + ":" + normalizeLyricsKey(artist);
}
function isLyricsSubmissionCommand(value: string): boolean {
  return /^(?:ساخت\s+متن|ساخت_متن|\/ساخت_متن(?:@\w+)?|\/submitlyrics(?:@\w+)?)$/i.test(value.trim());
}
async function beginLyricsSubmission(chat: number, u: User, audio: Message, commandText: string): Promise<void> {
  let details = commandText.trim()
    .replace(/^\/ساخت_متن(?:@\w+)?/i, "")
    .replace(/^\/submitlyrics(?:@\w+)?/i, "")
    .replace(/^ساخت\s+متن/i, "")
    .trim();
  if (!details) {
    details = getAudioLyricsQuery(audio);
    if (!details) details = await identifyAudioWithAcrCloud(audio).catch(() => "");
  }
  const parts = details.split(/\s+-\s+|\s+از\s+/);
  const trackTitle = str(parts[0], 180);
  const artistName = str(parts.slice(1).join(" "), 140);
  if (!trackTitle) {
    await say(chat, t(u, {
      fa: "🎵 نام آهنگ مشخص نشد. دوباره روی فایل آهنگ ریپلای کن و بنویس: <code>ساخت متن نام آهنگ - نام خواننده</code>",
      en: "I couldn't identify the track. Reply to the audio with: <code>/submitlyrics Track name - Artist</code>",
    }));
    return;
  }
  await db("lyrics_submission_sessions?on_conflict=telegram_user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      telegram_user_id: u.id, chat_id: chat, track_title: trackTitle,
      artist_name: artistName, expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }),
  });
  await say(chat, t(u, {
    fa: "📝 <b>ثبت متن آهنگ</b>\nآهنگ: <b>" + esc(trackTitle) + (artistName ? " — " + esc(artistName) : "") + "</b>\n\nحالا متنی را که مالک آن هستی یا اجازه انتشارش را داری در یک پیام جداگانه بفرست. تا ۱۵ دقیقه فرصت داری؛ متن ابتدا برای بررسی مدیر ذخیره می‌شود.",
    en: "📝 <b>Submit lyrics</b>\nTrack: <b>" + esc(trackTitle) + (artistName ? " — " + esc(artistName) : "") + "</b>\n\nSend text you own or have permission to publish in your next message within 15 minutes. It will be stored for moderator review.",
  }));
}
async function collectLyricsSubmission(chat: number, u: User, textValue: string): Promise<boolean> {
  const rows = await db(
    "lyrics_submission_sessions?select=telegram_user_id,chat_id,track_title,artist_name,expires_at&telegram_user_id=eq." +
    u.id + "&chat_id=eq." + chat + "&expires_at=gt." + encodeURIComponent(new Date().toISOString()) + "&limit=1",
  );
  if (!Array.isArray(rows) || !rows.length || !isObj(rows[0])) return false;
  const value = textValue.trim();
  if (/^(لغو|cancel)$/i.test(value)) {
    await db("lyrics_submission_sessions?telegram_user_id=eq." + u.id, { method: "DELETE" });
    await say(chat, t(u, { fa: "ثبت متن لغو شد.", en: "Lyrics submission cancelled." }));
    return true;
  }
  if (value.length < 20) {
    await say(chat, t(u, { fa: "متن خیلی کوتاه است. متن کامل‌تری بفرست یا «لغو» را ارسال کن.", en: "That text is too short. Send a longer text or type “cancel”." }));
    return true;
  }
  if (value.length > 8000) {
    await say(chat, t(u, { fa: "متن بیش از حد طولانی است. لطفاً آن را در حداکثر ۸۰۰۰ نویسه بفرست.", en: "The text is too long. Please keep it under 8,000 characters." }));
    return true;
  }
  const session = rows[0];
  const title = str(session.track_title, 180);
  const artist = str(session.artist_name, 140);
  const signature = lyricsTrackSignature(title, artist);
  const approved = await db("community_lyrics?select=id&track_signature=eq." +
    encodeURIComponent(signature) + "&status=eq.approved&limit=1");
  if (Array.isArray(approved) && approved.length) {
    await db("lyrics_submission_sessions?telegram_user_id=eq." + u.id, { method: "DELETE" });
    await say(chat, t(u, { fa: "✅ برای این آهنگ از قبل متن تأییدشده در مخزن BatMusic وجود دارد.", en: "An approved lyrics entry for this track already exists." }));
    return true;
  }
  await db("community_lyrics", {
    method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      track_signature: signature, track_title: title, artist_name: artist,
      lyrics_text: value, status: "pending", submitted_by_telegram_id: u.id,
      submitted_by_username: u.username || null,
    }),
  });
  await db("lyrics_submission_sessions?telegram_user_id=eq." + u.id, { method: "DELETE" });
  await say(chat, t(u, {
    fa: "✅ متن آهنگ در سرور ذخیره شد و در انتظار بررسی مدیر است. بعد از تأیید، در جست‌وجوی متن آهنگ برای کاربران نمایش داده می‌شود.",
    en: "✅ Lyrics saved on the server and queued for moderator review. Once approved, they will appear in lyrics searches.",
  }));
  return true;
}
async function findApprovedCommunityLyrics(query: string): Promise<Obj | null> {
  const parts = query.split(/\s+-\s+|\s+از\s+/);
  const title = str(parts[0], 180);
  const artist = str(parts.slice(1).join(" "), 140);
  if (!title) return null;
  const signature = lyricsTrackSignature(title, artist);
  const rows = await db("community_lyrics?select=track_title,artist_name,lyrics_text&track_signature=eq." +
    encodeURIComponent(signature) + "&status=eq.approved&limit=1");
  return Array.isArray(rows) && rows.length && isObj(rows[0]) ? rows[0] : null;
}

async function lyrics(chat: number, u: User, query: string, replyToMessageId?: number): Promise<void> {
  if (!query) {
    await say(chat, t(u, { fa: "مثال: /lyrics نام آهنگ - نام خواننده", en: "Example: /lyrics Track name - Artist" }));
    return;
  }
  const communityEntry = await findApprovedCommunityLyrics(query);
  if (communityEntry) {
    const communityText = String(communityEntry.lyrics_text || "");
    const chunks = splitEscapedLyrics(communityText);
    const communityTitle = str(communityEntry.track_title, 180) || query;
    const communityArtist = str(communityEntry.artist_name, 140);
    const heading = "🎵 <b>" + esc(communityTitle) + "</b>" +
      (communityArtist ? " — " + esc(communityArtist) : "") + "\n<i>متن ثبت‌شده در مخزن BatMusic</i>\n\n";
    for (let i = 0; i < chunks.length; i++) {
      await say(chat, (i === 0 ? heading : "") + chunks[i], undefined, i === 0 ? replyToMessageId : undefined);
    }
    return;
  }
  const parts = query.split(/\s+-\s+|\s+از\s+/);
  const trackName = str(parts[0], 120);
  const artistName = parts.length > 1 ? str(parts.slice(1).join(" "), 120) : "";
  const searchRes = await callFunction("bat-lyrics", {
    action: "search", query: query.slice(0, 180), trackName, artistName,
  });
  const candidates = extractLyricsTracks(searchRes);
  const attempts = [
    { trackName, artistName },
    ...candidates.map((item) => ({
      trackName: str(item.trackName, 150),
      artistName: str(item.artistName, 120),
    })),
  ];
  const seen = new Set<string>();
  let foundTitle = trackName || query;
  let foundArtist = artistName;
  let lyricsText = "";
  for (const candidate of attempts) {
    if (!candidate.trackName || !candidate.artistName) continue;
    const key = candidate.trackName.toLocaleLowerCase() + "|" + candidate.artistName.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const licensedText = await findRightsClearedLyrics(candidate.trackName, candidate.artistName);
      if (licensedText) {
        foundTitle = candidate.trackName;
        foundArtist = candidate.artistName;
        lyricsText = licensedText;
        break;
      }
    } catch (error) {
      console.error("[bat-telegram-bot] licensed_lyrics_lookup_failed", {
        reason: error instanceof Error ? error.message.slice(0, 80) : "unknown",
      });
    }
  }

  if (!lyricsText) {
    const googleQuery = [foundTitle, foundArtist].filter(Boolean).join(" - ") || query;
    await sendLyricsGoogleFallback(chat, u, googleQuery, replyToMessageId);
    return;
  }

  const chunks = splitEscapedLyrics(lyricsText);
  const heading = "🎵 <b>" + esc(foundTitle) + "</b>" +
    (foundArtist ? " — " + esc(foundArtist) : "") + "\n\n";
  for (let i = 0; i < chunks.length; i++) {
    await say(chat, (i === 0 ? heading : "") + chunks[i], undefined, i === 0 ? replyToMessageId : undefined);
  }
  try {
    const userId = await linked(u.id);
    if (userId) {
      await awardXP(userId, "bot", "get_lyrics", 5, "get_lyrics:" + crypto.randomUUID(), 2, {
        query: query.slice(0, 180),
        rights_cleared: true,
      });
    }
  } catch {
    console.error("[bat-telegram-bot] lyrics_xp_failed", { telegramUserId: u.id });
  }
}
function isReplyToAudio(message: Message): Message | null {
  const replied = message.reply_to_message;
  if (!replied) return null;
  if (replied.audio || replied.voice || replied.video || replied.video_note || replied.animation) return replied;
  if (replied.document) {
    const name = str(replied.document.file_name, 180).toLowerCase();
    const mime = str(replied.document.mime_type, 80).toLowerCase();
    if (mime.startsWith("audio/") || mime.startsWith("video/") ||
        /\.(mp3|m4a|aac|ogg|opus|flac|wav|wma|mp4|m4v|mov|webm|mkv)$/i.test(name)) return replied;
  }
  return null;
}
function audioFileInfo(message: Message): { fileId: string; fileName: string; mime: string } | null {
  const item = message.audio || message.voice || message.video || message.video_note || message.animation || message.document;
  if (!item) return null;
  const fileId = str(item.file_id, 512);
  if (!fileId) return null;
  const fileName = "file_name" in item ? str(item.file_name, 180) : "";
  const mime = "mime_type" in item ? str(item.mime_type, 100) : "";
  return { fileId, fileName, mime };
}
async function identifyAudioWithAcrCloud(message: Message): Promise<string> {
  const host = getEnv("ACRCLOUD_HOST").trim();
  const accessKey = getEnv("ACRCLOUD_ACCESS_KEY").trim();
  const accessSecret = getEnv("ACRCLOUD_ACCESS_SECRET").trim();
  if (!host || !accessKey || !accessSecret) return "";
  if (!/^[a-z0-9.-]+$/i.test(host)) return "";
  const info = audioFileInfo(message);
  if (!info) return "";
  try {
    const fileInfo = await tg("getFile", { file_id: info.fileId });
    if (!isObj(fileInfo)) return "";
    const filePath = str(fileInfo.file_path, 1024);
    const fileSize = num(fileInfo.file_size, 0);
    // Telegram getFile supports downloads up to 20 MB; ACRCloud samples must be below 5 MB.
    if (!filePath || fileSize <= 0 || fileSize > 5 * 1024 * 1024) return "";
    const fileResponse = await fetchTimeout(
      "https://api.telegram.org/file/bot" + TOKEN + "/" + filePath,
      {},
      12000,
    );
    if (!fileResponse.ok) return "";
    const bytes = new Uint8Array(await fileResponse.arrayBuffer());
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) return "";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const dataType = "audio";
    const stringToSign = "POST\n/v1/identify\n" + accessKey + "\n" + dataType + "\n1\n" + timestamp;
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(accessSecret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"],
    );
    const signatureBytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(stringToSign)));
    let binary = "";
    for (const byte of signatureBytes) binary += String.fromCharCode(byte);
    const signature = btoa(binary);
    const form = new FormData();
    const mime = info.mime || (info.fileName.toLowerCase().endsWith(".mp4") ? "video/mp4" : "application/octet-stream");
    const filename = info.fileName || (message.video || message.video_note || message.animation ? "telegram-video.mp4" : "telegram-audio.bin");
    const sampleBuffer = bytes.slice().buffer as ArrayBuffer;
    form.append("sample", new Blob([sampleBuffer], { type: mime }), filename);
    form.append("access_key", accessKey);
    form.append("sample_bytes", String(bytes.length));
    form.append("timestamp", timestamp);
    form.append("signature", signature);
    form.append("data_type", dataType);
    form.append("signature_version", "1");
    const identifyResponse = await fetchTimeout("https://" + host + "/v1/identify", { method: "POST", body: form }, 14000);
    if (!identifyResponse.ok) return "";
    const result: unknown = await identifyResponse.json().catch(() => null);
    if (!isObj(result) || !isObj(result.metadata) || !Array.isArray(result.metadata.music)) return "";
    const music = result.metadata.music.find(isObj);
    if (!music) return "";
    const title = str(music.title, 150);
    const artists = Array.isArray(music.artists)
      ? music.artists.filter(isObj).map((artist) => str(artist.name, 100)).filter(Boolean).slice(0, 3).join(", ")
      : "";
    return title ? (artists ? title + " - " + artists : title) : "";
  } catch (error) {
    console.error("[bat-telegram-bot] acrcloud_identification_failed", {
      reason: error instanceof Error ? error.message.slice(0, 80) : "unknown",
    });
    return "";
  }
}
function isLyricsRequest(text: string): boolean {
  const value = text.trim().toLowerCase();
  return value.startsWith("متن آهنگ") || value.startsWith("متن اهنگ") || value.startsWith("lyrics") || value.startsWith("/lyrics");
}
function getAudioLyricsQuery(message: Message): string {
  const info = audioFileInfo(message);
  const title = str(message.audio?.title || info?.fileName, 180)
    .replace(/\.(mp3|m4a|aac|ogg|opus|flac|wav|wma|mp4|m4v|mov|webm|mkv)$/i, "").trim();
  const artist = str(message.audio?.performer, 120);
  if (!title || /^(audio|unknown|voice message|audio document|video|video note)$/i.test(title)) {
    return str(message.caption, 250);
  }
  return artist ? title + " - " + artist : title;
}
function isReplyToBatMusicBot(message: Message): boolean {
  const sender = message.reply_to_message?.from;
  return sender?.is_bot === true && (sender.username || "").toLowerCase() === "batmusic_bot";
}

async function aiGroupMusicReply(chat: number, u: User, prompt: string): Promise<void> {
  const userId = await linked(u.id);
  if (!userId) {
    await say(chat, "برای پاسخ هوشمند، ابتدا حساب BatMusic را در گفت‌وگوی خصوصی به ربات متصل کن.");
    return;
  }
  const compactPrompt = prompt.trim().slice(0, 350);
  if (!compactPrompt) return;
  const result = await callFunction("bat-ai", {
    actor_id: "telegram:" + u.id,
    prompt: compactPrompt,
    max_tokens: 96,
    provider: "openrouter",
    model: "openrouter/free",
    system: "You are BatMusic group music assistant. Answer only about the referenced music/audio, in at most one short sentence. If the question is unrelated to music, politely say you only answer music questions. Be concise.",
  });
  const choices = isObj(result) && Array.isArray(result.choices) ? result.choices : [];
  const first = choices[0];
  const content = isObj(first) && isObj(first.message) ? str(first.message.content, 650) : "";
  await say(chat, content || "فعلاً نتونستم درباره این آهنگ پاسخ بدم.");
}

async function ai(chat: number, u: User, prompt: string): Promise<void> {
  const id = await needLink(chat, u);
  if (!id) return;
  if (!prompt.trim()) {
    await say(
      chat,
      t(u, {
        fa: "مثال: /ai چند آهنگ فضایی و شبانه معرفی کن",
        en: "Example: /ai Recommend some space-themed music",
      }),
    );
    return;
  }
  await tg("sendChatAction", { chat_id: chat, action: "typing" });
  const result = await callFunction("bat-ai", {
    actor_id: "telegram:" + u.id,
    prompt: prompt.slice(0, 1200),
    max_tokens: 256,
    provider: "openrouter",
    model: "openrouter/free",
    system: "You are BatAI in BatMusic. Reply in the user's language, accurately and briefly. Never claim actions you did not perform.",
  });
  const choices = isObj(result) && Array.isArray(result.choices) ? result.choices : [];
  const first = choices[0];
  const content = isObj(first) && isObj(first.message) ? str(first.message.content, 3800) : "";
  if (prompt.trim().length >= 4 && content.length > 0) {
    try {
      const userId = await linked(u.id);
      if (userId) await awardXP(userId, "bot", "ask_ai", 5, "ask_ai:" + crypto.randomUUID(), 3, { prompt_length: prompt.length });
    } catch { console.error("[bat-telegram-bot] ai_xp_failed", { telegramUserId: u.id }); }
  }
  await say(
    chat,
    content || t(u, { fa: "هوش مصنوعی موقتاً در دسترس نیست.", en: "AI is temporarily unavailable." }),
  );
}

type PendingPasswordReset = { userId: string; expiresAt: number };
const pendingPasswordResets = new Map<number, PendingPasswordReset>();
function generateTemporaryPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function authAdmin(path: string, method = "GET", body?: Obj): Promise<unknown> {
  const r = await fetchTimeout(URL_BASE + "/auth/v1/admin/" + path.replace(/^\/+/, ""), {
    method,
    headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, 12000);
  const raw = await r.text();
  let data: unknown = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  if (!r.ok) {
    console.error("[bat-telegram-bot] auth_admin_error", { method, status: r.status });
    throw new Error("auth_admin_error");
  }
  return data;
}
async function deleteNewAuthUser(userId: string): Promise<void> {
  if (!isUuid(userId)) return;
  try { await authAdmin("users/" + encodeURIComponent(userId), "DELETE"); }
  catch { console.error("[bat-telegram-bot] auth_cleanup_failed", { userId }); }
}
async function registerTelegramAccount(chat: number, chatType: string, u: User): Promise<void> {
  if (chatType !== "private" || chat !== u.id) {
    await say(chat, t(u, {
      fa: "برای امنیت، ثبت‌نام فقط در گفت‌وگوی خصوصی با ربات امکان‌پذیر است.",
      en: "For security, registration is available only in a private chat with the bot.",
    }));
    return;
  }
  if (await linked(u.id)) {
    await say(chat, t(u, {
      fa: "این حساب تلگرام از قبل به BatMusic متصل است. برای دیدن ایمیل ورود از /credentials استفاده کن.",
      en: "This Telegram account is already linked to BatMusic. Use /credentials to view its login email.",
    }));
    return;
  }
  if (!URL_BASE || !SERVICE) throw new Error("server_not_configured");
  const email = "tg-" + u.id + "@telegram.batmusic.local";
  const password = generateTemporaryPassword();
  const displayName = str(u.first_name, 80) || (u.username ? "@" + u.username : "BatMusic User");
  const username = "tg_" + u.id;
  let createdUserId = "";
  try {
    const created = await authAdmin("users", "POST", {
      email, password, email_confirm: true,
      user_metadata: {
        full_name: displayName, name: displayName,
        telegram_user_id: u.id, telegram_username: u.username || null,
      },
    });
    const authUser = isObj(created) && isObj(created.user) ? created.user : created;
    createdUserId = isObj(authUser) ? str(authUser.id, 64) : "";
    if (!isUuid(createdUserId)) throw new Error("auth_user_create_failed");
    await db("profiles?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: createdUserId, username, display_name: displayName, email }),
    });
    await db("user_settings?on_conflict=user_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        user_id: createdUserId, profile_visibility: true,
        leaderboard_visibility: true, notification_settings: {},
      }),
    });
    const registration = await rpc("telegram_register_account", {
      p_auth_user_id: createdUserId, p_telegram_user_id: u.id,
      p_telegram_username: u.username || null, p_display_name: displayName, p_username: username,
    });
    if (!isObj(registration) || registration.ok !== true) {
      throw new Error("telegram_account_registration_failed");
    }
  } catch (error) {
    if (createdUserId) await deleteNewAuthUser(createdUserId);
    throw error;
  }
  // Rewards are best-effort; registration remains valid if a reward service is temporarily unavailable.
  try {
    await awardXP(createdUserId, "bot", "onboarding", 50, "onboarding", 0, { method: "register" });
    await rpc("complete_telegram_referral", { p_telegram_user_id: u.id, p_invitee_profile_id: createdUserId });
  } catch { console.error("[bat-telegram-bot] registration_rewards_failed", { telegramUserId: u.id }); }
  // Never persist the password. It is delivered only once, in this private chat.
  await sayWithMainReplyKeyboard(chat,
    "✅ <b>حساب BatMusic ساخته و متصل شد.</b>\n\n" +
    "ایمیل ورود: <code>" + esc(email) + "</code>\n" +
    "رمز عبور موقت (فقط همین‌بار):\n<code>" + esc(password) + "</code>\n\n" +
    "این رمز را در جای امن نگه دار. برای تغییر رمز از /reset_password استفاده کن.",
  );
}
async function showCredentials(chat: number, chatType: string, u: User): Promise<void> {
  if (chatType !== "private" || chat !== u.id) {
    await say(chat, t(u, {
      fa: "برای حفظ حریم خصوصی، ایمیل ورود فقط در گفت‌وگوی خصوصی نمایش داده می‌شود.",
      en: "For privacy, login email is shown only in a private chat.",
    }));
    return;
  }
  const userId = await linked(u.id);
  if (!userId || !isUuid(userId)) {
    await say(chat, t(u, {
      fa: "حساب BatMusic متصل نیست. برای ساخت حساب /register یا برای اتصال حساب موجود /link را بفرست.",
      en: "No BatMusic account is linked. Send /register to create one or /link to connect an existing account.",
    }));
    return;
  }
  const result = await authAdmin("users/" + encodeURIComponent(userId), "GET");
  const authUser = isObj(result) && isObj(result.user) ? result.user : result;
  const email = isObj(authUser) ? str(authUser.email, 180) : "";
  if (!email) throw new Error("auth_email_unavailable");
  await say(chat, "📧 <b>ایمیل ورود BatMusic</b>\n<code>" + esc(email) + "</code>");
}
async function requestPasswordReset(chat: number, chatType: string, u: User): Promise<void> {
  if (chatType !== "private" || chat !== u.id) {
    await say(chat, t(u, {
      fa: "برای امنیت، بازنشانی رمز فقط در گفت‌وگوی خصوصی انجام می‌شود.",
      en: "For security, password reset is available only in a private chat.",
    }));
    return;
  }
  const userId = await linked(u.id);
  if (!userId || !isUuid(userId)) {
    await say(chat, t(u, {
      fa: "ابتدا حساب BatMusic را با /register بساز یا با /link متصل کن.",
      en: "First create a BatMusic account with /register or connect one with /link.",
    }));
    return;
  }
  pendingPasswordResets.set(u.id, { userId, expiresAt: Date.now() + 5 * 60 * 1000 });
  await say(chat, t(u, {
    fa: "⚠️ آیا مطمئنی رمز عبور حساب BatMusic بازنشانی شود؟ رمز جدید فقط یک‌بار در همین گفت‌وگوی خصوصی نمایش داده می‌شود.",
    en: "⚠️ Are you sure you want to reset your BatMusic password? The new password will be shown only once in this private chat.",
  }), [[
    { text: t(u, { fa: "بله، بازنشانی رمز", en: "Yes, reset password" }), callback_data: "pwreset:confirm" },
    { text: t(u, { fa: "لغو", en: "Cancel" }), callback_data: "pwreset:cancel" },
  ]]);
}
async function confirmPasswordReset(chat: number, chatType: string, u: User, confirm: boolean): Promise<void> {
  const pending = pendingPasswordResets.get(u.id);
  pendingPasswordResets.delete(u.id);
  if (chatType !== "private" || chat !== u.id) return;
  if (!confirm) {
    await say(chat, t(u, { fa: "بازنشانی رمز لغو شد.", en: "Password reset cancelled." }));
    return;
  }
  if (!pending || pending.expiresAt < Date.now() || !isUuid(pending.userId)) {
    await say(chat, t(u, {
      fa: "درخواست تأیید منقضی شده است. دوباره /reset_password را بفرست.",
      en: "The confirmation expired. Send /reset_password again.",
    }));
    return;
  }
  const currentUserId = await linked(u.id);
  if (currentUserId !== pending.userId) {
    await say(chat, t(u, {
      fa: "اتصال حساب تغییر کرده است. دوباره /reset_password را اجرا کن.",
      en: "The linked account changed. Start again with /reset_password.",
    }));
    return;
  }
  const password = generateTemporaryPassword();
  await authAdmin("users/" + encodeURIComponent(pending.userId), "PUT", { password });
  await say(chat,
    "🔐 <b>رمز عبور BatMusic بازنشانی شد.</b>\n\n" +
    "رمز جدید (فقط همین‌بار):\n<code>" + esc(password) + "</code>\n\n" +
    "آن را در جای امن نگه دار. این رمز در ربات یا پایگاه داده ذخیره نشده است.",
  );
}

async function savePendingReferral(telegramUserId:number, inviterProfileId:string):Promise<void>{
  if(!isUuid(inviterProfileId) || telegramUserId<=0) return;
  const rows=await db("profiles?select=id&id=eq."+encodeURIComponent(inviterProfileId)+"&limit=1");
  if(!Array.isArray(rows)||!rows.length) return;
  const existing=await linked(telegramUserId);
  if(existing) return;
  await db("telegram_referrals?on_conflict=telegram_user_id",{
    method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
    body:JSON.stringify({telegram_user_id:telegramUserId,inviter_profile_id:inviterProfileId}),
  });
}
async function textCommand(chat: number, chatType: string, u: User, text: string, replyToBot: boolean): Promise<void> {
  // Persian Reply Keyboard labels are aliases for existing handlers in private chats only.
  if (chatType === "private" && chat === u.id) {
    switch (text.trim()) {
      case "🎁 هدیه روزانه": await gift(chat, u); return;
      case "🏆 برترین‌ها": await leaderboard(chat, u); return;
      case "🎵 آهنگ‌های من": await tracks(chat, u); return;
      case "📊 امتیاز و استریک":
        if (await needLink(chat, u)) { await showXp(chat, u); await streak(chat, u); }
        return;
      case "🤖 هوش مصنوعی BatAI":
        await say(chat, "🤖 <b>راهنمای BatAI</b>\\nبرای استفاده، روی یکی از پیام‌های خود ربات ریپلای کن و سوالت را بنویس.\\nیا دستور <code>/ai پیشنهاد آهنگ‌های فضایی بده</code> را در پاسخ به پیام ربات بفرست.");
        return;
      case "📜 متن آهنگ": await lyrics(chat, u, ""); return;
      case "👤 حساب و رمز ورود": await showCredentials(chat, chatType, u); return;
      case "🔗 اتصال اکانت": await showAccountConnect(chat, u); return;
      case "❓ راهنما": await help(chat, u); return;
      case "🎧 باز کردن BatMusic": await showMiniAppLaunch(chat); return;
      case "📋 منوها و مینی‌اپ": await showInlineMenu(chat, u); return;
    }
  }
  const match = text.trim().match(/^\/([a-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!match) {
    if (replyToBot && await linked(u.id)) await ai(chat, u, text);
    else if (chatType === "private" && !replyToBot) {
      await say(chat, t(u, { fa: "برای استفاده از BatAI، روی یکی از پیام‌های خود ربات ریپلای کن و سوالت را بنویس.", en: "To use BatAI, reply to one of the bot's messages and type your question." }));
    } else if (replyToBot) {
      await say(
        chat,
        t(u, {
          fa: "برای گفت‌وگوی آزاد ابتدا حساب را متصل کن. /help",
          en: "Link your account to use free AI chat. /help",
        }),
      );
    }
    return;
  }
  const cmd = match[1].toLowerCase();
  const arg = (match[2] || "").trim();
  switch (cmd) {
    case "start":
      if (/^ref_[0-9a-f-]{36}$/i.test(arg)) await savePendingReferral(u.id, arg.slice(4));
      await start(chat, u, true);
      break;
    case "lang":
    case "language":
      await setLangCommand(chat, u, arg);
      break;
    case "help":
      await help(chat, u);
      break;
    case "link":
      await link(chat, u, arg);
      break;
    case "register":
      await registerTelegramAccount(chat, chatType, u);
      break;
    case "credentials":
      await showCredentials(chat, chatType, u);
      break;
    case "reset_password":
      await requestPasswordReset(chat, chatType, u);
      break;
    case "unlink":
      await unlink(chat, u);
      break;
    case "profile":
      await showProfile(chat, u);
      break;
    case "xp":
      await showXp(chat, u);
      break;
    case "premium":
      await premium(chat, u);
      break;
    case "shop":
      await shop(chat, u);
      break;
    case "leaderboard":
      await leaderboard(chat, u);
      break;
    case "gift":
    case "daily":
      await gift(chat, u);
      break;
    case "streak":
      await streak(chat, u);
      break;
    case "tracks":
      await tracks(chat, u);
      break;
    case "search":
      await tracks(chat, u, arg);
      break;
    case "play":
      if (await needLink(chat, u)) await play(chat, u.id, arg, u);
      break;
    case "lyrics":
      await lyrics(chat, u, arg);
      break;
    case "ai":
      if (!replyToBot) {
        await say(chat, t(u, { fa: "برای استفاده از هوش مصنوعی، دستور /ai را در پاسخ به یکی از پیام‌های خود ربات بفرست.", en: "Use /ai as a reply to one of this bot's messages." }));
        return;
      }
      await ai(chat, u, arg);
      break;
    default:
      await say(chat, t(u, { fa: "دستور ناشناس است. /help را بفرست.", en: "Unknown command. Send /help." }));
  }
}

const BROADCAST_ADMIN_ID = 6843837360;
async function handleAdminBroadcast(chatId: number, senderId: number, rawText: string): Promise<boolean> {
  if (senderId !== BROADCAST_ADMIN_ID || chatId !== senderId) return false;
  const text = rawText.trim();
  const createMatch = text.match(/^\/broadcast(?:@\w+)?\s+([\s\S]+)$/i);
  const confirmMatch = text.match(/^\/broadcast_confirm(?:@\w+)?\s+([0-9a-f-]{36})$/i);
  const cancelMatch = text.match(/^\/broadcast_cancel(?:@\w+)?\s+([0-9a-f-]{36})$/i);

  if (createMatch) {
    const messageText = createMatch[1].trim();
    if (!messageText || messageText.length > 4096) {
      await say(chatId, "متن پیام باید بین ۱ تا ۴۰۹۶ کاراکتر باشد.");
      return true;
    }
    const targetCount = await dbCount("telegram_bot_users?select=telegram_user_id&last_chat_type=eq.private");
    if (targetCount < 1) {
      await say(chatId, "هنوز هیچ کاربر چت خصوصی برای ارسال ثبت نشده است.");
      return true;
    }
    const inserted = await db("telegram_broadcast_campaigns", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        created_by: senderId,
        message_text: messageText,
        target_count: targetCount,
        status: "pending",
      }),
    });
    const campaign = Array.isArray(inserted) && isObj(inserted[0]) ? inserted[0] : null;
    const campaignId = campaign ? str(campaign.id, 36) : "";
    if (!campaignId) throw new Error("broadcast_campaign_create_failed");
    await say(chatId,
      "🦇 <b>پیش‌نمایش پیام همگانی</b>\n\n" + esc(messageText) +
      "\n\n👥 مخاطبان فعلی: <b>" + targetCount + "</b>" +
      "\n🆔 شناسه: <code>" + esc(campaignId) + "</code>" +
      "\n\nبرای تأیید ارسال، دستور زیر را بفرست:\n<code>/broadcast_confirm " + esc(campaignId) +
      "</code>\nبرای لغو: <code>/broadcast_cancel " + esc(campaignId) + "</code>");
    return true;
  }

  if (cancelMatch) {
    const campaignId = cancelMatch[1];
    const rows = await db("telegram_broadcast_campaigns?id=eq." + campaignId +
      "&created_by=eq." + senderId + "&status=eq.pending", {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ status: "cancelled" }),
      });
    await say(chatId, Array.isArray(rows) && rows.length
      ? "✅ کمپین ارسال لغو شد."
      : "این کمپین پیدا نشد یا قبلاً وارد مرحله ارسال شده است.");
    return true;
  }

  if (confirmMatch) {
    const campaignId = confirmMatch[1];
    const claimed = await db("telegram_broadcast_campaigns?id=eq." + campaignId +
      "&created_by=eq." + senderId + "&status=eq.pending&select=id,message_text", {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ status: "sending" }),
      });
    const campaign = Array.isArray(claimed) && isObj(claimed[0]) ? claimed[0] : null;
    if (!campaign) {
      await say(chatId, "این کمپین معتبر نیست، قبلاً تأیید شده یا لغو شده است.");
      return true;
    }
    const messageText = str(campaign.message_text, 4096);
    try {
      const recipients = await dbAll(
        "telegram_bot_users?select=telegram_user_id&last_chat_type=eq.private&order=telegram_user_id.asc",
        1000,
      );
      if (recipients.length > 500) {
        await db("telegram_broadcast_campaigns?id=eq." + campaignId, {
          method: "PATCH",
          body: JSON.stringify({ status: "failed" }),
        });
        await say(chatId, "برای ایمنی، هر نوبت حداکثر ۵۰۰ مخاطب پشتیبانی می‌شود. کمپین لغو شد؛ باید ارسال دسته‌ای اضافه شود.");
        return true;
      }
      let sent = 0;
      let failed = 0;
      for (const recipient of recipients) {
        if (!isObj(recipient)) continue;
        const recipientId = num(recipient.telegram_user_id);
        if (!Number.isSafeInteger(recipientId) || recipientId <= 0) continue;
        let status = "failed";
        let errorCode = "telegram_send_failed";
        try {
          const responseTelegram = await fetchTimeout(API + "/sendMessage", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: recipientId,
              text: messageText,
              disable_web_page_preview: true,
            }),
          }, 12000);
          const result = await responseTelegram.json().catch(() => null);
          if (responseTelegram.ok && isObj(result) && result.ok === true) {
            status = "sent";
            errorCode = "";
          } else {
            const description = isObj(result) ? str(result.description, 120) : "";
            errorCode = responseTelegram.status === 403 ? "blocked_or_forbidden" :
              responseTelegram.status === 429 ? "rate_limited" :
              "telegram_http_" + responseTelegram.status;
            if (description.toLowerCase().includes("blocked")) errorCode = "blocked_by_user";
          }
        } catch {
          errorCode = "network_error";
        }
        if (status === "sent") sent++; else failed++;
        try {
          await db("telegram_broadcast_deliveries?on_conflict=campaign_id,telegram_user_id", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify({
              campaign_id: campaignId,
              telegram_user_id: recipientId,
              status,
              error_code: errorCode || null,
            }),
          });
        } catch {
          console.error("[bat-telegram-bot] broadcast_delivery_log_failed", { campaignId, recipientId });
        }
        await sleep(45);
      }
      await db("telegram_broadcast_campaigns?id=eq." + campaignId, {
        method: "PATCH",
        body: JSON.stringify({
          status: "completed",
          target_count: recipients.length,
          success_count: sent,
          failed_count: failed,
          completed_at: new Date().toISOString(),
        }),
      });
      await say(chatId,
        "✅ <b>ارسال همگانی به پایان رسید.</b>\n\n" +
        "👥 مخاطبان: " + recipients.length +
        "\n✅ موفق: " + sent +
        "\n❌ ناموفق: " + failed +
        "\n🆔 کمپین: <code>" + esc(campaignId) + "</code>");
    } catch (error) {
      await db("telegram_broadcast_campaigns?id=eq." + campaignId, {
        method: "PATCH",
        body: JSON.stringify({ status: "failed" }),
      }).catch(() => undefined);
      console.error("[bat-telegram-bot] broadcast_failed", { campaignId, code: error instanceof Error ? error.message : "unknown" });
      await say(chatId, "ارسال کامل نشد و کمپین با وضعیت ناموفق ثبت شد. برای جلوگیری از پیام تکراری، آن را دوباره تأیید نکن.");
    }
    return true;
  }
  if (/^\/broadcast(?:@\w+)?(?:\s|$)/i.test(text)) {
    await say(chatId, "دستورها:\n<code>/broadcast متن پیام</code>\n<code>/broadcast_confirm شناسه</code>\n<code>/broadcast_cancel شناسه</code>");
    return true;
  }
  return false;
}

async function updateHandler(update: Update): Promise<void> {
  try {
    if (update.callback_query) {
      const c = update.callback_query;
      const chat = c.message?.chat.id;
      await answer(c.id);
      if (!chat) return;
      const callbackChat = c.message?.chat;
      const data = str(c.data, 100);

      // The membership button is the only callback allowed to run before the gate.
      if (data === "membership:check") {
        const membership = await checkRequiredMembership(c.from.id);
        await recordTelegramBotUser(c.from, callbackChat?.type || "private", membership);
        if (!membership.ok) {
          await sendMembershipPrompt(chat, c.from, membership.unavailable);
          return;
        }
        await ensureAutomaticTelegramAccount(chat, callbackChat?.type || "private", c.from);
        await say(chat, t(c.from, {
          fa: "✅ عضویت هر دو کانال تأیید شد. حالا می‌توانی از تمام امکانات ربات استفاده کنی.",
          en: "✅ Membership in both channels is verified. You can now use all bot features.",
        }));
        await start(chat, c.from, true);
        return;
      }

      const membership = await checkRequiredMembership(c.from.id);
      await recordTelegramBotUser(c.from, callbackChat?.type || "private", membership);
      if (!membership.ok) {
        await sendMembershipPrompt(chat, c.from, membership.unavailable);
        return;
      }
      await ensureAutomaticTelegramAccount(chat, callbackChat?.type || "private", c.from);
      if (data === "keyboard:show") {
        if (callbackChat?.type === "private" && callbackChat.id === c.from.id) {
          await sayWithMainReplyKeyboard(chat, "⌨️ کیبورد دائمی پایین صفحه دوباره فعال شد.");
        }
        return;
      }
      if (data === "pwreset:confirm" || data === "pwreset:cancel") {
        if (callbackChat) await confirmPasswordReset(chat, callbackChat.type, c.from, data === "pwreset:confirm");
        return;
      }
      if (data.startsWith("lang:")) {
        const chosen = normalizeLang(data.slice(5));
        if (chosen) {
          setUserLang(c.from.id, chosen);
          const updatedUser: User = { ...c.from, language_code: chosen };
          await say(
            chat,
            t(updatedUser, {
              fa: "✅ زبان فارسی انتخاب شد.",
              en: "✅ English selected.",
              es: "✅ Español seleccionado.",
              de: "✅ Deutsch ausgewählt.",
              ar: "✅ تم اختيار العربية.",
            }),
          );
          await start(chat, updatedUser, false);
        }
        return;
      }
      if (data.startsWith("track:")) {
        if (await needLink(chat, c.from)) await play(chat, c.from.id, data.slice(6), c.from);
        return;
      }
      switch (data) {
        case "m:lang":
          await askLanguage(chat, c.from);
          break;
        case "m:profile":
          await showProfile(chat, c.from);
          break;
        case "m:xp":
          await showXp(chat, c.from);
          break;
        case "m:premium":
          await premium(chat, c.from);
          break;
        case "m:shop":
          await shop(chat, c.from);
          break;
        case "m:gift":
          await gift(chat, c.from);
          break;
        case "m:leaderboard":
          await leaderboard(chat, c.from);
          break;
        case "m:tracks":
          await tracks(chat, c.from);
          break;
        default:
          await start(chat, c.from, true);
      }
      return;
    }
    const m = update.message;
    if (!m?.from) return;
    const incomingText = m.text || m.caption || "";
    if (m.chat.type === "group" || m.chat.type === "supergroup") {
      const doc = m.document;
      const isAudioDocument = Boolean(doc && (
        str(doc.mime_type, 80).toLowerCase().startsWith("audio/") ||
        /\\.(mp3|m4a|aac|ogg|opus|flac|wav|wma)$/i.test(str(doc.file_name, 180))
      ));
      if (m.audio || m.voice || isAudioDocument) {
        await ensureAutomaticTelegramAccount(m.chat.id, m.chat.type, m.from, incomingText);
        await saveAudio(m.chat.id, m.from, m);
        return;
      }
      const replied = m.reply_to_message;
      const repliedDoc = replied?.document;
      const repliedAudio = Boolean(replied && (
        replied.audio || replied.voice || (repliedDoc && (
          str(repliedDoc.mime_type, 80).toLowerCase().startsWith("audio/") ||
          /\\.(mp3|m4a|aac|ogg|opus|flac|wav|wma)$/i.test(str(repliedDoc.file_name, 180))
        ))
      ));
      if (incomingText.trim() && isReplyToBatMusicBot(m) && repliedAudio) {
        await aiGroupMusicReply(m.chat.id, m.from, incomingText);
      }
      return;
    }
    if (m.chat.type === "private" && m.chat.id === m.from.id &&
        m.from.id === BROADCAST_ADMIN_ID &&
        await handleAdminBroadcast(m.chat.id, m.from.id, incomingText)) return;
    // Every private-chat interaction (commands, buttons via callbacks, text and media)
    // requires current membership in both channels. Group traffic is left unchanged,
    // except direct replies to the bot which retain the existing gate.
    const isBotReply = isReplyToBatMusicBot(m);
    const isPrivateBotChat = m.chat.type === "private" && m.chat.id === m.from.id;
    const isBotCommand = incomingText.trim().startsWith("/");
    if (isPrivateBotChat || isBotReply || isBotCommand) {
      const membership = await checkRequiredMembership(m.from.id);
      await recordTelegramBotUser(m.from, m.chat.type, membership);
      if (!membership.ok) {
        await sendMembershipPrompt(m.chat.id, m.from, membership.unavailable);
        return;
      }
    }
    await ensureAutomaticTelegramAccount(m.chat.id, m.chat.type, m.from, incomingText);
    if (m.audio || m.voice || m.document) {
      await saveAudio(m.chat.id, m.from, m);
      return;
    }
    if (incomingText && !isLyricsSubmissionCommand(incomingText) &&
        await collectLyricsSubmission(m.chat.id, m.from, incomingText)) return;
    if (isLyricsSubmissionCommand(incomingText)) {
      const submissionAudio = isReplyToAudio(m);
      if (!submissionAudio) {
        await say(m.chat.id, t(m.from, {
          fa: "برای ساخت متن، روی پیام آهنگ ریپلای کن و بنویس: <code>ساخت متن</code>",
          en: "Reply to an audio message and send <code>/submitlyrics</code>.",
        }));
      } else {
        await beginLyricsSubmission(m.chat.id, m.from, submissionAudio, incomingText);
      }
      return;
    }
    const repliedAudio = isReplyToAudio(m);
    if (repliedAudio && isLyricsRequest(incomingText)) {
      await tg("sendChatAction", { chat_id: m.chat.id, action: "typing" }).catch(() => undefined);
      // Prefer audio fingerprint recognition; fall back to Telegram title/performer/filename metadata.
      const identifiedQuery = await identifyAudioWithAcrCloud(repliedAudio);
      const query = identifiedQuery || getAudioLyricsQuery(repliedAudio);
      if (!query) {
        const configured = Boolean(getEnv("ACRCLOUD_HOST") && getEnv("ACRCLOUD_ACCESS_KEY") && getEnv("ACRCLOUD_ACCESS_SECRET"));
        await say(m.chat.id, t(m.from, {
          fa: configured
            ? "🎵 نتوانستم آهنگ را از فایل تشخیص بدهم. لطفاً نسخه واضح‌تر یا کوتاه‌تری بفرست یا نام آهنگ و خواننده را بنویس."
            : "🎵 مشخصات آهنگ در فایل نبود. برای تشخیص خودکار از روی صدا باید سرویس شناسایی موسیقی ACRCloud به کلیدهای سرور متصل شود؛ فعلاً نام آهنگ و خواننده را در ریپلای بنویس.",
          en: configured
            ? "I couldn't identify this audio. Try a clearer/shorter clip or include the title and artist."
            : "The file has no track metadata. Automatic audio recognition needs ACRCloud server credentials; for now, include the title and artist in your reply.",
        }));
        return;
      }
      await lyrics(m.chat.id, m.from, query, m.message_id);
      return;
    }
    if (incomingText) await textCommand(m.chat.id, m.chat.type, m.from, incomingText, isBotReply);
  } catch (error) {
    const code = error instanceof Error ? error.message : "unknown";
    console.error("[bat-telegram-bot] update_failed", { updateId: update.update_id, code: code.slice(0, 80) });
    const chat = update.message?.chat.id || update.callback_query?.message?.chat.id;
    if (chat) {
      try {
        await say(
          chat,
          t(update.message?.from || update.callback_query?.from, {
            fa: "خطایی رخ داد. بعداً دوباره تلاش کن.",
            en: "Something went wrong. Please try again later.",
          }),
        );
      } catch {
        console.error("[bat-telegram-bot] reply_failed", { updateId: update.update_id });
      }
    }
  }
}


type VerifiedMiniAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
};

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes.slice().buffer as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a.toLowerCase());
  const y = new TextEncoder().encode(b.toLowerCase());
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function verifyTelegramInitData(initData: string): Promise<VerifiedMiniAppUser | null> {
  if (!TOKEN || !initData || initData.length > 16384) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }

  const hashValues = params.getAll("hash");
  const authDates = params.getAll("auth_date");
  const userValues = params.getAll("user");
  if (hashValues.length !== 1 || authDates.length !== 1 || userValues.length !== 1) return null;

  const suppliedHash = hashValues[0];
  if (!/^[a-f0-9]{64}$/i.test(suppliedHash)) return null;

  const authDate = Number(authDates[0]);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate <= 0 || authDate > nowSeconds + 60 ||
      nowSeconds - authDate > 86400) {
    return null;
  }

  const entries = Array.from(params.entries()).filter(([key]) => key !== "hash");
  const seen = new Set<string>();
  for (const [key] of entries) {
    if (seen.has(key)) return null;
    seen.add(key);
  }
  entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const dataCheckString = entries.map(([key, value]) => key + "=" + value).join("\n");

  const secretKey = await hmacSha256(new TextEncoder().encode("WebAppData"), TOKEN);
  const calculatedHash = bytesToHex(await hmacSha256(secretKey, dataCheckString));
  if (!constantTimeStringEqual(calculatedHash, suppliedHash)) return null;

  let userData: unknown;
  try {
    userData = JSON.parse(userValues[0]);
  } catch {
    return null;
  }
  if (!isObj(userData)) return null;
  const id = Number(userData.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;

  return {
    id,
    first_name: str(userData.first_name, 128) || undefined,
    last_name: str(userData.last_name, 128) || undefined,
    username: str(userData.username, 64) || undefined,
    language_code: str(userData.language_code, 16) || undefined,
  };
}

async function miniAppRateLimit(telegramUserId: number): Promise<boolean> {
  const allowed = await rpc("telegram_check_rate_limit", {
    p_telegram_user_id: telegramUserId,
    p_limit: 30,
    p_window_seconds: 60,
  });
  return allowed === true;
}

async function miniAppBootstrap(telegramUser: VerifiedMiniAppUser): Promise<Obj> {
  const userId = await linked(telegramUser.id);
  if (!userId) return { ok: false, reason: "not_linked", linked: false };
  const p = await profile(userId);
  if (!p) return { ok: false, reason: "profile_missing" };
  const today = utcDayKey();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  // Load the complete account snapshot in parallel.
  // Optional dashboard sections must not block the core account profile.
  const [claimRows, badgeRows, questRows, rankCount, settingsRows] = await Promise.all([
    db("telegram_daily_claims?select=claim_date,streak_days&telegram_user_id=eq." + telegramUser.id + "&order=claim_date.desc&limit=1").catch(() => []),
    db("user_badges?select=badge_key,xp_awarded,unlocked_at&user_id=eq." + encodeURIComponent(userId)).catch(() => []),
    db("user_daily_quests?select=gift_done,ai_or_lyrics_done,track_done,combo_claimed&user_id=eq." + encodeURIComponent(userId) + "&quest_date=eq." + today + "&limit=1").catch(() => []),
    dbCount("profiles?select=id,user_settings!inner(leaderboard_visibility)&user_settings.leaderboard_visibility=eq.true&or=(xp_total.gt." + num(p.xp_total) + ",and(xp_total.eq." + num(p.xp_total) + ",id.lt." + encodeURIComponent(userId) + "))").catch(() => 0),
    db("user_settings?select=language,leaderboard_visibility,profile_visibility&user_id=eq." + encodeURIComponent(userId) + "&limit=1").catch(() => []),
  ]);
  const lastClaim = Array.isArray(claimRows) && isObj(claimRows[0]) ? claimRows[0] : null;
  const lastClaimDate = lastClaim ? str(lastClaim.claim_date, 10) : "";
  const streakDays = lastClaim && (lastClaimDate === today || lastClaimDate === yesterday) ? num(lastClaim.streak_days) : 0;
  const dailyClaimed = lastClaimDate === today;
  const expiry = str(p.vip_expires_at || p.subscription_expires_at);
  const vipActive = p.is_vip === true && (!expiry || Date.parse(expiry) > Date.now());
  const badgesUnlocked = new Map<string, Obj>((Array.isArray(badgeRows) ? badgeRows : []).filter(isObj).map(x => [str(x.badge_key,64), x] as [string, Obj]));
  const badgeCatalog = [
    { key:"early_bat", title_fa:"خفاش تازه‌وارد", title_en:"Early Bat", xp_reward:20 },
    { key:"streak_3", title_fa:"استریک ۳ روزه", title_en:"3-Day Flame", xp_reward:30 },
    { key:"streak_7", title_fa:"استریک ۷ روزه", title_en:"7-Day Pro", xp_reward:75 },
    { key:"cloud_keeper", title_fa:"کلکسیونر ابری", title_en:"Cloud Keeper", xp_reward:40 },
    { key:"club_1k", title_fa:"باشگاه ۱۰۰۰ XP", title_en:"1K Club", xp_reward:100 },
    { key:"vip_legend", title_fa:"افسانه VIP", title_en:"VIP Legend", xp_reward:150 },
  ];
  const quests = Array.isArray(questRows) && isObj(questRows[0]) ? questRows[0] : {
    gift_done: dailyClaimed, ai_or_lyrics_done:false, track_done:false, combo_claimed:false,
  };
  const setting = Array.isArray(settingsRows) && isObj(settingsRows[0]) ? settingsRows[0] : {};
  // A hidden profile must not show a public rank on the home dashboard.
  const myRank = setting.leaderboard_visibility === false ? 0 : num(rankCount) + 1;
  const xpTotal = num(p.xp_total, num(p.xp));
  const xpBalance = num(p.xp_balance, xpTotal);
  const profileData = {
    id:userId, display_name:str(p.display_name || p.username || telegramUser.first_name || "BatMusic User",80),
    username:str(p.username,64), email:str(p.email,180), avatar_url:str(p.avatar_url,1000), header_url:str(p.header_url,1000),
    followers_count:num(p.followers_count), following_count:num(p.following_count), level:num(p.level,Math.floor(xpTotal/500)+1),
    xp_total:xpTotal, xp_balance:xpBalance, is_vip:vipActive,
    vip_expires_at:expiry || null, equipped_theme:str(p.equipped_theme,64) || "violet",
    equipped_badge:p.equipped_badge || null, my_rank:myRank,
    referral_link:"https://t.me/BatMusic_bot?start=ref_" + userId,
  };
  return {
    ok:true, linked:true, profile:profileData, streak_days:streakDays, daily_claimed:dailyClaimed,
    next_gift_at:dailyClaimed ? new Date(Date.now() + (86400000 - (Date.now()%86400000))).toISOString() : null,
    daily_quests:quests,
    badges:badgeCatalog.map(b => ({...b, unlocked:badgesUnlocked.has(b.key), unlocked_at:badgesUnlocked.get(b.key)?.unlocked_at || null})),
    language:str(setting.language,2)||"fa",
    leaderboard_visible:setting.leaderboard_visibility!==false,
    profile_visible:setting.profile_visibility!==false,
  };
}

async function miniAppClaimGift(telegramUserId: number): Promise<Obj> {
  const userId = await linked(telegramUserId);
  if (!userId) return { ok:false, reason:"not_linked" };
  const result = await rpc("claim_daily_gift_v2", { p_user_id:userId });
  return isObj(result) ? result : { ok:false, reason:"gift_failed" };
}

async function miniAppPlayTrack(telegramUserId: number, body: Obj): Promise<Obj> {
  const userId = await linked(telegramUserId);
  if (!userId) return { ok:false, reason:"not_linked" };
  const trackId = str(body.track_id || body.id,64);
  if (!isUuid(trackId)) return { ok:false, reason:"invalid_track_id" };
  const rows = await db("telegram_user_tracks?select=id,title,artist,media_type,telegram_file_id&telegram_user_id=eq." + telegramUserId + "&id=eq." + encodeURIComponent(trackId) + "&limit=1");
  if (!Array.isArray(rows) || !isObj(rows[0])) return { ok:false, reason:"track_not_found" };
  const track=rows[0]; const fileId=str(track.telegram_file_id,512);
  if(!fileId) return {ok:false,reason:"track_not_found"};
  const mediaType=str(track.media_type,16);
  const method=mediaType==="voice"?"sendVoice":mediaType==="document"?"sendDocument":"sendAudio";
  const mediaField=mediaType==="voice"?"voice":mediaType==="document"?"document":"audio";
  const payload:Obj={chat_id:telegramUserId}; payload[mediaField]=fileId;
  if(mediaType==="audio"){payload.title=str(track.title,64);payload.performer=str(track.artist,64);}
  await tg(method,payload);
  const reward=await rpc("award_play_track_xp",{p_user_id:userId,p_track_id:trackId,p_source:"miniapp"});
  return {ok:true,sent:true,track_id:trackId,xp_awarded:isObj(reward)?num(reward.xp_awarded):0,
    xp_total:isObj(reward)?num(reward.xp_total):undefined,xp_balance:isObj(reward)?num(reward.xp_balance):undefined,
    cooldown:isObj(reward)?reward.cooldown===true:false,cap_reached:isObj(reward)?reward.cap_reached===true:false};
}

async function miniAppAskAi(userId: string, body: Obj): Promise<Obj> {
  const prompt=str(body.prompt,3500);
  if(prompt.length<4) return {ok:false,reason:"prompt_too_short"};
  const mode=str(body.mode,16).toLowerCase();
  const modeHints:Record<string,string>={
    playlist:" The user wants a playlist: answer with a short numbered list of songs (title - artist) and one line on why they fit.",
    analyze:" The user wants a music analysis: discuss structure, instrumentation, mood and lyrical themes briefly, without quoting lyrics.",
    mood:" The user describes a mood: suggest a few fitting songs or genres and explain the match in one or two sentences.",
  };
  const history=(Array.isArray(body.history)?body.history:[]).filter(isObj).slice(-6)
    .map(m=>(str(m.role,8)==="user"?"User: ":"BatAI: ")+str(m.text,500)).filter(line=>line.length>8);
  const fullPrompt=str((history.length?"Previous conversation:\n"+history.join("\n")+"\n\nUser: ":"")+prompt,4000);
  const result=await callFunction("bat-ai",{actor_id:"user:"+userId,prompt:fullPrompt,max_tokens:1024,provider:"auto",
    system:"You are BatAI, the music assistant inside BatMusic. Reply in the user's language. Be helpful, safe, and concise. Never claim to perform actions that were not performed."+(modeHints[mode]||"")});
  let reply="";
  if(isObj(result)){
    const choices=Array.isArray(result.choices)?result.choices:[];
    const first=choices[0];
    reply=(isObj(first)&&isObj(first.message)?str(first.message.content,3800):"") || str(result.reply||result.response||result.message,3800);
  }
  if(!reply) return {ok:false,reason:"ai_unavailable"};
  let reward:Obj={};
  try{reward=await awardXP(userId,"miniapp","ask_ai",5,"ask_ai:"+crypto.randomUUID(),3,{prompt_length:prompt.length});}catch{}
  return {ok:true,reply,xp_awarded:num(reward.xp_awarded),xp_total:reward.xp_total,xp_balance:reward.xp_balance,newly_unlocked_badges:reward.newly_unlocked_badges||[]};
}

async function miniAppGetLyrics(userId: string, body: Obj): Promise<Obj> {
  const artist = str(body.artist || body.artist_name, 120);
  const title = str(body.title || body.track_name, 120);
  if (!title) return { ok: false, reason: "title_required" };
  let result: unknown;
  try {
    result = await callFunction("bat-lyrics", {
      action: "search",
      query: [title, artist].filter(Boolean).join(" "),
      trackName: title,
      artistName: artist,
    });
  } catch {
    return { ok: false, reason: "lyrics_search_unavailable" };
  }
  const sources = isObj(result) && Array.isArray(result.sources) ? result.sources : [];
  const tracks = extractLyricsTracks(result).slice(0, 10);
  if (!sources.length && !tracks.length) return { ok: false, reason: "lyrics_not_found" };
  let reward: Obj = {};
  try {
    reward = await awardXP(userId, "miniapp", "get_lyrics", 5, "get_lyrics:" + crypto.randomUUID(), 2, { artist, title });
  } catch {}
  return {
    ok: true,
    lyrics: "برای مشاهده متن آهنگ، یکی از منابع جست‌وجو را باز کن.",
    sources,
    tracks,
    xp_awarded: num(reward.xp_awarded),
    xp_total: reward.xp_total,
    xp_balance: reward.xp_balance,
    newly_unlocked_badges: reward.newly_unlocked_badges || [],
    lyricsTextIncluded: false,
  };
}

async function miniAppBuyShopItem(telegramUserId: number, body: Obj): Promise<Obj> {
  const userId=await linked(telegramUserId); if(!userId) return {ok:false,reason:"not_linked"};
  const itemId=str(body.item_id||body.id,128); if(!itemId) return {ok:false,reason:"item_id_required"};
  const result=await rpc("purchase_shop_item_atomic",{p_user_id:userId,p_item_id:itemId});
  return isObj(result)?result:{ok:false,reason:"purchase_failed"};
}
async function miniAppSellShopItem(telegramUserId: number, body: Obj): Promise<Obj> {
  const userId = await linked(telegramUserId);
  if (!userId) return { ok: false, reason: "not_linked" };
  const itemId = str(body.item_id || body.id, 128);
  if (!itemId) return { ok: false, reason: "item_id_required" };
  const result = await rpc("sell_shop_item_atomic", { p_user_id: userId, p_item_id: itemId });
  return isObj(result) ? result : { ok: false, reason: "sale_failed" };
}
async function miniAppClaimQuest(telegramUserId:number):Promise<Obj>{
  const userId=await linked(telegramUserId); if(!userId) return {ok:false,reason:"not_linked"};
  const result=await rpc("claim_daily_combo_quest",{p_user_id:userId});
  return isObj(result)?result:{ok:false,reason:"quest_failed"};
}
async function miniAppToggleFavorite(telegramUserId:number,body:Obj):Promise<Obj>{
  const userId=await linked(telegramUserId); if(!userId) return {ok:false,reason:"not_linked"};
  const trackId=str(body.track_id||body.id,64); if(!isUuid(trackId)) return {ok:false,reason:"invalid_track_id"};
  const result=await rpc("toggle_favorite_track",{p_user_id:userId,p_track_id:trackId,p_telegram_user_id:telegramUserId});
  return isObj(result)?result:{ok:false,reason:"favorite_failed"};
}
async function miniAppEquipItem(telegramUserId:number,body:Obj):Promise<Obj>{
  const userId=await linked(telegramUserId); if(!userId) return {ok:false,reason:"not_linked"};
  const itemType=str(body.item_type,16), itemValue=str(body.item_value||body.item_id,128);
  const result=await rpc("equip_user_item",{p_user_id:userId,p_item_type:itemType,p_item_value:itemValue});
  return isObj(result)?result:{ok:false,reason:"equip_failed"};
}
async function miniAppUpdateSettings(telegramUserId:number,body:Obj):Promise<Obj>{
  const userId=await linked(telegramUserId); if(!userId)return {ok:false,reason:"not_linked"};
  const patch:Obj={};
  if(body.language!==undefined){
    const language=str(body.language,2);
    if(language!=="fa"&&language!=="en")return {ok:false,reason:"invalid_language"};
    patch.language=language;
  }
  if(body.leaderboard_visibility!==undefined){
    if(typeof body.leaderboard_visibility!=="boolean")return {ok:false,reason:"invalid_visibility"};
    patch.leaderboard_visibility=body.leaderboard_visibility;
  }
  if(!Object.keys(patch).length)return {ok:false,reason:"no_settings"};
  await db("user_settings?user_id=eq."+encodeURIComponent(userId),{method:"PATCH",body:JSON.stringify(patch)});
  return {ok:true,...patch};
}

async function miniAppXpHistory(telegramUserId:number):Promise<Obj>{
  const userId=await linked(telegramUserId); if(!userId) return {ok:false,reason:"not_linked"};
  const rows=await db("xp_events?select=id,source,action_type,xp_delta,balance_delta,meta,created_at&user_id=eq."+encodeURIComponent(userId)+"&order=created_at.desc&limit=20");
  return {ok:true,events:Array.isArray(rows)?rows:[]};
}

async function miniAppListeningHeartbeat(telegramUserId:number, body:Obj):Promise<Obj>{
  const userId=await linked(telegramUserId);
  if(!userId)return {ok:false,reason:"not_linked"};
  const trackId=str(body.track_id,64),sessionId=str(body.session_id,64),elapsed=num(body.elapsed_sec,-1);
  if(!isUuid(trackId)||!isUuid(sessionId)||!Number.isInteger(elapsed)||elapsed<0||elapsed>86400)
    return {ok:false,reason:"invalid_heartbeat"};
  const result=await rpc("award_telegram_listening_xp",{
    p_user_id:userId,p_telegram_user_id:telegramUserId,p_track_id:trackId,
    p_session_id:sessionId,p_elapsed_sec:elapsed,
  });
  return isObj(result)?result:{ok:false,reason:"heartbeat_failed"};
}

function encodeBase64Url(value:string):string{
  const bytes=new TextEncoder().encode(value);
  let binary="";
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
function decodeBase64Url(value:string):string{
  const normalized=value.replace(/-/g,"+").replace(/_/g,"/");
  const padded=normalized+"=".repeat((4-normalized.length%4)%4);
  const binary=atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
}
async function signStreamTicket(payload:string):Promise<string>{
  return bytesToHex(await hmacSha256(new TextEncoder().encode(TOKEN),"batmusic-stream:"+payload));
}
async function miniAppStreamTicket(telegramUserId:number,body:Obj):Promise<Obj>{
  const userId=await linked(telegramUserId);
  if(!userId)return {ok:false,reason:"not_linked"};
  const trackId=str(body.track_id,64);
  if(!isUuid(trackId))return {ok:false,reason:"invalid_track_id"};
  const rows=await db("telegram_user_tracks?select=id&telegram_user_id=eq."+telegramUserId+"&id=eq."+encodeURIComponent(trackId)+"&limit=1");
  if(!Array.isArray(rows)||!isObj(rows[0]))return {ok:false,reason:"track_not_found"};
  const payload=encodeBase64Url(JSON.stringify({telegram_user_id:telegramUserId,track_id:trackId,exp:Math.floor(Date.now()/1000)+300}));
  const signature=await signStreamTicket(payload);
  const ticket=payload+"."+signature;
  return {ok:true,stream_url:URL_BASE+"/functions/v1/bat-telegram-bot?stream_ticket="+encodeURIComponent(ticket),expires_in:300};
}
async function serveTelegramStream(ticket:string,rangeHeader:string|null):Promise<Response>{
  try{
    const parts=ticket.split(".");
    if(parts.length!==2||parts[0].length>2048||! /^[a-f0-9]{64}$/i.test(parts[1]))return response({ok:false,error:"invalid_stream_ticket"},401);
    const expected=await signStreamTicket(parts[0]);
    if(!constantTimeStringEqual(expected,parts[1]))return response({ok:false,error:"invalid_stream_ticket"},401);
    const data=JSON.parse(decodeBase64Url(parts[0]));
    if(!isObj(data))return response({ok:false,error:"invalid_stream_ticket"},401);
    const telegramUserId=num(data.telegram_user_id),trackId=str(data.track_id,64),expires=num(data.exp);
    if(!Number.isSafeInteger(telegramUserId)||telegramUserId<=0||!isUuid(trackId)||expires<Math.floor(Date.now()/1000)||expires>Math.floor(Date.now()/1000)+360)return response({ok:false,error:"expired_stream_ticket"},401);
    const rows=await db("telegram_user_tracks?select=telegram_file_id,mime_type,media_type&telegram_user_id=eq."+telegramUserId+"&id=eq."+encodeURIComponent(trackId)+"&limit=1");
    if(!Array.isArray(rows)||!isObj(rows[0]))return response({ok:false,error:"track_not_found"},404);
    const fileId=str(rows[0].telegram_file_id,512);
    if(!fileId)return response({ok:false,error:"track_file_missing"},404);
    const fileInfo=await tg("getFile",{file_id:fileId});
    if(!isObj(fileInfo)||!str(fileInfo.file_path,1024))return response({ok:false,error:"telegram_file_unavailable"},502);
    const headers:Record<string,string>={};
    if(rangeHeader&&/^bytes=\d*-\d*(,bytes=\d*-\d*)*$/.test(rangeHeader))headers["Range"]=rangeHeader;
    const upstream=await fetchTimeout("https://api.telegram.org/file/bot"+TOKEN+"/"+str(fileInfo.file_path,1024),{headers},12000);
    if(!upstream.ok&&upstream.status!==206)return response({ok:false,error:"stream_unavailable"},502);
    const outHeaders=new Headers({
      ...CORS_HEADERS,
      "Cache-Control":"private, no-store",
      "Accept-Ranges":"bytes",
      "Content-Type":upstream.headers.get("content-type")||str(rows[0].mime_type,120)||"audio/mpeg",
    });
    for(const name of ["content-length","content-range"]) {
      const value=upstream.headers.get(name);
      if(value)outHeaders.set(name,value);
    }
    outHeaders.set("Access-Control-Expose-Headers","Accept-Ranges, Content-Length, Content-Range");
    return new Response(upstream.body,{status:upstream.status,headers:outHeaders});
  }catch(error){
    console.error("[bat-telegram-bot] stream_proxy_failed",{code:error instanceof Error?error.message.slice(0,80):"unknown"});
    return response({ok:false,error:"stream_unavailable"},502);
  }
}

async function miniAppTracks(telegramUserId:number, knownUserId?:string):Promise<Obj>{
  const userId=knownUserId||await linked(telegramUserId); if(!userId)return {ok:false,reason:"not_linked"};
  const [rows,favorites]=await Promise.all([
    db("telegram_user_tracks?select=id,title,artist,duration,media_type,created_at,telegram_unique_id&telegram_user_id=eq."+telegramUserId+"&order=created_at.desc&limit=100"),
    db("user_favorite_tracks?select=track_id&user_id=eq."+encodeURIComponent(userId)),
  ]);
  const ids=new Set((Array.isArray(favorites)?favorites:[]).filter(isObj).map(x=>str(x.track_id,64)));
  return {ok:true,tracks:(Array.isArray(rows)?rows:[]).filter(isObj).map(x=>({...x,is_favorite:ids.has(str(x.id,64))}))};
}
async function miniAppShop(telegramUserId:number, knownUserId?:string):Promise<Obj>{
  const userId=knownUserId||await linked(telegramUserId); if(!userId)return {ok:false,reason:"not_linked"};
  const [rows,inventory,legacy]=await Promise.all([
    db("shop_items?select=id,category,title_fa,title_en,subtitle_fa,subtitle_en,xp_price,accent_hex,secondary_hex,surface_tint_hex,asset_file,remote_url,tags_fa,tags_en,rarity_fa,rarity_en,is_featured,premium_days,plan_code&order=category.asc&limit=100"),
    db("user_inventory?select=item_id,item_type,expires_at&user_id=eq."+encodeURIComponent(userId)),
    db("user_shop_inventory?select=item_id,xp_paid&user_id=eq."+encodeURIComponent(userId)),
  ]);
  const owned=new Set([
    ...(Array.isArray(inventory)?inventory:[]).filter(isObj).filter(x=>!x.expires_at||Date.parse(str(x.expires_at))>Date.now()).map(x=>str(x.item_id,128)),
    ...(Array.isArray(legacy)?legacy:[]).filter(isObj).map(x=>str(x.item_id,128)),
  ]);
  const paidByItem=new Map((Array.isArray(legacy)?legacy:[]).filter(isObj).map(x=>[str(x.item_id,128),num(x.xp_paid)]));
  const shop=(Array.isArray(rows)?rows:[]).filter(isObj).map(item=>{
    const raw=str(item.category,24).toLowerCase();
    const category=raw==="premium"?"vip":raw==="icon"||raw==="frame"?"badge":raw==="banner"?"theme":raw;
    const isOwned=owned.has(str(item.id,128));
    const sellable=isOwned&&category!=="vip";
    const paid=paidByItem.get(str(item.id,128)) ?? num(item.xp_price);
    return {...item,id:item.id,category,raw_category:raw,icon:category==="vip"?"👑":category==="theme"?"🖼️":"🛡️",
      owned:isOwned,sellable,sell_price:sellable?Math.floor(Math.max(0,paid)*0.5):0,
      desc_fa:str(item.subtitle_fa,500),desc_en:str(item.subtitle_en,500)};
  });
  return {ok:true,shop,owned_themes:["violet",...shop.filter(x=>x.category==="theme"&&x.owned).map(x=>str(x.id,128))],owned_badges:shop.filter(x=>x.category==="badge"&&x.owned).map(x=>str(x.id,128))};
}
async function miniAppLeaderboard(telegramUserId:number, knownUserId?:string, requestedPeriod?:string):Promise<Obj>{
  const period = requestedPeriod === "week" || requestedPeriod === "month" ? requestedPeriod : "all";
  const userId=knownUserId||await linked(telegramUserId)||"";
  const hiddenRows=await dbAll("user_settings?select=user_id&leaderboard_visibility=eq.false&order=user_id.asc");
  const hiddenIds=new Set(hiddenRows.filter(isObj).map(row=>str(row.user_id,64)));
  let profileRows:unknown[]=[];
  const periodTotals=new Map<string,number>();
  if(period==="all"){
    // Keep the all-time query, ordering and 1000-player cap unchanged.
    const rows=await db("profiles?select=id,username,display_name,avatar_url,level,xp_total,xp,is_vip,vip_expires_at,subscription_expires_at,equipped_badge&order=xp_total.desc.nullslast,id.asc&limit=1000");
    profileRows=Array.isArray(rows)?rows.filter(isObj):[];
  }else{
    const totals=await dbAll("xp_leaderboard_periods?select=user_id,xp_total&period=eq."+period+"&order=xp_total.desc,user_id.asc");
    const candidates=totals.filter(isObj)
      .filter(row=>!hiddenIds.has(str(row.user_id,64)))
      .filter(row=>isUuid(str(row.user_id,64))).slice(0,1000);
    for(const row of candidates) periodTotals.set(str(row.user_id,64),num(row.xp_total,0));
    const ids=candidates.map(row=>str(row.user_id,64));
    for(let i=0;i<ids.length;i+=100){
      const chunk=ids.slice(i,i+100);
      const rows=await db("profiles?select=id,username,display_name,avatar_url,level,xp_total,xp,is_vip,vip_expires_at,subscription_expires_at,equipped_badge&id=in."+encodeURIComponent("("+chunk.join(",")+")")+"&limit=100");
      if(Array.isArray(rows))profileRows.push(...rows.filter(isObj));
    }
  }
  const visible=profileRows.filter(isObj).filter(entry=>!hiddenIds.has(str(entry.id,64)));
  const ids=visible.map(entry=>str(entry.id,64)).filter(isUuid);
  const telegramLinked=new Set<string>();
  for(let i=0;i<ids.length;i+=100){
    const chunk=ids.slice(i,i+100);
    if(!chunk.length)continue;
    const rows=await db("telegram_accounts?select=user_id&user_id=in."+encodeURIComponent("("+chunk.join(",")+")")+"&limit=100");
    if(Array.isArray(rows))for(const row of rows.filter(isObj))telegramLinked.add(str(row.user_id,64));
  }
  const leaderboard=visible.map(entry=>{
    const id=str(entry.id,64),expiry=str(entry.vip_expires_at||entry.subscription_expires_at);
    const lifetimeXp=num(entry.xp_total,num(entry.xp));
    const rankedXp=period==="all"?lifetimeXp:(periodTotals.get(id)||0);
    const vipActive=entry.is_vip===true&&(!expiry||Date.parse(expiry)>Date.now());
    const linkedToTelegram=telegramLinked.has(id);
    return {
      id,username:str(entry.username,64),
      display_name:str(entry.display_name||entry.username||"BatMusic User",80),
      avatar_url:str(entry.avatar_url,1000),level:num(entry.level,1),
      xp_total:rankedXp,lifetime_xp_total:lifetimeXp,is_vip:vipActive,
      vip_expires_at:expiry||null,equipped_badge:entry.equipped_badge||null,
      is_telegram_linked:linkedToTelegram,
      platforms:linkedToTelegram?["BatMusic","Telegram"]:["BatMusic"],
      rank:0,
    };
  });
  leaderboard.sort((a,b)=>b.xp_total-a.xp_total||a.id.localeCompare(b.id));
  leaderboard.forEach((entry,index)=>entry.rank=index+1);
  const mine=userId?leaderboard.find(entry=>entry.id===userId):undefined;
  return {ok:true,leaderboard,total_players:leaderboard.length,my_rank:mine?mine.rank:null,updated_at:new Date().toISOString()};
}

async function handleMiniAppRequest(body: Obj): Promise<Response> {
  if(!TOKEN) return response({ok:false,error:"server_not_configured"},503);
  const initData=str(body.init_data||body.initData,16384);
  const telegramUser=await verifyTelegramInitData(initData);
  if(!telegramUser) return response({ok:false,error:"invalid_or_expired_init_data"},401);
  try{if(!await miniAppRateLimit(telegramUser.id)) return response({ok:false,error:"rate_limited"},429);}
  catch{return response({ok:false,error:"temporarily_unavailable"},503);}
  const action=str(body.miniapp_action,40).toLowerCase();
  try{
    switch(action){
      case "link_account": {
        const code = str(body.code, 6);
        if (!/^[0-9]{6}$/.test(code)) {
          return response({ ok: false, reason: "invalid_code_format" }, 400);
        }
        const linkResult = await rpc("telegram_consume_link_code", {
          p_code: code,
          p_telegram_user_id: telegramUser.id,
          p_telegram_username: telegramUser.username || null,
        });
        if (!isObj(linkResult) || linkResult.ok !== true) {
          return response({
            ok: false,
            reason: isObj(linkResult) ? str(linkResult.reason, 80) || "invalid_or_expired_code" : "invalid_or_expired_code",
          });
        }
        try {
          const userId = await linked(telegramUser.id);
          if (userId) {
            await awardXP(userId, "bot", "onboarding", 50, "onboarding", 0, { method: "link" });
            await rpc("complete_telegram_referral", { p_telegram_user_id: telegramUser.id, p_invitee_profile_id: userId });
          }
        } catch {
          console.error("[bat-telegram-bot] miniapp_link_rewards_failed", { telegramUserId: telegramUser.id });
        }
        return response({ ok: true, linked: true });
      }
      case "quick_register": {
        if (await linked(telegramUser.id)) {
          return response({ ok: false, reason: "already_linked" });
        }
        await registerTelegramAccount(telegramUser.id, "private", telegramUser);
        const createdUserId = await linked(telegramUser.id);
        if (!createdUserId) {
          return response({ ok: false, reason: "registration_incomplete" }, 503);
        }
        return response({ ok: true, registered: true });
      }
      case "unlink_account": {
        await db("telegram_accounts?telegram_user_id=eq." + telegramUser.id, { method: "DELETE" });
        return response({ ok: true, unlinked: true });
      }
      case "bootstrap": case "profile": return response(await miniAppBootstrap(telegramUser));
      case "claim_gift": case "claim_daily_gift": return response(await miniAppClaimGift(telegramUser.id));
      case "claim_quest": return response(await miniAppClaimQuest(telegramUser.id));
      case "play_track": return response(await miniAppPlayTrack(telegramUser.id,body));
       case "stream_ticket": return response(await miniAppStreamTicket(telegramUser.id,body));
       case "listening_heartbeat": return response(await miniAppListeningHeartbeat(telegramUser.id,body));
      case "toggle_favorite": return response(await miniAppToggleFavorite(telegramUser.id,body));
      case "ask_ai": {const uid=await linked(telegramUser.id);if(!uid)return response({ok:false,reason:"not_linked"});return response(await miniAppAskAi(uid,body));}
      case "get_lyrics": {const uid=await linked(telegramUser.id);if(!uid)return response({ok:false,reason:"not_linked"});return response(await miniAppGetLyrics(uid,body));}
      case "buy_shop_item": return response(await miniAppBuyShopItem(telegramUser.id,body));
      case "sell_shop_item": return response(await miniAppSellShopItem(telegramUser.id,body));
      case "equip_item": return response(await miniAppEquipItem(telegramUser.id,body));
      case "update_settings": return response(await miniAppUpdateSettings(telegramUser.id,body));
      case "xp_history": return response(await miniAppXpHistory(telegramUser.id));
      case "tracks": return response(await miniAppTracks(telegramUser.id));
      case "shop": return response(await miniAppShop(telegramUser.id));
      case "leaderboard": return response(await miniAppLeaderboard(telegramUser.id,undefined,str(body.period,16)));
      default:return response({ok:false,error:"unsupported_miniapp_action"},400);
    }
  }catch(error){
    const code=error instanceof Error?error.message:"unknown";
    console.error("[bat-telegram-bot] miniapp_action_failed",{action,telegramUserId:telegramUser.id,code:code.slice(0,80)});
    return response({ok:false,error:"temporarily_unavailable"},503);
  }
}

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method === "GET" || req.method === "HEAD") {
    const streamTicket=new URL(req.url).searchParams.get("stream_ticket");
    if(streamTicket)return await serveTelegramStream(streamTicket,req.headers.get("Range"));
    if(req.method==="HEAD")return new Response(null,{status:200,headers:CORS_HEADERS});
    return response({ ok: true, service: "bat-telegram-bot" });
  }
  if (req.method !== "POST") return response({ ok: false, error: "method_not_allowed" }, 405);
  if (!TOKEN || !URL_BASE || !SERVICE) return response({ ok: false, error: "server_not_configured" }, 503);

  let body: unknown;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 1048576) {
      return response({ ok: false, error: "payload_too_large" }, 413);
    }
    body = JSON.parse(raw);
  } catch {
    return response({ ok: false, error: "invalid_json" }, 400);
  }
  if (!isObj(body)) return response({ ok: false, error: "invalid_request_body" }, 400);

  // Mini App requests are authenticated with Telegram initData and must never
  // enter the Telegram webhook update_id handler.
  if (typeof body.miniapp_action === "string") {
    return await handleMiniAppRequest(body);
  }

  // Existing Telegram webhook path: keep the webhook secret and update handling.
  if (SECRET && !secretEqual(req.headers.get("X-Telegram-Bot-Api-Secret-Token") || "", SECRET)) {
    return response({ ok: false, error: "unauthorized" }, 401);
  }
  if (!Number.isSafeInteger(body.update_id)) return response({ ok: false, error: "invalid_update" }, 400);

  const msg = isObj(body.message) ? body.message : null;
  const cb = isObj(body.callback_query) ? body.callback_query : null;
  const from = msg && isObj(msg.from) ? msg.from : cb && isObj(cb.from) ? cb.from : null;
  const tid = from ? num(from.id) : 0;
  if (tid > 0) {
    try {
      const allowed = await rpc("telegram_check_rate_limit", {
        p_telegram_user_id: tid,
        p_limit: 30,
        p_window_seconds: 60,
      });
      if (allowed !== true) return response({ ok: true, rate_limited: true });
    } catch {
      return response({ ok: false, error: "temporarily_unavailable" }, 503);
    }
  }

  const work = updateHandler(body as unknown as Update);
  if (edgeRuntime && typeof edgeRuntime.waitUntil === "function") {
    edgeRuntime.waitUntil(work);
  } else {
    await work;
  }
  return response({ ok: true });
}

if (denoRuntime && typeof denoRuntime.serve === "function") {
  denoRuntime.serve(handleRequest);
}
