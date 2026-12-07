export function trialKeyboard(actions) {
  const rows = [];
  for (let i = 0; i < actions.length; i += 2) {
    rows.push(actions.slice(i, i + 2).map(text => ({ text, callback_data: 'trial:' + text })));
  }
  return { inline_keyboard: rows };
}

// Telegram counts captions separately from ordinary messages. Keep longer CMS edits intact.
function textMessages(text) {
  const messages = [];
  let chunk = '';
  for (const character of text) {
    if (chunk.length + character.length > 4096) {
      messages.push({ method: 'sendMessage', fields: { text: chunk } });
      chunk = '';
    }
    chunk += character;
  }
  if (chunk) messages.push({ method: 'sendMessage', fields: { text: chunk } });
  return messages;
}

function cardMessages({ title, text, photo, audio, actions, note }) {
  const fits = text.length <= 1024;
  return [
    { method: 'sendPhoto', media: { field: 'photo', url: photo, filename: 'card.jpg' },
      fields: { caption: fits ? text : title.slice(0, 1024) } },
    ...(fits ? [] : textMessages(text)),
    { method: 'sendAudio', media: { field: 'audio', url: audio, filename: 'card.mp3' },
      fields: { title, performer: 'Ольга Денисова', caption: ['Нажмите ▶, чтобы послушать карту «' + title + '».', note].filter(Boolean).join('\n\n'),
        reply_markup: JSON.stringify(trialKeyboard(actions)) } }
  ];
}

// The per-chat Durable Object serializes deliveries. Resume from the last confirmed message
// when Telegram retries a webhook after an interrupted photo/audio pair.
export async function deliverTelegramCard(storage, token, { chatId, updateId, card }) {
  const recent = await storage.get('telegram-deliveries') || [];
  const record = recent.find(item => item.id === updateId) || { id: updateId, next: 0 };
  const history = recent.filter(item => item.id !== updateId).slice(-127).concat(record);
  const messages = cardMessages(card);
  for (; record.next < messages.length;) {
    const { method, media, fields } = messages[record.next];
    const form = new FormData();
    form.set('chat_id', String(chatId));
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    if (media) {
      const file = await fetch(media.url);
      if (!file.ok) return new Response('Media unavailable', { status: 503 });
      form.set(media.field, await file.blob(), media.filename);
    }
    const result = await fetch('https://api.telegram.org/bot' + token + '/' + method, { method: 'POST', body: form });
    if (!result.ok || !(await result.json()).ok) return new Response('Telegram unavailable', { status: 503 });
    record.next++;
    await storage.put('telegram-deliveries', history);
  }
  return new Response('ok');
}
