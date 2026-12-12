export async function vkApi(token, method, params = {}, signal) {
  const response = await fetch('https://api.vk.com/method/' + method, {
    method: 'POST', signal,
    body: new URLSearchParams({ ...params, access_token: token, v: '5.199' })
  });
  const result = await response.json();
  if (!response.ok || result.error || result.response === undefined) {
    const code = result.error?.error_code ?? response.status;
    const error = new Error('ВКонтакте: ' + method + ' (код ' + code + ')');
    error.method = method;
    error.code = code;
    throw error;
  }
  return result.response;
}
