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

  const { data: video } = await supabase
    .from("videos")
    .select("storage_path")
    .eq("id", session.video_id)
    .single();

  if (!video) return res.status(404).send("Video not found");

  // 60-second signed URL from private bucket
  const { data: signed, error } = await supabase.storage
    .from("videos")
    .createSignedUrl(video.storage_path, 60);

  if (error || !signed?.signedUrl) return res.status(500).send("Stream error");

  // Mark consumed after first issue if you want strict one-time link per play
  await supabase
    .from("playback_sessions")
    .update({ consumed: true })
    .eq("token", token);

  res.setHeader("Cache-Control", "no-store");
  return res.redirect(302, signed.signedUrl);
}
