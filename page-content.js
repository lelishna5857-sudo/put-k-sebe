function publicUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^\s]+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch { /* Leave an invalid link inactive while it is being edited. */ }
  return null;
}

function showBotLinks(hero) {
  // Older pages stored either platform in botUrl.
  const primary = publicUrl(hero.botUrl);
  const telegram = primary?.hostname === 't.me' && primary.pathname !== '/' ? primary : null;
  const vk = [publicUrl(hero.vkBotUrl), primary].find(url =>
    url && url.pathname !== '/' && ['vk.me', 'vk.com', 'vk.ru'].includes(url.hostname));
  for (const [id, url] of [['telegram-trial', telegram], ['vk-trial', vk]]) {
    const container = document.getElementById(id);
    container.hidden = !url;
    if (url) container.querySelector('a').href = url.href;
  }
  document.getElementById('trial-links').hidden = !telegram && !vk;
}

async function loadPageContent() {
  const response = await fetch('content/home.json', { cache: 'no-cache' });
  if (!response.ok) return;
  const content = await response.json();
  const field = path => {
    const [section, key] = path.split('.');
    return content[section]?.[key];
  };

  for (const element of document.querySelectorAll('[data-copy]')) {
    const value = field(element.dataset.copy);
    if (typeof value !== 'string') continue;
    if (element instanceof HTMLImageElement) {
      // The project's portrait folder travels with the site, including on subpath hosts.
      const path = value.replace(/^\//, '');
      if (path.startsWith('about/') && !path.includes('..')) element.src = path;
      element.alt = content.author?.name || element.alt;
    } else {
      element.textContent = value;
    }
  }

  if (content.hero) showBotLinks(content.hero);

  const checkout = publicUrl(content.price?.checkoutUrl);
  if (checkout) {
    const button = document.querySelector('[data-copy="price.button"]');
    button.href = checkout.href;
    button.textContent = 'Перейти к оплате';
    document.querySelector('[data-copy="price.status"]').hidden = true;
  }

  for (const list of document.querySelectorAll('[data-list]')) {
    const rows = field(list.dataset.list);
    if (!Array.isArray(rows) || !rows.length) continue;
    const template = list.firstElementChild;
    const items = rows.map((row, index) => {
      const item = template.cloneNode(true);
      const fields = item.hasAttribute('data-item') ? [item] : item.querySelectorAll('[data-item]');
      for (const node of fields) node.textContent = row[node.dataset.item] ?? '';
      const number = item.querySelector('.num');
      if (number) number.textContent = index + 1;
      return item;
    });
    list.replaceChildren(...items);
  }
}

// The initial HTML also carries readable copy when the request is unavailable.
loadPageContent().catch(error => console.warn('Не удалось загрузить блоки сайта.', error));
