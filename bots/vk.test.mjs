import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sendVkAnswer, vkTrialInput } from './vk-card.mjs';
import { prepareVk, connectVk } from './connect-vk.mjs';
import worker, { TrialAccess } from './worker.mjs';

test('VK provisioning is optional, uses the selected community, and reuses the same callback', async () => {
  assert.equal(await prepareVk(),null);
  await assert.rejects(prepareVk('', '42'), /VK_TOKEN/);
  const url='https://worker.example/vk';
  let server,added=0;
  const api=async (token,method,p)=>{
    assert.equal(token,'test');assert.equal(p.group_id,'42');
    switch(method){
      case 'groups.getCallbackConfirmationCode': return {code:'approved'};
      case 'groups.setSettings': assert.equal(p.messages,1);return 1;
      case 'groups.getCallbackServers': return {items:server?[server]:[]};
      case 'groups.addCallbackServer': added++;server={id:3,url:p.url,secret_key:p.secret_key,status:'ok'};return {server_id:3};
      case 'groups.setCallbackSettings':assert.equal(p.message_new,1);assert.equal(p.server_id,3);return 1;
      case 'groups.getCallbackSettings':return {events:{message_new:1}};
      default:assert.fail(method);
    }
  };
  const secrets=await prepareVk('test','42',api);
  assert.match(secrets.VK_SECRET, /^[a-f0-9]{48}$/);
  const request=async (target,init)=>{
    assert.equal(target,url);
    assert.deepEqual(JSON.parse(init.body),{type:'confirmation',group_id:42,secret:secrets.VK_SECRET});
    return new Response('approved');
  };
  for(let i=0;i<2;i++)assert.equal(await connectVk(secrets,url,api,request),'https://vk.me/club42');
  assert.equal(added,1);
});

test('VK resolves the main community from its public address when only the token is set', async () => {
  const api = async (token, method, params) => {
    assert.equal(token, 'test');
    if (method === 'groups.getById') {
      assert.equal(params.group_id, 'budsoboy8');
      return {groups: [{id: 42, screen_name: 'budsoboy8'}]};
    }
    assert.equal(method, 'groups.getCallbackConfirmationCode');
    assert.equal(params.group_id, '42');
    return {code: 'approved'};
  };
  assert.equal((await prepareVk('test', undefined, api)).VK_GROUP_ID, '42');
  const wrongGroup = async () => ({groups: [{id: 10, screen_name: 'other'}]});
  await assert.rejects(prepareVk('test', undefined, wrongGroup), /не подтвердил сообщество/);
});

test('VK posts the player on the card even when the native voice message is accepted',async t=>{
  const sent=[];
  const image=await readFile(new URL('../images/IMG_20261123_214127_702.jpg',import.meta.url));
  const ogg=await readFile(new URL('../audio/vk/goal-original.ogg',import.meta.url));
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(url.endsWith('/image.jpg'))return new Response(image);
    if(url.endsWith('/voice.ogg'))return new Response(ogg);
    if(url==='https://upload.example/picture'){
      assert.deepEqual(Buffer.from(await opts.body.get('photo').arrayBuffer()),image);
      return Response.json({photo:'data',server:77,hash:'abc'});
    }
    if(url==='https://upload.example/voice'){
      assert.deepEqual(Buffer.from(await opts.body.get('file').arrayBuffer()),ogg);
      return Response.json({file:'voice-data'});
    }
    const p=Object.fromEntries(opts.body);assert.equal(p.access_token,'fixture');
    const method=url.split('/').pop();let result;
    switch(method){
      case 'photos.getMessagesUploadServer':result={upload_url:'https://upload.example/picture'};break;
      case 'photos.saveMessagesPhoto':result=[{owner_id:-42,id:31}];break;
      case 'docs.getMessagesUploadServer':assert.equal(p.type,'audio_message');result={upload_url:'https://upload.example/voice'};break;
      case 'docs.save':result={type:'audio_message',audio_message:{owner_id:-42,id:32,access_key:'abc',duration:35}};break;
      case 'messages.send':sent.push(p);result=123;break;
      default:assert.fail(method);
    }
    return Response.json({response:result});
  });
  await sendVkAnswer('fixture',4,7,{text:'Цель',actions:['Цель'],media:{
    photo:'https://assets.example/image.jpg',voice:'https://assets.example/voice.ogg',title:'Цель',note:'Завтра отправьте /start.',
    player:'https://assets.example/listen.html?card=24'
  }});
  assert.deepEqual(sent.map(p=>p.attachment),['photo-42_31','audio_message-42_32_abc']);
  assert.deepEqual(sent.map(p=>p.random_id),['7','-7']);
  const keyboard = JSON.parse(sent[0].keyboard);
  assert.equal(keyboard.inline, true);
  assert.deepEqual(keyboard.buttons, [[{action:{
    type:'open_link', label:'Послушать карту', link:'https://assets.example/listen.html?card=24'
  }}]]);
  assert.doesNotMatch(sent[0].message,/https?:/);
  assert.match(sent[0].message, /Завтра отправьте «Путь к себе»\./);
});

