import test from 'node:test';
import assert from 'node:assert/strict';
import { connect } from './connect-telegram.mjs';

test('initial setup and repeat deploy register the verified Worker and preserve pending messages', async () => {
  const url = 'https://put-k-sebe-bots.example.workers.dev/telegram';
  let registered = '';
  let expectedSecret;
  let ready = false;
  const client = async (_, method, data) => {
    if (method === 'getMe') return { is_bot: true, username: 'test_deck_bot' };
    if (method === 'getWebhookInfo') return { url: registered };
    assert.equal(method, 'setWebhook');
    assert.equal(ready, true);
    assert.deepEqual(data, { url, secret_token: expectedSecret, allowed_updates: ['message', 'callback_query'] });
    registered = url;
    return true;
  };
  const publish = secrets => {
    assert.equal(secrets.TG_TOKEN, 'mock');
    if (expectedSecret) assert.equal(secrets.TG_SECRET, expectedSecret);
    expectedSecret = secrets.TG_SECRET;
    return url;
  };
  const probe = async (target, options) => {
    assert.equal(target, url);
    assert.equal(options.headers['X-Telegram-Bot-Api-Secret-Token'], expectedSecret);
    ready = true;
    return new Response('ok');
  };
  for (let i = 0; i < 2; i++) {
    ready = false;
    assert.equal(await connect('mock', client, publish, probe), 'https://t.me/test_deck_bot');
  }
});

test('missing token stops before external calls', async () => {
  await assert.rejects(connect('', assert.fail, assert.fail, assert.fail), /TG_TOKEN/);
});

test('a bot connected to another service is left alone', async () => {
  const client = async (_, method) => method === 'getMe'
    ? { is_bot:true, username:'another_bot' } : { url:'https://example.org/hook' };
  await assert.rejects(connect('mock', client, assert.fail, assert.fail), /другой сервис/);
});
