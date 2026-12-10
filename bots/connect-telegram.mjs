import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { prepareVk, connectVk } from './connect-vk.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));

async function botApi(token, method, params = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error('Telegram отклонил ' + method + ' (HTTP ' + response.status + ').');
  return result.result;
}

function deploy(secrets) {
  const dir = mkdtempSync(join(tmpdir(), 'put-k-sebe-'));
  try {
    const file = join(dir, 'secrets.json');
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    const output = execFileSync('npx', ['--yes', 'wrangler@4.169.1', 'deploy', '--secrets-file', file], {
      cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']
    });
    const address = output.match(/https:\/\/put-k-sebe-bots\.[a-z0-9-]+\.workers\.dev\b/i);
    if (!address) throw new Error('Включите адрес workers.dev для put-k-sebe-bots и повторите запуск.');
    return address[0] + '/telegram';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function connect(token, client = botApi, publish = deploy, request = fetch) {
  if (!token?.trim()) throw new Error('Добавьте секрет TG_TOKEN в Settings → Build → Build variables and secrets и повторите Deploy.');
  token = token.trim();
  const me = await client(token, 'getMe');
  if (!me.is_bot || !me.username) throw new Error('Проверьте токен BotFather.');
  const before = await client(token, 'getWebhookInfo');
  if (before.url && !/^https:\/\/put-k-sebe-bots\.[a-z0-9-]+\.workers\.dev\/telegram$/i.test(before.url)) {
    throw new Error('В Telegram для этого бота уже настроен другой сервис. Выберите бота колоды в BotFather.');
  }
  // A repeat deploy uses the same secret, including while Telegram delivers queued updates.
  const secret = createHmac('sha256', token).update('put-k-sebe/telegram/webhook/v1').digest('hex');
  const url = await publish({ TG_TOKEN: token, TG_SECRET: secret });
  if (before.url && before.url !== url) {
    throw new Error('Этот бот уже подключён к другому адресу. Для колоды укажите токен её собственного бота.');
  }

  // Verify a signed, message-free update before directing Telegram to this deployment.
  let ready = false;
  for (let i = 0; i < 10; i++) {
    try {
      const probe = await request(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: '{}'
      });
      if (probe.ok && (await probe.text()) === 'ok') { ready = true; break; }
    } catch { /* The new deployment may still be propagating. */ }
    if (i < 9) await new Promise(resolve => setTimeout(resolve, 2000));
  }
  if (!ready) throw new Error('Telegram-обработчик пока недоступен. Проверьте адрес workers.dev и повторите Deploy.');
  await client(token, 'setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query'] });
  const after = await client(token, 'getWebhookInfo');
  if (after.url !== url) throw new Error('Telegram пока не подтвердил адрес обработчика. Повторите Deploy.');
  return 'https://t.me/' + me.username;
}

async function connectConfiguredBots() {
  const vk = await prepareVk(process.env.VK_TOKEN, process.env.VK_GROUP_ID);
  let workerUrl;
  const telegram = await connect(process.env.TG_TOKEN, botApi, secrets => {
    workerUrl = deploy({ ...secrets, ...vk });
    return workerUrl;
  });
  console.log('Telegram подключён. Откройте ' + telegram + ' и нажмите «Старт».');
  if (vk) {
    const link = await connectVk(vk, new URL('/vk', workerUrl).href);
    console.log('ВКонтакте подключён. Откройте ' + link + ' и отправьте «Путь к себе».');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  connectConfiguredBots().catch(error => { console.error(error.message); process.exitCode = 1; });
}
