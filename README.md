# BatMusic Telegram Mini App

Static Telegram Mini App hosted on GitHub Pages.

## Deploy
The workflow publishes the contents of `telegram-miniapp/` at the site root on pushes to `main`. In repository **Settings → Pages**, select **GitHub Actions** as the source if Pages is not enabled yet.

Expected URL: https://mtishaki.github.io/BatMusic/

## Backend integration status
The browser POSTs JSON to the BatMusic Supabase Edge Function with:
- `miniapp_action`: action name
- `init_data`: raw Telegram Web App `initData`
- action-specific fields such as `prompt`, `track_id`, or `item_id`

The UI currently expects actions named `profile`, `claim_daily_gift`, `ask_ai`, `tracks`, `play_track`, `shop`, `buy_item`, and `leaderboard`. These action names and response shapes must match the deployed Edge Function. They have not been verified against the bot's server source in this repository.

The Edge Function must verify Telegram `initData` server-side for every action. Never trust `initDataUnsafe`, browser-supplied user IDs, XP, VIP flags, prices, or ownership. This repository contains no Supabase service-role key, Telegram bot token, or private credentials.

GitHub Pages is static hosting; it is not a backend and cannot keep server secrets.
