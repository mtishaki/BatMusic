/* =========================================================
   BatMusic Telegram Mini App — Interactive Core Engine (v21)
   Security: Zero secrets or Service Role Keys in frontend.
   Auth: Signed Telegram WebApp initData verified server-side.
   XSS-Safe: Strictly uses textContent & DOM APIs (DOM-only rendering).
   ========================================================= */

(() => {
  "use strict";

  const API_URL = "https://cszihnndxnqfkcuynero.supabase.co/functions/v1/bat-telegram-bot";
  const DEFAULT_THEMES = ["violet", "cyan", "gold", "crimson"];

  let tg = window.Telegram?.WebApp || null;
  let hasTelegramInitData = Boolean(typeof tg?.initData === "string" && tg.initData.trim().length > 0);
  let telegramUnsafeUser = tg?.initDataUnsafe?.user || null;

  if (tg) {
    try {
      tg.ready();
      tg.expand();
      if (typeof tg.setHeaderColor === "function") tg.setHeaderColor("#06070d");
      if (typeof tg.setBackgroundColor === "function") tg.setBackgroundColor("#06070d");
    } catch (_) {}
  }

  const savedLang = localStorage.getItem("bat_lang");
  const savedTheme = localStorage.getItem("bat_theme") || "violet";

  const state = {
    lang: savedLang || ((telegramUnsafeUser?.language_code || "fa").startsWith("en") ? "en" : "fa"),
    theme: savedTheme || "violet",
    isTelegram: Boolean(tg),
    hasTelegramInitData,
    isLinked: false,
    profile: null,
    streakDays: 0,
    dailyClaimed: false,
    nextGiftAt: null,
    tracks: [],
    shop: [],
    leaderboard: [],
    leaderboardUpdatedAt: null,
    leaderboardQuery: "",
    favorites: new Set(),
    badges: [],
    dailyQuests: {},
    ownedThemes: ["violet"],
    ownedBadges: [],
    referralLink: "",
    busyTracks: new Set(),
    activeTab: "home",
    trackFilter: "all",
    trackQuery: "",
    shopCategory: "all",
    shopQuery: "",
    shopSort: "featured",
    leaderboardVisible: true,
    selectedShopItem: null,
    // Player state
    currentTrackIndex: -1,
    isPlaying: false,
    progressPct: 0,
    listenSessionId: null,
    listenActiveSeconds: 0,
    listenLastHeartbeat: 0,
    listenXpAwardedForTrack: false,
    // BatAI Studio state
    aiMode: "chat",
    aiHistory: [],
    hasCachedBootstrap: false,
  };

  const AI_MODE_CHIPS = {
    fa: {
      chat: ["بهترین آهنگ‌های شبانه چیه؟ 🌙", "چطور سریع‌تر XP جمع کنم؟ ⚡", "معرفی شاهکار ایرانی ✨", "سبک Synthwave چیه؟ 🎹"],
      playlist: ["پلی‌لیست ۵ تایی رانندگی شبانه 🚗", "پلی‌لیست تمرکز و برنامه‌نویسی 💻", "پلی‌لیست باشگاه و انرژی بالا 🔥", "پلی‌لیست بارانی و آرام 🌧️"],
      analyze: ["تحلیل آهنگ 505 از Arctic Monkeys", "تحلیل حس‌وحال آهنگ تقدیر شادمهر", "مقایسه راک کلاسیک و ایندی", "توضیح ساختار بیت Lo-Fi"],
      mood: ["حالم گرفته، چی گوش بدم؟ 🌧️", "پرانرژی و خوشحالم، آهنگ معرفی کن ⚡", "دنبال آرامش قبل خوابم 🌙", "حس نوستالژی دارم 📼"],
    },
    en: {
      chat: ["Best late-night tracks? 🌙", "How to earn XP faster? ⚡", "Hidden Persian gems ✨", "Explain Synthwave 🎹"],
      playlist: ["5-song night drive playlist 🚗", "Deep focus coding mix 💻", "High-BPM workout playlist 🔥", "Rainy day chill vibes 🌧️"],
      analyze: ["Analyze 505 by Arctic Monkeys", "Breakdown Starlight by Muse", "Compare classic vs indie rock", "How Lo-Fi beats work"],
      mood: ["Feeling reflective, suggest songs 🌧️", "Super hyped, give me bangers ⚡", "Need calm sleep music 🌙", "Nostalgic evening mood 📼"],
    },
  };

  const DICT = {
    fa: {
      brandSub: "دنیای موسیقی تو",
      liveBadge: "متصل",
      previewBadge: "پیش‌نمایش",
      greeting: "خوش برگشتی",
      xpProgress: "پیشرفت تا سطح بعدی",
      xp: "XP کل",
      balance: "قابل خرج",
      streak: "استریک",
      rankPos: "رتبه زنده",
      giftTitle: "هدیه روزانه BatMusic",
      giftDesc: "هر روز هدیه بگیر و استریک را حفظ کن.",
      giftBtn: "🎁 دریافت هدیه امروز (+25 XP)",
      giftClaimed: "✅ هدیه امروز دریافت شد",
      questCardTitle: "📅 مأموریت‌های روزانه",
      questCardSub: "هر ۳ مأموریت را کامل کن و ۳۰ XP اضافه بگیر.",
      questGiftLbl: "دریافت هدیه روزانه",
      questAiLbl: "استفاده از BatAI یا متن آهنگ",
      questTrackLbl: "پخش یا ذخیره آهنگ ابری",
      recentTracksTitle: "🎵 آخرین آهنگ‌های ابری",
      seeAll: "مشاهده همه",
      badgesTitle: "🏅 نشان‌ها و دستاوردها",
      tracksTitle: "کتابخانه ابری تلگرام",
      refresh: "↻ بروزرسانی",
      tracksHint: "فایل صوتی را به @BatMusic_bot بفرست تا اینجا ذخیره و پخش شود (+5 XP برای ۴۵ ثانیه شنیدن).",
      emptyTracks: "هنوز آهنگی در کتابخانه ابری ثبت نشده است. یک فایل صوتی در @BatMusic_bot بفرست!",
      searchPh: "جستجوی نام آهنگ یا خواننده...",
      fltAll: "همه",
      fltFav: "موردعلاقه‌ها",
      fltRecent: "تازه‌ها",
      segAi: "✨ استودیو BatAI",
      segLyrics: "📝 متن آهنگ",
      aiTitle: "دستیار هوشمند BatAI",
      aiSub: "پلی‌لیست هوشمند، تحلیل موسیقی و پاسخ فوری (+5 XP)",
      aiPh: "از BatAI درباره موسیقی بپرس...",
      aiWelcome: "سلام! من BatAI هستم 🦇\nیک حالت انتخاب کن (گفتگو، پلی‌لیست، تحلیل یا حال‌وهوا) و هر سوال موسیقیایی داری بپرس.",
      aiModeChat: "💬 گفتگو",
      aiModePlaylist: "🎵 پلی‌لیست",
      aiModeAnalyze: "🎧 تحلیل",
      aiModeMood: "🎭 حال‌وهوا",
      lyricsTitle: "جستجوی متن آهنگ (BatLyrics)",
      lyricsDesc: "نام آهنگ و خواننده را وارد کن تا منابع ایرانی و خارجی هم‌زمان جست‌وجو شوند.",
      lyricsArtistPh: "نام خواننده (مثلاً: شادمهر عقیلی)",
      lyricsSongPh: "نام آهنگ (مثلاً: تقدیر)",
      lyricsBtn: "🔍 جست‌وجو در منابع",
      copy: "کپی",
      copied: "کپی شد!",
      shopBalLabel: "موجودی قابل خرج",
      shopDaily: "+25 XP روزانه",
      shopCatAll: "همه",
      shopCatExclusive: "⭐ مینی‌اپ",
      shopCatTheme: "تم",
      shopCatBadge: "نشان",
      shopCatVip: "VIP",
      shopCatOwned: "💼 دارایی و فروش",
      shopSearchPh: "جستجوی آیتم...",
      vipPerksTitle: "امکانات VIP",
      vipPerksSub: "هماهنگ در اپلیکیشن، ربات و مینی‌اپ BatMusic",
      vipPerks: [
        "🎧 دسترسی کامل به کتابخانه ابری و پخش مستقیم",
        "✨ استفاده پیشرفته از استودیو BatAI و متن آهنگ",
        "👑 تاج طلایی VIP و جایگاه ویژه در لیدربورد زنده",
        "⚡ همگام‌سازی فوری XP بین اپ BatMusic و تلگرام",
      ],
      rankTitle: "🏆 برترین‌های BatMusic",
      liveLbl: "زنده",
      rankSearchPh: "جستجوی بازیکن در لیدربورد...",
      tabHome: "خانه",
      tabTracks: "کتابخانه",
      tabAi: "BatAI",
      tabShop: "فروشگاه",
      tabRank: "برترین‌ها",
      fpHeader: "در حال پخش از BatMusic",
      fpSend: "✈ ارسال فایل در چت تلگرام",
      fpLyrics: "📝 مشاهده متن این آهنگ",
      settingsTitle: "حساب کاربری و تنظیمات",
      accStatusTitle: "وضعیت اتصال",
      accountSwitchTitle: "اتصال / تغییر حساب (BatMusic یا تلگرام)",
      connectCardTitle: "🔗 اتصال یا ساخت حساب BatMusic",
      connectCardDesc: "اکانت اپلیکیشن BatMusic را با کد ۶ رقمی وصل کن یا با یک لمس اکانت تلگرامی بساز.",
      connectOr: "یا",
      homeLinkBtn: "🔗 اتصال اکانت BatMusic",
      homeQuickRegBtn: "⚡ ورود سریع با اکانت تلگرام (+50 XP)",
      themePickTitle: "تم رنگی مینی‌اپ",
      commandsTitle: "دستورهای سریع ربات",
      forceRefresh: "🔄 همگام‌سازی مجدد داده‌ها",
      openBot: "باز کردن چت @BatMusic_bot",
      buyNow: "خرید با XP",
      equipNow: "تجهیز آیتم",
      notEnoughXp: "موجودی قابل خرج (XP) شما برای این آیتم کافی نیست.",
      sentChatOk: "آهنگ در چت تلگرام ارسال شد!",
      sentChatErr: "ابتدا حساب خود را در تلگرام متصل کنید.",
      previewBannerTitle: "حالت پیش‌نمایش مرورگر",
      previewBannerDesc: "برای اتصال حساب، XP زنده، خرید و فروش و لیدربورد، مینی‌اپ را از داخل @BatMusic_bot باز کن.",
      previewBannerBtn: "باز کردن ربات",
      unlinkedBannerTitle: "اکانتت را متصل کن",
      unlinkedBannerDesc: "از کارت زیر کد ۶ رقمی اپ BatMusic را وارد کن یا با یک لمس اکانت تلگرامی بساز.",
      unlinkedBannerBtn: "تنظیمات حساب",
    },
    en: {
      brandSub: "YOUR MUSIC UNIVERSE",
      liveBadge: "LIVE",
      previewBadge: "PREVIEW",
      greeting: "Welcome back",
      xpProgress: "Progress to next level",
      xp: "Total XP",
      balance: "Spendable",
      streak: "Streak",
      rankPos: "Live Rank",
      giftTitle: "BatMusic Daily Gift",
      giftDesc: "Check in every day, keep your streak alive, and earn XP.",
      giftBtn: "🎁 Claim Daily Gift (+25 XP)",
      giftClaimed: "✅ Today's Gift Claimed",
      questCardTitle: "📅 Daily Quests",
      questCardSub: "Complete all 3 tasks for a +30 XP combo bonus.",
      questGiftLbl: "Claim daily gift",
      questAiLbl: "Use BatAI or Lyrics",
      questTrackLbl: "Play or save a cloud track",
      recentTracksTitle: "🎵 Recent Cloud Tracks",
      seeAll: "See All",
      badgesTitle: "🏅 Badges & Milestones",
      tracksTitle: "Telegram Cloud Library",
      refresh: "↻ Refresh",
      tracksHint: "Forward audio to @BatMusic_bot to store and stream it here (+5 XP after 45s listening).",
      emptyTracks: "No cloud tracks yet. Send an audio file to @BatMusic_bot to build your library!",
      searchPh: "Search tracks or artists...",
      fltAll: "All",
      fltFav: "Favorites",
      fltRecent: "Recent",
      segAi: "✨ BatAI Studio",
      segLyrics: "📝 Lyrics",
      aiTitle: "BatAI Music Studio",
      aiSub: "Smart playlists, music analysis & instant chat (+5 XP)",
      aiPh: "Ask BatAI anything about music...",
      aiWelcome: "Hey! I'm BatAI 🦇\nPick a mode (Chat, Playlist, Analyze, or Mood) and ask me anything about music.",
      aiModeChat: "💬 Chat",
      aiModePlaylist: "🎵 Playlist",
      aiModeAnalyze: "🎧 Analyze",
      aiModeMood: "🎭 Mood",
      lyricsTitle: "BatLyrics Finder",
      lyricsDesc: "Enter a song and artist to search Iranian and international sources.",
      lyricsArtistPh: "Artist (e.g., Arctic Monkeys)",
      lyricsSongPh: "Song title (e.g., 505)",
      lyricsBtn: "🔍 Search Sources",
      copy: "Copy",
      copied: "Copied!",
      shopBalLabel: "Spendable Balance",
      shopDaily: "+25 XP Daily",
      shopCatAll: "All",
      shopCatExclusive: "⭐ Mini App",
      shopCatTheme: "Themes",
      shopCatBadge: "Badges",
      shopCatVip: "VIP",
      shopCatOwned: "💼 Owned & Sell",
      shopSearchPh: "Search items...",
      vipPerksTitle: "BatMusic VIP Benefits",
      vipPerksSub: "Synced seamlessly across BatMusic App, Bot & Mini App",
      vipPerks: [
        "🎧 Unlimited Telegram Cloud Library & direct streaming",
        "✨ Priority BatAI Studio & instant lyrics lookup",
        "👑 Golden VIP crown & featured aura on Live Leaderboard",
        "⚡ Instant XP sync across BatMusic App and Telegram",
      ],
      rankTitle: "🏆 BatMusic Leaderboard",
      liveLbl: "LIVE",
      rankSearchPh: "Search player on leaderboard...",
      tabHome: "Home",
      tabTracks: "Library",
      tabAi: "BatAI",
      tabShop: "Shop",
      tabRank: "Top",
      fpHeader: "Now Playing on BatMusic",
      fpSend: "✈ Send Audio to Telegram Chat",
      fpLyrics: "📝 View Lyrics for Track",
      settingsTitle: "Account & Settings",
      accStatusTitle: "Connection Status",
      accountSwitchTitle: "Connect / Switch Account (BatMusic or Telegram)",
      connectCardTitle: "🔗 Connect or Create BatMusic Account",
      connectCardDesc: "Link your BatMusic App account with a 6-digit code or create a Telegram account in one tap.",
      connectOr: "OR",
      homeLinkBtn: "🔗 Link BatMusic Account",
      homeQuickRegBtn: "⚡ Quick Start with Telegram (+50 XP)",
      themePickTitle: "Mini App Theme",
      commandsTitle: "Quick Bot Commands",
      forceRefresh: "🔄 Sync Data Now",
      openBot: "Open @BatMusic_bot Chat",
      buyNow: "Buy with XP",
      equipNow: "Equip Item",
      notEnoughXp: "Not enough spendable XP for this item.",
      sentChatOk: "Track sent to your Telegram chat!",
      sentChatErr: "Link your account in Telegram first.",
      previewBannerTitle: "Browser Preview Mode",
      previewBannerDesc: "Open from @BatMusic_bot for live XP, Buy/Sell Shop, account sync, and live leaderboard.",
      previewBannerBtn: "Open Bot",
      unlinkedBannerTitle: "Connect Your Account",
      unlinkedBannerDesc: "Enter your 6-digit BatMusic app code below or quick-start with Telegram.",
      unlinkedBannerBtn: "Account Settings",
    },
  };

  const $ = (id) => document.getElementById(id);
  const t = () => DICT[state.lang] || DICT.fa;

  function haptic(type = "light") {
    try {
      if (!tg?.HapticFeedback) return;
      if (["success", "error", "warning"].includes(type)) tg.HapticFeedback.notificationOccurred(type);
      else tg.HapticFeedback.impactOccurred(type);
    } catch (_) {}
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2900);
  }

  function formatDuration(sec = 0) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? "0" : ""}${r}`;
  }

  function trackGradient(seedStr) {
    const palettes = [
      "linear-gradient(135deg,#7c3aed,#2563eb)",
      "linear-gradient(135deg,#db2777,#7c3aed)",
      "linear-gradient(135deg,#0891b2,#4f46e5)",
      "linear-gradient(135deg,#d97706,#dc2626)",
      "linear-gradient(135deg,#059669,#0284c7)",
    ];
    let hash = 0;
    for (let i = 0; i < seedStr.length; i++) hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
    return palettes[Math.abs(hash) % palettes.length];
  }

  function renderGiftCountdown() {
    const el = $("giftCountdown");
    if (!el) return;
    if (!state.dailyClaimed || !state.nextGiftAt) {
      el.textContent = "";
      return;
    }
    const diffMs = Date.parse(state.nextGiftAt) - Date.now();
    if (!Number.isFinite(diffMs) || diffMs <= 0) {
      state.dailyClaimed = false;
      state.nextGiftAt = null;
      el.textContent = "";
      $("giftBtn").disabled = false;
      $("giftBtnText").textContent = t().giftBtn;
      return;
    }
    const totalSec = Math.floor(diffMs / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => (n < 10 ? "0" + n : String(n));
    el.textContent =
      state.lang === "fa"
        ? `⏳ هدیه بعدی تا ${pad(h)}:${pad(m)}:${pad(s)} دیگر`
        : `⏳ Next gift in ${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  // Per-user Stale-While-Revalidate cache
  let bootstrapCacheKey = telegramUnsafeUser?.id ? "bat_bootstrap_v3_" + String(telegramUnsafeUser.id) : "";
  const loadedSections = new Set();
  const sectionLoads = new Map();

  function saveBootstrapCache() {
    if (!bootstrapCacheKey || !state.isTelegram) return;
    try {
      const snapshot = {
        version: 3,
        saved_at: Date.now(),
        linked: state.isLinked,
        profile: state.profile,
        streakDays: state.streakDays,
        dailyClaimed: state.dailyClaimed,
        tracks: state.tracks,
        shop: state.shop,
        leaderboard: state.leaderboard,
        leaderboardUpdatedAt: state.leaderboardUpdatedAt,
        badges: state.badges,
        dailyQuests: state.dailyQuests,
        nextGiftAt: state.nextGiftAt,
        ownedThemes: state.ownedThemes,
        ownedBadges: state.ownedBadges,
        leaderboardVisible: state.leaderboardVisible,
        referralLink: state.referralLink,
        lang: state.lang,
        theme: state.theme,
      };
      const serialized = JSON.stringify(snapshot);
      if (serialized.length <= 900000) localStorage.setItem(bootstrapCacheKey, serialized);
    } catch (_) {}
  }

  function restoreBootstrapCache() {
    if (!bootstrapCacheKey) return false;
    try {
      const raw = localStorage.getItem(bootstrapCacheKey);
      if (!raw) return false;
      const c = JSON.parse(raw);
      if (!c || c.version !== 3 || !c.profile) return false;
      state.isLinked = Boolean(c.linked);
      state.hasCachedBootstrap = true;
      state.profile = c.profile;
      state.streakDays = Number(c.streakDays || 0);
      state.dailyClaimed = Boolean(c.dailyClaimed);
      state.tracks = Array.isArray(c.tracks) ? c.tracks : [];
      state.shop = Array.isArray(c.shop) ? c.shop : [];
      state.leaderboard = Array.isArray(c.leaderboard) ? c.leaderboard : [];
      state.leaderboardUpdatedAt = c.leaderboardUpdatedAt || null;
      state.badges = Array.isArray(c.badges) ? c.badges : [];
      state.dailyQuests = c.dailyQuests || {};
      state.nextGiftAt = c.nextGiftAt || null;
      state.ownedThemes = Array.isArray(c.ownedThemes) ? c.ownedThemes : ["violet"];
      state.ownedBadges = Array.isArray(c.ownedBadges) ? c.ownedBadges : [];
      state.leaderboardVisible = c.leaderboardVisible !== false;
      state.referralLink = c.referralLink || "";
      if (c.lang === "fa" || c.lang === "en") state.lang = c.lang;
      if (c.theme) state.theme = c.theme;
      state.favorites = new Set(state.tracks.filter((x) => x && x.is_favorite).map((x) => String(x.id)));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function callMiniApi(action, payload = {}) {
    const timeoutMs = action === "ask_ai" || action === "get_lyrics" ? 18000 : 8500;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          miniapp_action: action,
          init_data: tg?.initData || "",
          lang: state.lang,
          ...payload,
        }),
      });
      const raw = await res.text();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        data = { ok: false, error: "invalid_json", response_excerpt: raw.slice(0, 200) };
      }
      return { ...data, http_status: res.status, http_ok: res.ok };
    } catch (error) {
      if (error?.name === "AbortError") throw new Error("NETWORK_TIMEOUT_" + timeoutMs);
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  function showNetworkBanner(error) {
    const banner = $("statusBanner");
    banner.classList.remove("hidden");
    banner.classList.add("network-warning");
    const timeout = String(error || "").includes("TIMEOUT");
    $("statusBannerTitle").textContent =
      state.lang === "fa"
        ? timeout ? "اینترنت کند است" : "اتصال به سرور برقرار نشد"
        : timeout ? "Slow network" : "Connection error";
    $("statusBannerDesc").textContent =
      state.lang === "fa"
        ? "در صورت وجود کش، اطلاعات قبلی نمایش داده می‌شود. برای همگام‌سازی دوباره بزن."
        : "Cached data remains visible. Tap Retry to sync live data.";
    $("statusBannerAction").textContent = state.lang === "fa" ? "تلاش دوباره" : "Retry";
    $("statusBannerAction").onclick = () => {
      $("statusBannerAction").disabled = true;
      loadDashboard().finally(() => {
        $("statusBannerAction").disabled = false;
      });
    };
  }

  function applyTheme(themeName, silent = false) {
    const allowed = new Set(state.ownedThemes || ["violet"]);
    const target = themeName || "violet";
    if (target !== "violet" && !allowed.has(target)) {
      if (!silent) {
        showToast(
          state.lang === "fa"
            ? "این تم قفل است؛ ابتدا آن را از فروشگاه با XP باز کن."
            : "This theme is locked. Unlock it in the XP Shop.",
        );
        switchTab("shop");
      }
      return false;
    }
    state.theme = target;
    if (DEFAULT_THEMES.includes(target)) {
      document.documentElement.setAttribute("data-theme", target);
      document.documentElement.style.removeProperty("--accent");
      document.documentElement.style.removeProperty("--accent-2");
    } else {
      document.documentElement.setAttribute("data-theme", "violet");
      const item = (state.shop || []).find((x) => String(x.id) === String(target));
      const safeColor = (v, fb) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : fb);
      document.documentElement.style.setProperty("--accent", safeColor(item?.accent_hex, "#8b5cf6"));
      document.documentElement.style.setProperty("--accent-2", safeColor(item?.secondary_hex, "#38bdf8"));
    }
    localStorage.setItem("bat_theme", state.theme);
    document.querySelectorAll(".swatch").forEach((sw) => {
      const val = sw.dataset.setTheme;
      sw.classList.toggle("active", val === state.theme);
      sw.classList.toggle("locked", val !== "violet" && !allowed.has(val));
    });
    return true;
  }

  function applyLanguage() {
    const d = t();
    document.documentElement.lang = state.lang;
    document.documentElement.dir = state.lang === "fa" ? "rtl" : "ltr";
    localStorage.setItem("bat_lang", state.lang);

    $("langToggle").textContent = state.lang === "fa" ? "EN" : "FA";
    $("brandSub").textContent = d.brandSub;
    $("greetingText").textContent = d.greeting;
    $("xpProgressLabel").textContent = d.xpProgress;
    $("lblXp").textContent = d.xp;
    $("lblBalance").textContent = d.balance;
    $("lblStreak").textContent = d.streak;
    $("lblRankPos").textContent = d.rankPos;

    $("connectCardTitle").textContent = d.connectCardTitle;
    $("connectCardDesc").textContent = d.connectCardDesc;
    $("connectOrLabel").textContent = d.connectOr;
    $("homeLinkSubmitBtn").textContent = d.homeLinkBtn;
    $("homeQuickRegBtn").textContent = d.homeQuickRegBtn;

    $("giftTitle").textContent = d.giftTitle;
    $("giftDesc").textContent = d.giftDesc;
    $("giftBtnText").textContent = state.dailyClaimed ? d.giftClaimed : d.giftBtn;

    $("questCardTitle").textContent = d.questCardTitle;
    $("questCardSub").textContent = d.questCardSub;
    $("questGiftLbl").textContent = d.questGiftLbl;
    $("questAiLbl").textContent = d.questAiLbl;
    $("questTrackLbl").textContent = d.questTrackLbl;

    $("recentTracksTitle").textContent = d.recentTracksTitle;
    $("seeAllTracksBtn").textContent = d.seeAll;
    $("badgesTitle").textContent = d.badgesTitle;

    $("tracksTitle").textContent = d.tracksTitle;
    $("refreshTracksBtn").textContent = d.refresh;
    $("tracksHint").textContent = d.tracksHint;
    $("trackSearchInput").placeholder = d.searchPh;
    $("fltAll").textContent = d.fltAll;
    $("fltFav").textContent = d.fltFav;
    $("fltRecent").textContent = d.fltRecent;

    $("segAiBtn").textContent = d.segAi;
    $("segLyricsBtn").textContent = d.segLyrics;
    $("aiTitle").textContent = d.aiTitle;
    $("aiSub").textContent = d.aiSub;
    $("aiPrompt").placeholder = d.aiPh;
    $("aiModeChat").textContent = d.aiModeChat;
    $("aiModePlaylist").textContent = d.aiModePlaylist;
    $("aiModeAnalyze").textContent = d.aiModeAnalyze;
    $("aiModeMood").textContent = d.aiModeMood;

    $("lyricsTitle").textContent = d.lyricsTitle;
    $("lyricsDesc").textContent = d.lyricsDesc;
    $("lyricsArtist").placeholder = d.lyricsArtistPh;
    $("lyricsSong").placeholder = d.lyricsSongPh;
    $("lyricsSearchBtn").textContent = d.lyricsBtn;

    $("shopBalLabel").textContent = d.shopBalLabel;
    $("shopClaimShortcut").textContent = d.shopDaily;
    $("shopCatAll").textContent = d.shopCatAll;
    $("shopCatExclusive").textContent = d.shopCatExclusive;
    $("shopCatTheme").textContent = d.shopCatTheme;
    $("shopCatBadge").textContent = d.shopCatBadge;
    $("shopCatVip").textContent = d.shopCatVip;
    $("shopCatOwned").textContent = d.shopCatOwned;
    $("shopSearchInput").placeholder = d.shopSearchPh;
    $("vipPerksTitle").textContent = d.vipPerksTitle;
    $("vipPerksSub").textContent = d.vipPerksSub;

    $("rankTitle").textContent = d.rankTitle;
    $("liveBadgeLbl").textContent = d.liveLbl;
    $("rankSearchInput").placeholder = d.rankSearchPh;

    $("tabHome").textContent = d.tabHome;
    $("tabTracks").textContent = d.tabTracks;
    $("tabAi").textContent = d.tabAi;
    $("tabShop").textContent = d.tabShop;
    $("tabRank").textContent = d.tabRank;

    $("fpHeader").textContent = d.fpHeader;
    $("fpSendChatBtn").textContent = d.fpSend;
    $("fpFindLyricsBtn").textContent = d.fpLyrics;
    $("settingsTitle").textContent = d.settingsTitle;
    $("accStatusTitle").textContent = d.accStatusTitle;
    $("accountSwitchTitle").textContent = d.accountSwitchTitle;
    $("themePickTitle").textContent = d.themePickTitle;
    $("commandsTitle").textContent = d.commandsTitle;
    $("forceRefreshBtn").textContent = d.forceRefresh;
    $("openBotLink").textContent = d.openBot;

    renderAiPromptChips();
    renderVipPerks();
    renderAllDynamic();
  }

  function renderProfileAndStats() {
    const d = t();
    const p = state.profile || {};
    const displayName = p.display_name || p.username || "BatMusic";
    const username = p.username ? "@" + p.username : "@BatMusic_bot";
    const xpTotal = Number(p.xp_total || 0);
    const xpBalance = Number(p.xp_balance ?? xpTotal);
    const level = Number(p.level || Math.floor(xpTotal / 500) + 1);
    const isVip = Boolean(p.is_vip);
    const xpInLevel = xpTotal % 500;
    const pct = Math.min(100, Math.round((xpInLevel / 500) * 100));

    $("userName").textContent = displayName;
    $("userHandle").textContent = username;
    $("avatarInitial").textContent = (displayName[0] || "B").toUpperCase();
    $("userLevel").textContent = String(level);
    $("xpProgressNumbers").textContent = `${xpInLevel.toLocaleString()} / 500 XP`;
    $("xpProgressFill").style.width = `${pct}%`;

    $("statXp").textContent = xpTotal.toLocaleString();
    $("statBalance").textContent = xpBalance.toLocaleString();
    $("statStreak").textContent = String(state.streakDays);
    $("statRank").textContent = p.my_rank ? "#" + p.my_rank : "—";
    $("shopXpBalance").textContent = xpBalance.toLocaleString();

    const ownedCount = (state.shop || []).filter((x) => x.owned && x.category !== "vip").length;
    $("shopOwnedSummary").textContent =
      state.lang === "fa"
        ? `${ownedCount} آیتم در کیف شما · قابل تجهیز یا فروش`
        : `${ownedCount} items owned · ready to equip or sell`;

    $("leaderboardVisibilityToggle").checked = state.leaderboardVisible !== false;
    $("vipBadge").textContent = isVip ? "VIP" : "Free";
    $("vipBadge").className = `badge-pill ${isVip ? "badge-vip" : "badge-free"}`;
    $("vipCrown").classList.toggle("hidden", !isVip);
    $("avatarWrap").classList.toggle("is-vip", isVip);

    const srcPill = $("accountSourcePill");
    if (state.isLinked && p.account_source) {
      srcPill.textContent =
        p.account_source === "telegram"
          ? state.lang === "fa" ? "حساب تلگرام" : "Telegram Acc"
          : state.lang === "fa" ? "حساب اپ BatMusic" : "BatMusic App";
      srcPill.classList.remove("hidden");
    } else {
      srcPill.classList.add("hidden");
    }

    $("giftBtn").disabled = state.dailyClaimed || !state.isLinked;
    $("giftBtnText").textContent = state.dailyClaimed ? d.giftClaimed : d.giftBtn;
    renderGiftCountdown();

    // Direct Connect Card on Home (shown cleanly if in Telegram & not yet linked)
    $("accountConnectCard").classList.toggle("hidden", !state.isTelegram || !state.hasTelegramInitData || state.isLinked);
    $("connectAccountBtn").classList.toggle("hidden", !state.isTelegram || !state.hasTelegramInitData || state.isLinked);
    $("unlinkAccountBtn").classList.toggle("hidden", !state.isLinked);
    $("settingsQuickRegBtn").classList.toggle("hidden", state.isLinked);

    const conn = $("connBadge");
    conn.textContent = state.isTelegram ? (state.isLinked ? d.liveBadge : (state.lang === "fa" ? "مهمان" : "GUEST")) : d.previewBadge;
    conn.classList.toggle("preview", !state.isTelegram || !state.isLinked);

    const banner = $("statusBanner");
    if (!state.isTelegram) {
      banner.classList.remove("hidden", "network-warning");
      $("statusBannerTitle").textContent = d.previewBannerTitle;
      $("statusBannerDesc").textContent = d.previewBannerDesc;
      $("statusBannerAction").textContent = d.previewBannerBtn;
      $("statusBannerAction").onclick = () => window.open("https://t.me/BatMusic_bot", "_blank", "noopener");
    } else if (!state.hasTelegramInitData) {
      banner.classList.remove("hidden", "network-warning");
      $("statusBannerTitle").textContent = state.lang === "fa" ? "داده امن تلگرام دریافت نشد" : "Telegram session data missing";
      $("statusBannerDesc").textContent =
        state.lang === "fa"
          ? "مینی‌اپ را از دکمه داخل @BatMusic_bot باز کن تا حسابت شناسایی شود."
          : "Open the Mini App via @BatMusic_bot button to authenticate.";
      $("statusBannerAction").textContent = state.lang === "fa" ? "باز کردن ربات" : "Open Bot";
      $("statusBannerAction").onclick = () => {
        if (tg?.openTelegramLink) tg.openTelegramLink("https://t.me/BatMusic_bot");
        else window.open("https://t.me/BatMusic_bot", "_blank", "noopener");
      };
    } else if (!state.isLinked) {
      banner.classList.add("hidden");
    } else {
      banner.classList.add("hidden");
    }

    const acc = $("accStatusCard");
    acc.textContent = "";
    const l1 = document.createElement("div");
    l1.style.fontWeight = "800";
    l1.textContent = `${displayName} (${username})`;
    const l2 = document.createElement("div");
    l2.className = "muted-text";
    l2.textContent = state.isTelegram
      ? state.isLinked
        ? state.lang === "fa"
          ? "✅ حساب متصل و همگام با سرور BatMusic است."
          : "✅ Linked & synced with BatMusic server."
        : state.lang === "fa"
          ? "⚠️ هنوز متصل نشده؛ از بخش زیر کد اپ را بزن یا اکانت تلگرامی بساز."
          : "⚠️ Not linked yet — enter app code below or quick-register."
      : state.lang === "fa"
        ? "ℹ️ حالت پیش‌نمایش مرورگر"
        : "ℹ️ Browser preview mode";
    acc.append(l1, l2);

    $("accountEmail").textContent = p.email || "—";
    $("accountVipExpiry").textContent = p.vip_expires_at
      ? new Date(p.vip_expires_at).toLocaleString()
      : isVip ? "Active VIP" : "—";
    $("accountXpTotal").textContent = xpTotal.toLocaleString();
    $("accountXpBalance").textContent = xpBalance.toLocaleString();
    $("referralLinkInput").value = p.referral_link || state.referralLink || "";
  }

  function renderBadges() {
    const grid = $("badgesGrid");
    grid.textContent = "";
    const icons = { early_bat: "🦇", streak_3: "🔥", streak_7: "⚡", cloud_keeper: "☁️", club_1k: "💎", vip_legend: "👑" };
    const items = Array.isArray(state.badges) ? state.badges : [];
    let unlocked = 0;
    items.forEach((b) => {
      if (b.unlocked) unlocked++;
      const card = document.createElement("div");
      card.className = `badge-item ${b.unlocked ? "unlocked" : "locked"}`;
      const em = document.createElement("span");
      em.className = "badge-emoji";
      em.textContent = icons[b.key] || "🏅";
      const nm = document.createElement("span");
      nm.className = "badge-name";
      nm.textContent = state.lang === "fa" ? b.title_fa || b.key : b.title_en || b.key;
      const rq = document.createElement("span");
      rq.className = "badge-req mono";
      rq.textContent = (b.unlocked ? "✓ +" : "+") + Number(b.xp_reward || 0) + " XP";
      card.append(em, nm, rq);
      grid.appendChild(card);
    });
    $("badgesCount").textContent = `${unlocked} / ${items.length}`;
  }

  function createTrackRow(track, idx) {
    const row = document.createElement("div");
    const isPlayingThis = state.currentTrackIndex === idx && state.isPlaying;
    row.className = `track-row ${isPlayingThis ? "playing" : ""}`;

    const art = document.createElement("div");
    art.className = "track-art";
    art.style.background = trackGradient(String(track.title || track.id || idx));
    art.textContent = isPlayingThis ? "❚❚" : "▶";
    art.onclick = () => void selectAndPlayTrack(idx);

    const info = document.createElement("div");
    info.className = "track-info";
    info.onclick = () => void selectAndPlayTrack(idx);

    const titleEl = document.createElement("div");
    titleEl.className = "track-title";
    titleEl.textContent = track.title || "Untitled Track";

    const artistEl = document.createElement("div");
    artistEl.className = "track-artist";
    artistEl.textContent = `${track.artist || "Unknown Artist"} • ${formatDuration(track.duration)}`;

    info.append(titleEl, artistEl);

    const actions = document.createElement("div");
    actions.className = "track-actions";

    const isFav = state.favorites.has(String(track.id));
    const favBtn = document.createElement("button");
    favBtn.className = `track-btn ${isFav ? "fav-on" : ""}`;
    favBtn.type = "button";
    favBtn.textContent = isFav ? "♥" : "♡";
    favBtn.dataset.trackId = String(track.id);
    favBtn.onclick = (e) => {
      e.stopPropagation();
      void toggleFavorite(track.id);
    };

    const sendBtn = document.createElement("button");
    sendBtn.className = "track-btn send-chat";
    sendBtn.disabled = state.busyTracks.has(String(track.id));
    sendBtn.type = "button";
    sendBtn.textContent = "✈";
    sendBtn.title = "Send to Telegram chat";
    sendBtn.dataset.trackId = String(track.id);
    sendBtn.onclick = (e) => {
      e.stopPropagation();
      void sendTrackToChat(track);
    };

    actions.append(favBtn, sendBtn);
    row.append(art, info, actions);
    return row;
  }

  function renderTracks() {
    const d = t();
    const listEl = $("tracksList");
    const homeEl = $("homeTracksPreview");
    listEl.textContent = "";
    homeEl.textContent = "";

    if (!state.tracks.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.textContent = d.emptyTracks;
      homeEl.appendChild(emp);
    } else {
      state.tracks.slice(0, 3).forEach((tr, i) => homeEl.appendChild(createTrackRow(tr, i)));
    }

    const q = state.trackQuery.trim().toLowerCase();
    const filtered = state.tracks
      .map((tr, origIdx) => ({ tr, origIdx }))
      .filter(({ tr }) => {
        if (state.trackFilter === "favorites" && !state.favorites.has(String(tr.id))) return false;
        if (q) return `${tr.title || ""} ${tr.artist || ""}`.toLowerCase().includes(q);
        return true;
      });

    const finalItems = state.trackFilter === "recent" ? filtered.slice(0, 5) : filtered;
    if (!finalItems.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.textContent = d.emptyTracks;
      listEl.appendChild(emp);
    } else {
      finalItems.forEach(({ tr, origIdx }) => listEl.appendChild(createTrackRow(tr, origIdx)));
    }
  }

  function renderShop() {
    const grid = $("shopGrid");
    grid.textContent = "";
    const query = String(state.shopQuery || "").trim().toLocaleLowerCase();
    const items = (state.shop || []).filter((it) => {
      if (state.shopCategory === "owned") {
        if (!it.owned || it.category === "vip") return false;
      } else if (state.shopCategory === "exclusive") {
        if (!it.is_miniapp_exclusive) return false;
      } else if (state.shopCategory !== "all") {
        if (String(it.category || "").toLowerCase() !== state.shopCategory) return false;
      }
      if (!query) return true;
      const searchable = [
        it.title_fa, it.title_en, it.desc_fa, it.desc_en, it.rarity_fa, it.rarity_en,
        ...(Array.isArray(it.tags_fa) ? it.tags_fa : []),
        ...(Array.isArray(it.tags_en) ? it.tags_en : []),
      ].join(" ").toLocaleLowerCase();
      return searchable.includes(query);
    });

    items.sort((a, b) => {
      if (state.shopSort === "price_asc") return Number(a.xp_price || 0) - Number(b.xp_price || 0);
      if (state.shopSort === "price_desc") return Number(b.xp_price || 0) - Number(a.xp_price || 0);
      if (state.shopSort === "name") {
        const an = String(state.lang === "fa" ? a.title_fa || a.title_en : a.title_en || a.title_fa);
        const bn = String(state.lang === "fa" ? b.title_fa || b.title_en : b.title_en || b.title_fa);
        return an.localeCompare(bn, state.lang);
      }
      return (
        Number(Boolean(b.is_miniapp_exclusive)) - Number(Boolean(a.is_miniapp_exclusive)) ||
        Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) ||
        Number(a.xp_price || 0) - Number(b.xp_price || 0)
      );
    });

    $("shopResultsCount").textContent =
      state.lang === "fa"
        ? `${items.length} آیتم از ${(state.shop || []).length}`
        : `${items.length} of ${(state.shop || []).length} items`;

    if (!items.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.style.gridColumn = "1 / -1";
      emp.textContent =
        state.shopCategory === "owned"
          ? state.lang === "fa"
            ? "هنوز آیتم قابل فروشی در کیف شما نیست."
            : "No sellable items in your inventory yet."
          : state.lang === "fa"
            ? "آیتمی با این مشخصات پیدا نشد."
            : "No matching items found.";
      grid.appendChild(emp);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "shop-card";

      const media = document.createElement("div");
      media.className = "shop-card-media";
      const imageUrl = String(item.remote_url || "");
      if (/^https:\/\//i.test(imageUrl)) {
        const image = document.createElement("img");
        image.src = imageUrl;
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        image.onerror = () => {
          media.textContent = item.icon || (item.category === "vip" ? "👑" : "🛍️");
          media.classList.add("media-fallback");
        };
        media.appendChild(image);
      } else {
        media.textContent = item.icon || (item.category === "vip" ? "👑" : "🛍️");
        media.classList.add("media-fallback");
        if (item.accent_hex && /^#[0-9a-f]{6}$/i.test(item.accent_hex)) {
          media.style.background = `linear-gradient(135deg, ${item.accent_hex}44, ${item.secondary_hex || item.accent_hex}22)`;
        }
      }

      const title = document.createElement("div");
      title.className = "shop-card-title";
      title.textContent = state.lang === "fa" ? item.title_fa || item.title_en || "Item" : item.title_en || item.title_fa || "Item";

      const desc = document.createElement("div");
      desc.className = "shop-card-desc";
      desc.textContent =
        (state.lang === "fa" ? item.desc_fa || item.rarity_fa : item.desc_en || item.rarity_en) ||
        (state.lang === "fa" ? "آیتم اختصاصی BatMusic" : "Exclusive BatMusic item");

      const top = document.createElement("div");
      top.append(media, title, desc);

      const footer = document.createElement("div");
      footer.className = "shop-card-footer";

      const price = document.createElement("span");
      price.className = "shop-price-pill mono";
      price.textContent = `${Number(item.xp_price || 0).toLocaleString()} XP`;
      footer.appendChild(price);

      if (item.is_miniapp_exclusive) {
        const excl = document.createElement("span");
        excl.className = "shop-exclusive-pill";
        excl.textContent = state.lang === "fa" ? "⭐ مینی‌اپ" : "⭐ Mini App";
        footer.appendChild(excl);
      } else if (item.is_featured) {
        const featured = document.createElement("span");
        featured.className = "shop-featured-pill";
        featured.textContent = state.lang === "fa" ? "ویژه" : "Featured";
        footer.appendChild(featured);
      }

      card.append(top, footer);

      if (item.owned && item.category !== "vip") {
        const owned = document.createElement("div");
        owned.className = "shop-owned-pill";
        owned.textContent = state.lang === "fa" ? "✅ خریداری‌شده · تجهیز / فروش" : "✅ Owned · Equip / Sell";
        card.appendChild(owned);
        if (item.sellable && Number(item.sell_price) > 0) {
          const sellPill = document.createElement("div");
          sellPill.className = "shop-sell-pill mono";
          sellPill.textContent =
            state.lang === "fa"
              ? `💸 ارزش فروش: +${Number(item.sell_price).toLocaleString()} XP`
              : `💸 Sell value: +${Number(item.sell_price).toLocaleString()} XP`;
          card.appendChild(sellPill);
        }
      }

      card.onclick = () => openShopModal(item);
      grid.appendChild(card);
    });
  }

  function renderVipPerks() {
    const ul = $("vipPerksList");
    ul.textContent = "";
    t().vipPerks.forEach((txt) => {
      const li = document.createElement("li");
      li.textContent = txt;
      ul.appendChild(li);
    });
  }

  function renderLeaderboard() {
    const podium = $("podiumWrap");
    const list = $("rankList");
    podium.textContent = "";
    list.textContent = "";

    const allPlayers = Array.isArray(state.leaderboard) ? state.leaderboard : [];
    const q = state.leaderboardQuery.trim().toLocaleLowerCase();
    const filtered = q
      ? allPlayers.filter((u) =>
          `${u.display_name || ""} ${u.username || ""} ${u.equipped_badge || ""}`.toLocaleLowerCase().includes(q),
        )
      : allPlayers;

    $("rankSummary").textContent =
      state.lang === "fa"
        ? `${allPlayers.length.toLocaleString()} بازیکن زنده در سرور`
        : `${allPlayers.length.toLocaleString()} live players on server`;

    if (state.leaderboardUpdatedAt) {
      const dt = new Date(state.leaderboardUpdatedAt);
      $("rankUpdatedAt").textContent = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } else {
      $("rankUpdatedAt").textContent = "";
    }

    const order = [1, 0, 2];
    const medals = ["🥇", "🥈", "🥉"];
    order.forEach((idx) => {
      const u = allPlayers[idx];
      const col = document.createElement("div");
      col.className = `podium-col rank-${idx + 1}`;
      if (!u) {
        col.style.opacity = "0.25";
        podium.appendChild(col);
        return;
      }
      const name = u.display_name || u.username || "Player";
      const med = document.createElement("span");
      med.className = "podium-medal";
      med.textContent = medals[idx];
      const av = document.createElement("div");
      av.className = "podium-avatar";
      if (u.avatar_url && /^https:\/\//i.test(String(u.avatar_url))) {
        const image = document.createElement("img");
        image.src = String(u.avatar_url);
        image.alt = "";
        image.loading = "lazy";
        image.onerror = () => {
          av.textContent = name[0].toUpperCase();
        };
        av.appendChild(image);
      } else {
        av.textContent = name[0].toUpperCase();
      }
      const nm = document.createElement("div");
      nm.className = "podium-name";
      nm.textContent = name;
      const xp = document.createElement("div");
      xp.className = "podium-xp mono";
      xp.textContent = `${Number(u.xp_total || 0).toLocaleString()} XP`;
      col.append(med, av, nm, xp);
      podium.appendChild(col);
    });

    if (!filtered.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.textContent = state.lang === "fa" ? "بازیکنی پیدا نشد." : "No players found.";
      list.appendChild(emp);
    } else {
      const myUser = state.profile?.username;
      filtered.forEach((u, i) => {
        const row = document.createElement("div");
        const isMe = Boolean((state.profile?.id && u.id === state.profile.id) || (myUser && u.username === myUser));
        row.className = `rank-row ${isMe ? "is-me" : ""}`;
        const left = document.createElement("div");
        left.className = "rank-left";
        const num = document.createElement("span");
        num.className = "rank-num mono";
        num.textContent = `#${Number(u.rank || i + 1)}`;
        const details = document.createElement("div");
        details.className = "rank-player-details";
        const nm = document.createElement("span");
        nm.className = "rank-name";
        nm.textContent = `${u.display_name || u.username || "Player"}${u.is_vip ? " 👑" : ""}${u.equipped_badge ? " · " + u.equipped_badge : ""}`;
        const platform = document.createElement("span");
        platform.className = "rank-platform-pill";
        platform.textContent = `Lv ${Number(u.level || 1)} · ${u.is_telegram_linked ? "BatMusic + Telegram" : "BatMusic"}`;
        details.append(nm, platform);
        left.append(num, details);
        const xp = document.createElement("span");
        xp.className = "rank-xp-pill mono";
        xp.textContent = `${Number(u.xp_total || 0).toLocaleString()} XP`;
        row.append(left, xp);
        list.appendChild(row);
      });
    }

    const myRankBar = $("yourRankBar");
    const myRank = Number(state.profile?.my_rank || 0);
    if (myRank > 0) {
      myRankBar.textContent =
        state.lang === "fa"
          ? `رتبه زنده شما: #${myRank} از ${allPlayers.length.toLocaleString()} بازیکن`
          : `Your live rank: #${myRank} of ${allPlayers.length.toLocaleString()} players`;
      myRankBar.classList.remove("hidden");
    } else {
      myRankBar.classList.add("hidden");
    }
  }

  function renderAiPromptChips() {
    const wrap = $("aiPromptChips");
    wrap.textContent = "";
    const langChips = AI_MODE_CHIPS[state.lang] || AI_MODE_CHIPS.fa;
    const chips = langChips[state.aiMode] || langChips.chat;
    chips.forEach((chipText) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "prompt-chip";
      b.textContent = chipText;
      b.onclick = () => {
        $("aiPrompt").value = chipText;
        void submitAiPrompt();
      };
      wrap.appendChild(b);
    });
  }

  function renderChatMessages() {
    const feed = $("aiMessages");
    feed.textContent = "";
    if (!state.aiHistory.length) {
      const wrap = document.createElement("div");
      wrap.className = "bubble-wrap is-ai";
      const welcome = document.createElement("div");
      welcome.className = "bubble bubble-ai";
      welcome.textContent = t().aiWelcome;
      wrap.appendChild(welcome);
      feed.appendChild(wrap);
      return;
    }
    state.aiHistory.forEach((m) => {
      const isUser = m.role === "user";
      const wrap = document.createElement("div");
      wrap.className = `bubble-wrap ${isUser ? "is-user" : "is-ai"}`;
      const div = document.createElement("div");
      div.className = `bubble ${isUser ? "bubble-user" : "bubble-ai"}`;
      if (m.typing) {
        const dots = document.createElement("span");
        dots.className = "typing-dots";
        dots.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
        div.appendChild(dots);
      } else {
        div.textContent = m.text;
      }
      wrap.appendChild(div);
      if (!isUser && !m.typing && m.text) {
        const acts = document.createElement("div");
        acts.className = "bubble-actions";
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "bubble-copy-btn";
        copyBtn.textContent = state.lang === "fa" ? "📋 کپی پاسخ" : "📋 Copy";
        copyBtn.onclick = () => {
          navigator.clipboard?.writeText(m.text);
          showToast(t().copied);
        };
        acts.appendChild(copyBtn);
        wrap.appendChild(acts);
      }
      feed.appendChild(wrap);
    });
    feed.scrollTop = feed.scrollHeight;
  }

  function renderQuests() {
    const q = state.dailyQuests || {};
    $("questGift").checked = Boolean(q.gift_done);
    $("questAi").checked = Boolean(q.ai_or_lyrics_done);
    $("questTrack").checked = Boolean(q.track_done);
    $("claimQuestBtn").disabled =
      !(q.gift_done && q.ai_or_lyrics_done && q.track_done && !q.combo_claimed) || !state.isLinked || !state.isTelegram;
    $("claimQuestBtn").textContent = q.combo_claimed
      ? state.lang === "fa" ? "✅ پاداش امروز دریافت شد" : "✅ Combo bonus claimed"
      : state.lang === "fa" ? "دریافت پاداش ترکیبی +30 XP" : "Claim combo +30 XP";
  }

  function renderAllDynamic() {
    renderProfileAndStats();
    renderBadges();
    renderTracks();
    renderShop();
    renderLeaderboard();
    renderChatMessages();
    renderQuests();
  }

  // =========================================================
  // REAL HTML5 AUDIO PLAYER & ANTI-CHEAT LISTENING HEARTBEAT
  // =========================================================
  const realAudio = new Audio();
  realAudio.preload = "metadata";
  realAudio.referrerPolicy = "no-referrer";
  let heartbeatBusy = false;

  function audioActuallyPlaying() {
    return !realAudio.paused && !realAudio.ended && realAudio.readyState >= 2;
  }

  function updateListenStatusText() {
    const miniLbl = $("miniListenStatus");
    const fpBadge = $("fpListenBadge");
    if (state.listenXpAwardedForTrack) {
      const txt = state.lang === "fa" ? "✅ +5 XP شنیدن این آهنگ ثبت شد" : "✅ +5 Listening XP earned for this track";
      miniLbl.textContent = txt;
      fpBadge.textContent = txt;
    } else if (state.isPlaying) {
      const rem = Math.max(0, 45 - Math.floor(state.listenActiveSeconds));
      const txt =
        rem > 0
          ? state.lang === "fa"
            ? `🎧 پخش زنده · ${rem} ثانیه تا +5 XP`
            : `🎧 Streaming · ${rem}s to +5 XP`
          : state.lang === "fa"
            ? "🎧 در حال ثبت +5 XP..."
            : "🎧 Verifying +5 XP...";
      miniLbl.textContent = txt;
      fpBadge.textContent = txt;
    } else {
      miniLbl.textContent = state.lang === "fa" ? "🎧 پخش مستقیم ابری · +5 XP" : "🎧 Direct Cloud Stream · +5 XP";
      fpBadge.textContent = state.lang === "fa" ? "🎧 پخش مستقیم ابری · پس از ۴۵ ثانیه +5 XP دریافت می‌کنی" : "🎧 Direct Cloud Stream · Earn +5 XP after 45s";
    }
  }

  async function sendListeningHeartbeat(force) {
    const tr = state.tracks[state.currentTrackIndex];
    if (!tr || !state.isTelegram || !state.isLinked || !state.listenSessionId || heartbeatBusy) return;
    const elapsed = Math.floor(state.listenActiveSeconds);
    if (elapsed <= state.listenLastHeartbeat || (!force && elapsed - state.listenLastHeartbeat < 15)) return;
    heartbeatBusy = true;
    try {
      const r = await callMiniApi("listening_heartbeat", {
        track_id: tr.id,
        session_id: state.listenSessionId,
        elapsed_sec: elapsed,
      });
      if (!r?.ok) {
        if (r?.reason === "session_must_start_at_zero") {
          const started = await callMiniApi("listening_heartbeat", {
            track_id: tr.id,
            session_id: state.listenSessionId,
            elapsed_sec: 0,
          });
          if (started?.ok) state.listenLastHeartbeat = 0;
        }
        return;
      }
      state.listenLastHeartbeat = elapsed;
      const xp = Number(r.xp_awarded || 0);
      if (r.ok && xp > 0) {
        state.listenXpAwardedForTrack = true;
        updateListenStatusText();
        showToast(`+${xp} XP · ${state.lang === "fa" ? "پاداش شنیدن آهنگ" : "Listening XP"}`);
        haptic("success");
        await loadDashboard();
      } else if (r.duplicate || r.cap_reached) {
        state.listenXpAwardedForTrack = true;
        updateListenStatusText();
      }
    } catch (_) {
    } finally {
      heartbeatBusy = false;
    }
  }

  function updatePlayerProgress() {
    const tr = state.tracks[state.currentTrackIndex];
    if (!tr) return;
    const total = Number.isFinite(realAudio.duration) && realAudio.duration > 0 ? realAudio.duration : Number(tr.duration || 0);
    const current = Number.isFinite(realAudio.currentTime) ? realAudio.currentTime : 0;
    $("miniProgressFill").style.width = state.progressPct + "%";
    $("fpRange").value = String(Math.floor(state.progressPct));
    $("fpCurrentTime").textContent = formatDuration(current);
    $("fpTotalTime").textContent = formatDuration(total);
  }

  function updatePlayerUI() {
    const tr = state.tracks[state.currentTrackIndex];
    if (!tr) return;
    document.body.classList.add("has-player");
    $("miniPlayer").classList.remove("hidden");

    const grad = trackGradient(String(tr.title || tr.id));
    $("miniCover").style.background = grad;
    $("fpArtwork").style.background = grad;

    $("miniTitle").textContent = tr.title || "Untitled";
    $("miniArtist").textContent = tr.artist || "Unknown";
    $("fpTitle").textContent = tr.title || "Untitled";
    $("fpArtist").textContent = tr.artist || "Unknown";

    const playSym = state.isPlaying ? "❚❚" : "▶";
    $("miniPlayBtn").textContent = playSym;
    $("fpPlayBtn").textContent = playSym;

    $("miniEq").classList.toggle("active", state.isPlaying);
    $("fpVisualizer").classList.toggle("active", state.isPlaying);

    const isFav = state.favorites.has(String(tr.id));
    $("fpFavBtn").textContent = isFav ? "♥" : "♡";
    $("fpFavBtn").style.color = isFav ? "#fb7185" : "";
    updateListenStatusText();
    updatePlayerProgress();
  }

  async function selectAndPlayTrack(idx) {
    if (idx < 0 || idx >= state.tracks.length) return;
    haptic("light");
    if (state.currentTrackIndex === idx && realAudio.src) {
      await togglePlayPause();
      return;
    }
    state.currentTrackIndex = idx;
    state.progressPct = 0;
    state.isPlaying = false;
    state.listenSessionId = typeof crypto?.randomUUID === "function"
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
          const n = Math.floor(Math.random() * 16);
          return (c === "x" ? n : (n & 3) | 8).toString(16);
        });
    state.listenActiveSeconds = 0;
    state.listenLastHeartbeat = 0;
    state.listenXpAwardedForTrack = false;
    realAudio.pause();
    realAudio.removeAttribute("src");
    realAudio.load();
    updatePlayerUI();
    renderTracks();

    try {
      if (!state.isTelegram || !state.hasTelegramInitData) throw new Error("OPEN_FROM_TELEGRAM");
      const ticket = await callMiniApi("stream_ticket", { track_id: state.tracks[idx].id });
      if (!ticket.ok || !ticket.stream_url) throw new Error(ticket.reason || ticket.error || "STREAM_TICKET_FAILED");
      // Start the server-validated listening session at zero before the first timed heartbeat.
      try {
        await callMiniApi("listening_heartbeat", {
          track_id: state.tracks[idx].id,
          session_id: state.listenSessionId,
          elapsed_sec: 0,
        });
      } catch (_) {}
      realAudio.crossOrigin = "anonymous";
      realAudio.src = ticket.stream_url;
      await realAudio.play();
      state.isPlaying = true;
      updatePlayerUI();
      renderTracks();
    } catch (e) {
      state.isPlaying = false;
      updatePlayerUI();
      renderTracks();
      const msg = e instanceof Error ? e.message : "PLAYBACK_FAILED";
      showToast(
        msg === "OPEN_FROM_TELEGRAM"
          ? state.lang === "fa" ? "مینی‌اپ را از داخل تلگرام باز کن." : "Open inside Telegram."
          : state.lang === "fa" ? "خطای پخش مستقیم — از دکمه ✈ برای ارسال در چت استفاده کن." : "Stream error — use ✈ to send to chat.",
      );
    }
  }

  async function togglePlayPause() {
    if (state.currentTrackIndex < 0 && state.tracks.length) {
      await selectAndPlayTrack(0);
      return;
    }
    if (realAudio.paused) {
      if (!realAudio.src) {
        await selectAndPlayTrack(state.currentTrackIndex);
        return;
      }
      try {
        await realAudio.play();
      } catch (_) {
        showToast(state.lang === "fa" ? "برای ادامه دوباره لمس کن." : "Tap again to resume.");
      }
    } else {
      realAudio.pause();
    }
  }

  async function nextTrack() {
    if (!state.tracks.length) return;
    await selectAndPlayTrack((state.currentTrackIndex + 1) % state.tracks.length);
  }

  async function prevTrack() {
    if (!state.tracks.length) return;
    await selectAndPlayTrack((state.currentTrackIndex - 1 + state.tracks.length) % state.tracks.length);
  }

  realAudio.addEventListener("timeupdate", () => {
    if (Number.isFinite(realAudio.duration) && realAudio.duration > 0) {
      state.progressPct = (realAudio.currentTime / realAudio.duration) * 100;
      updatePlayerProgress();
    }
  });
  realAudio.addEventListener("play", () => {
    state.isPlaying = true;
    updatePlayerUI();
    renderTracks();
  });
  realAudio.addEventListener("pause", () => {
    state.isPlaying = false;
    updatePlayerUI();
    renderTracks();
    void sendListeningHeartbeat(true);
  });
  realAudio.addEventListener("ended", () => {
    state.isPlaying = false;
    void sendListeningHeartbeat(true);
    void nextTrack();
  });
  realAudio.addEventListener("error", () => {
    state.isPlaying = false;
    updatePlayerUI();
  });

  setInterval(() => {
    if (audioActuallyPlaying()) {
      state.listenActiveSeconds++;
      updateListenStatusText();
      if (state.listenActiveSeconds - state.listenLastHeartbeat >= 15) {
        void sendListeningHeartbeat(false);
      }
    }
  }, 1000);

  // =========================================================
  // SERVER ACTIONS (ACCOUNT, DASHBOARD, SHOP, LEADERBOARD, AI)
  // =========================================================
  async function loadDashboard() {
    if (!state.isTelegram || !hasTelegramInitData) {
      renderAllDynamic();
      return;
    }
    try {
      const data = await callMiniApi("bootstrap");
      if (!data.ok) {
        const code = data.error || data.reason || "HTTP_" + (data.http_status || 0);
        $("statusBanner").classList.remove("hidden");
        $("statusBannerTitle").textContent = state.lang === "fa" ? "خطای ارتباط با BatMusic" : "BatMusic connection error";
        $("statusBannerDesc").textContent = (state.lang === "fa" ? "کد خطا: " : "Error: ") + code;
        $("statusBannerAction").textContent = state.lang === "fa" ? "تلاش دوباره" : "Retry";
        $("statusBannerAction").onclick = () => void loadDashboard();
        return;
      }

      $("statusBanner").classList.add("hidden");
      $("statusBanner").classList.remove("network-warning");

      state.isLinked = Boolean(data.linked);
      state.leaderboardVisible = data.leaderboard_visible !== false;
      state.profile = data.profile || state.profile;
      state.streakDays = Number(data.streak_days || 0);
      state.dailyClaimed = Boolean(data.daily_claimed);
      state.nextGiftAt = data.next_gift_at || null;
      if (Array.isArray(data.tracks)) state.tracks = data.tracks;
      state.favorites = new Set(state.tracks.filter((x) => x.is_favorite).map((x) => String(x.id)));
      if (Array.isArray(data.shop)) state.shop = data.shop;
      if (Array.isArray(data.leaderboard)) state.leaderboard = data.leaderboard;
      state.leaderboardUpdatedAt = data.leaderboard_updated_at || new Date().toISOString();
      state.badges = Array.isArray(data.badges) ? data.badges : [];
      state.dailyQuests = data.daily_quests || {};
      state.ownedThemes = Array.isArray(data.owned_themes) ? data.owned_themes : ["violet"];
      state.ownedBadges = Array.isArray(data.owned_badges) ? data.owned_badges : [];
      state.referralLink = data.profile?.referral_link || "";
      if (!localStorage.getItem("bat_lang") && (data.language === "en" || data.language === "fa")) {
        state.lang = data.language;
      }
      state.theme = data.profile?.equipped_theme || "violet";

      // Keep optional sections lazy: load the home preview after the core profile is visible.
      loadedSections.clear();
      applyTheme(state.theme, true);
      applyLanguage();
      state.hasCachedBootstrap = true;
      saveBootstrapCache();
      void loadSection("tracks");
    } catch (error) {
      const code = error instanceof Error ? error.message : "NETWORK_ERROR";
      showNetworkBanner(code);
    }
  }

  async function handleLinkWithCode(codeInputId, submitBtnId) {
    if (!state.isTelegram || !hasTelegramInitData) {
      showToast(state.lang === "fa" ? "مینی‌اپ را از داخل تلگرام باز کن." : "Open inside Telegram.");
      return;
    }
    const code = String($(codeInputId).value || "").trim();
    if (!/^[0-9]{6}$/.test(code)) {
      haptic("error");
      showToast(state.lang === "fa" ? "کد اتصال باید دقیقاً ۶ رقم باشد." : "Code must be exactly 6 digits.");
      return;
    }
    const btn = $(submitBtnId);
    btn.disabled = true;
    try {
      const r = await callMiniApi("link_account", { code });
      if (r.ok) {
        $(codeInputId).value = "";
        haptic("success");
        showToast(state.lang === "fa" ? "✅ اکانت BatMusic با موفقیت متصل شد!" : "✅ BatMusic account linked!");
        closeAllModals();
        await loadDashboard();
      } else {
        haptic("warning");
        const reasonMap = {
          telegram_already_linked: state.lang === "fa" ? "این تلگرام قبلاً به حساب دیگری متصل است؛ ابتدا از تنظیمات قطع اتصال کن." : "Telegram already linked; unlink first in Settings.",
          account_already_linked: state.lang === "fa" ? "این حساب BatMusic به تلگرام دیگری متصل است." : "This BatMusic account is linked to another Telegram.",
          invalid_code_format: state.lang === "fa" ? "فرمت کد اشتباه است." : "Invalid code format.",
        };
        showToast(reasonMap[r.reason] || (state.lang === "fa" ? "کد نامعتبر یا منقضی شده است." : "Invalid or expired code."));
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
    } finally {
      btn.disabled = false;
    }
  }

  async function handleQuickRegister(btnId) {
    if (!state.isTelegram || !hasTelegramInitData) {
      showToast(state.lang === "fa" ? "مینی‌اپ را از داخل تلگرام باز کن." : "Open inside Telegram.");
      return;
    }
    const btn = $(btnId);
    btn.disabled = true;
    try {
      const r = await callMiniApi("quick_register");
      if (r.ok) {
        haptic("success");
        showToast(
          state.lang === "fa"
            ? "✅ اکانت تلگرامی BatMusic ساخته شد! رمز ورود به چت ربات ارسال شد."
            : "✅ Telegram BatMusic account created! Credentials sent to bot DM.",
        );
        closeAllModals();
        await loadDashboard();
      } else {
        haptic("warning");
        showToast(r.reason || "Registration failed");
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ساخت حساب" : "Registration error");
    } finally {
      btn.disabled = false;
    }
  }

  async function handleUnlinkAccount() {
    if (!state.isTelegram || !state.isLinked) return;
    const confirmed = window.confirm(
      state.lang === "fa"
        ? "آیا می‌خواهی اتصال فعلی را قطع کنی تا به حساب دیگری وصل شوی؟ آهنگ‌های ابری حفظ می‌شوند."
        : "Unlink current account to switch accounts? Your cloud tracks will be kept.",
    );
    if (!confirmed) return;
    const btn = $("unlinkAccountBtn");
    btn.disabled = true;
    try {
      const r = await callMiniApi("unlink_account");
      if (r.ok) {
        haptic("success");
        showToast(state.lang === "fa" ? "اتصال قطع شد؛ اکنون می‌توانی حساب دیگری وصل کنی." : "Account unlinked. You can link another account now.");
        await loadDashboard();
      } else {
        showToast(r.reason || "Error");
      }
    } catch {
      showToast("Connection error");
    } finally {
      btn.disabled = false;
    }
  }

  async function claimDailyGift() {
    if (!state.isTelegram || !state.isLinked) {
      showToast(state.lang === "fa" ? "ابتدا اکانتت را متصل کن." : "Link your account first.");
      return;
    }
    const btn = $("giftBtn");
    btn.disabled = true;
    try {
      const r = await callMiniApi("claim_gift");
      if (r.ok) {
        state.dailyClaimed = true;
        haptic("success");
        showToast(`+${Number(r.xp_awarded || 25)} XP 🎉`);
        await loadDashboard();
      } else {
        showToast(
          r.reason === "already_claimed"
            ? state.lang === "fa" ? "هدیه امروز قبلاً دریافت شده است." : "Already claimed today."
            : r.reason || "Error",
        );
        await loadDashboard();
      }
    } catch {
      showToast("Connection error");
    } finally {
      btn.disabled = state.dailyClaimed;
    }
  }

  async function claimDailyQuest() {
    if (!state.isTelegram || !state.isLinked) return showToast(state.lang === "fa" ? "ابتدا اکانت را متصل کن." : "Link account first.");
    const btn = $("claimQuestBtn");
    btn.disabled = true;
    try {
      const r = await callMiniApi("claim_quest");
      if (r.ok) {
        haptic("success");
        showToast(`+${r.xp_awarded || 30} XP 🔥`);
        await loadDashboard();
      } else {
        showToast(r.reason || "Quest incomplete");
      }
    } catch {
      showToast("Connection error");
    } finally {
      renderQuests();
    }
  }

  async function toggleFavorite(trackId) {
    haptic("light");
    if (!state.isTelegram || !state.isLinked) {
      showToast(state.lang === "fa" ? "برای ذخیره علاقه‌مندی، اکانت را متصل کن." : "Link your account to sync favorites.");
      return;
    }
    const key = String(trackId);
    try {
      const result = await callMiniApi("toggle_favorite", { track_id: key });
      if (!result.ok) throw new Error(result.reason || "favorite_failed");
      if (result.is_favorite) state.favorites.add(key);
      else state.favorites.delete(key);
      state.tracks = state.tracks.map((tr) => (String(tr.id) === key ? { ...tr, is_favorite: result.is_favorite } : tr));
      renderTracks();
      updatePlayerUI();
    } catch {
      showToast(state.lang === "fa" ? "ذخیره علاقه‌مندی انجام نشد." : "Could not update favorite.");
    }
  }

  async function sendTrackToChat(track) {
    if (!state.isTelegram || !state.isLinked) {
      showToast(t().sentChatErr);
      return;
    }
    const key = String(track.id);
    if (state.busyTracks.has(key)) return;
    state.busyTracks.add(key);
    document.querySelectorAll(`[data-track-id="${CSS.escape(key)}"]`).forEach((b) => (b.disabled = true));
    try {
      const r = await callMiniApi("play_track", { track_id: track.id });
      if (r.ok) {
        haptic("success");
        showToast(r.xp_awarded > 0 ? `+${r.xp_awarded} XP · ${t().sentChatOk}` : t().sentChatOk);
      } else {
        showToast(r.reason || r.error || "Error");
      }
      await loadDashboard();
    } catch {
      showToast("Connection error");
    } finally {
      state.busyTracks.delete(key);
      document.querySelectorAll(`[data-track-id="${CSS.escape(key)}"]`).forEach((b) => (b.disabled = false));
    }
  }

  async function submitAiPrompt() {
    const input = $("aiPrompt");
    const q = input.value.trim();
    if (q.length < 2) return;
    const btn = $("aiSendBtn");
    if (btn) btn.disabled = true;
    haptic("light");
    input.value = "";

    const historySnapshot = state.aiHistory.filter((m) => !m.typing).slice(-6);
    state.aiHistory.push({ role: "user", text: q });
    state.aiHistory.push({ role: "ai", text: "", typing: true });
    renderChatMessages();

    if (!state.isTelegram || !state.isLinked) {
      state.aiHistory[state.aiHistory.length - 1] = {
        role: "ai",
        text:
          state.lang === "fa"
            ? "برای گفت‌وگوی زنده با BatAI، ابتدا از تب خانه اکانتت را متصل کن یا اکانت تلگرامی بساز."
            : "Link or create your BatMusic account on the Home tab to chat live with BatAI.",
      };
      renderChatMessages();
      if (btn) btn.disabled = false;
      return;
    }

    try {
      const r = await callMiniApi("ask_ai", { prompt: q, mode: state.aiMode, history: historySnapshot });
      state.aiHistory[state.aiHistory.length - 1] = {
        role: "ai",
        text: r.reply || r.error || (state.lang === "fa" ? "پاسخی دریافت نشد." : "No reply received."),
      };
      renderChatMessages();
      if (Number(r.xp_awarded) > 0) {
        showToast(`+${r.xp_awarded} XP · BatAI`);
        await loadDashboard();
      }
    } catch {
      state.aiHistory[state.aiHistory.length - 1] = {
        role: "ai",
        text: state.lang === "fa" ? "خطا در ارتباط با سرور BatAI؛ دوباره تلاش کن." : "Connection error with BatAI. Please retry.",
      };
      renderChatMessages();
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function searchLyrics(e) {
    if (e) e.preventDefault();
    const artist = $("lyricsArtist").value.trim();
    const song = $("lyricsSong").value.trim();
    if (!song || !artist) return;
    const btn = $("lyricsSearchBtn");
    btn.disabled = true;
    const box = $("lyricsResultBox");
    const sourceBox = $("lyricsSources");
    box.classList.remove("hidden");
    $("lyricsResultTitle").textContent = [artist, song].join(" — ");
    $("lyricsResultText").textContent = "⏳ ...";
    sourceBox.textContent = "";
    if (!state.isTelegram || !state.isLinked) {
      $("lyricsResultText").textContent =
        state.lang === "fa" ? "ابتدا اکانت BatMusic را متصل کن." : "Connect your BatMusic account first.";
      btn.disabled = false;
      return;
    }
    try {
      const r = await callMiniApi("get_lyrics", { artist, title: song });
      $("lyricsResultText").textContent = r.lyrics || (state.lang === "fa" ? "منبعی پیدا نشد." : "No sources found.");
      const sources = Array.isArray(r.sources) ? r.sources : [];
      for (const source of sources) {
        const url = String(source?.url || "");
        if (!url.startsWith("https://www.google.com/search?")) continue;
        const link = document.createElement("a");
        link.className = "lyrics-source-link";
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = String(source.name || "Search source");
        sourceBox.appendChild(link);
      }
      if (!sourceBox.childElementCount) {
        $("lyricsResultText").textContent = state.lang === "fa"
          ? "نتیجه مستقیمی پیدا نشد؛ دوباره با نام دقیق‌تر امتحان کن."
          : "No direct result. Try a more exact title.";
      }
      if (Number(r.xp_awarded) > 0) {
        showToast(`+${r.xp_awarded} XP`);
        await loadDashboard();
      }
    } catch {
      $("lyricsResultText").textContent = state.lang === "fa" ? "خطای اتصال" : "Connection error.";
    } finally {
      btn.disabled = false;
    }
  }

  function openShopModal(item) {
    haptic("light");
    state.selectedShopItem = item;
    const preview = $("shopModalIcon");
    preview.textContent = "";
    preview.classList.add("has-preview");
    const imageUrl = String(item.remote_url || "");
    if (/^https:\/\//i.test(imageUrl)) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = "";
      image.loading = "eager";
      image.onerror = () => {
        preview.textContent = item.icon || "🛍️";
        preview.classList.remove("has-preview");
      };
      preview.appendChild(image);
    } else {
      preview.textContent = item.icon || "🛍️";
      preview.classList.remove("has-preview");
    }

    const badgesRow = $("shopModalBadgeRow");
    badgesRow.textContent = "";
    if (item.is_miniapp_exclusive) {
      const b = document.createElement("span");
      b.className = "shop-exclusive-pill";
      b.textContent = state.lang === "fa" ? "⭐ اختصاصی مینی‌اپ" : "⭐ Mini App Exclusive";
      badgesRow.appendChild(b);
    }
    if (item.owned && item.category !== "vip") {
      const b2 = document.createElement("span");
      b2.className = "shop-owned-pill";
      b2.style.marginTop = "0";
      b2.textContent = state.lang === "fa" ? "✅ در کیف شما" : "✅ Owned";
      badgesRow.appendChild(b2);
    }

    $("shopModalName").textContent = state.lang === "fa" ? item.title_fa || item.title_en : item.title_en || item.title_fa;
    $("shopModalDesc").textContent = state.lang === "fa" ? item.desc_fa || item.rarity_fa || "" : item.desc_en || item.rarity_en || "";
    const price = Number(item.xp_price || 0);
    const balance = Number(state.profile?.xp_balance ?? state.profile?.xp_total ?? 0);
    $("shopModalPrice").textContent = `${price.toLocaleString()} XP`;

    const isOwnedPermanent = Boolean(item.owned && item.category !== "vip");
    $("shopModalBalanceHint").textContent = isOwnedPermanent
      ? state.lang === "fa"
        ? "می‌توانی این آیتم را تجهیز کنی یا با ۵۰٪ بازگشت XP بفروشی (XP کل و رتبه‌ات تغییر نمی‌کند)."
        : "Equip this item or sell it back for 50% XP refund (your Total XP & Rank stay untouched)."
      : balance >= price
        ? state.lang === "fa"
          ? `موجودی پس از خرید: ${(balance - price).toLocaleString()} XP`
          : `Balance after purchase: ${(balance - price).toLocaleString()} XP`
        : state.lang === "fa"
          ? `نیاز به ${(price - balance).toLocaleString()} XP بیشتر`
          : `Need ${(price - balance).toLocaleString()} more XP`;

    const buyBtn = $("confirmBuyBtn");
    buyBtn.textContent = isOwnedPermanent ? t().equipNow : t().buyNow;
    buyBtn.disabled = !isOwnedPermanent && balance < price && state.isLinked;

    const sellBtn = $("confirmSellBtn");
    if (item.sellable && Number(item.sell_price) > 0) {
      sellBtn.classList.remove("hidden");
      sellBtn.textContent =
        state.lang === "fa"
          ? `💸 فروش آیتم (+${Number(item.sell_price).toLocaleString()} XP به موجودی)`
          : `💸 Sell Item (+${Number(item.sell_price).toLocaleString()} XP refund)`;
    } else {
      sellBtn.classList.add("hidden");
    }

    openModal("shopModal");
  }

  async function confirmPurchase() {
    const item = state.selectedShopItem;
    if (!item) return;
    if (!state.isTelegram || !state.isLinked) {
      showToast(state.lang === "fa" ? "برای خرید یا تجهیز، ابتدا اکانتت را متصل کن." : "Connect your account first.");
      return;
    }
    const isOwnedPermanent = Boolean(item.owned && item.category !== "vip");
    const price = Number(item.xp_price || 0);
    const balance = Number(state.profile?.xp_balance ?? 0);
    if (!isOwnedPermanent && balance < price) {
      haptic("error");
      showToast(t().notEnoughXp);
      return;
    }
    const btn = $("confirmBuyBtn");
    btn.disabled = true;
    try {
      const r = isOwnedPermanent
        ? await callMiniApi("equip_item", { item_type: item.category === "theme" ? "theme" : "badge", item_value: item.id })
        : await callMiniApi("buy_shop_item", { item_id: item.id });
      if (r.ok) {
        haptic("success");
        showToast(
          isOwnedPermanent
            ? state.lang === "fa" ? "✅ آیتم با موفقیت تجهیز شد!" : "✅ Item equipped!"
            : state.lang === "fa" ? "🎉 آیتم با موفقیت خریداری شد!" : "🎉 Item purchased!",
        );
        closeAllModals();
        await loadDashboard();
      } else {
        haptic("warning");
        showToast(r.reason || r.error || "Action failed");
      }
    } catch {
      showToast("Connection error");
    } finally {
      btn.disabled = false;
    }
  }

  async function confirmSellItem() {
    const item = state.selectedShopItem;
    if (!item || !item.sellable) return;
    if (!state.isTelegram || !state.isLinked) return;
    const btn = $("confirmSellBtn");
    btn.disabled = true;
    try {
      const r = await callMiniApi("sell_shop_item", { item_id: item.id });
      if (r.ok) {
        haptic("success");
        showToast(
          state.lang === "fa"
            ? `💸 آیتم فروخته شد! +${Number(r.xp_refunded || item.sell_price).toLocaleString()} XP به موجودی اضافه شد.`
            : `💸 Sold! +${Number(r.xp_refunded || item.sell_price).toLocaleString()} XP refunded.`,
        );
        closeAllModals();
        await loadDashboard();
      } else {
        haptic("warning");
        showToast(r.reason || r.error || "Sell failed");
      }
    } catch {
      showToast("Connection error");
    } finally {
      btn.disabled = false;
    }
  }

  async function loadXpHistory() {
    if (!state.isTelegram || !state.isLinked) return showToast(state.lang === "fa" ? "ابتدا اکانتت را متصل کن." : "Link account first.");
    const btn = $("xpHistoryBtn");
    btn.disabled = true;
    try {
      const r = await callMiniApi("xp_history");
      const list = $("xpHistoryList");
      list.textContent = "";
      (r.events || []).forEach((ev) => {
        const row = document.createElement("div");
        row.className = "history-row";
        const label = document.createElement("span");
        label.textContent = String(ev.action_type || ev.event_type || "XP");
        const val = document.createElement("strong");
        const delta = Number(ev.balance_delta ?? ev.xp_delta ?? 0);
        val.textContent = (delta > 0 ? "+" : "") + delta + " XP";
        val.style.color = delta >= 0 ? "var(--success)" : "var(--danger)";
        row.append(label, val);
        list.appendChild(row);
      });
      if (!list.children.length) {
        list.textContent = state.lang === "fa" ? "هنوز رویدادی ثبت نشده است." : "No XP activity yet.";
      }
    } catch {
      showToast("Could not load XP history.");
    } finally {
      btn.disabled = false;
    }
  }

  // Live Leaderboard Polling (Works even before account linking!)
  let leaderboardRefreshBusy = false;
  async function refreshLiveLeaderboard(showFeedback = false) {
    if (!state.isTelegram || !hasTelegramInitData || document.hidden || leaderboardRefreshBusy) return;
    leaderboardRefreshBusy = true;
    try {
      const data = await callMiniApi("leaderboard");
      if (data?.ok && Array.isArray(data.leaderboard)) {
        state.leaderboard = data.leaderboard;
        state.leaderboardUpdatedAt = data.updated_at || new Date().toISOString();
        if (state.profile && data.my_rank) state.profile.my_rank = data.my_rank;
        renderLeaderboard();
        renderProfileAndStats();
        saveBootstrapCache();
        if (showFeedback) showToast(state.lang === "fa" ? "✅ لیدربورد زنده بروزرسانی شد" : "✅ Live leaderboard updated");
      }
    } catch (_) {
    } finally {
      leaderboardRefreshBusy = false;
    }
  }

  setInterval(() => {
    if (state.activeTab === "rank") void refreshLiveLeaderboard(false);
  }, 10000);
  setInterval(() => {
    if (state.activeTab !== "rank") void refreshLiveLeaderboard(false);
  }, 30000);

  async function loadSection(tabName) {
    if (!state.isTelegram || !hasTelegramInitData) return;
    const action = { tracks: "tracks", shop: "shop", rank: "leaderboard" }[tabName];
    if (!action || sectionLoads.has(action)) return;
    if (action === "leaderboard") {
      await refreshLiveLeaderboard(false);
      return;
    }
    if (loadedSections.has(action)) return;
    const task = callMiniApi(action)
      .then((data) => {
        if (!data?.ok) throw new Error(data?.error || "section_load_failed");
        if (action === "tracks") {
          state.tracks = Array.isArray(data.tracks) ? data.tracks : [];
          state.favorites = new Set(state.tracks.filter((x) => x.is_favorite).map((x) => String(x.id)));
          renderTracks();
        } else if (action === "shop") {
          state.shop = Array.isArray(data.shop) ? data.shop : [];
          state.ownedThemes = Array.isArray(data.owned_themes) ? data.owned_themes : ["violet"];
          state.ownedBadges = Array.isArray(data.owned_badges) ? data.owned_badges : [];
          renderShop();
          applyTheme(state.theme, true);
        }
        loadedSections.add(action);
        saveBootstrapCache();
      })
      .catch(() => {})
      .finally(() => sectionLoads.delete(action));
    sectionLoads.set(action, task);
    return task;
  }

  // Navigation & Modals
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tabName}`));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    if (tabName === "tracks" || tabName === "shop" || tabName === "rank") void loadSection(tabName);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setAiSegment(seg) {
    const isChat = seg === "chat";
    $("segAiBtn").classList.toggle("active", isChat);
    $("segLyricsBtn").classList.toggle("active", !isChat);
    $("panel-ai-chat").classList.toggle("hidden", !isChat);
    $("panel-lyrics").classList.toggle("hidden", isChat);
  }

  function openModal(id) {
    $(id).classList.remove("hidden");
    try { tg?.BackButton?.show(); } catch (_) {}
  }

  function closeAllModals() {
    ["playerModal", "settingsModal", "shopModal"].forEach((id) => $(id).classList.add("hidden"));
    try { tg?.BackButton?.hide(); } catch (_) {}
  }

  // Event Bindings
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.onclick = () => {
      haptic("light");
      switchTab(btn.dataset.tab);
    };
  });

  document.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.onclick = () => {
      haptic("light");
      const target = btn.dataset.jump;
      if (target === "lyrics") {
        switchTab("ai");
        setAiSegment("lyrics");
      } else if (target === "ai") {
        switchTab("ai");
        setAiSegment("chat");
      } else {
        switchTab(target);
      }
    };
  });

  $("langToggle").onclick = async () => {
    haptic("light");
    state.lang = state.lang === "fa" ? "en" : "fa";
    applyLanguage();
    if (state.isTelegram && state.isLinked) {
      try {
        await callMiniApi("update_settings", { language: state.lang });
      } catch (_) {}
    }
  };

  $("themeBtn").onclick = () => {
    haptic("light");
    const unlocked = (state.ownedThemes || ["violet"]).filter((x, i, a) => a.indexOf(x) === i);
    if (unlocked.length < 2) {
      showToast(state.lang === "fa" ? "تم‌های بیشتر را از فروشگاه با XP باز کن!" : "Unlock more themes in the XP Shop!");
      switchTab("shop");
      return;
    }
    const nextTheme = unlocked[(unlocked.indexOf(state.theme) + 1) % unlocked.length];
    if (applyTheme(nextTheme) && state.isTelegram && state.isLinked) {
      void callMiniApi("equip_item", { item_type: "theme", item_value: nextTheme });
    }
  };

  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.onclick = async () => {
      haptic("light");
      const value = sw.dataset.setTheme;
      if (applyTheme(value) && state.isTelegram && state.isLinked) {
        try {
          await callMiniApi("equip_item", { item_type: "theme", item_value: value });
        } catch (_) {}
      }
    };
  });

  $("settingsBtn").onclick = () => {
    haptic("light");
    openModal("settingsModal");
  };

  $("connectAccountBtn").onclick = () => {
    haptic("light");
    openModal("settingsModal");
    $("accountConnectSettingsSection").scrollIntoView({ behavior: "smooth", block: "center" });
    $("settingsLinkCodeInput").focus({ preventScroll: true });
  };
  $("closeSettingsModal").onclick = closeAllModals;
  $("closePlayerModal").onclick = closeAllModals;
  $("closeShopModal").onclick = closeAllModals;
  ["playerModal", "settingsModal", "shopModal"].forEach((id) => {
    $(id).onclick = (e) => {
      if (e.target === $(id)) closeAllModals();
    };
  });
  if (tg?.BackButton) tg.BackButton.onClick(() => closeAllModals());

  // Account Connect / Switcher Forms
  $("homeLinkForm").onsubmit = (e) => {
    e.preventDefault();
    void handleLinkWithCode("homeLinkCodeInput", "homeLinkSubmitBtn");
  };
  $("homeQuickRegBtn").onclick = () => void handleQuickRegister("homeQuickRegBtn");
  $("settingsLinkForm").onsubmit = (e) => {
    e.preventDefault();
    void handleLinkWithCode("settingsLinkCodeInput", "settingsLinkSubmitBtn");
  };
  $("settingsQuickRegBtn").onclick = () => void handleQuickRegister("settingsQuickRegBtn");
  $("unlinkAccountBtn").onclick = () => void handleUnlinkAccount();

  $("leaderboardVisibilityToggle").onchange = async () => {
    const toggle = $("leaderboardVisibilityToggle");
    if (!state.isTelegram || !state.isLinked) {
      toggle.checked = state.leaderboardVisible !== false;
      showToast(state.lang === "fa" ? "ابتدا حساب BatMusic را متصل کن." : "Link your BatMusic account first.");
      return;
    }
    const nextValue = Boolean(toggle.checked);
    toggle.disabled = true;
    try {
      const result = await callMiniApi("update_settings", { leaderboard_visibility: nextValue });
      if (!result?.ok) throw new Error(result?.reason || "failed");
      state.leaderboardVisible = nextValue;
      saveBootstrapCache();
      await refreshLiveLeaderboard(false);
      showToast(
        state.lang === "fa"
          ? nextValue ? "نمایش شما در لیدربورد فعال شد." : "نمایش شما در لیدربورد خاموش شد."
          : nextValue ? "Visible on leaderboard." : "Hidden from leaderboard.",
      );
    } catch {
      state.leaderboardVisible = !nextValue;
      toggle.checked = state.leaderboardVisible;
    } finally {
      toggle.disabled = false;
    }
  };

  $("giftBtn").onclick = () => void claimDailyGift();
  $("shopClaimShortcut").onclick = () => void claimDailyGift();
  $("claimQuestBtn").onclick = () => void claimDailyQuest();
  $("confirmBuyBtn").onclick = () => void confirmPurchase();
  $("confirmSellBtn").onclick = () => void confirmSellItem();

  $("refreshTracksBtn").onclick = () => {
    haptic("light");
    void loadDashboard();
    showToast(state.lang === "fa" ? "در حال همگام‌سازی..." : "Syncing...");
  };
  $("forceRefreshBtn").onclick = () => {
    haptic("light");
    void loadDashboard();
    closeAllModals();
    showToast(state.lang === "fa" ? "داده‌ها بروزرسانی شد" : "Data synced");
  };

  $("trackSearchInput").oninput = (e) => {
    state.trackQuery = e.target.value;
    renderTracks();
  };
  document.querySelectorAll("#trackFilters .filter-chip").forEach((chip) => {
    chip.onclick = () => {
      haptic("light");
      document.querySelectorAll("#trackFilters .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.trackFilter = chip.dataset.filter;
      renderTracks();
    };
  });

  document.querySelectorAll("#shopFilters .filter-chip").forEach((chip) => {
    chip.onclick = () => {
      haptic("light");
      document.querySelectorAll("#shopFilters .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.shopCategory = chip.dataset.cat;
      renderShop();
    };
  });
  $("shopSearchInput").addEventListener("input", (event) => {
    state.shopQuery = String(event.target.value || "");
    renderShop();
  });
  $("shopSortSelect").addEventListener("change", (event) => {
    state.shopSort = String(event.target.value || "featured");
    renderShop();
  });

  $("refreshLeaderboardBtn").onclick = () => {
    haptic("light");
    void refreshLiveLeaderboard(true);
  };
  $("rankSearchInput").oninput = (e) => {
    state.leaderboardQuery = e.target.value;
    renderLeaderboard();
  };

  // BatAI Studio events
  $("segAiBtn").onclick = () => { haptic("light"); setAiSegment("chat"); };
  $("segLyricsBtn").onclick = () => { haptic("light"); setAiSegment("lyrics"); };
  document.querySelectorAll("#aiModeBar .filter-chip").forEach((chip) => {
    chip.onclick = () => {
      haptic("light");
      document.querySelectorAll("#aiModeBar .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.aiMode = chip.dataset.aiMode || "chat";
      renderAiPromptChips();
    };
  });
  $("clearAiChatBtn").onclick = () => {
    haptic("light");
    state.aiHistory = [];
    renderChatMessages();
    showToast(state.lang === "fa" ? "گفتگو پاک شد" : "Chat cleared");
  };
  $("aiForm").onsubmit = (e) => {
    e.preventDefault();
    void submitAiPrompt();
  };
  $("lyricsForm").onsubmit = (e) => void searchLyrics(e);

  document.querySelectorAll(".copy-cmd").forEach((b) => {
    b.onclick = () => {
      navigator.clipboard?.writeText(b.dataset.copy || "");
      showToast(t().copied);
    };
  });

  $("copyReferralBtn").onclick = async () => {
    const v = $("referralLinkInput").value;
    if (!v) return;
    await navigator.clipboard?.writeText(v);
    showToast(t().copied);
  };
  $("shareReferralBtn").onclick = () => {
    const v = $("referralLinkInput").value;
    if (!v) return;
    const u = "https://t.me/share/url?url=" + encodeURIComponent(v);
    if (tg?.openTelegramLink) tg.openTelegramLink(u);
    else window.open(u, "_blank", "noopener");
  };
  $("xpHistoryBtn").onclick = () => void loadXpHistory();

  // Player controls
  $("openFullPlayer").onclick = () => { haptic("light"); openModal("playerModal"); };
  $("miniPlayerMain").onclick = () => { haptic("light"); openModal("playerModal"); };
  $("miniPlayBtn").onclick = () => void togglePlayPause();
  $("fpPlayBtn").onclick = () => void togglePlayPause();
  $("fpNextBtn").onclick = () => void nextTrack();
  $("fpPrevBtn").onclick = () => void prevTrack();
  $("fpRange").oninput = (e) => {
    if (Number.isFinite(realAudio.duration) && realAudio.duration > 0) {
      realAudio.currentTime = (realAudio.duration * Number(e.target.value)) / 100;
    }
    state.progressPct = Number(e.target.value);
    updatePlayerProgress();
  };
  $("miniSendBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    if (tr) void sendTrackToChat(tr);
  };
  $("fpSendChatBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    if (tr) void sendTrackToChat(tr);
  };
  $("fpFavBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    if (tr) void toggleFavorite(tr.id);
  };
  $("fpFindLyricsBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    closeAllModals();
    switchTab("ai");
    setAiSegment("lyrics");
    if (tr) {
      $("lyricsArtist").value = tr.artist || "";
      $("lyricsSong").value = tr.title || "";
      void searchLyrics();
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !realAudio.paused) realAudio.pause();
    if (!document.hidden && state.isTelegram && hasTelegramInitData) void loadDashboard();
  });

  // Boot immediately
  restoreBootstrapCache();
  applyTheme(state.theme, true);
  applyLanguage();
  setInterval(renderGiftCountdown, 1000);
  void loadDashboard();

  function connectTelegramWebApp() {
    const webApp = window.Telegram?.WebApp;
    if (!webApp || webApp === tg) return;
    tg = webApp;
    hasTelegramInitData = Boolean(typeof tg.initData === "string" && tg.initData.trim().length > 0);
    telegramUnsafeUser = tg.initDataUnsafe?.user || null;
    state.isTelegram = true;
    state.hasTelegramInitData = hasTelegramInitData;
    if (!localStorage.getItem("bat_lang")) {
      state.lang = (telegramUnsafeUser?.language_code || "fa").startsWith("en") ? "en" : "fa";
    }
    bootstrapCacheKey = telegramUnsafeUser?.id ? "bat_bootstrap_v3_" + String(telegramUnsafeUser.id) : "";
    try {
      tg.ready();
      tg.expand();
      if (typeof tg.setHeaderColor === "function") tg.setHeaderColor("#06070d");
      if (typeof tg.setBackgroundColor === "function") tg.setBackgroundColor("#06070d");
    } catch (_) {}
    restoreBootstrapCache();
    applyTheme(state.theme, true);
    applyLanguage();
    void loadDashboard();
  }

  if (window.Telegram?.WebApp) {
    connectTelegramWebApp();
  } else {
    document.querySelector('script[src*="telegram-web-app.js"]')
      ?.addEventListener("load", connectTelegramWebApp, { once: true });
  }
})();
