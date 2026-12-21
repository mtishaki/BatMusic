/* =========================================================
   BatMusic Telegram Mini App — Interactive Core Engine (v21)
   Security: Zero secrets or Service Role Keys in frontend.
   Auth: Signed Telegram WebApp initData verified server-side.
   XSS-Safe: Strictly uses textContent & DOM APIs (DOM-only rendering).
   ========================================================= */

(() => {
  "use strict";

  // localStorage can throw (blocked storage, private mode, quota). Never let that kill the app.
  const store = {
    get(key) { try { return window.localStorage.getItem(key); } catch (_) { return null; } },
    set(key, value) { try { window.localStorage.setItem(key, value); } catch (_) {} },
    remove(key) { try { window.localStorage.removeItem(key); } catch (_) {} },
  };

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

  const savedLang = store.get("bat_lang");
  const savedTheme = store.get("bat_theme") || "violet";
  const PLAYER_SETTINGS_KEY = "bat_player_settings_v1_" + String(telegramUnsafeUser?.id || "preview");
  const PLAYER_QUEUE_KEY = "bat_playback_queue_v1_" + String(telegramUnsafeUser?.id || "preview");
  let savedPlayerPrefs = {};
  try { savedPlayerPrefs = JSON.parse(store.get(PLAYER_SETTINGS_KEY) || "{}"); } catch (_) {}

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
    booted: false,            // first bootstrap (or cache) settled
    sessionExpired: false,
    persistentBanner: false,
    leaderboardError: "",
    leaderboardLoading: false,
    rankLimit: 50,
    tracksLoaded: false,
    tracksOffline: false,
    leaderboardPeriod: "all",
    shuffleEnabled: savedPlayerPrefs.shuffle === true,
    repeatMode: ["off", "all", "one"].includes(savedPlayerPrefs.repeat) ? savedPlayerPrefs.repeat : "off",
    playbackQueueIds: [],
    currentTrackId: "",
    currentTrackSnapshot: null,
    isBuffering: false,
    streamRetries: 0,
  };

  // Numbers follow the in-app language (not the device locale) so UI never mixes digit systems.
  const fmt = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return "0";
    try { return v.toLocaleString(state.lang === "fa" ? "fa-IR" : "en-US"); } catch (_) { return String(v); }
  };

  // Extra UI strings added in the hardening pass.
  const TX = {
    fa: {
      retry: "تلاش دوباره", close: "بستن",
      sessionTitle: "نشست منقضی شد", sessionDesc: "برای امنیت حساب، مینی‌اپ را ببند و دوباره از داخل ربات باز کن.",
      offlineTitle: "آفلاین هستی", slowTitle: "اینترنت کند است", connTitle: "اتصال به سرور برقرار نشد",
      cachedDesc: "اطلاعات ذخیره‌شده نمایش داده می‌شود. برای همگام‌سازی زنده دوباره تلاش کن.",
      busyTitle: "سرور موقتاً پاسخ نمی‌دهد", apiTitle: "خطای ارتباط با BatMusic",
      rankNotLinked: "برای دیدن لیدربورد، ابتدا حساب BatMusic را متصل کن.",
      rankLoadFail: "لیدربورد بارگذاری نشد؛ دکمه بروزرسانی را بزن.", rankLoading: "در حال دریافت لیدربورد...",
      rankStale: "داده قدیمی", showMore: "نمایش بیشتر",
      aiTooShort: "پیام را کمی کامل‌تر بنویس (حداقل ۴ حرف).",
      buffering: "⏳ در حال بافر...", reconnecting: "اتصال پخش دوباره برقرار شد.",
      historyEmpty: "هنوز رویدادی ثبت نشده است.",
    },
    en: {
      retry: "Retry", close: "Close",
      sessionTitle: "Session expired", sessionDesc: "For your security, close the Mini App and reopen it from the bot.",
      offlineTitle: "You're offline", slowTitle: "Slow network", connTitle: "Connection error",
      cachedDesc: "Showing saved data. Retry to sync live data.",
      busyTitle: "Server is busy", apiTitle: "BatMusic connection error",
      rankNotLinked: "Connect your BatMusic account to see the leaderboard.",
      rankLoadFail: "Couldn't load the leaderboard. Tap refresh.", rankLoading: "Loading leaderboard...",
      rankStale: "stale", showMore: "Show more",
      aiTooShort: "Write a little more (min 4 characters).",
      buffering: "⏳ Buffering...", reconnecting: "Playback reconnected.",
      historyEmpty: "No XP activity yet.",
    },
  };
  const tx = (key) => (TX[state.lang] || TX.fa)[key] || key;

  const ERROR_TEXT = {
    fa: {
      rate_limited: "درخواست‌ها زیاد بود؛ چند ثانیه صبر کن و دوباره امتحان کن.",
      temporarily_unavailable: "سرور موقتاً در دسترس نیست؛ کمی بعد دوباره تلاش کن.",
      invalid_or_expired_init_data: "نشست تلگرام منقضی شده؛ مینی‌اپ را ببند و دوباره باز کن.",
      server_not_configured: "سرور هنوز آماده نیست.",
      not_linked: "ابتدا حساب BatMusic را متصل کن.",
      profile_missing: "پروفایل پیدا نشد؛ دوباره وارد شو.",
      insufficient_xp: "XP قابل خرج کافی نیست.",
      already_owned: "این آیتم را قبلاً داشته‌ای.",
      already_claimed: "قبلاً دریافت شده است.",
      already_completed: "قبلاً تکمیل شده است.",
      already_linked: "حساب شما از قبل متصل است.",
      quest_incomplete: "هنوز همه مأموریت‌ها کامل نشده‌اند.",
      item_not_found: "آیتم پیدا نشد.", invalid_item: "آیتم نامعتبر است.", not_owned: "این آیتم را نداری.",
      track_not_found: "آهنگ پیدا نشد.",
      prompt_too_short: "پیام خیلی کوتاه است (حداقل ۴ حرف).",
      ai_unavailable: "BatAI فعلاً در دسترس نیست؛ کمی بعد دوباره امتحان کن.",
      lyrics_not_found: "منبعی برای این آهنگ پیدا نشد.",
      lyrics_search_unavailable: "جست‌وجوی متن آهنگ موقتاً در دسترس نیست.",
      unsupported_miniapp_action: "این قابلیت هنوز در سرور فعال نیست.",
      registration_incomplete: "ساخت حساب کامل نشد؛ دوباره امتحان کن.",
      invalid_json: "پاسخ نامعتبر از سرور؛ دوباره تلاش کن.",
    },
    en: {
      rate_limited: "Too many requests — wait a few seconds and retry.",
      temporarily_unavailable: "Server is temporarily unavailable; try again shortly.",
      invalid_or_expired_init_data: "Your Telegram session expired; close and reopen the Mini App.",
      server_not_configured: "The server isn't ready yet.",
      not_linked: "Connect your BatMusic account first.",
      profile_missing: "Profile not found; please sign in again.",
      insufficient_xp: "Not enough spendable XP.",
      already_owned: "You already own this item.",
      already_claimed: "Already claimed.",
      already_completed: "Already completed.",
      already_linked: "Your account is already linked.",
      quest_incomplete: "Not all quests are complete yet.",
      item_not_found: "Item not found.", invalid_item: "Invalid item.", not_owned: "You don't own this item.",
      track_not_found: "Track not found.",
      prompt_too_short: "Message too short (min 4 characters).",
      ai_unavailable: "BatAI is unavailable right now; try again shortly.",
      lyrics_not_found: "No sources found for this song.",
      lyrics_search_unavailable: "Lyrics search is temporarily unavailable.",
      unsupported_miniapp_action: "This feature isn't enabled on the server yet.",
      registration_incomplete: "Account creation didn't finish; try again.",
      invalid_json: "Invalid server response; try again.",
    },
  };
  // Never show raw server codes to users.
  function errText(r, fallback) {
    const code = String((r && (r.reason || r.error)) || "");
    const table = ERROR_TEXT[state.lang] || ERROR_TEXT.fa;
    return table[code] || fallback || (state.lang === "fa" ? "عملیات انجام نشد؛ دوباره تلاش کن." : "Something went wrong; please try again.");
  }

  function confirmDialog(message) {
    return new Promise((resolve) => {
      try {
        if (tg?.showConfirm && tg.isVersionAtLeast?.("6.2")) {
          tg.showConfirm(message, (ok) => resolve(Boolean(ok)));
          return;
        }
      } catch (_) {}
      resolve(window.confirm(message));
    });
  }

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
      tracksHint: "فایل صوتی را به @BatMusic_bot بفرست تا اینجا ذخیره و پخش شود (+5 XP برای ۶۰ ثانیه شنیدن).",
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
      shopCatOwned: "💼 دارایی‌های من",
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
      tracksHint: "Forward audio to @BatMusic_bot to store and stream it here (+5 XP after 60s listening).",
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
      shopCatOwned: "💼 Owned",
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
  const sectionStamp = new Map(); // action -> last successful load time
  const sectionLoads = new Map();

  const TRACKS_CACHE_KEY = "bat_tracks_metadata_cache_v1_" + String(telegramUnsafeUser?.id || "preview");
  function cacheTrackMetadata(tracks) {
    try {
      const safe = (Array.isArray(tracks) ? tracks : []).slice(0, 100).map((tr) => ({
        id: String(tr.id || ""), title: String(tr.title || "").slice(0, 180),
        artist: String(tr.artist || "").slice(0, 180), duration: Math.max(0, Number(tr.duration) || 0),
        media_type: String(tr.media_type || "").slice(0, 32), created_at: String(tr.created_at || "").slice(0, 40),
        is_favorite: Boolean(tr.is_favorite),
      })).filter((tr) => tr.id);
      store.set(TRACKS_CACHE_KEY, JSON.stringify({ saved_at: Date.now(), tracks: safe }));
    } catch (_) {}
  }
  function restoreTracksMetadataCache() {
    try {
      const cached = JSON.parse(store.get(TRACKS_CACHE_KEY) || "null");
      if (!cached || !Array.isArray(cached.tracks) || !cached.tracks.length) return false;
      if (!state.tracks.length) state.tracks = cached.tracks;
      state.tracksLoaded = true;
      state.tracksOffline = !navigator.onLine;
      state.favorites = new Set(state.tracks.filter((tr) => tr.is_favorite).map((tr) => String(tr.id)));
      return true;
    } catch (_) { return false; }
  }

  function savePlayerSettings() {
    store.set(PLAYER_SETTINGS_KEY, JSON.stringify({ shuffle: state.shuffleEnabled, repeat: state.repeatMode }));
    store.set(PLAYER_QUEUE_KEY, JSON.stringify(state.playbackQueueIds));
  }

  function saveBootstrapCache() {
    if (!bootstrapCacheKey || !state.isTelegram) return;
    if (!state.isLinked) { store.remove(bootstrapCacheKey); return; }
    try {
      const snapshot = {
        version: 3,
        saved_at: Date.now(),
        linked: state.isLinked,
        profile: state.profile ? { ...state.profile, email: undefined } : null, // keep PII out of localStorage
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
      if (serialized.length <= 900000) store.set(bootstrapCacheKey, serialized);
    } catch (_) {}
  }

  function restoreBootstrapCache() {
    if (!bootstrapCacheKey) return false;
    try {
      const raw = store.get(bootstrapCacheKey);
      if (!raw) return false;
      const c = JSON.parse(raw);
      if (!c || c.version !== 3 || !c.profile) return false;
      state.isLinked = Boolean(c.linked);
      state.hasCachedBootstrap = true;
      state.booted = true;
      state.tracksLoaded = Array.isArray(c.tracks) && c.tracks.length > 0;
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
      if (state.tracks.length) syncPlaybackQueue();
      return true;
    } catch (_) {
      return false;
    }
  }

  // =========================================================
  // API LAYER — tuned for weak mobile networks
  //  * generous timeouts, one retry for safe (read) actions on network/5xx errors
  //  * identical in-flight reads are shared
  //  * rate-limit (429) cool-down so background polling backs off
  //  * expired Telegram session (401) is detected once and explained
  // =========================================================
  const READ_ACTIONS = new Set(["bootstrap", "tracks", "shop", "leaderboard", "xp_history"]);
  const SLOW_ACTIONS = new Set(["ask_ai", "get_lyrics"]);
  const inflightReads = new Map();
  let rateLimitedUntil = 0;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function callOnce(action, payload) {
    const timeoutMs = SLOW_ACTIONS.has(action) ? 25000 : READ_ACTIONS.has(action) ? 15000 : 12000;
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
        data = { ok: false, error: "invalid_json" };
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) data = { ok: false, error: "invalid_json" };
      const result = { ...data, http_status: res.status, http_ok: res.ok };
      if (res.status === 401 && data.error === "invalid_or_expired_init_data") onSessionExpired();
      if (res.status === 429 || data.error === "rate_limited") {
        const retryAfter = Number(res.headers.get("retry-after"));
        rateLimitedUntil = Date.now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 20000);
      }
      return result;
    } catch (error) {
      if (error?.name === "AbortError") throw new Error("NETWORK_TIMEOUT_" + timeoutMs);
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function callMiniApi(action, payload = {}) {
    const isRead = READ_ACTIONS.has(action);
    const shareKey = isRead && !Object.keys(payload).length ? action : "";
    if (shareKey && inflightReads.has(shareKey)) return inflightReads.get(shareKey);
    const task = (async () => {
      const attempts = isRead ? 2 : 1;
      let lastError = null;
      for (let i = 0; i < attempts; i++) {
        if (i > 0) await wait(900);
        try {
          const r = await callOnce(action, payload);
          const transient = r.http_status === 502 || r.http_status === 503 || r.http_status === 504;
          if (isRead && transient && i + 1 < attempts) continue;
          return r;
        } catch (e) {
          lastError = e;
          // A timeout already cost the user 15s; retrying would double the silent wait. Only retry fast failures.
          if (String(e?.message || "").startsWith("NETWORK_TIMEOUT")) break;
        }
      }
      throw lastError || new Error("NETWORK_ERROR");
    })();
    if (shareKey) {
      inflightReads.set(shareKey, task);
      task.then(() => inflightReads.delete(shareKey), () => inflightReads.delete(shareKey));
    }
    return task;
  }

  // Status banner helpers. "persistent" banners survive re-renders until explicitly cleared.
  function setBanner({ title, desc, action, onAction, warning = false, persistent = false }) {
    const banner = $("statusBanner");
    banner.classList.remove("hidden");
    banner.classList.toggle("network-warning", Boolean(warning));
    $("statusBannerTitle").textContent = title || "";
    $("statusBannerDesc").textContent = desc || "";
    const btn = $("statusBannerAction");
    btn.textContent = action || "";
    btn.classList.toggle("hidden", !action);
    btn.disabled = false;
    btn.onclick = onAction || null;
    state.persistentBanner = Boolean(persistent);
  }

  function clearBanner(force = false) {
    if (state.persistentBanner && !force) return;
    state.persistentBanner = false;
    $("statusBanner").classList.add("hidden");
    $("statusBanner").classList.remove("network-warning");
  }

  function onSessionExpired() {
    if (state.sessionExpired) return;
    state.sessionExpired = true;
    setBanner({
      title: tx("sessionTitle"),
      desc: tx("sessionDesc"),
      action: tx("close"),
      onAction: () => {
        try { if (tg?.close) return tg.close(); } catch (_) {}
        window.location.reload();
      },
      persistent: true,
    });
  }

  function showNetworkBanner(error) {
    const timeout = String(error || "").includes("TIMEOUT");
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    setBanner({
      title: offline ? tx("offlineTitle") : timeout ? tx("slowTitle") : tx("connTitle"),
      desc: tx("cachedDesc"),
      action: tx("retry"),
      onAction: () => {
        $("statusBannerAction").disabled = true;
        loadDashboard().finally(() => { $("statusBannerAction").disabled = false; });
      },
      warning: true,
      persistent: true,
    });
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
    store.set("bat_theme", state.theme);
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
    store.set("bat_lang", state.lang);

    $("langToggle").textContent = state.lang === "fa" ? "EN" : "FA";
    $("shareProfileCardBtn").textContent = state.lang === "fa" ? "▧ اشتراک کارت پروفایل" : "▧ Share profile card";
    updatePlaybackOptionButtons();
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
    const avatarImage = $("avatarImage");
    const avatarUrl = String(p.avatar_url || "").trim();
    const safeAvatar = /^https:\/\/[^\s"'<>]+$/i.test(avatarUrl) ||
      (avatarUrl.length <= 350000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(avatarUrl));
    if (safeAvatar) {
      if (avatarImage.dataset.src !== avatarUrl) {
        avatarImage.dataset.src = avatarUrl;
        avatarImage.onload = () => {
          avatarImage.classList.remove("hidden");
          $("avatarInitial").classList.add("hidden");
        };
        avatarImage.onerror = () => {
          avatarImage.classList.add("hidden");
          $("avatarInitial").classList.remove("hidden");
          avatarImage.removeAttribute("src");
          avatarImage.dataset.src = "";
        };
        avatarImage.src = avatarUrl;
      }
      if (avatarImage.complete && avatarImage.naturalWidth > 0) {
        avatarImage.classList.remove("hidden");
        $("avatarInitial").classList.add("hidden");
      }
    } else {
      avatarImage.classList.add("hidden");
      $("avatarInitial").classList.remove("hidden");
      avatarImage.removeAttribute("src");
      avatarImage.dataset.src = "";
    }
    $("userLevel").textContent = String(level);
    $("xpProgressNumbers").textContent = `${fmt(xpInLevel)} / 500 XP`;
    $("xpProgressFill").style.width = `${pct}%`;

    $("statXp").textContent = fmt(xpTotal);
    $("statBalance").textContent = fmt(xpBalance);
    $("statStreak").textContent = String(state.streakDays);
    $("statRank").textContent = p.my_rank ? "#" + p.my_rank : "—";
    $("shopXpBalance").textContent = fmt(xpBalance);

    const ownedCount = (state.shop || []).filter((x) => x.owned && x.category !== "vip").length;
    $("shopOwnedSummary").textContent =
      state.lang === "fa"
        ? `${fmt(ownedCount)} آیتم در کیف شما`
        : `${fmt(ownedCount)} items owned`;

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
    const showConnect = state.isTelegram && state.booted && !state.isLinked && !state.sessionExpired;
    $("accountConnectCard").classList.toggle("hidden", !showConnect);
    $("connectAccountBtn").classList.toggle("hidden", !showConnect);
    $("heroCard").classList.toggle("is-loading", state.isTelegram && state.hasTelegramInitData && !state.booted);
    $("unlinkAccountBtn").classList.toggle("hidden", !state.isLinked);
    $("settingsQuickRegBtn").classList.toggle("hidden", state.isLinked);

    const conn = $("connBadge");
    conn.textContent = state.isTelegram ? (state.isLinked ? d.liveBadge : (state.lang === "fa" ? "مهمان" : "GUEST")) : d.previewBadge;
    conn.classList.toggle("preview", !state.isTelegram || !state.isLinked);

    if (!state.isTelegram) {
      setBanner({ title: d.previewBannerTitle, desc: d.previewBannerDesc, action: d.previewBannerBtn,
        onAction: () => window.open("https://t.me/BatMusic_bot", "_blank", "noopener"), persistent: true });
    } else if (!state.hasTelegramInitData) {
      setBanner({
        title: state.lang === "fa" ? "داده امن تلگرام دریافت نشد" : "Telegram session data missing",
        desc: state.lang === "fa" ? "مینی‌اپ را از دکمه داخل @BatMusic_bot باز کن تا حسابت شناسایی شود." : "Open the Mini App via @BatMusic_bot button to authenticate.",
        action: state.lang === "fa" ? "باز کردن ربات" : "Open Bot",
        onAction: () => {
          if (tg?.openTelegramLink) tg.openTelegramLink("https://t.me/BatMusic_bot");
          else window.open("https://t.me/BatMusic_bot", "_blank", "noopener");
        },
        persistent: true,
      });
    } else {
      clearBanner();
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
      ? new Date(p.vip_expires_at).toLocaleString(state.lang === "fa" ? "fa-IR" : "en-US")
      : isVip ? "Active VIP" : "—";
    $("accountXpTotal").textContent = fmt(xpTotal);
    $("accountXpBalance").textContent = fmt(xpBalance);
    $("referralLinkInput").value = p.referral_link || state.referralLink || "";
  }

  async function shareProfileCard() {
    const p = state.profile || {};
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext("2d");
    if (!ctx) { showToast(state.lang === "fa" ? "ساخت تصویر ممکن نشد." : "Could not create the image."); return; }
    const name = String(p.display_name || p.username || "BatMusic").slice(0, 48);
    const xp = Number(p.xp_total || 0);
    const level = Number(p.level || Math.floor(xp / 500) + 1);
    const rank = Number(p.my_rank || 0);
    const rtl = state.lang === "fa";
    const bg = ctx.createLinearGradient(0, 0, 1200, 630);
    bg.addColorStop(0, "#080b18"); bg.addColorStop(0.55, "#17142c"); bg.addColorStop(1, "#071c2b");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1200, 630);
    ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 3;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(34, 34, 1132, 562, 38);
    else ctx.rect(34, 34, 1132, 562);
    ctx.stroke();
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.direction = rtl ? "rtl" : "ltr"; ctx.font = "700 42px system-ui, Tahoma, sans-serif";
    ctx.fillText("BATMUSIC", 600, 125);
    ctx.font = "700 58px system-ui, Tahoma, sans-serif"; ctx.fillText(name, 600, 245);
    ctx.fillStyle = "#a5b4fc"; ctx.font = "600 30px system-ui, Tahoma, sans-serif";
    ctx.fillText(rtl ? `سطح ${level}` : `LEVEL ${level}`, 600, 315);
    ctx.fillStyle = "#fbbf24"; ctx.font = "700 46px system-ui, Tahoma, sans-serif";
    ctx.fillText(`${xp.toLocaleString("en-US")} XP`, 600, 410);
    ctx.fillStyle = "#cbd5e1"; ctx.font = "500 28px system-ui, Tahoma, sans-serif";
    ctx.fillText(rank > 0 ? (rtl ? `رتبه #${rank}` : `RANK #${rank}`) : (rtl ? "رتبه ثبت نشده" : "RANK —"), 600, 485);
    ctx.fillStyle = "#8b9bb4"; ctx.font = "500 22px system-ui, Tahoma, sans-serif";
    ctx.fillText("Your music. Your night.", 600, 545);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) { showToast(state.lang === "fa" ? "ساخت PNG ناموفق بود." : "PNG generation failed."); return; }
    const file = new File([blob], "batmusic-profile.png", { type: "image/png" });
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "BatMusic Profile" });
        return;
      }
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
    // Telegram shareToStory accepts a public media URL, not a local Canvas Blob; no upload endpoint exists here.
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "batmusic-profile.png";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(state.lang === "fa" ? "کارت پروفایل ذخیره شد." : "Profile card saved.");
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

  function appendSkeletonRows(container, n = 3) {
    for (let i = 0; i < n; i++) {
      const row = document.createElement("div");
      row.className = "skeleton-row";
      row.setAttribute("aria-hidden", "true");
      row.append(document.createElement("i"), document.createElement("b"));
      container.appendChild(row);
    }
  }

  function createTrackRow(track, idx) {
    const row = document.createElement("div");
    const isPlayingThis = state.currentTrackId === String(track.id) && state.isPlaying;
    row.className = `track-row ${isPlayingThis ? "playing" : ""} ${state.tracksOffline || !navigator.onLine ? "track-row-offline" : ""}`;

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
    const offlineBadge = $("tracksOfflineBadge");
    if (offlineBadge) {
      offlineBadge.classList.toggle("hidden", !state.tracksOffline);
      offlineBadge.textContent = state.lang === "fa" ? "آفلاین · فهرست ذخیره‌شده · پخش غیرفعال" : "Offline · Cached list · Playback disabled";
    }

    if (state.isLinked && !state.tracksLoaded && !state.tracks.length) {
      appendSkeletonRows(homeEl, 2);
      appendSkeletonRows(listEl, 4);
      return;
    }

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
    // The "Mini App exclusive" filter only makes sense if the catalogue actually flags such items.
    const hasExclusive = (state.shop || []).some((x) => x.is_miniapp_exclusive);
    $("shopCatExclusive").classList.toggle("hidden", !hasExclusive);
    if (!hasExclusive && state.shopCategory === "exclusive") {
      state.shopCategory = "all";
      document.querySelectorAll("#shopFilters .filter-chip").forEach((c) => c.classList.toggle("active", c.dataset.cat === "all"));
    }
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
        image.referrerPolicy = "no-referrer";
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
          const sec = /^#[0-9a-f]{6}$/i.test(String(item.secondary_hex || "")) ? item.secondary_hex : item.accent_hex;
          media.style.background = `linear-gradient(135deg, ${item.accent_hex}44, ${sec}22)`;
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
      price.textContent = `${fmt(Number(item.xp_price || 0))} XP`;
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
        owned.textContent = state.lang === "fa" ? "✅ خریداری‌شده" : "✅ Owned";
        card.appendChild(owned);
        if (item.sellable && Number(item.sell_price) > 0) {
          const sellPill = document.createElement("div");
          sellPill.className = "shop-sell-pill mono";
          sellPill.textContent =
            state.lang === "fa"
              ? `💸 ارزش فروش: +${fmt(Number(item.sell_price))} XP`
              : `💸 Sell value: +${fmt(Number(item.sell_price))} XP`;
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
    document.querySelectorAll("[data-period]").forEach((button) => {
      const active = button.dataset.period === state.leaderboardPeriod;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
      const labels = state.lang === "fa" ? { all: "کل", week: "هفتگی", month: "ماهانه" } : { all: "All time", week: "Weekly", month: "Monthly" };
      button.textContent = labels[button.dataset.period] || button.textContent;
    });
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

    let summary;
    if (state.leaderboardLoading && !allPlayers.length) summary = tx("rankLoading");
    else if (state.leaderboardError === "not_linked" && !allPlayers.length) summary = tx("rankNotLinked");
    else if (state.leaderboardError && !allPlayers.length) summary = tx("rankLoadFail");
    else {
      summary = state.lang === "fa"
        ? `${fmt(allPlayers.length)} بازیکن زنده در سرور`
        : `${fmt(allPlayers.length)} live players on server`;
      if (state.leaderboardError) summary += " · " + tx("rankStale");
    }
    $("rankSummary").textContent = summary;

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
        image.referrerPolicy = "no-referrer";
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
      xp.textContent = `${fmt(Number(u.xp_total || 0))} XP`;
      col.append(med, av, nm, xp);
      podium.appendChild(col);
    });

    if (!filtered.length && state.leaderboardLoading) {
      appendSkeletonRows(list, 5);
    } else if (!filtered.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.textContent = !allPlayers.length && state.leaderboardError === "not_linked" ? tx("rankNotLinked")
        : !allPlayers.length && state.leaderboardError ? tx("rankLoadFail")
        : state.lang === "fa" ? "بازیکنی پیدا نشد." : "No players found.";
      list.appendChild(emp);
    } else {
      const myUser = state.profile?.username;
      const shown = filtered.slice(0, state.rankLimit);
      shown.forEach((u, i) => {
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
        xp.textContent = `${fmt(Number(u.xp_total || 0))} XP`;
        row.append(left, xp);
        list.appendChild(row);
      });
      if (filtered.length > shown.length) {
        const more = document.createElement("button");
        more.type = "button";
        more.className = "btn-secondary rank-more-btn";
        more.textContent = `${tx("showMore")} (${fmt(filtered.length - shown.length)})`;
        more.onclick = () => { haptic("light"); state.rankLimit += 50; renderLeaderboard(); };
        list.appendChild(more);
      }
    }

    const myRankBar = $("yourRankBar");
    const myRank = Number(state.profile?.my_rank || 0);
    if (myRank > 0) {
      myRankBar.textContent =
        state.lang === "fa"
          ? `رتبه زنده شما: #${myRank} از ${fmt(allPlayers.length)} بازیکن`
          : `Your live rank: #${myRank} of ${fmt(allPlayers.length)} players`;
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
  let playToken = 0; // invalidates in-flight stream setups when the user switches tracks quickly

  function currentTrack() {
    if (!state.currentTrackId) return null;
    return state.tracks.find((x) => String(x.id) === state.currentTrackId) || state.currentTrackSnapshot || null;
  }
  function trackIndexById(id) {
    return id ? state.tracks.findIndex((x) => String(x.id) === String(id)) : -1;
  }
  function stopPlayback() {
    playToken++;
    if ("mediaSession" in navigator) {
      try { navigator.mediaSession.metadata = null; } catch (_) {}
    }
    try { realAudio.pause(); } catch (_) {}
    realAudio.removeAttribute("src");
    try { realAudio.load(); } catch (_) {}
    state.isPlaying = false;
    state.isBuffering = false;
    state.currentTrackId = "";
    state.currentTrackSnapshot = null;
    state.listenSessionId = null;
    const mini = $("miniPlayer");
    if (mini) mini.classList.add("hidden");
    document.body.classList.remove("has-player");
  }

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
    } else if (state.isPlaying && state.isBuffering) {
      miniLbl.textContent = tx("buffering");
      fpBadge.textContent = tx("buffering");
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
      fpBadge.textContent = state.lang === "fa" ? "🎧 پخش مستقیم ابری · پس از ۶۰ ثانیه +5 XP دریافت می‌کنی" : "🎧 Direct Cloud Stream · Earn +5 XP after 60s";
    }
  }

  async function sendListeningHeartbeat(force) {
    const tr = currentTrack();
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
        await Promise.all([loadDashboard(), refreshLiveLeaderboard(false)]);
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
    const tr = currentTrack();
    if (!tr) return;
    const total = Number.isFinite(realAudio.duration) && realAudio.duration > 0 ? realAudio.duration : Number(tr.duration || 0);
    const current = Number.isFinite(realAudio.currentTime) ? realAudio.currentTime : 0;
    $("miniProgressFill").style.width = state.progressPct + "%";
    $("fpRange").value = String(Math.floor(state.progressPct));
    $("fpCurrentTime").textContent = formatDuration(current);
    $("fpTotalTime").textContent = formatDuration(total);
    updateMediaPosition();
  }

  function updateMediaSession(track) {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (track && typeof window.MediaMetadata === "function") {
      try {
        session.metadata = new window.MediaMetadata({
          title: String(track.title || "BatMusic"),
          artist: String(track.artist || "Unknown Artist"),
          album: "BatMusic",
        });
      } catch (_) {}
    }
    const handlers = {
      play: () => { void togglePlayPause(); },
      pause: () => { if (!realAudio.paused) realAudio.pause(); },
      nexttrack: () => { void nextTrack(); },
      previoustrack: () => { void prevTrack(); },
      seekto: (details) => {
        if (Number.isFinite(details?.seekTime) && Number.isFinite(realAudio.duration) && realAudio.duration > 0) {
          realAudio.currentTime = Math.max(0, Math.min(realAudio.duration, details.seekTime));
        }
      },
    };
    Object.entries(handlers).forEach(([action, handler]) => {
      try { session.setActionHandler(action, handler); } catch (_) {}
    });
  }

  function updateMediaPosition() {
    if (!("mediaSession" in navigator) || typeof navigator.mediaSession.setPositionState !== "function") return;
    const duration = Number(realAudio.duration);
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: Number(realAudio.playbackRate) || 1,
        position: Math.max(0, Math.min(duration, Number(realAudio.currentTime) || 0)),
      });
    } catch (_) {}
  }

  function updatePlayerUI() {
    const tr = currentTrack();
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
    updateMediaSession(tr);
    updatePlaybackOptionButtons();
  }

  function newSessionId() {
    return typeof crypto?.randomUUID === "function"
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
          const n = Math.floor(Math.random() * 16);
          return (c === "x" ? n : (n & 3) | 8).toString(16);
        });
  }

  // Ask the server for a short-lived signed stream URL and start playback (optionally resuming).
  async function startStream(track, token, resumeAt = 0) {
    const ticket = await callMiniApi("stream_ticket", { track_id: track.id });
    if (token !== playToken) return false;
    if (!ticket.ok || !ticket.stream_url) throw new Error(ticket.reason || ticket.error || "STREAM_TICKET_FAILED");
    realAudio.crossOrigin = "anonymous";
    realAudio.src = ticket.stream_url;
    if (resumeAt > 0) {
      realAudio.addEventListener("loadedmetadata", () => {
        try { realAudio.currentTime = resumeAt; } catch (_) {}
      }, { once: true });
    }
    await realAudio.play();
    return token === playToken;
  }

  async function selectAndPlayTrack(idx) {
    if (idx < 0 || idx >= state.tracks.length) return;
    if (!navigator.onLine || state.tracksOffline) {
      showToast(state.lang === "fa" ? "فهرست آفلاین است؛ برای پخش به اینترنت وصل شو." : "This is an offline list. Connect to the internet to play.");
      return;
    }
    haptic("light");
    const track = state.tracks[idx];
    if (!state.playbackQueueIds.length) syncPlaybackQueue();
    if (!state.playbackQueueIds.includes(String(track.id))) {
      state.playbackQueueIds.push(String(track.id));
      savePlayerSettings();
    }
    if (state.currentTrackId === String(track.id) && realAudio.getAttribute("src")) {
      await togglePlayPause();
      return;
    }
    const token = ++playToken;
    state.currentTrackId = String(track.id);
    state.currentTrackSnapshot = track;
    state.progressPct = 0;
    state.isPlaying = false;
    state.isBuffering = false;
    state.streamRetries = 0;
    state.listenSessionId = newSessionId();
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
      // Wait until the server confirms the listening session before audio starts.
      // This prevents the first 15-second heartbeat racing the initial session insert.
      const sessionStart = await callMiniApi("listening_heartbeat", {
        track_id: track.id,
        session_id: state.listenSessionId,
        elapsed_sec: 0,
      });
      if (!sessionStart?.ok) throw new Error(sessionStart?.reason || "LISTENING_SESSION_FAILED");
      const started = await startStream(track, token);
      if (!started) return;
      state.isPlaying = true;
      updatePlayerUI();
      renderTracks();
    } catch (e) {
      if (token !== playToken) return;
      state.isPlaying = false;
      updatePlayerUI();
      renderTracks();
      const msg = e instanceof Error ? e.message : "PLAYBACK_FAILED";
      showToast(
        msg === "OPEN_FROM_TELEGRAM"
          ? state.lang === "fa" ? "مینی‌اپ را از داخل تلگرام باز کن." : "Open inside Telegram."
          : msg === "rate_limited"
            ? errText({ error: "rate_limited" })
            : state.lang === "fa" ? "خطای پخش مستقیم — از دکمه ✈ برای ارسال در چت استفاده کن." : "Stream error — use ✈ to send to chat.",
      );
    }
  }

  // Connection dropped mid-song, or the 5-minute stream ticket expired: fetch a new ticket and resume where we were.
  async function recoverStream() {
    const track = currentTrack();
    const hasSrc = Boolean(realAudio.getAttribute("src"));
    const code = realAudio.error?.code || 0;
    if (!track || !hasSrc || state.streamRetries >= 2 || ![2, 4].includes(code)) return;
    state.streamRetries++;
    const at = Math.floor(realAudio.currentTime || 0);
    const token = ++playToken;
    try {
      await wait(600 * state.streamRetries);
      if (token !== playToken) return;
      const ok = await startStream(track, token, at);
      if (ok) showToast(tx("reconnecting"));
    } catch (_) {
      if (token === playToken) {
        state.isPlaying = false;
        updatePlayerUI();
        showToast(state.lang === "fa" ? "پخش قطع شد؛ اینترنت را بررسی و دوباره پخش کن." : "Playback interrupted; check your connection and play again.");
      }
    }
  }

  async function togglePlayPause() {
    if (!state.currentTrackId && state.tracks.length) {
      await selectAndPlayTrack(0);
      return;
    }
    if (realAudio.paused) {
      if (!realAudio.getAttribute("src")) {
        const i = trackIndexById(state.currentTrackId);
        state.currentTrackId = "";
        await selectAndPlayTrack(i >= 0 ? i : 0);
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

  function shuffledIds(ids, keepCurrent = true) {
    const current = state.currentTrackId;
    const pool = ids.filter((id) => !keepCurrent || id !== current);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return keepCurrent && current && ids.includes(current) ? [current, ...pool] : pool;
  }

  function syncPlaybackQueue() {
    const valid = state.tracks.map((tr) => String(tr.id)).filter(Boolean);
    let queue;
    if (state.shuffleEnabled) {
      queue = state.playbackQueueIds.filter((id) => valid.includes(id));
      valid.forEach((id) => { if (!queue.includes(id)) queue.push(id); });
      if (!queue.length) queue = shuffledIds(valid, true);
    } else {
      queue = valid.slice();
    }
    state.playbackQueueIds = queue;
    savePlayerSettings();
  }

  function updatePlaybackOptionButtons() {
    const shuffle = $("fpShuffleBtn");
    const repeat = $("fpRepeatBtn");
    if (!shuffle || !repeat) return;
    shuffle.classList.toggle("active", state.shuffleEnabled);
    shuffle.setAttribute("aria-pressed", String(state.shuffleEnabled));
    shuffle.textContent = state.lang === "fa"
      ? `🔀 تصادفی: ${state.shuffleEnabled ? "روشن" : "خاموش"}`
      : `🔀 Shuffle: ${state.shuffleEnabled ? "On" : "Off"}`;
    repeat.classList.toggle("active", state.repeatMode !== "off");
    repeat.setAttribute("aria-pressed", String(state.repeatMode !== "off"));
    const repeatLabel = state.repeatMode === "one" ? (state.lang === "fa" ? "یک آهنگ" : "One")
      : state.repeatMode === "all" ? (state.lang === "fa" ? "همه" : "All")
      : (state.lang === "fa" ? "خاموش" : "Off");
    repeat.textContent = `${state.repeatMode === "one" ? "🔂" : "🔁"} ${state.lang === "fa" ? "تکرار" : "Repeat"}: ${repeatLabel}`;
  }

  function toggleShuffle() {
    state.shuffleEnabled = !state.shuffleEnabled;
    if (state.shuffleEnabled) {
      const valid = state.tracks.map((tr) => String(tr.id)).filter(Boolean);
      state.playbackQueueIds = shuffledIds(valid, true);
      savePlayerSettings();
    } else {
      syncPlaybackQueue();
    }
    updatePlaybackOptionButtons();
  }

  function cycleRepeat() {
    state.repeatMode = state.repeatMode === "off" ? "all" : state.repeatMode === "all" ? "one" : "off";
    updatePlaybackOptionButtons();
    savePlayerSettings();
  }

  async function nextTrack(automatic = false) {
    if (!state.tracks.length) return;
    if (automatic && state.repeatMode === "one" && state.currentTrackId) {
      try {
        realAudio.currentTime = 0;
        await realAudio.play();
        return;
      } catch (_) {
        const sameIndex = trackIndexById(state.currentTrackId);
        if (sameIndex >= 0) { state.currentTrackId = ""; await selectAndPlayTrack(sameIndex); return; }
      }
    }
    if (!state.playbackQueueIds.length) syncPlaybackQueue();
    const currentAt = state.playbackQueueIds.indexOf(state.currentTrackId);
    let nextAt = currentAt + 1;
    if (nextAt >= state.playbackQueueIds.length) {
      if (state.repeatMode === "all") nextAt = 0;
      else {
        if (automatic) stopPlayback();
        return;
      }
    }
    const nextId = state.playbackQueueIds[nextAt];
    const idx = trackIndexById(nextId);
    if (idx >= 0) await selectAndPlayTrack(idx);
  }

  async function prevTrack() {
    if (!state.tracks.length) return;
    if (realAudio.currentTime > 3) { realAudio.currentTime = 0; return; }
    if (!state.playbackQueueIds.length) syncPlaybackQueue();
    const currentAt = state.playbackQueueIds.indexOf(state.currentTrackId);
    let prevAt = currentAt - 1;
    if (prevAt < 0) {
      if (state.repeatMode === "all") prevAt = state.playbackQueueIds.length - 1;
      else { realAudio.currentTime = 0; return; }
    }
    const prevId = state.playbackQueueIds[prevAt];
    const idx = trackIndexById(prevId);
    if (idx >= 0) await selectAndPlayTrack(idx);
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
    state.isBuffering = false;
    updatePlayerUI();
    renderTracks();
    void sendListeningHeartbeat(true);
  });
  realAudio.addEventListener("waiting", () => {
    state.isBuffering = true;
    updateListenStatusText();
  });
  ["playing", "canplay"].forEach((evt) =>
    realAudio.addEventListener(evt, () => {
      if (!state.isBuffering) return;
      state.isBuffering = false;
      updateListenStatusText();
    }),
  );
  realAudio.addEventListener("ended", () => {
    state.isPlaying = false;
    void sendListeningHeartbeat(true);
    void nextTrack(true);
  });
  realAudio.addEventListener("error", () => {
    state.isPlaying = false;
    state.isBuffering = false;
    updatePlayerUI();
    renderTracks();
    void recoverStream();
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
  // Coalesce concurrent loads; if one is requested while another is running, run once more afterwards
  // (so a post-action refresh never returns data older than the action).
  let dashboardPromise = null;
  let dashboardRerun = false;
  let lastDashboardAt = 0;
  function loadDashboard() {
    if (dashboardPromise) {
      dashboardRerun = true;
      return dashboardPromise;
    }
    dashboardPromise = (async () => {
      try {
        do {
          dashboardRerun = false;
          await doLoadDashboard();
        } while (dashboardRerun);
      } finally {
        dashboardPromise = null;
        lastDashboardAt = Date.now();
      }
    })();
    return dashboardPromise;
  }

  // "not_linked" is a normal state (new user / after unlink) — not an error.
  function applyUnlinkedState() {
    stopPlayback();
    state.isLinked = false;
    const u = telegramUnsafeUser;
    const name = u ? [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || "BatMusic" : "BatMusic";
    state.profile = { display_name: name, username: u?.username || "", xp_total: 0, xp_balance: 0, level: 1, is_vip: false };
    state.streakDays = 0;
    state.dailyClaimed = false;
    state.nextGiftAt = null;
    state.tracks = [];
    state.tracksLoaded = false;
    state.tracksOffline = false;
    state.playbackQueueIds = [];
    store.remove(TRACKS_CACHE_KEY);
    savePlayerSettings();
    state.favorites = new Set();
    state.shop = [];
    state.badges = [];
    state.dailyQuests = {};
    state.ownedThemes = ["violet"];
    state.ownedBadges = [];
    state.referralLink = "";
    state.theme = "violet";
    sectionStamp.clear();
    if (bootstrapCacheKey) store.remove(bootstrapCacheKey);
  }

  async function doLoadDashboard() {
    if (!state.isTelegram || !hasTelegramInitData) {
      state.booted = true;
      renderAllDynamic();
      return;
    }
    if (state.sessionExpired) return;
    try {
      const data = await callMiniApi("bootstrap");
      if (state.sessionExpired) return; // banner already explains it

      if (data.reason === "not_linked" || data.linked === false) {
        clearBanner(true);
        applyUnlinkedState();
        state.booted = true;
        state.hasCachedBootstrap = false;
        applyTheme("violet", true);
        applyLanguage();
        if (state.activeTab === "rank") void refreshLiveLeaderboard(false);
        return;
      }

      if (!data.ok) {
        const transient = [429, 502, 503, 504].includes(data.http_status) || data.error === "temporarily_unavailable" || data.error === "rate_limited";
        setBanner({
          title: transient ? tx("busyTitle") : tx("apiTitle"),
          desc: errText(data),
          action: tx("retry"),
          onAction: () => void loadDashboard(),
          warning: transient,
          persistent: true,
        });
        state.booted = true;
        renderProfileAndStats();
        return;
      }

      clearBanner(true);
      state.booted = true;
      state.isLinked = Boolean(data.linked);
      state.leaderboardVisible = data.leaderboard_visible !== false;
      state.profile = data.profile || state.profile;
      state.streakDays = Number(data.streak_days || 0);
      state.dailyClaimed = Boolean(data.daily_claimed);
      state.nextGiftAt = data.next_gift_at || null;
      if (Array.isArray(data.tracks)) {
        state.tracks = data.tracks; state.tracksLoaded = true; state.tracksOffline = false;
        cacheTrackMetadata(state.tracks); syncPlaybackQueue();
      }
      state.favorites = new Set(state.tracks.filter((x) => x.is_favorite).map((x) => String(x.id)));
      if (Array.isArray(data.shop)) state.shop = data.shop;
      if (Array.isArray(data.leaderboard)) state.leaderboard = data.leaderboard;
      state.leaderboardUpdatedAt = data.leaderboard_updated_at || state.leaderboardUpdatedAt || new Date().toISOString();
      state.badges = Array.isArray(data.badges) ? data.badges : [];
      state.dailyQuests = data.daily_quests || {};
      // bootstrap does not carry the inventory: keep what we already know instead of resetting it
      // (resetting locked every purchased theme until the Shop tab was opened).
      if (Array.isArray(data.owned_themes)) state.ownedThemes = data.owned_themes;
      else if (!Array.isArray(state.ownedThemes) || !state.ownedThemes.length) state.ownedThemes = ["violet"];
      if (Array.isArray(data.owned_badges)) state.ownedBadges = data.owned_badges;
      state.referralLink = data.profile?.referral_link || "";
      if (!store.get("bat_lang") && (data.language === "en" || data.language === "fa")) state.lang = data.language;

      const equipped = String(data.profile?.equipped_theme || "violet");
      if (equipped !== "violet" && !state.ownedThemes.includes(equipped)) state.ownedThemes = [...state.ownedThemes, equipped];
      state.theme = equipped;

      applyTheme(state.theme, true);
      applyLanguage();
      saveBootstrapCache();
      void loadSection("tracks");
      // Inventory + custom theme colours come from the shop catalogue: fetch once, quietly, in idle time.
      if (!sectionStamp.has("shop")) {
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
        idle(() => void loadSection("shop"));
      }
    } catch (error) {
      state.booted = true;
      renderProfileAndStats();
      showNetworkBanner(error instanceof Error ? error.message : "NETWORK_ERROR");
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
        showToast(
          reasonMap[r.reason] ||
            (r.error === "rate_limited" || r.error === "temporarily_unavailable"
              ? errText(r)
              : state.lang === "fa" ? "کد نامعتبر یا منقضی شده است." : "Invalid or expired code."),
        );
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
        if (r.reason === "already_linked") { await loadDashboard(); return; }
        showToast(errText(r, state.lang === "fa" ? "ساخت حساب انجام نشد." : "Registration failed."));
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ساخت حساب" : "Registration error");
    } finally {
      btn.disabled = false;
    }
  }

  async function handleUnlinkAccount() {
    if (!state.isTelegram || !state.isLinked) return;
    const confirmed = await confirmDialog(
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
        applyUnlinkedState();
        state.booted = true;
        applyTheme("violet", true);
        applyLanguage();
        closeAllModals();
        await loadDashboard();
      } else {
        showToast(errText(r));
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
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
            : errText(r),
        );
        await loadDashboard();
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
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
        showToast(errText(r));
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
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
        showToast(errText(r));
      }
      await loadDashboard();
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
    } finally {
      state.busyTracks.delete(key);
      document.querySelectorAll(`[data-track-id="${CSS.escape(key)}"]`).forEach((b) => (b.disabled = false));
    }
  }

  async function submitAiPrompt() {
    const input = $("aiPrompt");
    const q = input.value.trim();
    if (q.length < 4) { if (q.length) showToast(tx("aiTooShort")); return; }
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
        text: r.ok && r.reply ? r.reply : errText(r, state.lang === "fa" ? "پاسخی دریافت نشد." : "No reply received."),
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
      image.referrerPolicy = "no-referrer";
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
    $("shopModalPrice").textContent = `${fmt(price)} XP`;

    const isOwnedPermanent = Boolean(item.owned && item.category !== "vip");
    $("shopModalBalanceHint").textContent = isOwnedPermanent
      ? item.sellable
        ? state.lang === "fa"
          ? "می‌توانی این آیتم را تجهیز کنی یا با ۵۰٪ بازگشت XP بفروشی (XP کل و رتبه‌ات تغییر نمی‌کند)."
          : "Equip this item or sell it back for 50% XP refund (your Total XP & Rank stay untouched)."
        : state.lang === "fa" ? "این آیتم در کیف توست؛ می‌توانی آن را تجهیز کنی." : "You own this item; you can equip it."
      : balance >= price
        ? state.lang === "fa"
          ? `موجودی پس از خرید: ${fmt((balance - price))} XP`
          : `Balance after purchase: ${fmt((balance - price))} XP`
        : state.lang === "fa"
          ? `نیاز به ${fmt((price - balance))} XP بیشتر`
          : `Need ${fmt((price - balance))} more XP`;

    const buyBtn = $("confirmBuyBtn");
    buyBtn.textContent = isOwnedPermanent ? t().equipNow : t().buyNow;
    buyBtn.disabled = !isOwnedPermanent && balance < price && state.isLinked;

    const sellBtn = $("confirmSellBtn");
    if (item.sellable && Number(item.sell_price) > 0) {
      sellBtn.classList.remove("hidden");
      sellBtn.textContent =
        state.lang === "fa"
          ? `💸 فروش آیتم (+${fmt(Number(item.sell_price))} XP به موجودی)`
          : `💸 Sell Item (+${fmt(Number(item.sell_price))} XP refund)`;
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
        void loadSection("shop", true);
      } else {
        haptic("warning");
        showToast(errText(r));
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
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
            ? `💸 آیتم فروخته شد! +${fmt(Number(r.xp_refunded || item.sell_price))} XP به موجودی اضافه شد.`
            : `💸 Sold! +${fmt(Number(r.xp_refunded || item.sell_price))} XP refunded.`,
        );
        closeAllModals();
        await loadDashboard();
        void loadSection("shop", true);
      } else {
        haptic("warning");
        showToast(errText(r));
      }
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور" : "Connection error");
    } finally {
      btn.disabled = false;
    }
  }

  const XP_LABELS = {
    fa: { onboarding: "شروع و اتصال حساب", register: "ثبت‌نام", play_track: "پخش آهنگ", ask_ai: "گفتگو با BatAI", get_lyrics: "جست‌وجوی متن آهنگ",
      referral_inviter: "دعوت دوست", cloud_track_saved: "ذخیره آهنگ ابری", maui_listening: "شنیدن در اپ", daily_gift: "هدیه روزانه",
      daily_combo_quest: "پاداش مأموریت", purchase: "خرید از فروشگاه", shop_purchase: "خرید از فروشگاه", shop_sell: "فروش آیتم" },
    en: { onboarding: "Onboarding", register: "Registration", play_track: "Played a track", ask_ai: "BatAI chat", get_lyrics: "Lyrics lookup",
      referral_inviter: "Friend invited", cloud_track_saved: "Cloud track saved", maui_listening: "Listening in app", daily_gift: "Daily gift",
      daily_combo_quest: "Quest bonus", purchase: "Shop purchase", shop_purchase: "Shop purchase", shop_sell: "Item sold" },
  };
  function xpLabel(code) {
    const key = String(code || "");
    const hit = (XP_LABELS[state.lang] || XP_LABELS.fa)[key];
    return hit || key.replace(/_/g, " ").trim() || "XP";
  }

  async function loadXpHistory() {
    if (!state.isTelegram || !state.isLinked) return showToast(state.lang === "fa" ? "ابتدا اکانتت را متصل کن." : "Link account first.");
    const btn = $("xpHistoryBtn");
    btn.disabled = true;
    try {
      const r = await callMiniApi("xp_history");
      if (!r?.ok) { showToast(errText(r)); return; }
      const list = $("xpHistoryList");
      list.textContent = "";
      (r.events || []).forEach((ev) => {
        const row = document.createElement("div");
        row.className = "history-row";
        const label = document.createElement("span");
        label.textContent = xpLabel(ev.action_type || ev.event_type);
        const val = document.createElement("strong");
        const delta = Number(ev.balance_delta ?? ev.xp_delta ?? 0);
        val.textContent = (delta > 0 ? "+" : "") + fmt(delta) + " XP";
        val.style.color = delta >= 0 ? "var(--success)" : "var(--danger)";
        row.append(label, val);
        list.appendChild(row);
      });
      if (!list.children.length) {
        list.textContent = tx("historyEmpty");
      }
    } catch {
      showToast(errText({ error: "temporarily_unavailable" }));
    } finally {
      btn.disabled = false;
    }
  }

  // Live leaderboard: polled only while the Top tab is visible (saves data and the server's 30 req/min limit).
  let leaderboardRefreshBusy = false;
  let leaderboardRefreshPending = false;
  let leaderboardTimer = null;
  async function refreshLiveLeaderboard(showFeedback = false) {
    if (!state.isTelegram || !hasTelegramInitData || state.sessionExpired) return;
    if (leaderboardRefreshBusy) {
      // If the user changes period or taps refresh during an in-flight request,
      // run one more request with the latest selected period after this one settles.
      leaderboardRefreshPending = true;
      return;
    }
    if (!showFeedback && (document.hidden || Date.now() < rateLimitedUntil)) return;
    leaderboardRefreshBusy = true;
    if (!state.leaderboard.length) { state.leaderboardLoading = true; renderLeaderboard(); }
    try {
      const data = await callMiniApi("leaderboard", { period: state.leaderboardPeriod });
      if (data?.ok && Array.isArray(data.leaderboard)) {
        state.leaderboard = data.leaderboard;
        state.leaderboardError = "";
        state.leaderboardUpdatedAt = data.updated_at || new Date().toISOString();
        if (state.profile) {
          state.profile.my_rank = Number(data.my_rank) > 0 ? Number(data.my_rank) : null;
        }
        if (showFeedback) showToast(state.lang === "fa" ? "✅ لیدربورد زنده بروزرسانی شد" : "✅ Live leaderboard updated");
      } else {
        state.leaderboardError = data?.reason === "not_linked" ? "not_linked" : "failed";
        if (showFeedback) showToast(errText(data));
      }
    } catch (_) {
      state.leaderboardError = "failed";
      if (showFeedback) showToast(errText({ error: "temporarily_unavailable" }));
    } finally {
      leaderboardRefreshBusy = false;
      state.leaderboardLoading = false;
      renderLeaderboard();
      renderProfileAndStats();
      if (state.isLinked) saveBootstrapCache();
      if (leaderboardRefreshPending) {
        leaderboardRefreshPending = false;
        if (!document.hidden && Date.now() >= rateLimitedUntil) void refreshLiveLeaderboard(false);
      }
    }
  }

  function scheduleLeaderboardPolling() {
    clearInterval(leaderboardTimer);
    leaderboardTimer = null;
    if (state.activeTab !== "rank" || document.hidden) return;
    leaderboardTimer = setInterval(() => void refreshLiveLeaderboard(false), 15000);
  }

  const SECTION_TTL_MS = { tracks: 45000, shop: 300000 };
  async function loadSection(tabName, force = false) {
    if (!state.isTelegram || !hasTelegramInitData || state.sessionExpired) return;
    const action = { tracks: "tracks", shop: "shop", rank: "leaderboard" }[tabName];
    if (!action) return;
    if (action === "leaderboard") {
      await refreshLiveLeaderboard(false);
      return;
    }
    if (!state.isLinked) return; // library and shop only exist for linked accounts
    if (sectionLoads.has(action)) return sectionLoads.get(action);
    if (!force && Date.now() - (sectionStamp.get(action) || 0) < SECTION_TTL_MS[action]) return;
    const task = callMiniApi(action)
      .then((data) => {
        if (!data?.ok) throw new Error(data?.error || data?.reason || "section_load_failed");
        if (action === "tracks") {
          state.tracks = Array.isArray(data.tracks) ? data.tracks : [];
          state.tracksLoaded = true;
          state.tracksOffline = false;
          state.favorites = new Set(state.tracks.filter((x) => x.is_favorite).map((x) => String(x.id)));
          cacheTrackMetadata(state.tracks);
          syncPlaybackQueue();
          renderTracks();
          updatePlayerUI();
        } else if (action === "shop") {
          state.shop = Array.isArray(data.shop) ? data.shop : [];
          if (Array.isArray(data.owned_themes)) state.ownedThemes = data.owned_themes;
          state.ownedBadges = Array.isArray(data.owned_badges) ? data.owned_badges : [];
          renderShop();
          renderProfileAndStats();
          applyTheme(state.theme, true);
        }
        sectionStamp.set(action, Date.now());
        saveBootstrapCache();
      })
      .catch(() => {
        if (action === "tracks" && restoreTracksMetadataCache()) {
          state.tracksOffline = true;
          renderTracks();
          updatePlayerUI();
        }
      })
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
    window.scrollTo({ top: 0 });
    scheduleLeaderboardPolling();
    updateBackButton();
  }

  function setAiSegment(seg) {
    const isChat = seg === "chat";
    $("segAiBtn").classList.toggle("active", isChat);
    $("segLyricsBtn").classList.toggle("active", !isChat);
    $("panel-ai-chat").classList.toggle("hidden", !isChat);
    $("panel-lyrics").classList.toggle("hidden", isChat);
  }

  const MODAL_IDS = ["playerModal", "settingsModal", "shopModal"];
  const anyModalOpen = () => MODAL_IDS.some((id) => !$(id).classList.contains("hidden"));

  // Telegram's native Back button: closes the open sheet, otherwise returns to Home.
  function updateBackButton() {
    try {
      if (anyModalOpen() || state.activeTab !== "home") tg?.BackButton?.show();
      else tg?.BackButton?.hide();
    } catch (_) {}
  }

  function openModal(id) {
    $(id).classList.remove("hidden");
    document.body.classList.add("modal-open");
    updateBackButton();
  }

  function closeAllModals() {
    MODAL_IDS.forEach((id) => $(id).classList.add("hidden"));
    document.body.classList.remove("modal-open");
    updateBackButton();
  }

  let telegramUiBoundTo = null;
  function bindTelegramUi() {
    if (!tg || telegramUiBoundTo === tg) return;
    telegramUiBoundTo = tg;
    try {
      tg.BackButton?.onClick(() => {
        if (anyModalOpen()) closeAllModals();
        else if (state.activeTab !== "home") switchTab("home");
      });
    } catch (_) {}
    try {
      // Stop accidental swipe-down-to-close while scrolling lists or dragging the seek bar (Bot API 7.7+).
      if (tg.isVersionAtLeast?.("7.7")) tg.disableVerticalSwipes?.();
    } catch (_) {}
    try {
      if (tg.isVersionAtLeast?.("7.10")) tg.setBottomBarColor?.("#06070d");
    } catch (_) {}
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
  bindTelegramUi();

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
    showToast(state.lang === "fa" ? "در حال همگام‌سازی..." : "Syncing...");
    void loadDashboard().then(() => loadSection("tracks", true));
  };
  $("forceRefreshBtn").onclick = () => {
    haptic("light");
    closeAllModals();
    showToast(state.lang === "fa" ? "در حال همگام‌سازی..." : "Syncing...");
    void loadDashboard()
      .then(() => Promise.all([loadSection("tracks", true), loadSection("shop", true)]))
      .then(() => showToast(state.lang === "fa" ? "داده‌ها بروزرسانی شد" : "Data synced"));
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
    state.rankLimit = 50;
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
  $("shareProfileCardBtn").onclick = () => void shareProfileCard();

  // Player controls
  $("openFullPlayer").onclick = () => { haptic("light"); openModal("playerModal"); };
  $("miniPlayerMain").onclick = () => { haptic("light"); openModal("playerModal"); };
  $("miniPlayBtn").onclick = () => void togglePlayPause();
  $("fpPlayBtn").onclick = () => void togglePlayPause();
  $("fpNextBtn").onclick = () => void nextTrack();
  $("fpPrevBtn").onclick = () => void prevTrack();
  $("fpShuffleBtn").onclick = () => toggleShuffle();
  $("fpRepeatBtn").onclick = () => cycleRepeat();
  document.querySelectorAll("[data-period]").forEach((button) => {
    button.onclick = () => {
      const period = button.dataset.period;
      if (!["all", "week", "month"].includes(period) || state.leaderboardPeriod === period) return;
      state.leaderboardPeriod = period;
      state.rankLimit = 50;
      renderLeaderboard();
      void refreshLiveLeaderboard(false);
    };
  });
  $("fpRange").oninput = (e) => {
    if (Number.isFinite(realAudio.duration) && realAudio.duration > 0) {
      realAudio.currentTime = (realAudio.duration * Number(e.target.value)) / 100;
    }
    state.progressPct = Number(e.target.value);
    updatePlayerProgress();
  };
  $("miniSendBtn").onclick = () => {
    const tr = currentTrack();
    if (tr) void sendTrackToChat(tr);
  };
  $("fpSendChatBtn").onclick = () => {
    const tr = currentTrack();
    if (tr) void sendTrackToChat(tr);
  };
  $("fpFavBtn").onclick = () => {
    const tr = currentTrack();
    if (tr) void toggleFavorite(tr.id);
  };
  $("fpFindLyricsBtn").onclick = () => {
    const tr = currentTrack();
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
    scheduleLeaderboardPolling();
    if (document.hidden || !state.isTelegram || !hasTelegramInitData) return;
    // Only re-sync if we've been away long enough for data to matter (saves data and the 30 req/min budget).
    if (Date.now() - lastDashboardAt > 30000) void loadDashboard();
    if (state.activeTab === "rank") void refreshLiveLeaderboard(false);
  });
  window.addEventListener("online", () => {
    state.tracksOffline = false;
    renderTracks();
    if (state.isTelegram && hasTelegramInitData) {
      void loadDashboard();
      if (state.activeTab === "tracks") void loadSection("tracks", true);
    }
  });
  window.addEventListener("offline", () => {
    if (state.tracks.length) {
      cacheTrackMetadata(state.tracks);
      state.tracksOffline = true;
      renderTracks();
    } else if (restoreTracksMetadataCache()) {
      state.tracksOffline = true;
      renderTracks();
    }
  });

  // Boot immediately
  restoreBootstrapCache();
  if (!navigator.onLine) {
    if (!state.tracks.length) restoreTracksMetadataCache();
    if (state.tracks.length) state.tracksOffline = true;
  }
  try {
    const savedQueue = JSON.parse(store.get(PLAYER_QUEUE_KEY) || "[]");
    if (Array.isArray(savedQueue)) state.playbackQueueIds = savedQueue.map(String).slice(0, 100);
  } catch (_) {}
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
    if (!store.get("bat_lang")) {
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
    bindTelegramUi();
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
