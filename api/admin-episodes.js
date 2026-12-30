import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const rawCode = String(req.query?.code || req.query?.start || "").trim();
  const code = rawCode.match(/[?&]start=([a-zA-Z0-9_-]+)/)?.[1] || rawCode;

  if (!code) {
    return res.status(400).json({ ok: false, error: "Missing episode code" });
  }

  const { data, error } = await supabase
    .from("episodes")
    .select("id, code, anime_name, episode_number, title, servers, max_views, channel_id")
    .eq("code", code)
    .maybeSingle();

  if (error) {
    console.error("EPISODE_FETCH_ERROR:", error);
    return res.status(500).json({ ok: false, error: error.message });
  }

  if (!data) {
    return res.status(404).json({ ok: false, error: "Episode nahi mila." });
  }

  return res.status(200).json({ ok: true, episode: data });
}
