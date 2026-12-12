import { vkApi } from './vk-api.mjs';

async function upload(server, source, field, name, signal) {
  const asset = await fetch(source, { signal });
  if (!asset.ok) throw new Error('Материал карты недоступен');
  const body = new FormData();
  body.set(field, await asset.blob(), name);
  const response = await fetch(server.upload_url, { method: 'POST', body, signal });
  if (!response.ok) throw new Error('ВКонтакте не принял файл карты');
  return response.json();
}

function attachment(type, item) {
  if (!item?.id || !item.owner_id) throw new Error('ВКонтакте не сохранил вложение');
  return type + item.owner_id + '_' + item.id + (item.access_key ? '_' + item.access_key : '');
}

async function photo(token, peer, media) {
  const signal = AbortSignal.timeout(7000);
  const server = await vkApi(token, 'photos.getMessagesUploadServer', { peer_id: peer }, signal);
  const { photo, server: number, hash } = await upload(server, media.photo, 'photo', 'card.jpg', signal);
  if (!photo || photo === '[]' || !hash) throw new Error('ВКонтакте не принял изображение');
  const [saved] = await vkApi(token, 'photos.saveMessagesPhoto', { photo, server: number, hash }, signal);
  return attachment('photo', saved);
}

async function voice(token, peer, media) {
  const signal = AbortSignal.timeout(9000);
  const server = await vkApi(token, 'docs.getMessagesUploadServer', { peer_id: peer, type: 'audio_message' }, signal);
  const { file } = await upload(server, media.voice, 'file', 'card.ogg', signal);
  if (!file) throw new Error('ВКонтакте не принял запись');
  const saved = await vkApi(token, 'docs.save', { file, title: media.title }, signal);
  return attachment('doc', saved.audio_message);
}

const deckButton = 'put_k_sebe';
const keyword = 'Путь к себе';

// In a shared community inbox, ordinary messages remain for the administrators.
export function vkTrialInput(message) {
  const text = message.text?.trim().replace(/\s+/g, ' ');
  if (text?.toLowerCase() === keyword.toLowerCase()) return '/start';
  try {
    const payload = typeof message.payload === 'string' ? JSON.parse(message.payload) : message.payload;
    if (typeof payload?.[deckButton] === 'string') return payload[deckButton];
  } catch { /* Buttons belonging to other community tools need no response. */ }
  return null;
}

function menu(actions) {
  const buttons = [];
  for (let i = 0; i < actions.length; i += 2) {
    buttons.push(actions.slice(i, i + 2).map(label => ({
      action: {type:'text', label, payload:JSON.stringify({[deckButton]:label})}, color:'secondary'
    })));
  }
  return JSON.stringify({ one_time:true, buttons });
}

function linkButton(label, link) {
  return JSON.stringify({inline:true, buttons:[[{action:{type:'open_link', label, link}}]]});
}

export function logVkFailure(step, error) {
  // Never log tokens, upload URLs or message contents.
  console.warn('VK', step, error.method || error.name, error.code);
}

export async function sendVkAnswer(token, peer, id, answer) {
  const send = params => vkApi(token, 'messages.send', {peer_id:peer, ...params}, AbortSignal.timeout(4000));
  const prompt = text => text.replace('/start', '«' + keyword + '»');
  const media = answer.media;
  if (!media) {
    const message = prompt(answer.text);
    if (!answer.actions.length) return send({random_id:id, message});
    try {
      return await send({random_id:id, message, keyboard:menu(answer.actions)});
    } catch (error) {
      logVkFailure('menu', error);
      const options = answer.actions.map(label => '«' + label + '»').join(', ');
      return send({random_id:id, message:message + '\n\nОтправьте сообщением ' + options + '.'});
    }
  }

  // The one-time menu closes on selection. Deliver the card before starting the voice upload.
  const message = [answer.text, 'Запись можно послушать под картой.', prompt(media.note)].join('\n\n');
  try {
    const picture = await photo(token, peer, media);
    await send({random_id:id, message, attachment:picture});
  } catch (error) {
    logVkFailure('photo', error);
    await send({random_id:id, message, keyboard:linkButton('Открыть изображение', media.photo)});
  }
  // Separate, stable IDs allow VK to deduplicate either message on callback retries.
  try {
    const recording = await voice(token, peer, media);
    return await send({random_id:-id, attachment:recording});
  } catch (error) {
    logVkFailure('voice', error);
    return send({random_id:-id, message:media.title, keyboard:linkButton('Послушать карту', media.audio)});
  }
}
