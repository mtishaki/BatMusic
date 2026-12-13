-- Add covering indexes for foreign keys flagged by Supabase performance advisors.
CREATE INDEX IF NOT EXISTS idx_profiles_referred_by
  ON public.profiles (referred_by);

CREATE INDEX IF NOT EXISTS idx_telegram_group_members_user_id
  ON public.telegram_group_members (user_id);

CREATE INDEX IF NOT EXISTS idx_telegram_listening_sessions_track_id
  ON public.telegram_listening_sessions (track_id);

CREATE INDEX IF NOT EXISTS idx_telegram_referrals_inviter_profile_id
  ON public.telegram_referrals (inviter_profile_id);

CREATE INDEX IF NOT EXISTS idx_user_favorite_tracks_track_id
  ON public.user_favorite_tracks (track_id);

CREATE INDEX IF NOT EXISTS idx_user_inventory_item_id
  ON public.user_inventory (item_id);
