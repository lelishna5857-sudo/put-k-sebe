import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { reply } from './worker.mjs';

test('day is stable until midnight in Yekaterinburg; the spread has three distinct live card IDs', async () => {
  const first = await reply('/day', 'tg:17', 10, new Date('2026-11-28T19:00Z'));
  assert.equal(first, await reply('Карта дня', 'tg:17', 20, new Date('2026-11-29T18:59Z')));
  const spread = await reply('Расклад на 3 карты', 'vk:45', 12);
  const ids = [...spread.matchAll(/\?card=(\d+)/g)].map(m => Number(m[1]));
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.every(id => id >= 1 && id <= 36));
});

test('webhooks verify platform secrets and respond through the matching bot API', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({url, body:init.body});
    return Response.json({ok:true, response:18});
  });
  const env = {TG_SECRET:'test', TG_TOKEN:'mock', VK_SECRET:'vk-test', VK_GROUP_ID:'18', VK_TOKEN:'mock', VK_CONFIRMATION:'verify'};
  const post = (path, body, headers={}) => worker.fetch(new Request('https://example.org/'+path,
    {method:'POST', headers, body:JSON.stringify(body)}), env);
  const tg = {update_id:75, message:{chat:{type:'private',id:8},text:'Карта дня'}};
  assert.equal((await post('telegram', tg)).status,403);
  assert.equal((await post('vk',{group_id:18,secret:'wrong'})).status,403);
  assert.equal(calls.length,0);
  assert.equal(await (await post('telegram',tg,{'X-Telegram-Bot-Api-Secret-Token':'test'})).text(),'ok');
  assert.match(JSON.parse(calls[0].body).text,/\?card=\d+/);
  const vk = {group_id:18,secret:'vk-test'};
  assert.equal(await (await post('vk',{...vk,type:'confirmation'})).text(),'verify');
  const message = {from_id:8,peer_id:8,conversation_message_id:42,text:'Расклад'};
  assert.equal(await (await post('vk',{...vk,type:'message_new',object:{message}})).text(),'ok');
  assert.ok(Number(calls[1].body.get('random_id')) > 0);
  assert.equal(calls[1].body.get('message').match(/\?card=/g).length,3);
});

test('trial starts once, only offers six hidden samples and expires after 72 hours', async t => {
  const { TrialAccess, trialReply } = await import('./trial.mjs');
  const records = new Map();
  const state = { storage: { transaction: fn => fn({ get: key => records.get(key), put: (k,v) => records.set(k,v), delete: k => records.delete(k) }) } };
  const actor = new TrialAccess(state);
  const env = {TRIALS:{idFromName: key => key, get: () => ({ fetch: (url, opts) => actor.fetch(new Request(url,opts)) })}};
  let now = Date.UTC(2026,0,1);
  t.mock.method(Date, 'now', () => now);
  const ask = text => trialReply(env, 'tg:17', text);
  const welcome = await ask('/start');
  assert.equal(records.size,0);
  assert.deepEqual((await ask(welcome.actions[0])).actions,['Цель']);
  assert.deepEqual((await ask('Карта 1')).actions,['Цель']);
  const options = (await ask('Цель')).actions;
  assert.deepEqual(options,Array.from({length:6},(_,i)=>'Карта '+(i+1)));
  const first = await ask(options[0]);
  assert.match(first.media.audio,/^https:.*\.mp3$/);
  for (const cmd of [options[1], '/start', 'Цель', welcome.actions[0]]) {
    assert.deepEqual((await ask(cmd)).actions,['Моя открытая карта']);
  }
  now += 86400000 - 1;
  assert.equal((await ask(options[1])).media,undefined);
  assert.deepEqual((await ask('Моя открытая карта')).media,first.media);
  now += 1;
  assert.deepEqual((await ask('Цель')).actions,options.slice(1));
  assert.notEqual((await ask(options[1])).media.audio,first.media.audio);
  now += 2 * 86400000 - 1;
  now += 1;
  assert.deepEqual((await ask(options[0])).actions,[]);
  assert.deepEqual((await ask(welcome.actions[0])).actions,[]);
  records.set('expires', now + 4 * 86400000);
  assert.deepEqual((await ask('/start')).actions,['Цель']);
  assert.equal(records.get('expires'),now + 4 * 86400000);
});
