import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.BOT_TOKEN;
const MINI_APP_URL = process.env.MINI_APP_URL; // e.g. https://new-free-user-kitsu.vercel.app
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

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");

  const msg = req.body?.message;
  if (!msg?.text) return res.status(200).json({ ok: true });

  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = msg.text.trim();

  // Owner command: /setgate <start_link> <channel_id_or_@username> [invite_link]
  if (text.startsWith("/setgate")) {
    if (!OWNER_IDS.has(userId)) {
      await tg("sendMessage", { chat_id: chatId, text: "Sirf owners yeh command chala sakte hain." });
      return res.status(200).json({ ok: true });
    }

    const parts = text.split(/\s+/);
    const startLink = parts[1] || "";
    const channelId = parts[2] || "";
    const inviteLink =
      parts[3] || (channelId.startsWith("@") ? `https://t.me/${channelId.slice(1)}` : null);

    const code = startLink.match(/[?&]start=([a-zA-Z0-9_-]+)/)?.[1];
    if (!code || !channelId) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "Usage:\n<code>/setgate https://t.me/Kitsu_new_bot?start=ep_xxx -1001234567890 https://t.me/+Invite</code>",
        parse_mode: "HTML",
      });
      return res.status(200).json({ ok: true });
    }

    const { data, error } = await supabase
      .from("episode_links")
      .update({ channel_id: channelId, channel_invite_link: inviteLink })
      .eq("code", code)
      .select("episode_number")
      .maybeSingle();

    if (error || !data) {
      await tg("sendMessage", { chat_id: chatId, text: "Code nahi mila ya update fail hua." });
      return res.status(200).json({ ok: true });
    }

    await tg("sendMessage", {
      chat_id: chatId,
      text: `Gate set ho gaya!\nEpisode: <b>${data.episode_number}</b>\nChannel: <code>${channelId}</code>`,
      parse_mode: "HTML",
    });
    return res.status(200).json({ ok: true });
  }

  // User flow: /start ep_xxx
  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1];
    if (!code) {
      await tg("sendMessage", { chat_id: chatId, text: "Kitsu Bot active hai." });
      return res.status(200).json({ ok: true });
    }

    const { data: ep } = await supabase
      .from("episode_links")
      .select("*")
      .eq("code", code)
      .maybeSingle();

    if (!ep || !ep.channel_id) {
      await tg("sendMessage", { chat_id: chatId, text: "Yeh link abhi active nahi hai." });
      return res.status(200).json({ ok: true });
    }

    const member = OWNER_IDS.has(userId) || (await isMember(ep.channel_id, userId));

    if (!member) {
      const keyboard = [];
      if (ep.channel_invite_link) {
        keyboard.push([{ text: "Join Channel", url: ep.channel_invite_link }]);
      }
      await tg("sendMessage", {
        chat_id: chatId,
        text: "Ads dekho pahle fir episode dekho",
        ...(keyboard.length ? { reply_markup: { inline_keyboard: keyboard } } : {}),
      });
      return res.status(200).json({ ok: true });
    }

    const miniAppUrl = `${MINI_APP_URL}?code=${encodeURIComponent(ep.code)}`;
    await tg("sendMessage", {
      chat_id: chatId,
      text: `Episode <b>${ep.episode_number}</b> ka watch link:`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "Watch Episode (Mini App)", web_app: { url: miniAppUrl } }]],
      },
    });
    return res.status(200).json({ ok: true });
  }

  return res.status(200).json({ ok: true });
}
