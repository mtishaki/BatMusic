/* =========================================================
   BatMusic Telegram Mini App — Interactive Core Engine
   Security: Zero secrets or Service Role Keys in frontend.
   Auth: Signed Telegram WebApp initData verified server-side.
   ========================================================= */

(() => {
  "use strict";

  const API_URL = "https://cszihnndxnqfkcuynero.supabase.co/functions/v1/bat-telegram-bot";
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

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
  const savedFavs = JSON.parse(localStorage.getItem("bat_favs") || "[]");

  const state = {
    lang: savedLang || ((tg?.initDataUnsafe?.user?.language_code || "fa").startsWith("en") ? "en" : "fa"),
    theme: THEMES.includes(savedTheme) ? savedTheme : "violet",
    isTelegram: Boolean(tg && tg.initData && tg.initData.length > 0),
    isLinked: false,
    profile: null,
    streakDays: 0,
    dailyClaimed: false,
    tracks: [],
    shop: [],
    leaderboard: [],
    favorites: new Set(Array.isArray(savedFavs) ? savedFavs : []),
    activeTab: "home",
    trackFilter: "all",
    trackQuery: "",
    shopCategory: "all",
    selectedShopItem: null,
    // Player state
    currentTrackIndex: -1,
    isPlaying: false,
    progressPct: 0,
    playerTimer: null,
    // AI chat history
    aiHistory: [],
  };

  // Demo Preview Dataset (Used ONLY outside Telegram so developer can preview UI cleanly)
  const PREVIEW_DATA = {
    profile: {
      display_name: "BatMusic Preview",
      username: "batmusic_user",
      level: 7,
      xp_total: 1420,
      is_vip: true,
    },
    streak_days: 7,
    daily_claimed: false,
    tracks: [
      { id: "demo-1", title: "Midnight Echoes", artist: "BatMusic Originals", duration: 214 },
      { id: "demo-2", title: "505 (Night Drive)", artist: "Arctic Monkeys", duration: 253 },
      { id: "demo-3", title: "Taqdir (Acoustic)", artist: "Shadmehr Aghili", duration: 238 },
      { id: "demo-4", title: "Neon Rain in Tehran", artist: "Synthwave Collective", duration: 196 },
    ],
    shop: [
      { id: "s1", title_fa: "تم نئون سایبرپانک", title_en: "Cyberpunk Neon Theme", desc_fa: "ظاهر درخشان اختصاصی در اپ و مینی‌اپ", desc_en: "Exclusive glowing theme across app & Mini App", xp_price: 450, category: "theme", icon: "🎨" },
      { id: "s2", title_fa: "نشان شوالیه شب", title_en: "Night Knight Badge", desc_fa: "نمایش کنار نام شما در لیدربورد", desc_en: "Displayed next to your name on the leaderboard", xp_price: 300, category: "badge", icon: "🦇" },
      { id: "s3", title_fa: "۷ روز اشتراک VIP", title_en: "7-Day VIP Pass", desc_fa: "پخش باکیفیت، BatAI نامحدود و نشان طلایی", desc_en: "Hi-Fi playback, unlimited BatAI & golden crown", xp_price: 1200, category: "vip", icon: "👑" },
      { id: "s4", title_fa: "قاب پروفایل طلایی", title_en: "Golden Avatar Ring", desc_fa: "حاشیه درخشان طلایی برای پروفایل شما", desc_en: "Animated golden aura ring on your profile", xp_price: 750, category: "theme", icon: "✨" },
    ],
    leaderboard: [
      { display_name: "Mehdi Shaki", username: "batman", xp_total: 2950, is_vip: true },
      { display_name: "Aria Wave", username: "aria_w", xp_total: 2310, is_vip: true },
      { display_name: "Nima Synth", username: "nima_s", xp_total: 1890, is_vip: false },
      { display_name: "BatMusic Preview", username: "batmusic_user", xp_total: 1420, is_vip: true },
      { display_name: "Tara Beats", username: "tara_b", xp_total: 1120, is_vip: false },
    ],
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

  // API Client
  async function callMiniApi(action, payload = {}) {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        miniapp_action: action,
        init_data: tg ? tg.initData : "",
        lang: state.lang,
        ...payload,
      }),
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, error: "invalid_json", raw: text };
    }
  }

  // Theme & Language Application
  function applyTheme(themeName) {
    state.theme = THEMES.includes(themeName) ? themeName : "violet";
    document.documentElement.setAttribute("data-theme", state.theme);
    localStorage.setItem("bat_theme", state.theme);
    document.querySelectorAll(".swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.setTheme === state.theme);
    });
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
    const d = t();
    const p = state.profile || {};
    const displayName = p.display_name || p.username || "BatMusic";
    const username = p.username ? `@${p.username}` : "@BatMusic_bot";
    const xpTotal = Number(p.xp_total || 0);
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
    $("statStreak").textContent = `${state.streakDays}`;
    $("statTracks").textContent = String(state.tracks.length);
    $("shopXpBalance").textContent = xpTotal.toLocaleString();

    const myIndex = state.leaderboard.findIndex(
      (u) => (p.username && u.username === p.username) || (p.display_name && u.display_name === p.display_name)
    );
    $("statRank").textContent = myIndex >= 0 ? `#${myIndex + 1}` : "—";

    const vipBadge = $("vipBadge");
    vipBadge.textContent = isVip ? "VIP" : "Free";
    vipBadge.className = `badge-pill ${isVip ? "badge-vip" : "badge-free"}`;
    $("vipCrown").classList.toggle("hidden", !isVip);
    $("avatarWrap").classList.toggle("is-vip", isVip);

    $("giftBtn").disabled = state.dailyClaimed;
    $("giftBtnText").textContent = state.dailyClaimed ? d.giftClaimed : d.giftBtn;

    // Connection badge
    const conn = $("connBadge");
    conn.textContent = state.isTelegram ? d.liveBadge : d.previewBadge;
    conn.classList.toggle("preview", !state.isTelegram);

    // Status Banner
    const banner = $("statusBanner");
    if (!state.isTelegram) {
      banner.classList.remove("hidden");
      $("statusBannerTitle").textContent = d.previewBannerTitle;
      $("statusBannerDesc").textContent = d.previewBannerDesc;
      $("statusBannerAction").textContent = d.previewBannerBtn;
      $("statusBannerAction").onclick = () => window.open("https://t.me/BatMusic_bot", "_blank");
    } else if (!state.isLinked) {
      banner.classList.remove("hidden");
      $("statusBannerTitle").textContent = d.unlinkedBannerTitle;
      $("statusBannerDesc").textContent = d.unlinkedBannerDesc;
      $("statusBannerAction").textContent = d.unlinkedBannerBtn;
      $("statusBannerAction").onclick = () => openModal("settingsModal");
    } else {
      banner.classList.add("hidden");
    }

    // Account box inside settings
    const accBox = $("accStatusCard");
    accBox.textContent = "";
    const l1 = document.createElement("div");
    l1.style.fontWeight = "800";
    l1.textContent = `${displayName} (${username})`;
    const l2 = document.createElement("div");
    l2.className = "muted-text";
    l2.textContent = state.isTelegram
      ? (state.isLinked
          ? (state.lang === "fa" ? "✅ حساب تلگرام شما به BatMusic متصل است." : "✅ Your Telegram account is linked to BatMusic.")
          : (state.lang === "fa" ? "⚠️ هنوز متصل نشده — از دستور /register یا /link در ربات استفاده کنید." : "⚠️ Not linked yet — use /register or /link in the bot."))
      : (state.lang === "fa" ? "ℹ️ حالت پیش‌نمایش خارج از تلگرام فعال است." : "ℹ️ Preview mode active outside Telegram.");
    accBox.append(l1, l2);
  }

  function renderBadges() {
    const badges = t().badges;
    const grid = $("badgesGrid");
    grid.textContent = "";
    let unlockedCount = 0;

    badges.forEach((b) => {
      const ok = b.check(state);
      if (ok) unlockedCount++;
      const card = document.createElement("div");
      card.className = `badge-item ${ok ? "unlocked" : "locked"}`;

      const em = document.createElement("span");
      em.className = "badge-emoji";
      em.textContent = b.emoji;

      const nm = document.createElement("span");
      nm.className = "badge-name";
      nm.textContent = state.lang === "fa" ? b.fa : b.en;

      const rq = document.createElement("span");
      rq.className = "badge-req";
      rq.textContent = state.lang === "fa" ? b.reqFa : b.reqEn;

      card.append(em, nm, rq);
      grid.appendChild(card);
    });

    $("badgesCount").textContent = `${unlockedCount} / ${badges.length}`;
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
    favBtn.onclick = (e) => {
      e.stopPropagation();
      toggleFavorite(track.id);
    };

    const sendBtn = document.createElement("button");
    sendBtn.className = "track-btn send-chat";
    sendBtn.type = "button";
    sendBtn.textContent = "✈";
    sendBtn.title = "Send to chat";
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

    const items = state.shop.filter((it) => {
      if (state.shopCategory === "all") return true;
      const cat = (it.category || "").toLowerCase();
      return cat.includes(state.shopCategory);
    });

    if (!items.length) {
      const emp = document.createElement("div");
      emp.className = "empty-state";
      emp.style.gridColumn = "1 / -1";
      emp.textContent = state.lang === "fa" ? "آیتمی در این دسته‌بندی یافت نشد." : "No items in this category.";
      grid.appendChild(emp);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement("div");
      card.className = "shop-card";

      const top = document.createElement("div");
      const icon = document.createElement("div");
      icon.className = "shop-card-icon";
      icon.textContent = item.icon || "🛍️";

      const title = document.createElement("div");
      title.className = "shop-card-title";
      title.style.marginTop = "8px";
      title.textContent = state.lang === "fa" ? (item.title_fa || item.title_en || "Item") : (item.title_en || item.title_fa || "Item");

      const desc = document.createElement("div");
      desc.className = "shop-card-desc";
      desc.style.marginTop = "3px";
      desc.textContent = state.lang === "fa" ? (item.desc_fa || item.description || "") : (item.desc_en || item.description || "");

      top.append(icon, title, desc);

      const price = document.createElement("div");
      price.className = "shop-price-pill mono";
      price.textContent = `${Number(item.xp_price || 0).toLocaleString()} XP`;

      card.append(top, price);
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

    const top = state.leaderboard || [];
    const order = [1, 0, 2]; // 2nd, 1st, 3rd visual podium
    const medals = ["🥇", "🥈", "🥉"];

    order.forEach((idx) => {
      const u = top[idx];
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
      av.textContent = name[0].toUpperCase();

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
      const isMe = Boolean(myUser && u.username === myUser);
      row.className = `rank-row ${isMe ? "is-me" : ""}`;

      const left = document.createElement("div");
      left.className = "rank-left";

      const num = document.createElement("span");
      num.className = "rank-num mono";
      num.textContent = `#${i + 1}`;

      const nm = document.createElement("span");
      nm.className = "rank-name";
      nm.textContent = `${u.display_name || u.username || "Player"}${u.is_vip ? " 👑" : ""}`;

      left.append(num, nm);

      const xp = document.createElement("span");
      xp.className = "rank-xp-pill mono";
      xp.textContent = `${Number(u.xp_total || 0).toLocaleString()} XP`;

      row.append(left, xp);
      list.appendChild(row);
    });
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

  function toggleFavorite(trackId) {
    haptic("light");
    const key = String(trackId);
    if (state.favorites.has(key)) state.favorites.delete(key);
    else state.favorites.add(key);
    localStorage.setItem("bat_favs", JSON.stringify([...state.favorites]));
    renderTracks();
    updatePlayerUI();
  }

  // Server Actions
  async function loadDashboard() {
    if (!state.isTelegram) {
      state.isLinked = true;
      state.profile = { ...PREVIEW_DATA.profile };
      state.streakDays = PREVIEW_DATA.streak_days;
      state.dailyClaimed = PREVIEW_DATA.daily_claimed;
      state.tracks = [...PREVIEW_DATA.tracks];
      state.shop = [...PREVIEW_DATA.shop];
      state.leaderboard = [...PREVIEW_DATA.leaderboard];
      renderAllDynamic();
      return;
    }

    try {
      const data = await callMiniApi("bootstrap");
      if (!data.ok) {
        state.isLinked = false;
        const tgUser = tg?.initDataUnsafe?.user;
        state.profile = {
          display_name: [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(" ") || "BatMusic User",
          username: tgUser?.username || "batmusic",
          level: 1,
          xp_total: 0,
          is_vip: false,
        };
        state.tracks = data.tracks || [];
        state.shop = data.shop || data.shop_items || [];
        state.leaderboard = data.leaderboard || [];
        renderAllDynamic();
        return;
      }

      state.isLinked = true;
      state.profile = data.profile || {};
      state.streakDays = Number(data.streak_days ?? data.profile?.streak_days ?? 0);
      state.dailyClaimed = Boolean(data.daily_claimed);
      state.tracks = Array.isArray(data.tracks) ? data.tracks : [];
      state.shop = Array.isArray(data.shop || data.shop_items) ? (data.shop || data.shop_items) : [];
      state.leaderboard = Array.isArray(data.leaderboard) ? data.leaderboard : [];
      renderAllDynamic();
    } catch {
      showToast(state.lang === "fa" ? "خطا در ارتباط با سرور BatMusic" : "Could not reach BatMusic server");
    }
  }

  async function claimDailyGift() {
    haptic("medium");
    if (!state.isTelegram) {
      if (state.dailyClaimed) return showToast(t().giftAlready);
      state.dailyClaimed = true;
      state.profile.xp_total = Number(state.profile.xp_total || 0) + 25;
      state.streakDays += 1;
      haptic("success");
      showToast(t().giftOk(25));
      renderAllDynamic();
      return;
    }

    $("giftBtn").disabled = true;
    try {
      const r = await callMiniApi("claim_gift");
      if (r.ok) {
        state.dailyClaimed = true;
        haptic("success");
        showToast(t().giftOk(r.xp_awarded || 25));
        await loadDashboard();
      } else {
        state.dailyClaimed = r.reason === "already_claimed";
        haptic("warning");
        showToast(r.message || t().giftAlready);
        renderProfileAndStats();
      }
    } catch {
      $("giftBtn").disabled = false;
      showToast("Connection error");
    }
  }

  async function sendTrackToChat(track) {
    haptic("medium");
    if (!state.isTelegram) {
      showToast(t().sentChatErr);
      return;
    }
    try {
      const r = await callMiniApi("play_track", { track_id: track.id });
      if (r.ok) {
        haptic("success");
        showToast(t().sentChatOk);
      } else {
        showToast(r.error || "Error");
      }
    } catch {
      showToast("Connection error");
    }
  }

  async function submitAiPrompt() {
    const input = $("aiPrompt");
    const q = input.value.trim();
    if (!q) return;
    haptic("light");
    input.value = "";

    state.aiHistory.push({ role: "user", text: q });
    state.aiHistory.push({ role: "ai", text: "⏳ ..." });
    renderChatMessages();

    if (!state.isTelegram) {
      setTimeout(() => {
        state.aiHistory[state.aiHistory.length - 1].text =
          state.lang === "fa"
            ? `🦇 پاسخ آزمایشی BatAI برای «${q}»:\n۱. Midnight Echoes — BatMusic\n۲. 505 — Arctic Monkeys\n۳. تقدیر — شادمهر عقیلی\n\nبرای پاسخ زنده BatAI، مینی‌اپ را از داخل @BatMusic_bot باز کنید.`
            : `🦇 Preview BatAI reply for "${q}":\n1. Midnight Echoes — BatMusic\n2. 505 — Arctic Monkeys\n3. Nightcall — Kavinsky\n\nOpen from @BatMusic_bot for live AI responses.`;
        renderChatMessages();
      }, 650);
      return;
    }

    try {
      const r = await callMiniApi("ask_ai", { prompt: q });
      state.aiHistory[state.aiHistory.length - 1].text = r.reply || r.error || "...";
      renderChatMessages();
    } catch {
      state.aiHistory[state.aiHistory.length - 1].text = "Connection error.";
      renderChatMessages();
    }
  }

  async function searchLyrics(e) {
    if (e) e.preventDefault();
    const artist = $("lyricsArtist").value.trim();
    const song = $("lyricsSong").value.trim();
    if (!song && !artist) return;
    haptic("light");

    const box = $("lyricsResultBox");
    box.classList.remove("hidden");
    $("lyricsResultTitle").textContent = [artist, song].filter(Boolean).join(" — ");
    $("lyricsResultText").textContent = "⏳ ...";

    if (!state.isTelegram) {
      setTimeout(() => {
        $("lyricsResultText").textContent =
          state.lang === "fa"
            ? "در حالت پیش‌نمایش مرورگر هستید.\nبا باز کردن مینی‌اپ از داخل @BatMusic_bot، متن کامل آهنگ مستقیماً از سرویس BatLyrics دریافت می‌شود."
            : "Preview mode active.\nOpen from @BatMusic_bot to fetch live song lyrics via BatLyrics.";
      }, 500);
      return;
    }

    try {
      let r = await callMiniApi("get_lyrics", { artist, title: song });
      if (!r.ok && !r.lyrics) {
        // Fallback through BatAI if dedicated get_lyrics action is not yet wired
        const fallbackPrompt = state.lang === "fa"
          ? `متن آهنگ «${song}» از «${artist}» را بنویس`
          : `Show lyrics or summary for "${song}" by "${artist}"`;
        r = await callMiniApi("ask_ai", { prompt: fallbackPrompt });
      }
      $("lyricsResultText").textContent = r.lyrics || r.reply || (state.lang === "fa" ? "متن آهنگ پیدا نشد." : "Lyrics not found.");
    } catch {
      $("lyricsResultText").textContent = "Connection error.";
    }
  }

  // Shop Modal
  function openShopModal(item) {
    haptic("light");
    state.selectedShopItem = item;
    $("shopModalIcon").textContent = item.icon || "🛍️";
    $("shopModalName").textContent = state.lang === "fa" ? (item.title_fa || item.title_en) : (item.title_en || item.title_fa);
    $("shopModalDesc").textContent = state.lang === "fa" ? (item.desc_fa || item.description || "") : (item.desc_en || item.description || "");
    $("shopModalPrice").textContent = `${Number(item.xp_price || 0).toLocaleString()} XP`;
    openModal("shopModal");
  }

  async function confirmPurchase() {
    const item = state.selectedShopItem;
    if (!item) return;
    const price = Number(item.xp_price || 0);
    const balance = Number(state.profile?.xp_total || 0);
    if (balance < price) {
      haptic("error");
      showToast(t().notEnoughXp);
      return;
    }

    if (!state.isTelegram) {
      state.profile.xp_total -= price;
      haptic("success");
      showToast(state.lang === "fa" ? "خرید در حالت پیش‌نمایش انجام شد!" : "Redeemed in preview mode!");
      closeAllModals();
      renderAllDynamic();
      return;
    }

    try {
      const r = await callMiniApi("buy_shop_item", { item_id: item.id });
      if (r.ok) {
        haptic("success");
        showToast(state.lang === "fa" ? "آیتم با موفقیت فعال شد! 🎉" : "Item redeemed successfully! 🎉");
        closeAllModals();
        await loadDashboard();
      } else {
        haptic("warning");
        showToast(r.message || r.error || "Not available yet");
      }
    } catch {
      showToast("Connection error");
    }
  }

  // Navigation & Modals
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tabName}`));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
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

  $("langToggle").onclick = () => {
    haptic("light");
    state.lang = state.lang === "fa" ? "en" : "fa";
    applyLanguage();
  };

  $("themeBtn").onclick = () => {
    haptic("light");
    const nextIdx = (THEMES.indexOf(state.theme) + 1) % THEMES.length;
    applyTheme(THEMES[nextIdx]);
  };

  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.onclick = () => {
      haptic("light");
      applyTheme(sw.dataset.setTheme);
    };
  });

  $("settingsBtn").onclick = () => { haptic("light"); openModal("settingsModal"); };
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

  // Boot
  applyTheme(state.theme);
  applyLanguage();
  loadDashboard();
})();
