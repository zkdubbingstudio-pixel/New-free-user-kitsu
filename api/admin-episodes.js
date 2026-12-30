import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const BOT_USERNAME = process.env.BOT_USERNAME || "Kitsu_new_bot";
const OWNER_IDS = new Set(["6144546817", "8528056660"]);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Atrinandan87";
const AUTH_SECRET =
  process.env.ADMIN_AUTH_SECRET ||
  crypto.createHash("sha256").update(ADMIN_PASSWORD).digest("hex");

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

function signToken(ownerId) {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ ownerId, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(payload)
    .digest("base64url");
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!OWNER_IDS.has(String(data.ownerId)) || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

  // Login route (works even before DB query so you see real errors)
  if (req.method === "POST" && body.action === "login") {
    const ownerId = String(body.ownerId || "").trim();
    const password = String(body.password || "");
    if (!OWNER_IDS.has(ownerId) || password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Invalid Owner Telegram ID or Password" });
    }
    return res.status(200).json({ token: signToken(ownerId), ownerId });
  }

  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const session = verifyToken(token);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized — Owner login required" });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return res
      .status(500)
      .json({ error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on Vercel" });
  }

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("episodes")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return res.status(500).json({ error: error.message });
    const rows = (data || []).map((ep) => ({
      ...ep,
      startLink: `https://t.me/${BOT_USERNAME}?start=${ep.code}`,
    }));
    return res.status(200).json({ episodes: rows });
  }

  if (req.method === "POST") {
    const { animeName, episodeNumber, title = "", servers = [], maxViews = 5 } = body;
    const cleanServers = (Array.isArray(servers) ? servers : [])
      .map((s) => String(s).trim())
      .filter(Boolean);
    if (!animeName || !episodeNumber || cleanServers.length === 0) {
      return res
        .status(400)
        .json({ error: "Anime Name, Episode Number, aur kam se kam 1 Server URL zaroori hai" });
    }

    const code = `ep_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const { data, error } = await supabase
      .from("episodes")
      .insert({
        code,
        anime_name: String(animeName).trim(),
        episode_number: String(episodeNumber).trim(),
        title: String(title).trim(),
        servers: cleanServers,
        max_views: Math.max(1, Number(maxViews) || 5),
      })
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({
      episode: { ...data, startLink: `https://t.me/${BOT_USERNAME}?start=${data.code}` },
    });
  }

  if (req.method === "PUT") {
    const { id, animeName, episodeNumber, title = "", servers = [], maxViews = 5 } = body;
    const cleanServers = (Array.isArray(servers) ? servers : [])
      .map((s) => String(s).trim())
      .filter(Boolean);
    const { data, error } = await supabase
      .from("episodes")
      .update({
        anime_name: String(animeName).trim(),
        episode_number: String(episodeNumber).trim(),
        title: String(title).trim(),
        servers: cleanServers,
        max_views: Math.max(1, Number(maxViews) || 5),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({
      episode: { ...data, startLink: `https://t.me/${BOT_USERNAME}?start=${data.code}` },
    });
  }

  if (req.method === "DELETE") {
    const id = req.query?.id || body.id;
    const { error } = await supabase.from("episodes").delete().eq("id", id);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
