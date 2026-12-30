import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.BOT_TOKEN;
const MINI_APP_URL = process.env.MINI_APP_URL || "https://new-free-user-kitsu.vercel.app";
const OWNER_IDS = new Set([6144546817, 8528056660]);

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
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

function extractCode(input = "") {
  const queryMatch = input.match(/[?&]start=([a-zA-Z0-9_-]+)/);
  if (queryMatch) return queryMatch[1];
  const directMatch = input.trim().match(/^(ep_[a-zA-Z0-9_-]+)$/);
  return directMatch ? directMatch[1] : null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");

  const msg = req.body?.message;
  if (!msg?.text) return res.status(200).json({ ok: true });

  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = msg.text.trim();

  if (text.startsWith("/setgate")) {
    if (!OWNER_IDS.has(userId)) {
      await tg("sendMessage", { chat_id: chatId, text: "Sirf owners yeh command chala sakte hain." });
      return res.status(200).json({ ok: true });
    }

    const parts = text.split(/\s+/);
    const startInput = parts[1] || "";
    const channelId = parts[2] || "";
    const inviteLink =
      parts[3] || (channelId.startsWith("@") ? `https://t.me/${channelId.slice(1)}` : null);

    const code = extractCode(startInput);
    if (!code || !channelId) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "Usage:\n<code>/setgate https://t.me/Kitsu_new_bot?start=ep_xxx -1001234567890 https://t.me/+Invite</code>",
        parse_mode: "HTML",
      });
      return res.status(200).json({ ok: true });
    }

    const { data, error } = await supabase
      .from("episodes")
      .update({
        channel_id: String(channelId),
        channel_invite_link: inviteLink,
        updated_at: new Date().toISOString(),
      })
      .eq("code", code)
      .select("code, anime_name, episode_number, channel_id");

    if (error) {
      console.error("SETGATE_UPDATE_ERROR:", error);
      await tg("sendMessage", {
        chat_id: chatId,
        text: `Update fail hua: ${error.message}`,
      });
      return res.status(200).json({ ok: true });
    }

    if (!data || data.length === 0) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: `Code nahi mila: <code>${code}</code>`,
        parse_mode: "HTML",
      });
      return res.status(200).json({ ok: true });
    }

    const ep = data[0];
    await tg("sendMessage", {
      chat_id: chatId,
      text: `Gate set ho gaya!\n<b>${ep.anime_name}</b> - Ep <b>${ep.episode_number}</b>\nChannel: <code>${ep.channel_id}</code>`,
      parse_mode: "HTML",
    });
    return res.status(200).json({ ok: true });
  }

  if (text.startsWith("/start")) {
    const rawParam = text.split(/\s+/)[1];
    if (!rawParam) {
      await tg("sendMessage", { chat_id: chatId, text: "Kitsu Bot active hai." });
      return res.status(200).json({ ok: true });
    }

    const code = extractCode(rawParam) || rawParam;
    const { data: ep, error } = await supabase
      .from("episodes")
      .select("code, anime_name, episode_number, channel_id, channel_invite_link")
      .eq("code", code)
      .maybeSingle();

    if (error || !ep) {
      await tg("sendMessage", { chat_id: chatId, text: "Yeh link abhi active nahi hai." });
      return res.status(200).json({ ok: true });
    }

    if (!ep.channel_id) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "Is episode ka channel gate abhi set nahi hua.",
      });
      return res.status(200).json({ ok: true });
    }

    const member = OWNER_IDS.has(userId) || (await isMember(ep.channel_id, userId));
    if (!member) {
      const keyboard = ep.channel_invite_link
        ? [[{ text: "Join Channel", url: ep.channel_invite_link }]]
        : undefined;
      await tg("sendMessage", {
        chat_id: chatId,
        text: "Ads dekho pahle fir episode dekho",
        ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
      });
      return res.status(200).json({ ok: true });
    }

    const miniAppUrl = `${MINI_APP_URL}?code=${encodeURIComponent(ep.code)}`;
    await tg("sendMessage", {
      chat_id: chatId,
      text: `<b>${ep.anime_name}</b> - Ep <b>${ep.episode_number}</b>`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "Watch Episode (Mini App)", web_app: { url: miniAppUrl } }]],
      },
    });
    return res.status(200).json({ ok: true });
  }

  return res.status(200).json({ ok: true });
}
