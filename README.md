# BatMusic Telegram Mini App

Static Telegram Mini App hosted on GitHub Pages.

## Deploy
The workflow publishes `telegram-miniapp/` on pushes to `main`. In repository **Settings → Pages**, select **GitHub Actions** as the source if Pages is not enabled yet.

Expected URL: https://mtishaki.github.io/BatMusic/telegram-miniapp/

## Backend contract
The browser POSTs JSON to the BatMusic Supabase Edge Function with:
- `miniapp_action`: action name
- `init_data`: raw Telegram Web App `initData`
- action-specific fields such as `prompt`, `track_id`, or `item_id`

Actions currently used: `profile`, `claim_daily_gift`, `ask_ai`, `tracks`, `play_track`, `shop`, `buy_item`, `leaderboard`.

The Edge Function must verify Telegram `initData` server-side for every action. Never trust `initDataUnsafe`, browser-supplied user IDs, XP, VIP flags, prices, or ownership. This repository contains no Supabase service-role key, Telegram bot token, or private credentials.

If your deployed Edge Function uses different action names/response fields, adjust the action mapping in `telegram-miniapp/index.html`. GitHub Pages is static hosting; it is not a backend and cannot keep server secrets.
