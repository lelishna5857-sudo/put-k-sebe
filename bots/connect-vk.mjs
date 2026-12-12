import { createHmac } from 'node:crypto';
import { vkApi } from './vk-api.mjs';

export async function prepareVk(token, groupId, api = vkApi) {
  token = token?.trim();
  groupId = groupId?.trim();
  if (!token && !groupId) return null;
  if (!token) throw new Error('Добавьте ключ сообщества в секрет сборки VK_TOKEN.');
  if (!groupId) {
    const { groups } = await api(token, 'groups.getById', { group_id: 'budsoboy8' });
    const group = groups?.[0];
    if (group?.screen_name?.toLowerCase() !== 'budsoboy8' || !Number.isSafeInteger(group.id) || group.id < 1) {
      throw new Error('ВКонтакте не подтвердил сообщество budsoboy8. Проверьте адрес и ключ сообщества.');
    }
    groupId = String(group.id);
  }
  if (!/^[1-9]\d*$/.test(groupId)) throw new Error('VK_GROUP_ID должен быть числовым номером сообщества.');
  const { code } = await api(token, 'groups.getCallbackConfirmationCode', { group_id: groupId });
  if (!code) throw new Error('ВКонтакте не выдал код подтверждения сообщества.');
  return {
    VK_TOKEN:token, VK_GROUP_ID:groupId, VK_CONFIRMATION:code,
    // Both VK callback registration methods limit secret_key to 50 characters.
    VK_SECRET: createHmac('sha256', token).update('put-k-sebe/vk/callback/' + groupId).digest('hex').slice(0, 48)
  };
}

export async function connectVk(config, url, api = vkApi, request = fetch) {
  const params = { group_id:config.VK_GROUP_ID };
  const call = (method, fields={}) => api(config.VK_TOKEN, method, { ...params, ...fields });
  const result = await request(url, {
    method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:'confirmation',group_id:Number(config.VK_GROUP_ID),secret:config.VK_SECRET})
  });
  if (!result.ok || await result.text() !== config.VK_CONFIRMATION) {
    throw new Error('Адрес /vk пока не готов к подтверждению. Повторите сборку.');
  }

  await call('groups.setSettings', { messages:1, bots_capabilities:1 });
  const servers = await call('groups.getCallbackServers');
  const existing = servers.items.find(s => s.url === url);
  const fields = { url, title:'Путь к себе', secret_key:config.VK_SECRET };
  let id = existing?.id;
  if (!existing) {
    id = (await call('groups.addCallbackServer', fields)).server_id;
  } else if (existing.secret_key !== config.VK_SECRET || existing.status === 'failed' || existing.status === 'unconfigured') {
    await call('groups.editCallbackServer', { ...fields, server_id:id });
  }
  if (!id) throw new Error('ВКонтакте не вернул номер сервера.');
  await call('groups.setCallbackSettings', { server_id:id, api_version:'5.199', message_new:1 });
  const settings = await call('groups.getCallbackSettings', {server_id:id});
  if (!Number(settings.events?.message_new)) throw new Error('ВКонтакте не подтвердил подписку на входящие сообщения.');
  for (let i=0; i<10; i++) {
    const current = await call('groups.getCallbackServers', {server_ids:id});
    if (current.items.some(s => s.id === id && s.status === 'ok')) return 'https://vk.me/club' + config.VK_GROUP_ID;
    if (i<9) await new Promise(resolve=>setTimeout(resolve,2000));
  }
  throw new Error('ВКонтакте пока не подтвердил сервер. Проверьте раздел Callback API и повторите сборку.');
}
