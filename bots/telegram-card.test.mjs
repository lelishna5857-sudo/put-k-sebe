import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker, { TrialAccess } from './worker.mjs';
import { deliverTelegramCard } from './telegram-card.mjs';

test('inline card selections attach the matching original photo and MP3, and retry only unfinished sends', async t => {
  const values = new Map([['expires', Date.now() + 86400000]]);
  const storage = {
    get: key => structuredClone(values.get(key)),
    delete: key => values.delete(key),
    put: (key, value) => values.set(key, structuredClone(value)),
    transaction: fn => fn(storage)
  };
  const env = { TG_TOKEN: 'fixture', TG_SECRET: 'secret', BOT_MODE: 'trial' };
  const actor = new TrialAccess({storage}, env);
  env.TRIALS = { idFromName: id => id, get: () => ({ fetch: (url, opts) => actor.fetch(new Request(url,opts)) }) };

  const sent = [];
  const edits = [];
  let rejectAudio = false;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.endsWith('/answerCallbackQuery')) return Response.json({ok:true});
    if (url.endsWith('/editMessageReplyMarkup')) {
      edits.push(JSON.parse(opts.body));
      // Telegram rejects a repeated edit once the buttons are gone.
      return edits.length % 3 === 1 ? Response.json({ok:true}) : Response.json({ok:false},{status:400});
    }
    if (new URL(url).hostname !== 'api.telegram.org') {
      const file = decodeURIComponent(new URL(url).pathname.split('/put-k-sebe/')[1]);
      return new Response(await readFile(new URL('../' + file, import.meta.url)), {
        headers: { 'Content-Type': file.endsWith('.mp3') ? 'audio/mpeg' : 'image/jpeg' }
      });
    }
    const method = new URL(url).pathname.split('/').pop();
    if (rejectAudio && method === 'sendAudio') return new Response(null, {status:503});
    sent.push({ method, payload: Object.fromEntries(opts.body) });
    return Response.json({ok:true});
  });
  const select = (text, id, menu) => worker.fetch(new Request('https://worker.local/telegram', {
    method:'POST', headers:{'X-Telegram-Bot-Api-Secret-Token':'secret'},
    body:JSON.stringify({update_id:id,callback_query:{id:'query-'+id,data:'trial:'+text,from:{id:10},message:{message_id:menu,chat:{type:'private',id:10}}}})
  }),env);
  let id = 100;
  const files = {
    'Право хотеть':['19_Право_хотеть.jpg','19.mp3'], 'Истинное желание':['20_Истинное_желание.jpg','20.mp3'],
    'Мечта':['21_Мечта.jpg','21.mp3'], 'Ценности':['22_Ценности.jpg','22.mp3'],
    'Смысл':['23_Смысл.jpg','23.mp3'], 'Цель':['IMG_20261123_214127_702.jpg','goal-original.mp3']
  };
  const seen = new Set();
  for (let i = 1; i <= 6; i++) {
    values.delete('draw');
    values.set('groupOpened', true);
    const choice = 'Карта '+i;
    sent.length = 0;
    rejectAudio = true;
    assert.equal((await select(choice, id, i)).status,503);
    rejectAudio = false;
    assert.equal((await select(choice, id, i)).status,200);
    assert.equal((await select(choice, id++, i)).status,200);
    assert.equal((await select(choice, id++, i)).status,200);
    assert.deepEqual(sent.map(s=>s.method),['sendPhoto','sendAudio']);
    const [photo, track] = sent.map(s=>s.payload);
    const title = track.title;
    const [image,audio] = files[title];
    seen.add(title);
    assert.deepEqual(edits.at(-1),{chat_id:10,message_id:i,reply_markup:{inline_keyboard:[]}});
    assert.equal(photo.reply_markup,undefined);
    assert.deepEqual(JSON.parse(track.reply_markup),{remove_keyboard:true});
    assert.ok(photo.caption.startsWith(title));assert.doesNotMatch(photo.caption,/https?:/);
    assert.match(track.caption,/▶/);assert.equal(track.title,title);assert.equal(track.performer,'Ольга Денисова');
    assert.deepEqual(Buffer.from(await photo.photo.arrayBuffer()),await readFile(new URL('../images/'+image,import.meta.url)));
    assert.deepEqual(Buffer.from(await track.audio.arrayBuffer()),await readFile(new URL('../audio/'+audio,import.meta.url)));
  }
  assert.equal(seen.size,6);
});

test('long edited descriptions survive Telegram caption and text limits', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url,opts) => {
    if (!opts) return new Response('media');
    calls.push(Object.fromEntries(opts.body));
    return Response.json({ok:true});
  });
  const text = 'Настрой. '.repeat(700);
  await deliverTelegramCard({get:()=>[],put:()=>{}},'mock',{chatId:10,updateId:1,card:{
    title:'Опора',text,photo:'https://example.org/i',audio:'https://example.org/a',actions:['Опора']
  }});
  assert.equal(calls[0].caption,'Опора');
  assert.equal(calls.filter(c=>c.text).map(c=>c.text).join(''),text);
  assert.ok(calls.filter(c=>c.text).every(c=>c.text.length<=4096));
});
