import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.BOT_TOKEN;
const OWNER_IDS = new Set([6144546817, 8528056660]);

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function verifyTelegramInitData(initData) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(BOT_TOKEN)
    .digest();

  const computedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  if (computedHash !== hash) return null;

  const authDate = Number(params.get("auth_date") || 0);
  if (Math.floor(Date.now() / 1000) - authDate > 300) return null;

  const userJson = params.get("user");
  return userJson ? JSON.parse(userJson) : null;
}

async function isChannelMember(channelId, userId) {
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(
    channelId
  )}&user_id=${userId}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.ok) return false;
  return ["creator", "administrator", "member"].includes(data.result?.status);
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { initData, videoId } = req.body || {};
  const user = verifyTelegramInitData(initData);
  if (!user) return res.status(401).json({ error: "Invalid Mini App session" });

  const { data: video, error: vErr } = await supabase
    .from("videos")
    .select("*")
    .eq("id", videoId)
    .single();
  if (vErr || !video) return res.status(404).json({ error: "Video not found" });

  const allowed =
    OWNER_IDS.has(user.id) || (await isChannelMember(video.channel_id, user.id));
  if (!allowed) return res.status(403).json({ error: "Join the required channel first" });

  const { data: usage } = await supabase
    .from("user_video_usage")
    .select("view_count")
    .eq("user_id", user.id)
    .eq("video_id", videoId)
    .maybeSingle();

  const currentViews = usage?.view_count ?? 0;
  if (!OWNER_IDS.has(user.id) && currentViews >= video.max_views) {
    return res.status(429).json({ error: "Max 5 views limit reached" });
  }

  const nextViews = currentViews + 1;
  await supabase.from("user_video_usage").upsert({
    user_id: user.id,
    video_id: videoId,
    view_count: nextViews,
    updated_at: new Date().toISOString()
  });

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  await supabase.from("playback_sessions").insert({
    token,
    user_id: user.id,
    video_id: videoId,
    expires_at: expiresAt,
    consumed: false
  });

  return res.status(200).json({
    streamUrl: `/api/stream?token=${token}`,
    remainingViews: Math.max(0, video.max_views - nextViews),
    watermarkText: `${user.id} • ${user.username || ""}`
  });
}
