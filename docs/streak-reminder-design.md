# BatMusic streak reminder — design only

No reminder table, scheduler, Edge Function, or bot message is implemented by this document.

## Proposed behavior
- Send only to linked Telegram accounts with an active streak and reminders enabled.
- Default delivery: 20:00 local time; user may choose a time from 18:00–23:00 and a valid IANA timezone.
- A scheduler checks eligible users every 15 minutes.
- Do not send if the daily reward was already claimed today or the streak cannot be preserved.
- Send at most once per local calendar day. Record the date only after Telegram confirms successful delivery.
- Keep the message short and non-pressuring; do not promise bonus XP.

## User controls
- Settings toggle: reminder on/off.
- Settings control for reminder hour and timezone.
- Optional bot commands: /reminder_on and /reminder_off.
- Opt-out must take effect immediately.

## Proposed database change (requires separate approval)
Create a private `telegram_streak_reminder_settings` table:
- `user_id uuid primary key references profiles(id) on delete cascade`
- `enabled boolean not null default true`
- `timezone text not null default 'UTC'`
- `reminder_hour smallint not null default 20 check (reminder_hour between 0 and 23)`
- `last_sent_local_date date`
- `updated_at timestamptz not null default now()`

Enable RLS with no public policies; grant table access only to `service_role`. Resolve Telegram destinations through `telegram_accounts`; keep the bot token server-side.

## Delivery safety
Use a dedicated Edge Function invoked by Supabase Cron. Re-check opt-in, last daily claim, local date, and prior send before delivery. Use an atomic reservation/update to prevent concurrent workers from sending duplicates. Treat blocked-bot errors as permanent and temporary Telegram errors with bounded retries. The reminder must never alter XP, streak, or daily-claim state.
