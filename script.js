const CONFIG = { vk: '', tg: '', vkchannel: '', checkout: '' };
const groups = ['Освобождение от чувств','Освобождение от сценариев','Ясность: своё и чужое','Истинные желания и смысл','Уверенность и вера','Движение и действие'];
let CARDS = [];
const byId = id => CARDS.find(card => card.id === Number(id));
// Заполняется по номеру карты после сверки авторских файлов.
// Номера исходных MP3 могут отличаться от номера карты. Записи сверены по словам настроя.
const cardMedia = {
  1: { image: 'images/01_Страх.jpg', audio: 'audio/01.mp3' },
  2: { image: 'images/02_Вина.jpg', audio: 'audio/02.mp3' },
  3: { image: 'images/03_Обида.jpg', audio: 'audio/03.mp3' },
  4: { image: 'images/04_Сожаление.jpg', audio: 'audio/04.mp3' },
  5: { image: 'images/05_Отрицание.jpg', audio: 'audio/05.mp3' },
  6: { image: 'images/06_Любовь_без_примесей.jpg', audio: 'audio/06.mp3' },
  7: { image: 'images/07_Изгой.jpg', audio: 'audio/07.mp3?v=clarity-1' },
  8: { image: 'images/08_Непринятие.jpg', audio: 'audio/08.mp3' },
  9: { image: 'images/09_Отвержение.jpg', audio: 'audio/09.mp3' },
  10: { image: 'images/10_Стыд_позор.jpg', audio: 'audio/18.mp3' },
  11: { image: 'images/11_Недопонимание.jpg', audio: 'audio/10.mp3?v=clarity-1' },
  12: { image: 'images/12_Драма.jpg', audio: 'audio/11.mp3' },
  13: { image: 'images/13_Своё_мнение.jpg', audio: 'audio/12.mp3' },
  14: { image: 'images/14_Чужие_ожидания.jpg', audio: 'audio/17.mp3' },
  15: { image: 'images/15_Границы.jpg', audio: 'audio/16.mp3?v=clarity-1' },
  16: { image: 'images/16_Ответственность.jpg', audio: 'audio/15.mp3' },
  17: { image: 'images/17_Чужие_эмоции.jpg', audio: 'audio/14.mp3' },
  18: { image: 'images/18_Нет_без_вины.jpg', audio: 'audio/13.mp3' },
  19: { image: 'images/19_Право_хотеть.jpg', audio: 'audio/19.mp3' },
  20: { image: 'images/20_Истинное_желание.jpg', audio: 'audio/20.mp3' },
  21: { image: 'images/21_Мечта.jpg', audio: 'audio/21.mp3' },
  22: { image: 'images/22_Ценности.jpg', audio: 'audio/22.mp3' },
  23: { image: 'images/23_Смысл.jpg', audio: 'audio/23.mp3' },
  24: { image: 'images/IMG_20261123_214127_702.jpg', audio: 'audio/goal-original.mp3' },
  25: { image: 'images/25_Опора.jpg', audio: 'audio/25.mp3' },
  26: { image: 'images/26_Любовь_к_себе.jpg', audio: 'audio/26.mp3' },
  27: { image: 'images/27_Вера_в_себя.jpg', audio: 'audio/27.mp3' },
  28: { image: 'images/28_Достоинство.jpg', audio: 'audio/28.mp3' },
  29: { image: 'images/29_Уверенность.png', audio: 'audio/29.mp3' },
  30: { image: 'images/30_Возможности.jpg', audio: 'audio/30.mp3' },
  31: { image: 'images/31_Решение.png', audio: 'audio/31.mp3' },
  32: { image: 'images/32_Первый_шаг.jpg', audio: 'audio/32.mp3' },
  33: { image: 'images/33_Действие.png', audio: 'audio/33.mp3' },
  34: { image: 'images/34_Настойчивость.png', audio: 'audio/34.mp3' },
  35: { image: 'images/35_Реализация.png', audio: 'audio/35.mp3' },
  36: { image: 'images/36_Благодарность.jpg', audio: 'audio/36.mp3' }
};
let lastId = 0;

function stopPlayback() {
  document.querySelectorAll('audio').forEach(player => player.pause());
}

