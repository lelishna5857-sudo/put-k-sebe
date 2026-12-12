import { deliverTelegramCard } from './telegram-card.mjs';
import cards from '../cards-data.js';

const day = 24 * 60 * 60 * 1000;
const trialDuration = 3 * day;
const group = 'Цель';
const replay = 'Моя открытая карта';
const start = 'Попробовать на 3 дня';
const samples = [
  { id: 19, image: 'images/19_Право_хотеть.jpg', audio: 'audio/19.mp3' },
  { id: 20, image: 'images/20_Истинное_желание.jpg', audio: 'audio/20.mp3' },
  { id: 21, image: 'images/21_Мечта.jpg', audio: 'audio/21.mp3' },
  { id: 22, image: 'images/22_Ценности.jpg', audio: 'audio/22.mp3' },
  { id: 23, image: 'images/23_Смысл.jpg', audio: 'audio/23.mp3' },
  { id: 24, image: 'images/IMG_20261123_214127_702.jpg', audio: 'audio/goal-original.mp3' }
];
const choices = samples.map((_, i) => 'Карта ' + (i + 1));

export function trialAction(text) {
  const command = text?.trim().toLowerCase();
  return [start, group, replay, ...choices].find(label => label.toLowerCase() === command) ?? null;
}

// Keep the six face-down positions stable for this reader and for retried updates.
async function deal(peer) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sample-v1:' + peer));
  const order = new DataView(digest);
  return samples.map((sample, i) => ({ sample, rank: order.getUint32(i * 4) }))
    .sort((a, b) => a.rank - b.rank).map(entry => entry.sample);
}

const displayTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Yekaterinburg', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
});

function nextDrawNote(next, expires) {
  if (next >= expires) return 'Эту запись можно слушать повторно до окончания пробного доступа.';
  const time = displayTime.format(Math.ceil(next / 60000) * 60000);
  return 'Следующую карту можно вытянуть через 24 часа после выбора, с ' + time + ' по Екатеринбургу. Тогда отправьте /start.';
}

// Read eligibility and reserve a card in the same transaction, even for simultaneous taps.
async function choose(txn, input, vk) {
  const cmd = input.trim().toLowerCase();
  const now = Date.now();
  let expires = await txn.get('expires');
  // Only accept typed button labels in a VK conversation that opened the deck.
  if (vk && cmd !== '/start' && cmd !== start.toLowerCase() && (expires === undefined || now >= expires)) return null;
  if (expires === undefined && cmd === start.toLowerCase()) {
    expires = now + trialDuration;
    await txn.put('expires', expires);
  }
  if (expires === undefined) return {
    text: 'Три дня с колодой «Путь к себе». Каждые 24 часа можно открыть одну карту с практикой и авторской записью. Проба начнётся по кнопке.',
    actions: [start]
  };
  if (now >= expires) return { text: 'Ваш пробный доступ завершился. Спасибо, что познакомились с колодой!', actions: [] };

  const last = await txn.get('draw');
  const index = choices.findIndex(label => label.toLowerCase() === cmd);
  const ready = !last || now >= last.at + day;
  if (last && (cmd === replay.toLowerCase() || index === last.slot || (vk && cmd === '/start' && !ready))) {
    return { slot: last.slot, note: ready ? 'Чтобы выбрать следующую карту, отправьте /start.' : nextDrawNote(last.at + day, expires) };
  }
  if (!ready) return {
    text: 'Ваша карта уже открыта. ' + nextDrawNote(last.at + day, expires), actions: [replay]
  };

  const used = last?.used.length === choices.length ? [] : (last?.used || []);
  const available = choices.filter((_, slot) => !used.includes(slot));
  const menu = { text: 'Блок «Истинные желания и смысл». Подумайте о своей цели и нажмите на одну закрытую карту.',
    actions: available };
  if (cmd === group.toLowerCase()) {
    await txn.put('groupOpened', true);
    return menu;
  }
  if (index >= 0 && await txn.get('groupOpened')) {
    if (used.includes(index)) return menu;
    await txn.put('draw', { at: now, slot: index, used: [...used, index] });
    await txn.delete('groupOpened');
    return { slot: index, note: nextDrawNote(now + day, expires) };
  }
  return { text: 'Выберите тему, чтобы открыть карты её блока.', actions: [group] };
}

// One durable record per platform account. Retries and repeated starts share the same expiry.
export class TrialAccess {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.delivery = Promise.resolve();
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/telegram-card') {
      const payload = await request.json();
      const send = this.delivery.then(() => deliverTelegramCard(this.storage, this.env.TG_TOKEN, payload));
      this.delivery = send.catch(() => {});
      return send;
    }
    const input = await request.text();
    const vk = new URL(request.url).pathname === '/vk';
    return Response.json(await this.storage.transaction(txn => choose(txn, input, vk)));
  }
}

export async function trialReply(env, peer, input) {
  const trial = env.TRIALS.get(env.TRIALS.idFromName(peer));
  const url = peer.startsWith('vk:') ? 'https://trial.internal/vk' : 'https://trial.internal/';
  const result = await trial.fetch(url, { method: 'POST', body: input });
  if (!result.ok) throw new Error('Trial storage unavailable');
  const selection = await result.json();
  if (selection?.slot === undefined) return selection;
  const sample = (await deal(peer))[selection.slot];
  const [title, situation, mood, practice] = cards[sample.id - 1];
  const base = (env.SITE_URL || 'https://lelishna5857-sudo.github.io/put-k-sebe/').replace(/\/?$/, '/');
  const link = path => new URL(path, base).href;
  return { text: [title, situation, mood, practice].join('\n\n'), actions: [replay, group],
    media: { title, note: selection.note, photo: link(sample.image), audio: link(sample.audio),
      voice: link(sample.audio.replace('audio/', 'audio/vk/').replace('.mp3', '.ogg')) } };
}
