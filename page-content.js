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

  if (/^https:\/\/(t\.me|vk\.me|vk\.com)\/[^\s]+$/.test(content.hero?.botUrl || '')) {
    const trial = document.getElementById('trial-link');
    trial.querySelector('a').href = content.hero.botUrl;
    trial.hidden = false;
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
