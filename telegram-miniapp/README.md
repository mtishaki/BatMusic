# BatMusic Telegram Mini App (v2 — Full App Experience)

Complete dark-glass Telegram Mini App for **BatMusic** (`@BatMusic_bot`), designed to mirror the full BatMusic ecosystem with zero frontend secrets.

## Files Included
- `telegram-miniapp/index.html` — Full 5-tab UI shell (Home/Profile, Cloud Library + Mini/Full Player, BatAI + Lyrics Studio, XP Shop + VIP Center, Leaderboard + Account Sync modal).
- `telegram-miniapp/styles.css` — Dark Obsidian Glass design system with 4 dynamic BatMusic themes (`violet`, `cyan`, `gold`, `crimson`), RTL/LTR support, animated EQ bars, and safe-area mobile layout.
- `telegram-miniapp/app.js` — XSS-safe Telegram WebApp SDK client (`ready`, `expand`, `HapticFeedback`, `BackButton`), bilingual `FA / EN` engine, and `miniapp_action` API client.
- `miniapp-api-contract.json` — Exact JSON request/response contract expected by `app.js` when calling `supabase/functions/bat-telegram-bot`.

## Live GitHub Pages Path
Keep all 3 frontend files inside `telegram-miniapp/` in `mtishaki/BatMusic` (`main` branch). Relative paths (`./styles.css`, `./app.js`) ensure the Mini App works cleanly at:
`https://mtishaki.github.io/BatMusic/telegram-miniapp/`

## Deployment
One workflow (`.github/workflows/pages.yml`) publishes `telegram-miniapp/` to `/BatMusic/telegram-miniapp/`.
After changing `app.js` or `styles.css`, bump the `?v=` suffix in `index.html` so Telegram WebViews drop their cached copy.
