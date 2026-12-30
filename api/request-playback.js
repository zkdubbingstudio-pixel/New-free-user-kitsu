import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.BOT_TOKEN;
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

async function isMember(channelId, userId) {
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

  const { initData, code } = req.body || {};
  const user = verifyInitData(initData);
  if (!user) return res.status(401).json({ error: "Sirf Telegram Mini App ke andar chalega." });
  if (!code) return res.status(400).json({ error: "Episode code missing hai." });

  const { data: ep } = await supabase
    .from("episode_links")
    .select("*")
    .eq("code", code)
    .maybeSingle();

  if (!ep) return res.status(404).json({ error: "Episode nahi mila." });

  const isOwner = OWNER_IDS.has(user.id);
  const member = isOwner || (ep.channel_id && (await isMember(ep.channel_id, user.id)));
  if (!member) {
    return res.status(403).json({ error: "Ads dekho pahle fir episode dekho" });
  }

  const { data: usage } = await supabase
    .from("user_episode_usage")
    .select("view_count")
    .eq("user_id", user.id)
    .eq("code", code)
    .maybeSingle();

  const current = usage?.view_count ?? 0;
  if (!isOwner && current >= ep.max_views) {
    return res.status(429).json({ error: `Max ${ep.max_views} views limit khatam ho gayi.` });
  }

  const nextViews = current + 1;
  await supabase.from("user_episode_usage").upsert({
    user_id: user.id,
    code,
    view_count: nextViews,
    updated_at: new Date().toISOString(),
  });

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  await supabase.from("playback_sessions").insert({
    token,
    user_id: user.id,
    code,
    expires_at: expiresAt,
    consumed: false,
  });

  return res.status(200).json({
    episodeNumber: ep.episode_number,
    streamUrl: `/api/stream?token=${token}`,
    remainingViews: Math.max(0, ep.max_views - nextViews),
    watermarkText: `${user.id} • ${user.username || "user"}`,
    isOwner,
  });
}
