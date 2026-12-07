import { deliverTelegramCard } from './telegram-card.mjs';
import cards from '../cards-data.js';

const trialDuration = 3 * 24 * 60 * 60 * 1000;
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

// Keep the six face-down positions stable for this reader and for retried updates.
async function deal(peer) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sample-v1:' + peer));
  const order = new DataView(digest);
  return samples.map((sample, i) => ({ sample, rank: order.getUint32(i * 4) }))
    .sort((a, b) => a.rank - b.rank).map(entry => entry.sample);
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
    const begin = request.method === 'POST';
    const expires = await this.storage.transaction(async txn => {
      const current = await txn.get('expires');
      if (current !== undefined || !begin) return current ?? null;
      const end = Date.now() + trialDuration;
      await txn.put('expires', end);
      return end;
    });
    return Response.json({ expires });
  }
}

export async function trialReply(env, peer, input) {
  const cmd = input.trim().toLowerCase();
  const begin = cmd === start.toLowerCase();
  const trial = env.TRIALS.get(env.TRIALS.idFromName(peer));
  const result = await trial.fetch('https://trial.internal/', { method: begin ? 'POST' : 'GET' });
  if (!result.ok) throw new Error('Trial storage unavailable');
  const { expires } = await result.json();
  if (expires === null) return {
    text: 'Перед вами шесть карт блока «Истинные желания и смысл» с практиками и голосом Ольги. Бесплатный доступ на три дня начнётся по кнопке. Банковская карта для знакомства не нужна.',
    actions: [start]
  };
  if (Date.now() >= expires) return { text: 'Ваш пробный доступ завершился. Спасибо, что познакомились с колодой!', actions: [] };
  const index = choices.findIndex(title => title.toLowerCase() === cmd);
  if (index === -1) return {
    text: 'Подумайте о своём желании и выберите одну из шести закрытых карт. Нажмите на номер, чтобы увидеть карту и послушать настрой.',
    actions: choices
  };
  const sample = (await deal(peer))[index];
  const [title, situation, mood, practice] = cards[sample.id - 1];
  const base = (env.SITE_URL || 'https://lelishna5857-sudo.github.io/put-k-sebe/').replace(/\/?$/, '/');
  const link = path => new URL(path, base).href;
  return { text: [title, situation, mood, practice].join('\n\n'), actions: choices,
    media: { title, photo: link(sample.image), audio: link(sample.audio) } };
}
