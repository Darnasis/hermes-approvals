// A list with tick boxes. It talks to no server: the list arrives after the # in the address, which browsers
// never send to a website, and the ticks go back through the bot in one message.
const tg = window.Telegram.WebApp;
const $ = (id) => document.getElementById(id);
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const make = (tag, text, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

async function unpack(packed) {
  const stream = new Blob([bytes(packed)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(stream).text());
}

/** One bit for each entry, in the order shown. */
function pack(boxes) {
  const bits = new Uint8Array(Math.ceil(boxes.length / 8));
  boxes.forEach((b, i) => { if (b.checked) bits[i >> 3] |= 1 << (i & 7); });
  return btoa(String.fromCharCode(...bits));
}

function restore(boxes, packed) {
  const bits = bytes(packed);
  boxes.forEach((b, i) => { b.checked = Boolean(bits[i >> 3] & (1 << (i & 7))); });
}

async function main() {
  tg.ready();
  tg.expand?.();
  tg.disableVerticalSwipes?.(); // scrolling must not close the page
  const packed = /[#&]l=([\w-]+)/.exec(location.hash)?.[1];
  if (!packed) throw new Error('empty');
  const { n, k, t, g, p } = await unpack(packed);
  const boxes = [];
  const groups = [];
  $('title').textContent = t;

  for (const [name, note, labels] of g) {
    const section = document.createElement('section');
    const head = make('div', '', 'head');
    const words = document.createElement('div');
    const count = make('span', '', 'count');
    const all = make('button', '', 'all');
    all.type = 'button';
    words.append(make('h2', name), make('p', note, 'note'));
    if (name) {
      head.append(words, count, all);
      section.append(head);
    }
    const mine = labels.map((label) => {
      const row = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      row.append(box, make('span', label));
      row.dataset.find = label.toLowerCase();
      section.append(row);
      boxes.push(box);
      return box;
    });
    all.onclick = () => {
      const seen = mine.filter((b) => !b.parentElement.hidden);
      const on = seen.some((b) => !b.checked);
      for (const b of seen) b.checked = on;
      changed();
    };
    groups.push({ section, mine, count, all });
    $('list').append(section);
  }

  const store = `list-${n}-${k}`; // ticks survive closing the page by accident
  let kept;
  try { kept = localStorage.getItem(store); } catch { /* private mode: nothing is kept */ }
  restore(boxes, kept ?? p);

  function changed() {
    const total = boxes.filter((b) => b.checked).length;
    for (const { mine, count, all } of groups) {
      const ticked = mine.filter((b) => b.checked).length;
      count.textContent = `${ticked}/${mine.length}`;
      all.textContent = mine.every((b) => b.checked) ? 'Untick all' : 'Tick all';
    }
    $('send').textContent = total ? `Send ${total} ticked` : 'Tick at least one';
    $('send').disabled = !total;
    try { localStorage.setItem(store, pack(boxes)); } catch { /* nothing is kept */ }
  }

  $('list').addEventListener('change', changed);
  $('search').oninput = () => {
    const want = $('search').value.trim().toLowerCase();
    for (const { section, mine } of groups) {
      for (const b of mine) b.parentElement.hidden = !b.parentElement.dataset.find.includes(want);
      section.hidden = mine.every((b) => b.parentElement.hidden);
    }
  };
  $('send').onclick = () => {
    $('send').disabled = true;
    tg.HapticFeedback?.notificationOccurred('success');
    tg.sendData(JSON.stringify({ type: 'list', n, k, p: pack(boxes) })); // also closes this page
  };
  $('search').hidden = boxes.length < 20;
  $('bar').hidden = false;
  changed();
}

main().catch(() => { $('title').textContent = 'The list could not be opened. Update Telegram, or ask Hermes to send it again.'; });
