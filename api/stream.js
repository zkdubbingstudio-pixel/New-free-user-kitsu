import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  const { token } = req.query;
  if (!token) return res.status(400).send("Missing token");

  const { data: session } = await supabase
    .from("playback_sessions")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (!session) return res.status(403).send("Invalid session");
  if (new Date(session.expires_at).getTime() < Date.now()) {
    return res.status(403).send("Session expired");
  }

  const { data: ep } = await supabase
    .from("episode_links")
    .select("stream_url")
    .eq("code", session.code)
    .maybeSingle();

  if (!ep?.stream_url) return res.status(404).send("Stream not found");

  await supabase
    .from("playback_sessions")
    .update({ consumed: true })
    .eq("token", token);

  res.setHeader("Cache-Control", "no-store");
  return res.redirect(302, ep.stream_url);
}
