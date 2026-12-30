import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.BOT_TOKEN;
const BOT_USERNAME = process.env.BOT_USERNAME || "Kitsu_new_bot";
const OWNER_IDS = new Set([6144546817, 8528056660]);

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  params.delete("hash");
  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const computed = crypto.createHmac("sha256", secret).update(check).digest("hex");
  if (computed !== hash) return null;

  const authDate = Number(params.get("auth_date") || 0);
  if (Math.floor(Date.now() / 1000) - authDate > 900) return null;

  const userRaw = params.get("user");
  return userRaw ? JSON.parse(userRaw) : null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { initData, episodeNumber, streamUrl, maxViews = 5 } = req.body || {};
  const user = verifyInitData(initData);
  if (!user || !OWNER_IDS.has(user.id)) {
    return res.status(403).json({ error: "Owner access only" });
  }

  if (!episodeNumber || !streamUrl) {
    return res.status(400).json({ error: "Episode number aur streaming link dono zaroori hain" });
  }

  const code = `ep_${crypto.randomBytes(5).toString("hex")}`;
  const views = Math.max(1, Number(maxViews) || 5);

  const { error } = await supabase.from("episode_links").insert({
    code,
    episode_number: String(episodeNumber).trim(),
    stream_url: String(streamUrl).trim(),
    max_views: views,
  });

  if (error) return res.status(500).json({ error: error.message });

  return res.status(200).json({
    code,
    startLink: `https://t.me/${BOT_USERNAME}?start=${code}`,
    maxViews: views,
  });
}
