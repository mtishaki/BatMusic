-- BatAI endpoint authentication and persistent per-actor rate limiting.
CREATE TABLE IF NOT EXISTS public.bat_ai_rate_limits (
  actor_key text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_key, window_start)
);

ALTER TABLE public.bat_ai_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bat_ai_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.bat_ai_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_bat_ai_rate_limit(
  p_actor_key text,
  p_limit integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_window timestamptz := date_trunc('minute', pg_catalog.clock_timestamp());
  v_count integer;
BEGIN
  IF p_actor_key IS NULL OR length(btrim(p_actor_key)) < 3 OR length(p_actor_key) > 180
     OR p_limit IS NULL OR p_limit < 1 OR p_limit > 60 THEN
    RAISE EXCEPTION 'Invalid rate-limit arguments' USING errcode = '22023';
  END IF;

  INSERT INTO public.bat_ai_rate_limits(actor_key, window_start, request_count, updated_at)
  VALUES (p_actor_key, v_window, 1, pg_catalog.clock_timestamp())
  ON CONFLICT (actor_key, window_start)
  DO UPDATE SET
    request_count = public.bat_ai_rate_limits.request_count + 1,
    updated_at = pg_catalog.clock_timestamp()
  RETURNING request_count INTO v_count;

  IF v_count = 1 AND extract(minute FROM v_window)::integer % 15 = 0 THEN
    DELETE FROM public.bat_ai_rate_limits
    WHERE window_start < v_window - interval '2 days';
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_count <= p_limit,
    'count', v_count,
    'limit', p_limit,
    'remaining', greatest(0, p_limit - v_count),
    'reset_at', v_window + interval '1 minute'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_bat_ai_rate_limit(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_bat_ai_rate_limit(text, integer) TO service_role;