test('VK recognizes the deck keyword and its own keyboard payload', async t => {
  assert.equal(vkTrialInput({text:'  Путь к себе '}),'/start');
  assert.equal(vkTrialInput({text:'Цель'}),null);
  assert.equal(vkTrialInput({text:'Здравствуйте',payload:'{"command":"start"}'}),null);
  assert.equal(vkTrialInput({text:'Опора',payload:'other'}),null);
  let keyboard;
  t.mock.method(globalThis,'fetch',async (_,opts)=>{
    keyboard=JSON.parse(opts.body.get('keyboard'));return Response.json({response:1});
  });
  await sendVkAnswer('test',7,8,{text:'Выберите карту',actions:['Карта 1','Карта 2']});
  const action=keyboard.buttons[0][1].action;
  assert.equal(vkTrialInput({text:action.label,payload:action.payload}),'Карта 2');
  assert.equal(vkTrialInput({text:action.label,payload:JSON.parse(action.payload)}),'Карта 2');
});

test('VK keeps the player on the image if voice upload is rejected', async t => {
  const sent = [];
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.endsWith('photos.getMessagesUploadServer')) return Response.json({response:{upload_url:'https://upload.example/picture'}});
    if (url.endsWith('card.jpg')) return new Response('photo');
    if (url.endsWith('/picture')) return Response.json({photo:'data',server:77,hash:'abc'});
    if (url.endsWith('photos.saveMessagesPhoto')) return Response.json({response:[{id:31, owner_id:-42}]});
    if (url.endsWith('docs.getMessagesUploadServer')) return Response.json({error:{error_code:15}});
    assert.ok(url.endsWith('messages.send'));
    sent.push(Object.fromEntries(opts.body));
    return Response.json({response:1});
  });
  const media = {photo:'https://example.org/card.jpg', player:'https://example.org/listen.html?card=24', title:'Цель', note:'Завтра'};
  await sendVkAnswer('test', 8, 41, {text:'Цель', media});
  assert.equal(sent[0].attachment, 'photo-42_31');
  assert.equal(sent.length,1);
  assert.equal(JSON.parse(sent[0].keyboard).buttons[0][0].action.link, media.player);
});

test('VK accepts a draw before uploads finish and reopens the same card after failed media', async t => {
  const records = new Map();
  const txn = {get: key => records.get(key), put: (key, value) => records.set(key, value), delete: key => records.delete(key)};
  const actor = new TrialAccess({storage:{transaction: fn => fn(txn)}});
  const env = {
    VK_SECRET:'test', VK_TOKEN:'test', VK_GROUP_ID:'42', BOT_MODE:'trial',
    TRIALS:{idFromName: name => name, get: () => ({fetch: (url, opts) => actor.fetch(new Request(url,opts))})}
  };
  const pending = [];
  const ctx = {waitUntil: promise => pending.push(promise)};
  const sent = [];
  let event = 0;
  async function ask(text, payload) {
    const message = {from_id:8,peer_id:8,out:'0',conversation_message_id:++event,text,payload};
    const req = new Request('https://worker.example/vk', {
      method:'POST', body:JSON.stringify({secret:'test',group_id:42,type:'message_new',object:{message}})
    });
    assert.equal(await (await worker.fetch(req,env,ctx)).text(), 'ok');
  }
  const warnings = t.mock.method(console,'warn',() => {});
  let release;
  const stalled = new Promise(resolve => { release = resolve; });
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    if (url.endsWith('messages.send')) {
      sent.push(Object.fromEntries(opts.body));
      return Response.json({response:1});
    }
    if (url.endsWith('photos.getMessagesUploadServer')) await stalled;
    return Response.json({error:{error_code:15}});
  });
  await ask('Цель');
  assert.equal(sent.length,0);
  await ask('Путь к себе');
  const start = JSON.parse(sent[0].keyboard).buttons[0][0].action;
  await ask(start.label,start.payload);
  await ask('Цель');
  assert.equal(JSON.parse(sent[2].keyboard).buttons.flat().length,6);
  await ask('Карта 1');
  assert.equal(pending.length,1);
  assert.equal(sent.length,3);
  release();
  await pending.shift();
  assert.equal(warnings.mock.callCount(),2);
  const player = JSON.parse(sent[3].keyboard).buttons[0][0].action;
  assert.equal(player.type,'open_link');
  assert.match(player.link,/\/listen\.html\?card=(19|2[0-4])$/);
  const card = new URL(player.link).searchParams.get('card');
  const cards = JSON.parse(await readFile(new URL('../content/cards.json',import.meta.url)));
  assert.ok(sent[3].message.startsWith(cards['card'+card].title));
  const draw = records.get('draw');
  await ask('Путь к себе');
  await pending.shift();
  assert.equal(sent[4].message,sent[3].message);
  assert.equal(sent[4].keyboard,sent[3].keyboard);
  assert.equal(records.get('draw'),draw);
});
