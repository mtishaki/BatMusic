/* =========================================================
   BatMusic Telegram Mini App — Interactive Core Engine
   Security: Zero secrets or Service Role Keys in frontend.
   Auth: Signed Telegram WebApp initData verified server-side.
   ========================================================= */

(() => {
  "use strict";

  // Render immediately. Telegram's SDK is loaded asynchronously; its load event
  // reconnects the authenticated context without blocking the first paint.
  const API_URL = "https://cszihnndxnqfkcuynero.supabase.co/functions/v1/bat-telegram-bot";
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

  const THEMES = ["violet", "cyan", "gold", "crimson"];

  // Local Preferences
  const savedLang = localStorage.getItem("bat_lang");
  const savedTheme = localStorage.getItem("bat_theme") || "violet";
  const savedFavs = [];

  const state = {
    lang: savedLang || ((tg?.initDataUnsafe?.user?.language_code || "fa").startsWith("en") ? "en" : "fa"),
    theme: THEMES.includes(savedTheme) ? savedTheme : "violet",
    isTelegram: Boolean(tg),
    hasTelegramInitData,
    isLinked: false,
    profile: null,
    streakDays: 0,
    dailyClaimed: false,
    tracks: [],
    shop: [],
    leaderboard: [],
    favorites: new Set(Array.isArray(savedFavs) ? savedFavs : []),
    badges: [],
    dailyQuests: {},
    ownedThemes: ["violet"],
    ownedBadges: [],
    referralLink: "",
    xpHistory: [],
    nextGiftAt: null,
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
    playerTimer: null,
    // AI chat history
    aiHistory: [],
    hasCachedBootstrap: false,
  };

  const MOODS = [
    { id: "night", emoji: "🌙", fa: "نیمه‌شب", en: "Late Night", subFa: "آرام و عمیق", subEn: "Deep & chill", grad: "linear-gradient(135deg,#312e81,#6d28d9)", promptFa: "۵ آهنگ آرام و خفن برای گوش دادن در نیمه‌شب پیشنهاد بده", promptEn: "Recommend 5 chill late-night tracks" },
    { id: "focus", emoji: "🎧", fa: "تمرکز و کار", en: "Deep Focus", subFa: "بی‌کلام و لو‌فای", subEn: "Lo-Fi & ambient", grad: "linear-gradient(135deg,#0f766e,#0284c7)", promptFa: "یک پلی‌لیست برای تمرکز بالا و برنامه‌نویسی پیشنهاد بده", promptEn: "Suggest a focus & coding playlist" },
    { id: "energy", emoji: "⚡", fa: "انرژی و ورزش", en: "High Energy", subFa: "بیت تند و قوی", subEn: "High BPM boost", grad: "linear-gradient(135deg,#be123c,#ea580c)", promptFa: "۵ آهنگ پرانرژی برای تمرین و ورزش معرفی کن", promptEn: "Recommend 5 high-energy workout tracks" },
    { id: "persian", emoji: "✨", fa: "حس‌وحال ایرانی", en: "Persian Vibes", subFa: "منتخب خاص", subEn: "Curated classics", grad: "linear-gradient(135deg,#92400e,#d97706)", promptFa: "۵ آهنگ ایرانی احساسی و ماندگار معرفی کن", promptEn: "Recommend 5 timeless Persian songs" },
  ];

  const DICT = {
    fa: {
      brandSub: "دنیای موسیقی تو",
      liveBadge: "متصل",
      previewBadge: "پیش‌نمایش",
      greeting: "خوش برگشتی",
      xpProgress: "پیشرفت تا سطح بعدی",
      xp: "امتیاز XP",
      streak: "روز متوالی",
      tracksCount: "آهنگ ابری",
      rankPos: "رتبه شما",
      giftTitle: "هدیه روزانه BatMusic",
      giftDesc: "هر روز سر بزن، استریکت رو حفظ کن و امتیاز XP بگیر.",
      giftBtn: "🎁 دریافت هدیه امروز (+25 XP)",
      giftClaimed: "✅ هدیه امروز دریافت شد",
      quickTitle: "دسترسی سریع",
      qAiTitle: "BatAI",
      qAiSub: "دستیار هوشمند موسیقی",
      qLyricsTitle: "متن آهنگ",
      qLyricsSub: "جستجوی سریع لیریکس",
      qTracksTitle: "کتابخانه ابری",
      qTracksSub: "آهنگ‌های ذخیره‌شده",
      qShopTitle: "فروشگاه XP",
      qShopSub: "آیتم‌ها و ارتقای VIP",
      badgesTitle: "نشان‌ها و دستاوردها",
      recentTracksTitle: "آخرین آهنگ‌های ابری",
      seeAll: "مشاهده همه",
      searchPh: "جستجوی نام آهنگ یا خواننده...",
      fltAll: "همه آهنگ‌ها",
      fltFav: "موردعلاقه‌ها",
      fltRecent: "تازه‌ها",
      moodsTitle: "پلی‌لیست‌های پیشنهادی BatMusic",
      tracksTitle: "کتابخانه ابری تلگرام",
      refresh: "بروزرسانی",
      tracksHint: "هر آهنگی رو در @BatMusic_bot فوروارد کنی، اینجا ذخیره می‌شه و با یک لمس در چت ارسال یا پخش می‌شه.",
      emptyTracks: "هنوز آهنگی در کتابخانه ابری ثبت نشده است. یک فایل صوتی در @BatMusic_bot بفرست!",
      segAi: "✨ دستیار BatAI",
      segLyrics: "📝 متن آهنگ (Lyrics)",
      aiTitle: "دستیار هوشمند BatAI",
      aiSub: "پیشنهاد آهنگ، ساخت پلی‌لیست، تحلیل موسیقی و پاسخ فوری",
      aiPh: "از BatAI درباره موسیقی بپرس...",
      aiWelcome: "سلام! من BatAI هستم 🦇\nبگو چه حال‌وهوایی داری تا آهنگ، پلی‌لیست یا تحلیل موسیقی برات آماده کنم.",
      lyricsTitle: "جستجوی متن آهنگ (BatLyrics)",
      lyricsDesc: "نام خواننده و عنوان آهنگ را وارد کن تا متن کامل آن را دریافت کنی.",
      lyricsArtistPh: "نام خواننده (مثلاً: شادمهر عقیلی)",
      lyricsSongPh: "نام آهنگ (مثلاً: تقدیر)",
      lyricsBtn: "🔍 دریافت متن آهنگ",
      copy: "کپی",
      copied: "کپی شد!",
      shopBalLabel: "موجودی فعلی شما",
      shopDaily: "+25 XP روزانه",
      shopCatAll: "همه",
      shopCatTheme: "تم و ظاهر",
      shopCatBadge: "نشان‌ها",
      shopCatVip: "VIP",
      vipPerksTitle: "امکانات اشتراک BatMusic VIP",
      vipPerksSub: "هماهنگ کامل بین اپلیکیشن BatMusic و ربات تلگرام",
      vipPerks: [
        "🎧 دسترسی کامل به کتابخانه ابری بدون محدودیت",
        "✨ استفاده پیشرفته از BatAI و جستجوی فوری متن آهنگ",
        "👑 نشان طلایی VIP و هاله اختصاصی در پروفایل و لیدربورد",
        "⚡ همگام‌سازی خودکار XP و استریک با اپ BatMusic"
      ],
      rankTitle: "🏆 برترین‌های BatMusic",
      tabHome: "خانه",
      tabTracks: "کتابخانه",
      tabAi: "BatAI",
      tabShop: "فروشگاه",
      tabRank: "برترین‌ها",
      fpHeader: "در حال پخش از BatMusic",
      fpSend: "✈ ارسال فایل کامل در چت تلگرام",
      fpLyrics: "📝 متن این آهنگ",
      settingsTitle: "حساب کاربری و تنظیمات",
      accStatusTitle: "وضعیت اتصال BatMusic",
      themePickTitle: "تم رنگی مینی‌اپ",
      commandsTitle: "دستورهای سریع ربات @BatMusic_bot",
      forceRefresh: "🔄 همگام‌سازی مجدد داده‌ها",
      openBot: "باز کردن چت @BatMusic_bot",
      buyNow: "خرید با XP",
      notEnoughXp: "امتیاز XP شما برای این آیتم کافی نیست.",
      sentChatOk: "آهنگ در چت تلگرام ارسال شد!",
      sentChatErr: "ارسال آهنگ در حالت پیش‌نمایش فعال نیست؛ از داخل ربات تست کنید.",
      giftOk: (xp) => `+${xp} XP به حساب شما اضافه شد! 🎉`,
      giftAlready: "هدیه امروز قبلاً دریافت شده است.",
      previewBannerTitle: "حالت پیش‌نمایش مرورگر",
      previewBannerDesc: "برای مشاهده XP واقعی، هدیه روزانه و آهنگ‌های خودتان از داخل @BatMusic_bot باز کنید.",
      previewBannerBtn: "باز کردن ربات",
      unlinkedBannerTitle: "حساب BatMusic متصل نیست",
      unlinkedBannerDesc: "در ربات دستور /register یا /link را بزنید تا پروفایل و XP شما همگام شود.",
      unlinkedBannerBtn: "راهنمای اتصال",
      aiChips: ["پیشنهاد ۵ آهنگ شبانه 🌙", "پلی‌لیست تمرکز 🎧", "آهنگ پرانرژی برای ورزش ⚡", "معرفی شاهکار ایرانی ✨"],
      badges: [
        { id: "b1", emoji: "🦇", fa: "خفاش تازه‌وارد", en: "Early Bat", reqFa: "اتصال حساب", reqEn: "Linked", check: (s) => s.isLinked || !s.isTelegram },
        { id: "b2", emoji: "🔥", fa: "استریک ۳ روزه", en: "3-Day Flame", reqFa: "۳ روز متوالی", reqEn: "3d streak", check: (s) => s.streakDays >= 3 },
        { id: "b3", emoji: "⚡", fa: "قهرمان ۷ روزه", en: "7-Day Pro", reqFa: "۷ روز متوالی", reqEn: "7d streak", check: (s) => s.streakDays >= 7 },
        { id: "b4", emoji: "☁️", fa: "کلکسیونر ابری", en: "Cloud Keeper", reqFa: "۳+ آهنگ ابری", reqEn: "3+ tracks", check: (s) => s.tracks.length >= 3 },
        { id: "b5", emoji: "💎", fa: "هزارتایی XP", en: "1K Club", reqFa: "۱۰۰۰+ XP", reqEn: "1000+ XP", check: (s) => (s.profile?.xp_total || 0) >= 1000 },
        { id: "b6", emoji: "👑", fa: "عضو VIP", en: "VIP Legend", reqFa: "اشتراک VIP", reqEn: "VIP Plan", check: (s) => Boolean(s.profile?.is_vip) },
      ],
    },
    en: {
      brandSub: "YOUR MUSIC UNIVERSE",
      liveBadge: "LIVE",
      previewBadge: "PREVIEW",
      greeting: "Welcome back",
      xpProgress: "Progress to next level",
      xp: "Total XP",
      streak: "Streak",
      tracksCount: "Cloud Tracks",
      rankPos: "Your Rank",
      giftTitle: "BatMusic Daily Gift",
      giftDesc: "Check in every day, keep your streak alive, and earn XP.",
      giftBtn: "🎁 Claim Daily Gift (+25 XP)",
      giftClaimed: "✅ Today's Gift Claimed",
      quickTitle: "Quick Actions",
      qAiTitle: "BatAI",
      qAiSub: "Smart music assistant",
      qLyricsTitle: "Lyrics",
      qLyricsSub: "Instant lyrics finder",
      qTracksTitle: "Cloud Library",
      qTracksSub: "Saved bot tracks",
      qShopTitle: "XP Shop",
      qShopSub: "Items & VIP perks",
      badgesTitle: "Badges & Milestones",
      recentTracksTitle: "Recent Cloud Tracks",
      seeAll: "See All",
      searchPh: "Search tracks or artists...",
      fltAll: "All Tracks",
      fltFav: "Favorites",
      fltRecent: "Recent",
      moodsTitle: "Curated BatMusic Moods",
      tracksTitle: "Telegram Cloud Library",
      refresh: "Refresh",
      tracksHint: "Forward any audio to @BatMusic_bot to store it here and play or send it back to chat.",
      emptyTracks: "No cloud tracks yet. Send an audio file to @BatMusic_bot to build your library!",
      segAi: "✨ BatAI Assistant",
      segLyrics: "📝 Lyrics Finder",
      aiTitle: "BatAI Music Assistant",
      aiSub: "Song recommendations, playlists, and music insights",
      aiPh: "Ask BatAI anything about music...",
      aiWelcome: "Hey! I'm BatAI 🦇\nTell me your mood and I'll recommend tracks, build a playlist, or explore lyrics with you.",
      lyricsTitle: "BatLyrics Finder",
      lyricsDesc: "Enter artist and song title to fetch the full lyrics.",
      lyricsArtistPh: "Artist (e.g., Arctic Monkeys)",
      lyricsSongPh: "Song title (e.g., 505)",
      lyricsBtn: "🔍 Find Lyrics",
      copy: "Copy",
      copied: "Copied!",
      shopBalLabel: "Your Available Balance",
      shopDaily: "+25 XP Daily",
      shopCatAll: "All",
      shopCatTheme: "Themes",
      shopCatBadge: "Badges",
      shopCatVip: "VIP",
      vipPerksTitle: "BatMusic VIP Benefits",
      vipPerksSub: "Synced seamlessly across BatMusic App & Telegram",
      vipPerks: [
        "🎧 Unlimited Telegram Cloud Library access",
        "✨ Priority BatAI assistant & instant lyrics lookup",
        "👑 Golden VIP crown & profile aura on the leaderboard",
        "⚡ Real-time XP & streak sync with BatMusic App"
      ],
      rankTitle: "🏆 BatMusic Leaderboard",
      tabHome: "Home",
      tabTracks: "Library",
      tabAi: "BatAI",
      tabShop: "Shop",
      tabRank: "Top",
      fpHeader: "Now Playing on BatMusic",
      fpSend: "✈ Send Full Audio to Telegram Chat",
      fpLyrics: "📝 View Lyrics for This Track",
      settingsTitle: "Account & Settings",
      accStatusTitle: "BatMusic Connection Status",
      themePickTitle: "Mini App Accent Theme",
      commandsTitle: "Quick @BatMusic_bot Commands",
      forceRefresh: "🔄 Sync Data Now",
      openBot: "Open @BatMusic_bot Chat",
      buyNow: "Redeem with XP",
      notEnoughXp: "Not enough XP for this item yet.",
      sentChatOk: "Sent track to your Telegram chat!",
      sentChatErr: "Sending to chat works when opened inside @BatMusic_bot.",
      giftOk: (xp) => `Claimed +${xp} XP! 🎉`,
      giftAlready: "Daily gift already claimed today.",
      previewBannerTitle: "Browser Preview Mode",
      previewBannerDesc: "Open from @BatMusic_bot to load your live XP, cloud tracks, and daily gifts.",
      previewBannerBtn: "Open Bot",
      unlinkedBannerTitle: "BatMusic Account Not Linked",
      unlinkedBannerDesc: "Use /register or /link in @BatMusic_bot to sync your profile and XP.",
      unlinkedBannerBtn: "How to Link",
      aiChips: ["5 chill late-night tracks 🌙", "Focus coding playlist 🎧", "High-energy workout mix ⚡", "Hidden Persian gems ✨"],
      badges: [
        { id: "b1", emoji: "🦇", fa: "خفاش تازه‌وارد", en: "Early Bat", reqFa: "اتصال حساب", reqEn: "Linked", check: (s) => s.isLinked || !s.isTelegram },
        { id: "b2", emoji: "🔥", fa: "استریک ۳ روزه", en: "3-Day Flame", reqFa: "۳ روز متوالی", reqEn: "3d streak", check: (s) => s.streakDays >= 3 },
        { id: "b3", emoji: "⚡", fa: "قهرمان ۷ روزه", en: "7-Day Pro", reqFa: "۷ روز متوالی", reqEn: "7d streak", check: (s) => s.streakDays >= 7 },
        { id: "b4", emoji: "☁️", fa: "کلکسیونر ابری", en: "Cloud Keeper", reqFa: "۳+ آهنگ ابری", reqEn: "3+ tracks", check: (s) => s.tracks.length >= 3 },
        { id: "b5", emoji: "💎", fa: "هزارتایی XP", en: "1K Club", reqFa: "۱۰۰۰+ XP", reqEn: "1000+ XP", check: (s) => (s.profile?.xp_total || 0) >= 1000 },
        { id: "b6", emoji: "👑", fa: "عضو VIP", en: "VIP Legend", reqFa: "اشتراک VIP", reqEn: "VIP Plan", check: (s) => Boolean(s.profile?.is_vip) },
      ],
    },
  };

  // Helpers
  const $ = (id) => document.getElementById(id);
  const t = () => DICT[state.lang];

  function haptic(type = "light") {
    try {
      if (!tg?.HapticFeedback) return;
      if (["success", "error", "warning"].includes(type)) {
        tg.HapticFeedback.notificationOccurred(type);
      } else {
        tg.HapticFeedback.impactOccurred(type);
      }
    } catch (_) {}
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function formatDuration(sec = 200) {
    const s = Math.max(0, Math.floor(Number(sec) || 200));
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

  // Per-user stale-while-revalidate cache. Cache is presentation data only;
  // every write/action still requires a fresh server response.
  const telegramCacheUserId = String(telegramUnsafeUser?.id || "");
  let bootstrapCacheKey = telegramCacheUserId ? "bat_bootstrap_v2_" + telegramCacheUserId : "";
  function saveBootstrapCache() {
    if (!bootstrapCacheKey || !state.isTelegram) return;
    try {
      const snapshot = {
        version: 2, saved_at: Date.now(), linked: state.isLinked,
        profile: state.profile, streakDays: state.streakDays, dailyClaimed: state.dailyClaimed,
        tracks: state.tracks, shop: state.shop, leaderboard: state.leaderboard,
        badges: state.badges, dailyQuests: state.dailyQuests, nextGiftAt: state.nextGiftAt,
        ownedThemes: state.ownedThemes, ownedBadges: state.ownedBadges,
        leaderboardVisible: state.leaderboardVisible,
        referralLink: state.referralLink, lang: state.lang, theme: state.theme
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
      if (!c || c.version !== 2 || typeof c.linked !== "boolean" || !c.profile || !Array.isArray(c.tracks) || !Array.isArray(c.shop)) return false;
      state.isLinked = Boolean(c.linked); state.hasCachedBootstrap = true;
      state.profile = c.profile; state.streakDays = Number(c.streakDays || 0);
      state.dailyClaimed = Boolean(c.dailyClaimed); state.tracks = c.tracks;
      state.shop = c.shop; state.leaderboard = Array.isArray(c.leaderboard) ? c.leaderboard : [];
      state.badges = Array.isArray(c.badges) ? c.badges : [];
      state.dailyQuests = c.dailyQuests || {}; state.nextGiftAt = c.nextGiftAt || null;
      state.ownedThemes = Array.isArray(c.ownedThemes) ? c.ownedThemes : ["violet"];
      state.ownedBadges = Array.isArray(c.ownedBadges) ? c.ownedBadges : [];
      state.leaderboardVisible = c.leaderboardVisible !== false;
      state.referralLink = c.referralLink || "";
      if (c.lang === "fa" || c.lang === "en") state.lang = c.lang;
      if (THEMES.includes(c.theme)) state.theme = c.theme;
      state.favorites = new Set(state.tracks.filter(x => x && x.is_favorite).map(x => String(x.id)));
      if (state.isLinked) { loadedSections.add("tracks"); loadedSections.add("shop"); }
      return true;
    } catch (_) { return false; }
  }

  // API Client: hard deadline for every Edge Function request.
  async function callMiniApi(action, payload = {}) {
    const timeoutMs = action === "ask_ai" || action === "get_lyrics" ? 15000 : 7000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ miniapp_action:action, init_data:tg?.initData||"", lang:state.lang, ...payload }),
      });
      const raw = await res.text();
      let data;
      try { data = JSON.parse(raw); }
      catch { data = {ok:false,error:"invalid_json",response_excerpt:raw.slice(0,240)}; }
      return {...data,http_status:res.status,http_ok:res.ok};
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
    const timeout = String(error || "").includes("TIMEOUT");
    $("statusBannerTitle").textContent = state.lang === "fa"
      ? (timeout ? "اینترنت کند است" : "اتصال به BatMusic برقرار نشد")
      : (timeout ? "Slow network" : "BatMusic is offline");
    $("statusBannerDesc").textContent = state.lang === "fa"
      ? (timeout ? "بارگذاری آنلاین بیش از حد طول کشید؛ اطلاعات ذخیره‌شده همچنان قابل مشاهده است." : "اطلاعات ذخیره‌شده نمایش داده می‌شود. اتصال اینترنت را بررسی کن.")
      : (timeout ? "The request timed out. Cached data remains available." : "Cached data is available. Check your connection.");
    $("statusBannerAction").textContent = state.lang === "fa" ? "تلاش دوباره" : "Retry";
    $("statusBannerAction").onclick = () => { $("statusBannerAction").disabled = true; loadDashboard().finally(() => { $("statusBannerAction").disabled = false; }); };
    banner.classList.add("network-warning");
  }

  // Theme & Language Application
  function applyTheme(themeName) {
    const allowed = new Set(state.ownedThemes || ["violet"]);
    if (themeName !== "violet" && !allowed.has(themeName)) {
      showToast(state.lang === "fa" ? "این تم قفل است؛ ابتدا آن را از فروشگاه تهیه کنید." : "This theme is locked. Unlock it in the Shop.");
      switchTab("shop");
      return false;
    }
    state.theme = themeName || "violet";
    document.documentElement.setAttribute("data-theme", state.theme);
    const item = (state.shop || []).find(x => String(x.id) === String(themeName));
    const safeColor = (v, fallback) => /^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : fallback;
    document.documentElement.style.setProperty("--accent", safeColor(item?.accent_hex, themeName === "gold" ? "#fbbf24" : themeName === "cyan" ? "#38bdf8" : "#8b5cf6"));
    document.documentElement.style.setProperty("--accent-2", safeColor(item?.secondary_hex, "#38bdf8"));
    localStorage.setItem("bat_theme", state.theme);
    document.querySelectorAll(".swatch").forEach(sw => sw.classList.toggle("active", sw.dataset.setTheme === state.theme));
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
    $("lblStreak").textContent = d.streak;
    $("lblTracksCount").textContent = d.tracksCount;
    $("lblRankPos").textContent = d.rankPos;
    $("giftTitle").textContent = d.giftTitle;
    $("giftDesc").textContent = d.giftDesc;
    $("giftBtnText").textContent = state.dailyClaimed ? d.giftClaimed : d.giftBtn;
    $("quickTitle").textContent = d.quickTitle;
    $("qAiTitle").textContent = d.qAiTitle;
    $("qAiSub").textContent = d.qAiSub;
    $("qLyricsTitle").textContent = d.qLyricsTitle;
    $("qLyricsSub").textContent = d.qLyricsSub;
    $("qTracksTitle").textContent = d.qTracksTitle;
    $("qTracksSub").textContent = d.qTracksSub;
    $("qShopTitle").textContent = d.qShopTitle;
    $("qShopSub").textContent = d.qShopSub;
    $("badgesTitle").textContent = d.badgesTitle;
    $("recentTracksTitle").textContent = d.recentTracksTitle;
    $("seeAllTracksBtn").textContent = d.seeAll;

    $("trackSearchInput").placeholder = d.searchPh;
    $("fltAll").textContent = d.fltAll;
    $("fltFav").textContent = d.fltFav;
    $("fltRecent").textContent = d.fltRecent;
    $("moodsTitle").textContent = d.moodsTitle;
    $("tracksTitle").textContent = d.tracksTitle;
    $("refreshTracksBtn").textContent = d.refresh;
    $("tracksHint").textContent = d.tracksHint;

    $("segAiBtn").textContent = d.segAi;
    $("segLyricsBtn").textContent = d.segLyrics;
    $("aiTitle").textContent = d.aiTitle;
    $("aiSub").textContent = d.aiSub;
    $("aiPrompt").placeholder = d.aiPh;
    $("lyricsTitle").textContent = d.lyricsTitle;
    $("lyricsDesc").textContent = d.lyricsDesc;
    $("lyricsArtist").placeholder = d.lyricsArtistPh;
    $("lyricsSong").placeholder = d.lyricsSongPh;
    $("lyricsSearchBtn").textContent = d.lyricsBtn;
    $("copyLyricsBtn").textContent = d.copy;

    $("shopBalLabel").textContent = d.shopBalLabel;
    $("shopClaimShortcut").textContent = d.shopDaily;
    $("shopCatAll").textContent = d.shopCatAll;
    $("shopCatTheme").textContent = d.shopCatTheme;
    $("shopCatBadge").textContent = d.shopCatBadge;
    $("shopCatVip").textContent = d.shopCatVip;
    $("vipPerksTitle").textContent = d.vipPerksTitle;
    $("vipPerksSub").textContent = d.vipPerksSub;

    $("rankTitle").textContent = d.rankTitle;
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
    $("themePickTitle").textContent = d.themePickTitle;
    $("commandsTitle").textContent = d.commandsTitle;
    $("forceRefreshBtn").textContent = d.forceRefresh;
    $("openBotLink").textContent = d.openBot;
    $("confirmBuyBtn").textContent = d.buyNow;

    renderMoods();
    renderAiPromptChips();
    renderVipPerks();
    renderAllDynamic();
  }

  // Renderers (All XSS-safe using textContent & DOM APIs)
  function renderProfileAndStats() {
    const d=t(), p=state.profile||{};
    const displayName=p.display_name||p.username||"BatMusic";
    const username=p.username?("@"+p.username):"@BatMusic_bot";
    const xpTotal=Number(p.xp_total||0), xpBalance=Number(p.xp_balance||0);
    const level=Number(p.level||Math.floor(xpTotal/500)+1), isVip=Boolean(p.is_vip);
    const xpInLevel=xpTotal%500, pct=Math.min(100,Math.round(xpInLevel/500*100));
    $("userName").textContent=displayName; $("userHandle").textContent=username;
    $("avatarInitial").textContent=(displayName[0]||"B").toUpperCase(); $("userLevel").textContent=String(level);
    $("xpProgressNumbers").textContent=`${xpInLevel.toLocaleString()} / 500 XP`;
    $("xpProgressFill").style.width=`${pct}%`;
    $("statXp").textContent=xpTotal.toLocaleString(); $("statStreak").textContent=String(state.streakDays);
    $("statTracks").textContent=String(state.tracks.length); $("shopXpBalance").textContent=xpBalance.toLocaleString();
    $("statRank").textContent=p.my_rank?("#"+p.my_rank):"—";
    $("leaderboardVisibilityToggle").checked = state.leaderboardVisible !== false;
    $("vipBadge").textContent=isVip?"VIP":"Free"; $("vipBadge").className=`badge-pill ${isVip?"badge-vip":"badge-free"}`;
    $("vipCrown").classList.toggle("hidden",!isVip); $("avatarWrap").classList.toggle("is-vip",isVip);
    $("giftBtn").disabled=state.dailyClaimed; $("giftBtnText").textContent=state.dailyClaimed?d.giftClaimed:d.giftBtn;
    renderGiftCountdown();
    const conn=$("connBadge"); conn.textContent=state.isTelegram?d.liveBadge:d.previewBadge; conn.classList.toggle("preview",!state.isTelegram);
    const banner=$("statusBanner");
    if(!state.isTelegram){banner.classList.remove("hidden");$("statusBannerTitle").textContent=d.previewBannerTitle;$("statusBannerDesc").textContent=d.previewBannerDesc;$("statusBannerAction").textContent=d.previewBannerBtn;$("statusBannerAction").onclick=()=>window.open("https://t.me/BatMusic_bot","_blank","noopener");}
    else if(!state.isLinked){banner.classList.remove("hidden");$("statusBannerTitle").textContent=d.unlinkedBannerTitle;$("statusBannerDesc").textContent=d.unlinkedBannerDesc;$("statusBannerAction").textContent=d.unlinkedBannerBtn;$("statusBannerAction").onclick=()=>openModal("settingsModal");}
    else banner.classList.add("hidden");
    const acc=$("accStatusCard");acc.textContent="";
    const l1=document.createElement("div");l1.style.fontWeight="800";l1.textContent=`${displayName} (${username})`;
    const l2=document.createElement("div");l2.className="muted-text";l2.textContent=state.isTelegram?(state.isLinked?"✅ Linked to BatMusic":"⚠️ Use /register or /link in @BatMusic_bot"):"Preview mode — no server writes";
    acc.append(l1,l2);
    $("accountEmail").textContent=p.email||"—";
    $("accountVipExpiry").textContent=p.vip_expires_at?(new Date(p.vip_expires_at).toLocaleString()):(isVip?"Manual VIP":"—");
    $("accountXpTotal").textContent=xpTotal.toLocaleString();
    $("accountXpBalance").textContent=xpBalance.toLocaleString();
    $("referralLinkInput").value=p.referral_link||state.referralLink||"";
    $("homeReferralLinkInput").value=p.referral_link||state.referralLink||"";
    $("yourRankBar").textContent=p.my_rank?((state.lang==="fa"?"رتبه شما: ":"Your rank: ")+"#"+p.my_rank):"";
    $("yourRankBar").classList.toggle("hidden",!p.my_rank||p.my_rank<=30);
  }

function renderBadges() {
    const grid=$("badgesGrid");grid.textContent="";
    const icons={early_bat:"🦇",streak_3:"🔥",streak_7:"⚡",cloud_keeper:"☁️",club_1k:"💎",vip_legend:"👑"};
    const items=Array.isArray(state.badges)?state.badges:[];
    let unlocked=0;
    items.forEach(b=>{
      if(b.unlocked)unlocked++;
      const card=document.createElement("div");card.className=`badge-item ${b.unlocked?"unlocked":"locked"}`;
      const em=document.createElement("span");em.className="badge-emoji";em.textContent=icons[b.key]||"🏅";
      const nm=document.createElement("span");nm.className="badge-name";nm.textContent=state.lang==="fa"?(b.title_fa||b.key):(b.title_en||b.key);
      const rq=document.createElement("span");rq.className="badge-req";rq.textContent=(b.unlocked?"+":"")+Number(b.xp_reward||0)+" XP";
      card.append(em,nm,rq);grid.appendChild(card);
    });
    $("badgesCount").textContent=`${unlocked} / ${items.length}`;
  }

function createTrackRow(track, idx) {
    const row = document.createElement("div");
    const isPlayingThis = state.currentTrackIndex === idx && state.isPlaying;
    row.className = `track-row ${isPlayingThis ? "playing" : ""}`;

    const art = document.createElement("div");
    art.className = "track-art";
    art.style.background = trackGradient(String(track.title || track.id || idx));
    art.textContent = isPlayingThis ? "❚❚" : "▶";
    art.onclick = () => selectAndPlayTrack(idx);

    const info = document.createElement("div");
    info.className = "track-info";
    info.onclick = () => selectAndPlayTrack(idx);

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
      toggleFavorite(track.id);
    };

    const sendBtn = document.createElement("button");
    sendBtn.className = "track-btn send-chat";
    sendBtn.disabled = state.busyTracks.has(String(track.id));
    sendBtn.type = "button";
    sendBtn.textContent = "✈";
    sendBtn.title = "Send to chat";
    sendBtn.dataset.trackId = String(track.id);
    sendBtn.onclick = (e) => {
      e.stopPropagation();
      sendTrackToChat(track);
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

    // Home preview (top 3)
    if (!state.tracks.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.textContent = d.emptyTracks;
      homeEl.appendChild(emp);
    } else {
      state.tracks.slice(0, 3).forEach((tr, i) => homeEl.appendChild(createTrackRow(tr, i)));
    }

    // Filtered library list
    const q = state.trackQuery.trim().toLowerCase();
    const filtered = state.tracks
      .map((tr, origIdx) => ({ tr, origIdx }))
      .filter(({ tr }) => {
        if (state.trackFilter === "favorites" && !state.favorites.has(String(tr.id))) return false;
        if (q) {
          const hay = `${tr.title || ""} ${tr.artist || ""}`.toLowerCase();
          return hay.includes(q);
        }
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

  function renderMoods() {
    const strip = $("moodsStrip");
    strip.textContent = "";
    MOODS.forEach((m) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "mood-card";
      card.style.background = m.grad;

      const em = document.createElement("span");
      em.className = "mood-emoji";
      em.textContent = m.emoji;

      const ti = document.createElement("span");
      ti.className = "mood-title";
      ti.textContent = state.lang === "fa" ? m.fa : m.en;

      const sub = document.createElement("span");
      sub.className = "mood-sub";
      sub.textContent = state.lang === "fa" ? m.subFa : m.subEn;

      card.append(em, ti, sub);
      card.onclick = () => {
        haptic("light");
        switchTab("ai");
        setAiSegment("chat");
        $("aiPrompt").value = state.lang === "fa" ? m.promptFa : m.promptEn;
        submitAiPrompt();
      };
      strip.appendChild(card);
    });
  }

  function renderShop() {
    const grid = $("shopGrid");
    grid.textContent = "";
    const query = String(state.shopQuery || "").trim().toLocaleLowerCase();
    const items = (state.shop || []).filter((it) => {
      const categoryMatches = state.shopCategory === "all" || String(it.category || "").toLowerCase() === state.shopCategory;
      if (!categoryMatches) return false;
      if (!query) return true;
      const searchable = [
        it.title_fa, it.title_en, it.desc_fa, it.desc_en, it.rarity_fa, it.rarity_en,
        ...(Array.isArray(it.tags_fa) ? it.tags_fa : []),
        ...(Array.isArray(it.tags_en) ? it.tags_en : [])
      ].join(" ").toLocaleLowerCase();
      return searchable.includes(query);
    });
    items.sort((a, b) => {
      if (state.shopSort === "price_asc") return Number(a.xp_price || 0) - Number(b.xp_price || 0);
      if (state.shopSort === "price_desc") return Number(b.xp_price || 0) - Number(a.xp_price || 0);
      if (state.shopSort === "name") {
        const an = String(state.lang === "fa" ? (a.title_fa || a.title_en) : (a.title_en || a.title_fa));
        const bn = String(state.lang === "fa" ? (b.title_fa || b.title_en) : (b.title_en || b.title_fa));
        return an.localeCompare(bn, state.lang);
      }
      return Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) || Number(a.xp_price || 0) - Number(b.xp_price || 0);
    });
    $("shopResultsCount").textContent = state.lang === "fa" ? `${items.length} آیتم از ${(state.shop || []).length}` : `${items.length} of ${(state.shop || []).length} items`;
    if (!items.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.style.gridColumn = "1 / -1";
      emp.textContent = state.lang === "fa" ? "آیتمی با این مشخصات پیدا نشد." : "No matching items found.";
      grid.appendChild(emp);
      return;
    }
    items.forEach((item) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "shop-card";
      card.setAttribute("aria-label", state.lang === "fa" ? (item.title_fa || item.title_en || "آیتم فروشگاه") : (item.title_en || item.title_fa || "Shop item"));
      const media = document.createElement("div");
      media.className = "shop-card-media";
      const imageUrl = String(item.remote_url || "");
      if (/^https:\/\//i.test(imageUrl)) {
        const image = document.createElement("img");
        image.src = imageUrl;
        image.alt = state.lang === "fa" ? (item.title_fa || "تصویر آیتم") : (item.title_en || "Item image");
        image.loading = "lazy";
        image.decoding = "async";
        image.onerror = () => { media.textContent = item.icon || (item.category === "vip" ? "👑" : "🛍️"); media.classList.add("media-fallback"); };
        media.appendChild(image);
      } else {
        media.textContent = item.icon || (item.category === "vip" ? "👑" : "🛍️");
        media.classList.add("media-fallback");
      }
      const title = document.createElement("div");
      title.className = "shop-card-title";
      title.textContent = state.lang === "fa" ? (item.title_fa || item.title_en || "Item") : (item.title_en || item.title_fa || "Item");
      const desc = document.createElement("div");
      desc.className = "shop-card-desc";
      const description = state.lang === "fa" ? (item.desc_fa || item.rarity_fa) : (item.desc_en || item.rarity_en);
      desc.textContent = description || (state.lang === "fa" ? "آیتم اختصاصی BatMusic" : "Exclusive BatMusic item");
      const top = document.createElement("div");
      top.append(media, title, desc);
      const footer = document.createElement("div");
      footer.className = "shop-card-footer";
      const price = document.createElement("span");
      price.className = "shop-price-pill mono";
      price.textContent = `${Number(item.xp_price || 0).toLocaleString()} XP`;
      footer.appendChild(price);
      if (item.is_featured) {
        const featured = document.createElement("span");
        featured.className = "shop-featured-pill";
        featured.textContent = state.lang === "fa" ? "ویژه" : "Featured";
        footer.appendChild(featured);
      }
      card.append(top, footer);
      if (item.owned && item.category !== "vip") {
        const owned = document.createElement("div");
        owned.className = "shop-owned-pill";
        owned.textContent = state.lang === "fa" ? "خریداری‌شده · آماده تجهیز" : "Owned · Ready to equip";
        card.appendChild(owned);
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
    const top = Array.isArray(state.leaderboard) ? state.leaderboard : [];
    $("rankSummary").textContent = state.lang === "fa"
      ? `${top.length.toLocaleString()} حساب در رتبه‌بندی · همگام‌سازی خودکار هر ۱۵ ثانیه`
      : `${top.length.toLocaleString()} accounts · auto-sync every 15 seconds`;
    const order = [1, 0, 2];
    const medals = ["🥇", "🥈", "🥉"];
    order.forEach((idx) => {
      const u = top[idx];
      const col = document.createElement("div");
      col.className = `podium-col rank-${idx + 1}`;
      if (!u) { col.style.opacity = "0.25"; podium.appendChild(col); return; }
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
        image.onerror = () => { av.textContent = name[0].toUpperCase(); };
        av.appendChild(image);
      } else av.textContent = name[0].toUpperCase();
      const nm = document.createElement("div");
      nm.className = "podium-name";
      nm.textContent = name;
      const xp = document.createElement("div");
      xp.className = "podium-xp mono";
      xp.textContent = `${Number(u.xp_total || 0).toLocaleString()} XP`;
      col.append(med, av, nm, xp);
      podium.appendChild(col);
    });
    const myUser = state.profile?.username;
    top.forEach((u, i) => {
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
      platform.textContent = u.is_telegram_linked ? "BatMusic + Telegram" : "BatMusic";
      details.append(nm, platform);
      left.append(num, details);
      const xp = document.createElement("span");
      xp.className = "rank-xp-pill mono";
      xp.textContent = `${Number(u.xp_total || 0).toLocaleString()} XP`;
      row.append(left, xp);
      list.appendChild(row);
    });
    const myRankBar = $("yourRankBar");
    const myRank = Number(state.profile?.my_rank || 0);
    if (myRank > 0) {
      myRankBar.textContent = state.lang === "fa"
        ? `رتبه فعلی شما: #${myRank} از ${top.length.toLocaleString()} حساب قابل‌نمایش`
        : `Your current rank: #${myRank} of ${top.length.toLocaleString()} visible accounts`;
      myRankBar.classList.remove("hidden");
    } else myRankBar.classList.add("hidden");
  }

  function renderAiPromptChips() {
    const wrap = $("aiPromptChips");
    wrap.textContent = "";
    t().aiChips.forEach((chipText) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "prompt-chip";
      b.textContent = chipText;
      b.onclick = () => {
        $("aiPrompt").value = chipText;
        submitAiPrompt();
      };
      wrap.appendChild(b);
    });
  }

  function renderChatMessages() {
    const feed = $("aiMessages");
    feed.textContent = "";
    if (!state.aiHistory.length) {
      const welcome = document.createElement("div");
      welcome.className = "bubble bubble-ai";
      welcome.textContent = t().aiWelcome;
      feed.appendChild(welcome);
      return;
    }
    state.aiHistory.forEach((m) => {
      const div = document.createElement("div");
      div.className = `bubble ${m.role === "user" ? "bubble-user" : "bubble-ai"}`;
      div.textContent = m.text;
      feed.appendChild(div);
    });
    feed.scrollTop = feed.scrollHeight;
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

  // Interactive Player Logic
  function selectAndPlayTrack(idx) {
    if (idx < 0 || idx >= state.tracks.length) return;
    haptic("light");
    if (state.currentTrackIndex === idx) {
      togglePlayPause();
      return;
    }
    state.currentTrackIndex = idx;
    state.progressPct = 0;
    state.isPlaying = true;
    startPlayerLoop();
    updatePlayerUI();
    renderTracks();
  }

  function togglePlayPause() {
    if (state.currentTrackIndex < 0 && state.tracks.length) {
      selectAndPlayTrack(0);
      return;
    }
    haptic("light");
    state.isPlaying = !state.isPlaying;
    if (state.isPlaying) startPlayerLoop();
    else clearInterval(state.playerTimer);
    updatePlayerUI();
    renderTracks();
  }

  function startPlayerLoop() {
    clearInterval(state.playerTimer);
    state.playerTimer = setInterval(() => {
      if (!state.isPlaying) return;
      state.progressPct += 0.6;
      if (state.progressPct >= 100) {
        nextTrack();
      } else {
        updatePlayerProgress();
      }
    }, 500);
  }

  function nextTrack() {
    if (!state.tracks.length) return;
    const next = (state.currentTrackIndex + 1) % state.tracks.length;
    state.currentTrackIndex = next;
    state.progressPct = 0;
    state.isPlaying = true;
    updatePlayerUI();
    renderTracks();
  }

  function prevTrack() {
    if (!state.tracks.length) return;
    const prev = (state.currentTrackIndex - 1 + state.tracks.length) % state.tracks.length;
    state.currentTrackIndex = prev;
    state.progressPct = 0;
    state.isPlaying = true;
    updatePlayerUI();
    renderTracks();
  }

  function updatePlayerProgress() {
    const tr = state.tracks[state.currentTrackIndex];
    if (!tr) return;
    const total = Number(tr.duration || 204);
    const cur = (state.progressPct / 100) * total;
    $("miniProgressFill").style.width = `${state.progressPct}%`;
    $("fpRange").value = String(Math.floor(state.progressPct));
    $("fpCurrentTime").textContent = formatDuration(cur);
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
    updatePlayerProgress();
  }

  async function toggleFavorite(trackId) {
    haptic("light");
    if(!state.isTelegram){showToast(state.lang==="fa"?"برای ذخیره علاقه‌مندی، مینی‌اپ را از تلگرام باز کنید.":"Open in Telegram to sync favorites.");return;}
    const key=String(trackId);
    try{
      const result=await callMiniApi("toggle_favorite",{track_id:key});
      if(!result.ok)throw new Error(result.reason||"favorite_failed");
      if(result.is_favorite)state.favorites.add(key);else state.favorites.delete(key);
      state.tracks=state.tracks.map(tr=>String(tr.id)===key?{...tr,is_favorite:result.is_favorite}:tr);
      renderTracks();updatePlayerUI();
    }catch{showToast(state.lang==="fa"?"ذخیره علاقه‌مندی انجام نشد.":"Could not update favorite.");}
  }

async function loadDashboard() {
    if(!state.isTelegram){
      state.isLinked=false;state.profile=null;state.streakDays=0;state.dailyClaimed=false;
      state.nextGiftAt=null;state.tracks=[];state.shop=[];state.leaderboard=[];state.badges=[];
      state.ownedThemes=[];state.dailyQuests={};renderAllDynamic();return;
    }
    if(!hasTelegramInitData){
      state.isLinked=false;
      const u=telegramUnsafeUser;
      state.profile={display_name:[u?.first_name,u?.last_name].filter(Boolean).join(" ")||"Telegram User",username:u?.username||"",level:1,xp_total:0,xp_balance:0,is_vip:false};
      state.leaderboard=[];state.tracks=[];state.shop=[];state.badges=[];renderAllDynamic();
      $("statusBanner").classList.remove("hidden");
      $("statusBannerTitle").textContent=state.lang==="fa"?"داده امن تلگرام دریافت نشد":"Telegram session data is missing";
      $("statusBannerDesc").textContent=state.lang==="fa"
        ? (u?"تلگرام کاربر را معرفی کرده اما initData خالی است. Mini App را از دکمه داخل ربات دوباره باز کن. خطا: INIT_DATA_EMPTY":"این صفحه خارج از محیط معتبر تلگرام باز شده است. آن را از دکمه Mini App در ربات باز کن. خطا: TELEGRAM_WEBAPP_MISSING")
        : (u?"Telegram exposed initDataUnsafe.user but initData is empty. Reopen using the bot button. Error: INIT_DATA_EMPTY":"Open this page using the bot's Mini App button. Error: TELEGRAM_WEBAPP_MISSING");
      $("statusBannerAction").textContent=state.lang==="fa"?"باز کردن ربات":"Open bot";
      $("statusBannerAction").onclick=()=>{if(tg?.openTelegramLink)tg.openTelegramLink("https://t.me/BatMusic_bot");else window.open("https://t.me/BatMusic_bot","_blank","noopener");};
      return;
    }
    try{
      const data=await callMiniApi("bootstrap");
      if(!data.ok){
        state.isLinked=false;const u=telegramUnsafeUser;
        state.profile={display_name:[u?.first_name,u?.last_name].filter(Boolean).join(" ")||"Telegram User",username:u?.username||"",level:1,xp_total:0,xp_balance:0,is_vip:false};
        state.leaderboard=Array.isArray(data.leaderboard)?data.leaderboard:[];
        state.tracks=[];state.shop=[];state.badges=[];state.ownedThemes=[];renderAllDynamic();
        const code=data.error||data.reason||("HTTP_"+(data.http_status||0));
        $("statusBanner").classList.remove("hidden");
        $("statusBannerTitle").textContent=state.lang==="fa"?"خطای ارتباط با BatMusic":"BatMusic connection error";
        $("statusBannerDesc").textContent=(state.lang==="fa"?"کد خطا: ":"Error code: ")+code+" · HTTP "+(data.http_status||"—");
        $("statusBannerAction").textContent=state.lang==="fa"?"راهنمای اتصال":"Link instructions";
        $("statusBannerAction").onclick=()=>openModal("settingsModal");
        return;
      }
      $("statusBanner").classList.remove("network-warning");
      state.isLinked=Boolean(data.linked);
      state.leaderboardVisible = data.leaderboard_visible !== false;
      state.profile=data.profile||{
        display_name:[data.telegram_user?.first_name,data.telegram_user?.last_name].filter(Boolean).join(" ")||"Telegram User",
        username:data.telegram_user?.username||"",level:1,xp_total:0,xp_balance:0,is_vip:false,my_rank:data.my_rank||null
      };
      state.streakDays=Number(data.streak_days||0);state.dailyClaimed=Boolean(data.daily_claimed);
      state.tracks=Array.isArray(data.tracks)?data.tracks:[];
      state.shop=Array.isArray(data.shop)?data.shop:[];
      state.favorites=new Set(state.tracks.filter(x=>x.is_favorite).map(x=>String(x.id)));
      state.leaderboard=Array.isArray(data.leaderboard)?data.leaderboard:[];
      loadedSections.clear();
      loadedSections.add("tracks");loadedSections.add("shop");loadedSections.add("leaderboard");
      state.badges=Array.isArray(data.badges)?data.badges:[];
      state.dailyQuests=data.daily_quests||{};state.nextGiftAt=data.next_gift_at||null;
      state.ownedThemes=Array.isArray(data.owned_themes)?data.owned_themes:[];
      state.ownedBadges=Array.isArray(data.owned_badges)?data.owned_badges:[];
      state.referralLink=data.profile?.referral_link||"";
      if(data.language==="en"||data.language==="fa")state.lang=data.language;
      state.theme=data.profile?.equipped_theme||"violet";
      renderAllDynamic();renderTracks();renderShop();renderLeaderboard();applyTheme(state.theme);applyLanguage();renderQuests();
      state.hasCachedBootstrap = true;
      saveBootstrapCache();
      if(state.isLinked){void loadSection("tracks");void loadSection("shop");}
      else {
        const u=telegramUnsafeUser;
        $("statusBanner").classList.remove("hidden");
        $("statusBannerTitle").textContent=state.lang==="fa"?"حساب BatMusic هنوز متصل نیست":"BatMusic account is not linked";
        $("statusBannerDesc").textContent=state.lang==="fa"
          ? "سلام "+(u?.first_name||"")+"! برای همگام‌سازی XP و پروفایل، /register را اجرا کن یا کد اپلیکیشن را با /link متصل کن. لیدربورد همچنان قابل مشاهده است."
          : "Hi "+(u?.first_name||"")+"! Use /register or link your app account with /link. The leaderboard is available meanwhile.";
        $("statusBannerAction").textContent=state.lang==="fa"?"باز کردن ربات":"Open bot";
        $("statusBannerAction").onclick=()=>{if(tg?.openTelegramLink)tg.openTelegramLink("https://t.me/BatMusic_bot");else window.open("https://t.me/BatMusic_bot","_blank","noopener");};
      }
    }catch(error){
      const code=error instanceof Error?error.message:"NETWORK_ERROR";
      showNetworkBanner(code);
      if(!state.hasCachedBootstrap)showToast(state.lang==="fa"?"خطای شبکه؛ اتصال اینترنت را بررسی کن.":"Network error. Check your connection.");
    }
  }

async function claimDailyGift() {
    if(!state.isTelegram||!state.isLinked){showToast(state.lang==="fa"?"برای دریافت هدیه، مینی‌اپ را از ربات باز کنید.":"Open the Mini App from the bot to claim.");return;}
    const btn=$("giftBtn");btn.disabled=true;
    try{
      const r=await callMiniApi("claim_gift");
      if(r.ok){state.dailyClaimed=true;showToast(`+${Number(r.xp_awarded||0)} XP`);if(r.streak_bonus)showToast(`🔥 +${r.streak_bonus} streak bonus`);await loadDashboard();}
      else{showToast(r.reason==="already_claimed"?(state.lang==="fa"?"هدیه امروز قبلاً دریافت شده.":"Already claimed today."):(r.reason||"Error"));await loadDashboard();}
    }catch{showToast("Connection error");}
    finally{btn.disabled=state.dailyClaimed;}
  }

async function sendTrackToChat(track) {
    if(!state.isTelegram||!state.isLinked){showToast(t().sentChatErr);return;}
    const key=String(track.id);if(state.busyTracks.has(key))return;
    state.busyTracks.add(key);document.querySelectorAll(`[data-track-id="${CSS.escape(key)}"]`).forEach(b=>b.disabled=true);
    try{
      const r=await callMiniApi("play_track",{track_id:track.id});
      if(r.ok){haptic("success");showToast(r.xp_awarded>0?`+${r.xp_awarded} XP · ${t().sentChatOk}`:t().sentChatOk);}
      else showToast(r.reason||r.error||"Error");
      await loadDashboard();
    }catch{showToast("Connection error");}
    finally{state.busyTracks.delete(key);document.querySelectorAll(`[data-track-id="${CSS.escape(key)}"]`).forEach(b=>b.disabled=false);}
  }

async function submitAiPrompt() {
    const input=$("aiPrompt"),q=input.value.trim();if(q.length<4)return;
    const form=$("aiForm"),btn=form.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
    haptic("light");input.value="";state.aiHistory.push({role:"user",text:q});state.aiHistory.push({role:"ai",text:"⏳ ..."});renderChatMessages();
    if(!state.isTelegram||!state.isLinked){state.aiHistory[state.aiHistory.length-1].text=state.lang==="fa"?"برای پاسخ زنده، مینی‌اپ را از داخل ربات باز کنید.":"Open from the bot for live AI.";renderChatMessages();if(btn)btn.disabled=false;return;}
    try{
      const r=await callMiniApi("ask_ai",{prompt:q});
      state.aiHistory[state.aiHistory.length-1].text=r.reply||r.error||"...";renderChatMessages();
      if(Number(r.xp_awarded)>0)showToast(`+${r.xp_awarded} XP`);
      if(Number(r.xp_awarded)>0)await loadDashboard();
    }catch{state.aiHistory[state.aiHistory.length-1].text="Connection error.";renderChatMessages();}
    finally{if(btn)btn.disabled=false;}
  }

async function searchLyrics(e) {
    if(e)e.preventDefault();
    const artist=$("lyricsArtist").value.trim(),song=$("lyricsSong").value.trim();if(!song||!artist)return;
    const btn=$("lyricsSearchBtn");btn.disabled=true;const box=$("lyricsResultBox");box.classList.remove("hidden");
    $("lyricsResultTitle").textContent=[artist,song].join(" — ");$("lyricsResultText").textContent="⏳ ...";
    if(!state.isTelegram||!state.isLinked){$("lyricsResultText").textContent=state.lang==="fa"?"برای دریافت متن واقعی، مینی‌اپ را از داخل ربات باز کنید.":"Open from the bot to fetch real lyrics.";btn.disabled=false;return;}
    try{
      const r=await callMiniApi("get_lyrics",{artist,title:song});
      $("lyricsResultText").textContent=r.lyrics||(state.lang==="fa"?"متن آهنگ پیدا نشد.":"Lyrics not found.");
      if(Number(r.xp_awarded)>0){showToast(`+${r.xp_awarded} XP`);await loadDashboard();}
    }catch{$("lyricsResultText").textContent="Connection error.";}
    finally{btn.disabled=false;}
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
      image.alt = state.lang === "fa" ? (item.title_fa || "تصویر آیتم") : (item.title_en || "Item image");
      image.loading = "eager";
      image.onerror = () => { preview.textContent = item.icon || "🛍️"; preview.classList.remove("has-preview"); };
      preview.appendChild(image);
    } else {
      preview.textContent = item.icon || "🛍️";
      preview.classList.remove("has-preview");
    }
    $("shopModalName").textContent = state.lang === "fa" ? (item.title_fa || item.title_en) : (item.title_en || item.title_fa);
    $("shopModalDesc").textContent = state.lang === "fa" ? (item.desc_fa || item.rarity_fa || "") : (item.desc_en || item.rarity_en || "");
    $("shopModalPrice").textContent = `${Number(item.xp_price || 0).toLocaleString()} XP`;
    $("confirmBuyBtn").textContent = item.owned && item.category !== "vip" ? (state.lang==="fa"?"تجهیز آیتم":"Equip item") : (state.lang==="fa"?"خرید با XP":"Buy with XP");
    openModal("shopModal");
  }  async function confirmPurchase() {
    const item=state.selectedShopItem;if(!item)return;
    const price=Number(item.xp_price||0),balance=Number(state.profile?.xp_balance||0);
    if(!item.owned&&balance<price){haptic("error");showToast(t().notEnoughXp);return;}
    if(!state.isTelegram||!state.isLinked){showToast(state.lang==="fa"?"برای خرید یا تجهیز، حساب را در تلگرام متصل کنید.":"Link your account in Telegram to buy or equip.");return;}
    const btn=$("confirmBuyBtn");btn.disabled=true;
    try{
      const r=item.owned
        ? await callMiniApi("equip_item",{item_type:item.category==="theme"?"theme":"badge",item_value:item.id})
        : await callMiniApi("buy_shop_item",{item_id:item.id});
      if(r.ok){haptic("success");showToast(item.owned?(state.lang==="fa"?"آیتم تجهیز شد.":"Item equipped."):(state.lang==="fa"?"آیتم خریداری شد.":"Item purchased."));closeAllModals();await loadDashboard();}
      else{haptic("warning");showToast(r.reason||r.error||"Action failed");}
    }catch{showToast("Connection error");}
    finally{btn.disabled=false;}
  }

  // Navigation & Modals
  const loadedSections = new Set();
  const sectionLoads = new Map();
  async function loadSection(tabName) {
    if (!state.isTelegram || (!state.isLinked && tabName !== "rank")) return;
    const action = ({tracks:"tracks",shop:"shop",rank:"leaderboard"})[tabName];
    if (!action || loadedSections.has(action) || sectionLoads.has(action)) return;
    const task = callMiniApi(action).then(data => {
      if (!data?.ok) throw new Error(data?.error || "section_load_failed");
      if (action === "tracks") {
        state.tracks = Array.isArray(data.tracks) ? data.tracks : [];
        state.favorites = new Set(state.tracks.filter(x => x.is_favorite).map(x => String(x.id)));
        renderTracks();
      } else if (action === "shop") {
        state.shop = Array.isArray(data.shop) ? data.shop : [];
        state.ownedThemes = Array.isArray(data.owned_themes) ? data.owned_themes : ["violet"];
        state.ownedBadges = Array.isArray(data.owned_badges) ? data.owned_badges : [];
        renderShop(); applyTheme(state.theme);
      } else {
        state.leaderboard = Array.isArray(data.leaderboard) ? data.leaderboard : [];
        renderLeaderboard();
      }
      loadedSections.add(action);
      saveBootstrapCache();
    }).catch(() => {
      showToast(state.lang === "fa" ? "بارگذاری این بخش انجام نشد؛ دوباره وارد آن شو." : "Could not load this section. Reopen it to retry.");
    }).finally(() => sectionLoads.delete(action));
    sectionLoads.set(action, task);
    return task;
  }
  let leaderboardRefreshBusy = false;
  async function refreshLiveLeaderboard() {
    if (!state.isTelegram || !state.isLinked || document.hidden || leaderboardRefreshBusy) return;
    leaderboardRefreshBusy = true;
    try {
      const data = await callMiniApi("leaderboard");
      if (data?.ok && Array.isArray(data.leaderboard)) {
        state.leaderboard = data.leaderboard;
        renderLeaderboard();
        saveBootstrapCache();
      }
    } catch (_) {
      // Keep the last successful snapshot visible during network interruptions.
    } finally {
      leaderboardRefreshBusy = false;
    }
  }
  setInterval(refreshLiveLeaderboard, 15000);
  document.addEventListener("visibilitychange", () => {
    // Re-check the Telegram account link and reload the complete snapshot when
    // the user returns from the bot after /register or /link.
    if (!document.hidden) void loadDashboard();
  });

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tabName}`));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    if (tabName === "tracks" || tabName === "shop" || tabName === "rank") loadSection(tabName);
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
    haptic("light");state.lang=state.lang==="fa"?"en":"fa";applyLanguage();
    if(state.isTelegram&&state.isLinked){try{const r=await callMiniApi("update_settings",{language:state.lang});if(!r.ok)throw new Error();}catch{showToast(state.lang==="fa"?"ذخیره زبان انجام نشد.":"Could not save language.");}}
  };

  $("themeBtn").onclick = () => {
    haptic("light");
    const unlocked=(state.ownedThemes||["violet"]).filter((x,i,a)=>a.indexOf(x)===i);
    if(unlocked.length<2){showToast(state.lang==="fa"?"تم دیگری باز نکرده‌اید.":"No other theme unlocked.");switchTab("shop");return;}
    const nextIdx=(unlocked.indexOf(state.theme)+1)%unlocked.length;
    const nextTheme=unlocked[nextIdx];
    if(applyTheme(nextTheme)&&state.isTelegram&&state.isLinked)callMiniApi("equip_item",{item_type:"theme",item_value:nextTheme}).then(r=>{if(!r.ok)showToast("Could not save theme");});
  };

  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.onclick = async () => {
      haptic("light");const value=sw.dataset.setTheme;
      if(applyTheme(value)&&state.isTelegram&&state.isLinked){
        try{const r=await callMiniApi("equip_item",{item_type:"theme",item_value:value});if(!r.ok)throw new Error();}
        catch{showToast("Could not save theme.");}
      }
    };
  });

  $("settingsBtn").onclick = () => { haptic("light"); openModal("settingsModal"); };
  $("leaderboardVisibilityToggle").onchange = async () => {
    const toggle = $("leaderboardVisibilityToggle");
    if (!state.isTelegram || !state.isLinked) {
      toggle.checked = state.leaderboardVisible !== false;
      showToast(state.lang === "fa" ? "ابتدا حساب BatMusic را متصل کنید." : "Link your BatMusic account first.");
      return;
    }
    const nextValue = Boolean(toggle.checked);
    toggle.disabled = true;
    try {
      const result = await callMiniApi("update_settings", { leaderboard_visibility: nextValue });
      if (!result?.ok) throw new Error(result?.reason || "settings_update_failed");
      state.leaderboardVisible = nextValue;
      saveBootstrapCache();
      await refreshLiveLeaderboard();
      showToast(state.lang === "fa" ? (nextValue ? "نمایش شما در لیدربورد فعال شد." : "نمایش شما در لیدربورد خاموش شد.") : (nextValue ? "You are visible on the leaderboard." : "You are hidden from the leaderboard."));
    } catch (_) {
      state.leaderboardVisible = !nextValue;
      toggle.checked = state.leaderboardVisible;
      showToast(state.lang === "fa" ? "ذخیره تنظیم حریم خصوصی انجام نشد." : "Could not save privacy setting.");
    } finally { toggle.disabled = false; }
  };
  $("closeSettingsModal").onclick = closeAllModals;
  $("closePlayerModal").onclick = closeAllModals;
  $("closeShopModal").onclick = closeAllModals;

  ["playerModal", "settingsModal", "shopModal"].forEach((id) => {
    $(id).onclick = (e) => { if (e.target === $(id)) closeAllModals(); };
  });

  if (tg?.BackButton) {
    tg.BackButton.onClick(() => closeAllModals());
  }

  $("giftBtn").onclick = claimDailyGift;
  $("shopClaimShortcut").onclick = claimDailyGift;
  $("confirmBuyBtn").onclick = confirmPurchase;

  $("refreshTracksBtn").onclick = () => { haptic("light"); loadDashboard(); showToast(state.lang === "fa" ? "در حال همگام‌سازی..." : "Syncing..."); };
  $("forceRefreshBtn").onclick = () => { haptic("light"); loadDashboard(); closeAllModals(); showToast(state.lang === "fa" ? "داده‌ها بروزرسانی شد" : "Data synced"); };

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
  $("refreshLeaderboardBtn").onclick = () => { haptic("light"); void refreshLiveLeaderboard(); };

  $("segAiBtn").onclick = () => { haptic("light"); setAiSegment("chat"); };
  $("segLyricsBtn").onclick = () => { haptic("light"); setAiSegment("lyrics"); };

  $("aiForm").onsubmit = (e) => { e.preventDefault(); submitAiPrompt(); };
  $("lyricsForm").onsubmit = searchLyrics;

  $("copyLyricsBtn").onclick = () => {
    navigator.clipboard?.writeText($("lyricsResultText").textContent || "");
    showToast(t().copied);
  };

  document.querySelectorAll(".copy-cmd").forEach((b) => {
    b.onclick = () => {
      navigator.clipboard?.writeText(b.dataset.copy || "");
      showToast(t().copied);
    };
  });

  $("claimQuestBtn").onclick = claimDailyQuest;
  const copyReferral = async (id) => {const v=$(id).value;if(!v)return;await navigator.clipboard?.writeText(v);showToast(t().copied);};
  const shareReferral = (id) => {const v=$(id).value;if(!v)return;const u="https://t.me/share/url?url="+encodeURIComponent(v);if(tg?.openTelegramLink)tg.openTelegramLink(u);else window.open(u,"_blank","noopener");};
  $("copyReferralBtn").onclick = () => copyReferral("referralLinkInput");
  $("shareReferralBtn").onclick = () => shareReferral("referralLinkInput");
  $("homeCopyReferralBtn").onclick = () => copyReferral("homeReferralLinkInput");
  $("homeShareReferralBtn").onclick = () => shareReferral("homeReferralLinkInput");
  $("xpHistoryBtn").onclick = loadXpHistory;

  // Mini Player & Full Player Events
  $("openFullPlayer").onclick = () => { haptic("light"); openModal("playerModal"); };
  $("miniPlayBtn").onclick = togglePlayPause;
  $("fpPlayBtn").onclick = togglePlayPause;
  $("fpNextBtn").onclick = nextTrack;
  $("fpPrevBtn").onclick = prevTrack;
  $("fpRange").oninput = (e) => {
    state.progressPct = Number(e.target.value);
    updatePlayerProgress();
  };
  $("miniSendBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    if (tr) sendTrackToChat(tr);
  };
  $("fpSendChatBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    if (tr) sendTrackToChat(tr);
  };
  $("fpFavBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    if (tr) toggleFavorite(tr.id);
  };
  $("fpFindLyricsBtn").onclick = () => {
    const tr = state.tracks[state.currentTrackIndex];
    closeAllModals();
    switchTab("ai");
    setAiSegment("lyrics");
    if (tr) {
      $("lyricsArtist").value = tr.artist || "";
      $("lyricsSong").value = tr.title || "";
      searchLyrics();
    }
  };

async function claimDailyQuest(){
    if(!state.isTelegram||!state.isLinked)return showToast("Open from Telegram after linking.");
    const btn=$("claimQuestBtn");btn.disabled=true;
    try{const r=await callMiniApi("claim_quest");if(r.ok){showToast(`+${r.xp_awarded||30} XP`);await loadDashboard();}else showToast(r.reason||"Quest incomplete");}
    catch{showToast("Connection error");}finally{renderQuests();}
  }
  function renderQuests(){
    const q=state.dailyQuests||{};
    $("questGift").checked=Boolean(q.gift_done);
    $("questAi").checked=Boolean(q.ai_or_lyrics_done);
    $("questTrack").checked=Boolean(q.track_done);
    $("claimQuestBtn").disabled=!(q.gift_done&&q.ai_or_lyrics_done&&q.track_done&&!q.combo_claimed)||!state.isLinked||!state.isTelegram;
    $("claimQuestBtn").textContent=q.combo_claimed?(state.lang==="fa"?"پاداش دریافت شد":"Bonus claimed"):(state.lang==="fa"?"دریافت پاداش ترکیبی +30 XP":"Claim combo +30 XP");
  }
  async function loadXpHistory(){
    if(!state.isTelegram||!state.isLinked)return showToast("Link your account first.");
    const btn=$("xpHistoryBtn");btn.disabled=true;
    try{const r=await callMiniApi("xp_history");const list=$("xpHistoryList");list.textContent="";
      (r.events||[]).forEach(ev=>{const row=document.createElement("div");row.className="history-row";
        const label=document.createElement("span");label.textContent=String(ev.action_type||ev.event_type||"XP");
        const val=document.createElement("strong");const delta=Number(ev.balance_delta??ev.xp_delta??0);val.textContent=(delta>0?"+":"")+delta+" XP";
        row.append(label,val);list.appendChild(row);});
      if(!list.children.length)list.textContent=state.lang==="fa"?"هنوز رویدادی ثبت نشده.":"No XP activity yet.";
    }catch{showToast("Could not load XP history.");}finally{btn.disabled=false;}
  }
  
  // Real authenticated audio playback; all Telegram credentials remain server-side.
  const realAudio = new Audio();
  realAudio.preload = "metadata";
  realAudio.referrerPolicy = "no-referrer";
  state.listenSessionId = null; state.listenActiveSeconds = 0; state.listenLastHeartbeat = 0; state.audioObjectUrl = null;
  let heartbeatBusy = false;
  function audioActuallyPlaying(){return !realAudio.paused&&!realAudio.ended&&realAudio.readyState>=2;}
  async function sendListeningHeartbeat(force){
    const tr=state.tracks[state.currentTrackIndex];
    if(!tr||!state.isTelegram||!state.isLinked||!state.listenSessionId||heartbeatBusy)return;
    const elapsed=Math.floor(state.listenActiveSeconds);
    if(elapsed<=state.listenLastHeartbeat||(!force&&elapsed-state.listenLastHeartbeat<15))return;
    heartbeatBusy=true;
    try{const r=await callMiniApi("listening_heartbeat",{track_id:tr.id,session_id:state.listenSessionId,elapsed_sec:elapsed});
      state.listenLastHeartbeat=elapsed;const xp=Number(r.xp_awarded||r.xp||0);
      if(r.ok&&xp>0){showToast("+"+xp+" XP · "+(state.lang==="fa"?"پاداش شنیدن":"Listening XP"));haptic("success");await loadDashboard();}
    }catch(_){}finally{heartbeatBusy=false;}
  }
  realAudio.addEventListener("timeupdate",()=>{
    if(Number.isFinite(realAudio.duration)&&realAudio.duration>0){state.progressPct=realAudio.currentTime/realAudio.duration*100;updatePlayerProgress();}
  });
  realAudio.addEventListener("play",()=>{state.isPlaying=true;updatePlayerUI();renderTracks();});
  realAudio.addEventListener("pause",()=>{state.isPlaying=false;updatePlayerUI();renderTracks();void sendListeningHeartbeat(true);});
  realAudio.addEventListener("ended",()=>{state.isPlaying=false;void sendListeningHeartbeat(true);void nextTrack();});
  realAudio.addEventListener("error",()=>{state.isPlaying=false;updatePlayerUI();showToast(state.lang==="fa"?"پخش فایل ممکن نشد.":"Audio playback failed.");});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&!realAudio.paused)realAudio.pause();});
  setInterval(()=>{if(audioActuallyPlaying()){state.listenActiveSeconds++;if(state.listenActiveSeconds-state.listenLastHeartbeat>=15)void sendListeningHeartbeat(false);}},1000);
  async function selectAndPlayTrack(idx){
    if(idx<0||idx>=state.tracks.length)return;
    if(state.currentTrackIndex===idx&&realAudio.src){await togglePlayPause();return;}
    state.currentTrackIndex=idx;state.progressPct=0;state.isPlaying=false;
    state.listenSessionId=crypto.randomUUID();state.listenActiveSeconds=0;state.listenLastHeartbeat=0;
    realAudio.pause();realAudio.removeAttribute("src");realAudio.load();
    if(state.audioObjectUrl){URL.revokeObjectURL(state.audioObjectUrl);state.audioObjectUrl=null;}
    updatePlayerUI();renderTracks();
    try{
      if(!state.isTelegram||!state.hasTelegramInitData)throw new Error("OPEN_FROM_TELEGRAM");
      const ticket=await callMiniApi("stream_ticket",{track_id:state.tracks[idx].id});
      if(!ticket.ok||!ticket.stream_url)throw new Error(ticket.reason||ticket.error||"STREAM_TICKET_FAILED");
      realAudio.crossOrigin="anonymous";realAudio.src=ticket.stream_url;await realAudio.play();
      state.isPlaying=true;updatePlayerUI();renderTracks();
    }catch(e){state.isPlaying=false;updatePlayerUI();renderTracks();const msg=e instanceof Error?e.message:"PLAYBACK_FAILED";showToast(msg==="OPEN_FROM_TELEGRAM"?(state.lang==="fa"?"مینی‌اپ را از تلگرام باز کن.":"Open inside Telegram."):(state.lang==="fa"?"خطای پخش: "+msg:"Playback error: "+msg));}
  }
  async function togglePlayPause(){
    if(state.currentTrackIndex<0&&state.tracks.length){await selectAndPlayTrack(0);return;}
    if(realAudio.paused){if(!realAudio.src){await selectAndPlayTrack(state.currentTrackIndex);return;}try{await realAudio.play();}catch(_){showToast(state.lang==="fa"?"برای ادامه دوباره لمس کن.":"Tap to resume.");}}else realAudio.pause();
  }
  function startPlayerLoop(){}
  async function nextTrack(){if(!state.tracks.length)return;await selectAndPlayTrack((state.currentTrackIndex+1)%state.tracks.length);}
  async function prevTrack(){if(!state.tracks.length)return;await selectAndPlayTrack((state.currentTrackIndex-1+state.tracks.length)%state.tracks.length);}
  function updatePlayerProgress(){
    const tr=state.tracks[state.currentTrackIndex];if(!tr)return;
    const total=Number.isFinite(realAudio.duration)&&realAudio.duration>0?realAudio.duration:Number(tr.duration||0);
    const current=Number.isFinite(realAudio.currentTime)?realAudio.currentTime:0;
    $("miniProgressFill").style.width=state.progressPct+"%";$("fpRange").value=String(Math.floor(state.progressPct));
    $("fpCurrentTime").textContent=formatDuration(current);$("fpTotalTime").textContent=formatDuration(total);
  }
  $("fpRange").oninput=(e)=>{if(Number.isFinite(realAudio.duration)&&realAudio.duration>0)realAudio.currentTime=realAudio.duration*Number(e.target.value)/100;state.progressPct=Number(e.target.value);updatePlayerProgress();};

  // Boot immediately; do not wait for Telegram's CDN before showing the interface.
  restoreBootstrapCache();
  renderAllDynamic();
  applyTheme(state.theme);
  applyLanguage();
  setInterval(renderGiftCountdown,1000);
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
    const userId = String(telegramUnsafeUser?.id || "");
    bootstrapCacheKey = userId ? "bat_bootstrap_v2_" + userId : "";
    try {
      tg.ready();
      tg.expand();
      if (typeof tg.setHeaderColor === "function") tg.setHeaderColor("#06070d");
      if (typeof tg.setBackgroundColor === "function") tg.setBackgroundColor("#06070d");
    } catch (_) {}
    restoreBootstrapCache();
    renderAllDynamic();
    applyTheme(state.theme);
    applyLanguage();
    void loadDashboard();
  }

  // The SDK may have loaded before or after app.js; support both orders.
  if (window.Telegram?.WebApp) {
    connectTelegramWebApp();
  } else {
    document.querySelector('script[src*="telegram-web-app.js"]')
      ?.addEventListener("load", connectTelegramWebApp, { once: true });
  }
})();
