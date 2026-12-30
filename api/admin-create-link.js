import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const BOT_USERNAME = process.env.BOT_USERNAME || "Kitsu_new_bot";
const ADMIN_SECRET = process.env.ADMIN_SECRET;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const headerSecret = req.headers["x-admin-secret"];
  if (!ADMIN_SECRET || headerSecret !== ADMIN_SECRET) {
    return res.status(401).json({ error: "Invalid admin secret" });
  }

  const { episodeNumber, streamUrl, maxViews = 5 } = req.body || {};
  if (!episodeNumber || !streamUrl) {
    return res.status(400).json({ error: "episodeNumber and streamUrl required" });
  }

  const code = `ep_${crypto.randomBytes(5).toString("hex")}`;
  const views = Math.max(1, Number(maxViews) || 5);

  const { error } = await supabase.from("episode_links").insert({
    code,
    episode_number: String(episodeNumber).trim(),
    stream_url: String(streamUrl).trim(),
    max_views: views
  });

  if (error) return res.status(500).json({ error: error.message });

  return res.status(200).json({
    code,
    maxViews: views,
    startLink: `https://t.me/${BOT_USERNAME}?start=${code}`
  });
}
