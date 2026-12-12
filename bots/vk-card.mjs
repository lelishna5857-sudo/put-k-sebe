import { vkApi } from './vk-api.mjs';

async function upload(server, source, field, name) {
  const asset = await fetch(source);
  if (!asset.ok) throw new Error('Материал карты недоступен');
  const body = new FormData();
  body.set(field, await asset.blob(), name);
  const response = await fetch(server.upload_url, { method: 'POST', body });
  if (!response.ok) throw new Error('ВКонтакте не принял файл карты');
  return response.json();
}

function attachment(type, item) {
  if (!item?.id || !item.owner_id) throw new Error('ВКонтакте не сохранил вложение');
  return type + item.owner_id + '_' + item.id + (item.access_key ? '_' + item.access_key : '');
}

async function photo(token, peer, media) {
  const server = await vkApi(token, 'photos.getMessagesUploadServer', { peer_id: peer });
  const { photo, server: number, hash } = await upload(server, media.photo, 'photo', 'card.jpg');
  const [saved] = await vkApi(token, 'photos.saveMessagesPhoto', { photo, server: number, hash });
  return attachment('photo', saved);
}

async function voice(token, peer, media) {
  const server = await vkApi(token, 'docs.getMessagesUploadServer', { peer_id: peer, type: 'audio_message' });
  const { file } = await upload(server, media.voice, 'file', 'card.ogg');
  const saved = await vkApi(token, 'docs.save', { file, title: media.title });
  return attachment('doc', saved.audio_message);
}

const deckButton = 'put_k_sebe';
const keyword = 'Путь к себе';

// In a shared community inbox, ordinary messages remain for the administrators.
export function vkTrialInput(message) {
  if (message.text?.trim().toLowerCase() === keyword.toLowerCase()) return '/start';
  try {
    const payload = JSON.parse(message.payload || 'null');
    if (typeof payload?.[deckButton] === 'string') return payload[deckButton];
  } catch { /* Buttons belonging to other community tools need no response. */ }
  return null;
}

export async function sendVkAnswer(token, peer, id, answer) {
  // A one-time keyboard folds after selection. An empty keyboard clears the previous menu.
  const buttons = [];
  if (!answer.media) {
    for (let i = 0; i < answer.actions.length; i += 2) {
      buttons.push(answer.actions.slice(i, i + 2).map(label => ({ action:{type:'text', label, payload:JSON.stringify({[deckButton]:label})}, color:'secondary' })));
    }
  }
  const keyboard = JSON.stringify({ one_time:true, buttons });
  const send = params => vkApi(token, 'messages.send', {peer_id:peer, ...params});
  const prompt = text => text.replace('/start', '«' + keyword + '»');
  if (!answer.media) return send({random_id:id, message:prompt(answer.text), keyboard});

  const [picture, recording] = await Promise.all([photo(token, peer, answer.media), voice(token, peer, answer.media)]);
  const message = [answer.text, 'Нажмите ▶ на голосовой записи под картой.', prompt(answer.media.note)].join('\n\n');
  await send({random_id:id, message, keyboard, attachment:picture});
  // Separate, stable IDs allow VK to deduplicate either message on callback retries.
  return send({random_id:-id, attachment:recording});
}