function appendRecording(details, card, url) {
  const player = document.createElement('audio');
  player.controls = true;
  player.preload = 'none';
  player.src = url;
  player.setAttribute('aria-label', 'Запись карты «' + card.title + '»');
  const listen = document.createElement('button');
  listen.type = 'button';
  listen.className = 'btn btn-line listen-button';
  listen.textContent = 'Послушать карту';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  listen.addEventListener('click', async () => {
    if (!player.paused) { player.pause(); return; }
    try { await player.play(); }
    catch { status.textContent = 'Не удалось включить запись. Попробуйте ещё раз.'; }
  });
  player.addEventListener('play', () => {
    document.querySelectorAll('audio').forEach(other => {
      if (other !== player) other.pause();
    });
    status.textContent = '';
    listen.textContent = 'Пауза';
  });
  player.addEventListener('pause', () => { listen.textContent = 'Послушать карту'; });
  details.append(listen, player, status);
}
function randomCards(count, exclude=[]) {
  const pool=CARDS.filter(card=>!exclude.includes(card.id));
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
  return pool.slice(0,count);
}
function dayCard() {
  const d=new Date(), key=`put-k-sebe-day-${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
  let id=Number(localStorage.getItem(key));
  if(!byId(id)){id=randomCards(1)[0].id;localStorage.setItem(key,String(id));}
  return byId(id);
}
const reading = document.getElementById('reading');
const positions = ['Что меня держит', 'Что важно понять', 'На что опереться'];

function makeCard(card, position) {
  const article = document.createElement('article');
  article.className = 'reading-card';
  const heading = document.createElement('p');
  heading.className = 'block-name';
  heading.textContent = position;
  const turn = document.createElement('button');
  turn.type = 'button';
  turn.className = 'turn';
  turn.setAttribute('aria-label', 'Открыть карту · ' + position);
  turn.setAttribute('aria-expanded', 'false');
  const back = document.createElement('span');
  back.className = 'turn-back';
  back.textContent = 'Открыть карту';
  const face = document.createElement('span');
  face.className = 'turn-face';
  face.setAttribute('aria-hidden', 'true');
  turn.append(back, face);
  const details = document.createElement('div');
  details.hidden = true;
  article.append(heading, turn, details);

  turn.addEventListener('click', () => {
    const media = cardMedia[card.id];
    if (media?.image) {
      const image = document.createElement('img');
      image.src = media.image;
      image.alt = card.title;
      face.append(image);
    } else {
      face.textContent = card.title;
    }
    turn.classList.add('opened');
    turn.setAttribute('aria-expanded', 'true');
    turn.setAttribute('aria-label', 'Открыта карта «' + card.title + '»');
    turn.setAttribute('aria-disabled', 'true');
    const title = document.createElement('h3');
    title.textContent = card.title;
    details.append(title);
    for (const [label, value] of [['Ситуация', card.situation], ['Настрой', card.mood], ['Практика', card.practice]]) {
      const p = document.createElement('p');
      const name = document.createElement('strong');
      name.textContent = label + '. ';
      p.append(name, value);
      details.append(p);
    }
    if (media?.audio) appendRecording(details, card, media.audio);
    details.hidden = false;
    if (!positions.includes(position)) lastId = card.id;
  }, { once: true });
  return article;
}

function deal(cards, labels) {
  stopPlayback();
  reading.classList.toggle('three', cards.length === 3);
  reading.replaceChildren(...cards.map((card, index) => makeCard(card, labels[index])));
}
function single() { deal(randomCards(1, [lastId]), ['Одна карта']); }
document.getElementById('day-button').addEventListener('click', () => deal([dayCard()], ['Карта дня']));
document.getElementById('spread-button').addEventListener('click', () => deal(randomCards(3), positions));
document.getElementById('pick-button').addEventListener('click', single);
document.getElementById('year').textContent=new Date().getFullYear();
document.querySelectorAll('[data-link]').forEach(link=>{
  const url=CONFIG[link.dataset.link];
  if(url)link.href=url;
  else{link.removeAttribute('href');link.removeAttribute('target');link.setAttribute('aria-disabled','true');link.title='Ссылка скоро появится';}
});

async function openDeck() {
  const controls = document.querySelectorAll('.reading-actions button');
  controls.forEach(button => { button.disabled = true; });
  try {
    const response = await fetch('content/cards.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('cards');
    const entries = await response.json();
    CARDS = Object.keys(cardMedia).map(key => {
      const id = Number(key);
      const entry = entries['card' + key.padStart(2, '0')];
      if (!entry || !['title', 'situation', 'mood', 'practice'].every(field => typeof entry[field] === 'string')) {
        throw new Error('card ' + key);
      }
      const group = Math.floor((id - 1) / 6);
      return { ...entry, id, block: 'Блок ' + (group + 1) + ' · ' + groups[group] };
    });
  } catch {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-line';
    retry.textContent = 'Загрузить колоду ещё раз';
    retry.onclick = openDeck;
    reading.replaceChildren(retry);
    return;
  }
  controls.forEach(button => { button.disabled = false; });
  const linkedCard = byId(new URLSearchParams(location.search).get('card'));
  if (linkedCard) {
    deal([linkedCard], [linkedCard.title]);
    reading.scrollIntoView({ block: 'start' });
  } else {
    single();
  }
}
openDeck();
