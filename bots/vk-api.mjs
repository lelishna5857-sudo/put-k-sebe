export async function vkApi(token, method, params = {}) {
  const response = await fetch('https://api.vk.com/method/' + method, {
    method: 'POST',
    body: new URLSearchParams({ ...params, access_token: token, v: '5.199' })
  });
  const result = await response.json();
  if (!response.ok || result.error || result.response === undefined) {
    throw new Error('ВКонтакте: ' + method + ' (код ' + (result.error?.error_code ?? response.status) + ')');
  }
  return result.response;
}
