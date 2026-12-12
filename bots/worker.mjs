import { logVkFailure, sendVkAnswer, vkTrialInput } from './vk-card.mjs';
import { trialKeyboard } from './telegram-card.mjs';
import cards from '../cards-data.js';

export { TrialAccess } from './trial.mjs';
import { trialReply, trialAction } from './trial.mjs';

const site = 'https://lelishna5857-sudo.github.io/put-k-sebe/';
const actions = ['Выбрать карту', 'Карта дня', 'Расклад на 3 карты'];
const positions = ['Что меня держит', 'Что важно понять', 'На что опереться'];

async function draw(seed, count) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
  const numbers = new DataView(digest);
  const deck = cards.map((_, index) => index + 1);
  return Array.from({length: count}, (_, i) =>
    deck.splice(numbers.getUint32(4 * i) % deck.length, 1)[0]);
}

export async function reply(text, peer, eventId, now = new Date()) {
  const command = String(text ?? '').trim().toLowerCase();
  const daily = ['/day', 'карта дня'].includes(command);
  const spread = ['/spread', 'расклад', 'расклад на 3 карты'].includes(command);
  if (!daily && !spread && !['/card', 'карта', 'выбрать карту'].includes(command)) {
    return 'Добро пожаловать в «Путь к себе». Выберите карту, карту дня или расклад. Каждая карта открывается с иллюстрацией, практикой и авторской записью.';
  }
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Yekaterinburg'}).format(now);
  const ids = await draw(daily ? 'day:' + peer + ':' + date : 'draw:' + peer + ':' + eventId, spread ? 3 : 1);
  return ids.map((id, i) => {
    const [title, situation, mood, practice] = cards[id - 1];
    const heading = (spread ? positions[i] + ' · ' : '') + '№ ' + id + ' «' + title + '»';
    return (spread ? heading : [heading, situation, mood, practice].join('\n\n')) +
      '\nОткрыть и послушать: ' + site + '?card=' + id;
  }).join('\n\n');
}

const ok = () => new Response('ok');
const forbidden = () => new Response('Forbidden', {status:403});
const unavailable = () => new Response('Service unavailable', {status:503});

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (!['/telegram','/vk'].includes(path)) return new Response('Not found', {status:404});
    if (request.method !== 'POST') return new Response('Method not allowed', {status:405, headers:{Allow:'POST'}});
    if (path === '/telegram') {
      if (!env.TG_SECRET || !env.TG_TOKEN) return unavailable();
      if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TG_SECRET) return forbidden();
    }
    let data;
    try { data = await request.json(); } catch { return new Response('Invalid JSON', {status:400}); }
    if (!data || typeof data !== 'object') return new Response('Invalid event', {status:400});
    if (path === '/telegram') {
      const callback = data.callback_query;
      if (callback) {
        const chat = callback.message?.chat;
        if (env.BOT_MODE !== 'trial' || chat?.type !== 'private' || chat.id !== callback.from?.id ||
            !callback.data?.startsWith('trial:')) return ok();
        await fetch('https://api.telegram.org/bot'+env.TG_TOKEN+'/answerCallbackQuery', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({callback_query_id:callback.id})
        });
        // A consumed inline menu stays on its original message until explicitly cleared.
        const cleared = await fetch('https://api.telegram.org/bot'+env.TG_TOKEN+'/editMessageReplyMarkup', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({chat_id:chat.id, message_id:callback.message.message_id, reply_markup:{inline_keyboard:[]}})
        });
        // An old, deleted or already edited message must not block opening the card.
        if (!cleared.ok && cleared.status !== 400 && cleared.status !== 403) return unavailable();
        const text = callback.data.slice(6);
        // Two taps on one face-down card menu must not deliver the same photo twice.
        const deliveryId = /^Карта [1-6]$/.test(text) ? 'menu:' + callback.message.message_id : data.update_id;
        return sendTelegram(env, {chat, text}, deliveryId);
      }
      const m = data.message;
      if (m?.chat?.type !== 'private' || !m.text || m.from?.is_bot) return ok();
      return sendTelegram(env, m, data.update_id);
    }
    if (!env.VK_SECRET || !env.VK_GROUP_ID) return unavailable();
    if (String(data.group_id) !== env.VK_GROUP_ID || data.secret !== env.VK_SECRET) return forbidden();
    if (data.type === 'confirmation') return env.VK_CONFIRMATION ? new Response(env.VK_CONFIRMATION) : unavailable();
    if (data.type !== 'message_new') return ok();
    if (!env.VK_TOKEN) return unavailable();
    const m = data.object?.message;
    if (!m || Number(m.out) || m.from_id <= 0 || m.peer_id !== m.from_id) return ok();
    return sendVk(env, m, ctx);
  }
};

async function botReply(env, message, peer, id) {
  if (env.BOT_MODE === 'trial') return trialReply(env, peer, message);
  return { text: await reply(message, peer, id), actions };
}

async function sendTelegram(env, message, updateId) {
  const answer = await botReply(env, message.text, 'tg:'+message.chat.id, updateId);
  if (answer.media) {
    const trial = env.TRIALS.get(env.TRIALS.idFromName('tg:' + message.chat.id));
    return trial.fetch('https://trial.internal/telegram-card', {
      method: 'POST',
      body: JSON.stringify({ chatId: message.chat.id, updateId, card: {
        ...answer.media, text: answer.text
      } })
    });
  }
  let markup = {remove_keyboard:true};
  if (answer.actions.length) markup = env.BOT_MODE === 'trial'
    ? trialKeyboard(answer.actions)
    : {resize_keyboard:true, keyboard:answer.actions.map(label=>[{text:label}])};
  const response = await fetch('https://api.telegram.org/bot'+env.TG_TOKEN+'/sendMessage', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({chat_id:message.chat.id, text:answer.text, link_preview_options:{is_disabled:true},
      reply_markup:markup})
  });
  return response.ok && (await response.json()).ok ? ok() : unavailable();
}

async function sendVk(env, message, ctx) {
  let input = message.text || '';
  if (env.BOT_MODE === 'trial') {
    input = vkTrialInput(message);
    if (input === null && !message.payload) input = trialAction(message.text);
  }
  if (input === null) return ok();
  const id = message.conversation_message_id || message.id;
  // Conversation message IDs are scoped to a peer. VK send IDs are scoped to the sender.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message.peer_id + ':' + id));
  const sendId = (new DataView(digest).getUint32(0) & 0x7fffffff) || 1;
  try {
    const answer = await botReply(env, input, 'vk:'+message.peer_id, id);
    if (!answer) return ok();
    const delivery = sendVkAnswer(env.VK_TOKEN, message.peer_id, sendId, answer);
    if (answer.media && ctx) {
      // VK expects an acknowledgement before both uploads can reliably finish.
      ctx.waitUntil(delivery.catch(error => logVkFailure('delivery', error)));
    } else {
      await delivery;
    }
    return ok();
  } catch (error) {
    logVkFailure('reply', error);
    return unavailable();
  }
}
