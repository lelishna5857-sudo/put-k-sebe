import cards from '../cards-data.js';

const week = 7 * 24 * 60 * 60 * 1000;
const start = 'Начать бесплатную неделю';
const samples = [
  { id: 24, image: 'images/IMG_20261123_214127_702.jpg', audio: 'audio/goal-original.mp3' },
  { id: 25, image: 'images/25_Опора.jpg', audio: 'audio/25.mp3' },
  { id: 32, image: 'images/32_Первый_шаг.jpg', audio: 'audio/32.mp3' }
];
const choices = samples.map(({ id }) => cards[id - 1][0]);

// One durable record per platform account. Retries and repeated starts share the same expiry.
export class TrialAccess {
  constructor(state) { this.storage = state.storage; }

  async fetch(request) {
    const begin = request.method === 'POST';
    const expires = await this.storage.transaction(async txn => {
      const current = await txn.get('expires');
      if (current !== undefined || !begin) return current ?? null;
      const end = Date.now() + week;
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
    text: 'Попробуйте три карты с иллюстрациями, практиками и голосом Ольги. Семь дней начнутся по кнопке. Банковская карта для знакомства не нужна.',
    actions: [start]
  };
  if (Date.now() >= expires) return { text: 'Ваша бесплатная неделя завершилась. Спасибо, что познакомились с колодой!', actions: [] };
  const index = choices.findIndex(title => title.toLowerCase() === cmd);
  if (index === -1) return {
    text: 'Выберите карту. До конца бесплатной недели к каждой можно возвращаться сколько угодно раз.',
    actions: choices
  };
  const sample = samples[index];
  const [title, situation, mood, practice] = cards[sample.id - 1];
  const base = (env.SITE_URL || 'https://lelishna5857-sudo.github.io/put-k-sebe/').replace(/\/?$/, '/');
  const link = path => new URL(path, base).href;
  return { text: [title, situation, mood, practice, 'Иллюстрация · ' + link(sample.image),
    'Послушать карту · ' + link(sample.audio)].join('\n\n'), actions: choices };
}
