// Estante — interface
const api = window.estante;
const $ = (s) => document.querySelector(s);

const KINDLE_FORMATS = ['EPUB', 'AZW3', 'MOBI', 'KFX', 'PDF'];
const CONVERT_TARGETS = ['EPUB', 'AZW3', 'MOBI', 'PDF', 'DOCX', 'TXT'];
const RECENT_DAYS = 14;

const state = {
  books: [],
  filter: 'all',
  query: '',
  sort: 'added',
  selected: null,
  kindle: null,
  busy: new Map(), // bookId -> {pct,msg,target}
  loading: true,
  links: [],
  editingLink: null,
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const isReady = (b) => b.formats.some(f => f === 'EPUB' || f === 'AZW3' || f === 'MOBI' || f === 'KFX');
const isRecent = (b) => b.added && (Date.now() - new Date(b.added).getTime()) < RECENT_DAYS * 864e5;

// ---------- Dados ----------
async function load() {
  state.loading = true; render();
  const r = await api.books();
  state.loading = false;
  if (!r.ok) {
    state.books = [];
    showBanner(r.error === 'CALIBRE_OPEN'
      ? 'O Calibre original está aberto. Feche-o para o Estante poder ler a biblioteca.'
      : `Não consegui abrir a biblioteca: ${r.error}`);
  } else {
    hideBanner();
    state.books = r.data;
  }
  render();
  if (state.selected) {
    const b = state.books.find(x => x.id === state.selected);
    b ? renderDrawer(b) : closeDrawer();
  }
}

function visibleBooks() {
  const q = norm(state.query);
  let list = state.books.filter(b => {
    if (state.filter === 'ready' && !isReady(b)) return false;
    if (state.filter === 'needs' && isReady(b)) return false;
    if (state.filter === 'recent' && !isRecent(b)) return false;
    if (!q) return true;
    return norm(`${b.title} ${b.authors} ${b.series} ${b.tags.join(' ')}`).includes(q);
  });
  const by = {
    added: (a, b) => String(b.added).localeCompare(String(a.added)),
    title: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
    author: (a, b) => a.authors.localeCompare(b.authors, 'pt-BR'),
  }[state.sort];
  return list.sort(by);
}

// ---------- Render ----------
function hueFor(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }

function coverHtml(b) {
  if (b.cover) return `<img src="${esc(b.cover)}" alt="" loading="lazy" decoding="async">`;
  const h = hueFor(b.title);
  return `<div class="cover-fallback" style="background:linear-gradient(160deg,hsl(${h} 35% 34%),hsl(${(h + 30) % 360} 40% 22%))">
    <div class="cf-title">${esc(b.title)}</div><div class="cf-author">${esc(b.authors)}</div></div>`;
}

function badgesHtml(b) {
  const busy = state.busy.get(b.id);
  if (busy) return `<span class="badge busy">${busy.target} ${busy.pct}%</span>`;
  return b.formats.filter((f, i, a) => a.indexOf(f) === i).slice(0, 4)
    .map(f => `<span class="badge ${f === 'EPUB' || f === 'AZW3' ? 'kindle' : ''}">${f}</span>`).join('');
}

function render() {
  const all = state.books;
  $('#cAll').textContent = all.length;
  $('#cReady').textContent = all.filter(isReady).length;
  $('#cNeeds').textContent = all.filter(b => !isReady(b)).length;
  $('#cRecent').textContent = all.filter(isRecent).length;

  const titles = { all: 'Todos os livros', ready: 'Prontos para o Kindle', needs: 'Precisam converter', recent: 'Adicionados recentemente', links: 'Links para baixar' };
  $('#viewTitle').textContent = titles[state.filter];

  const onLinks = state.filter === 'links';
  $('#links').hidden = !onLinks;
  $('#grid').hidden = onLinks;
  $('.topbar').hidden = onLinks;
  if (onLinks) { $('#empty').hidden = true; return; }

  const grid = $('#grid');
  if (state.loading) {
    grid.innerHTML = Array.from({ length: 12 }, () =>
      `<div class="book skeleton"><div class="cover"></div><div class="line" style="width:80%"></div><div class="line" style="width:50%"></div></div>`).join('');
    $('#empty').hidden = true;
    return;
  }

  const list = visibleBooks();
  grid.innerHTML = list.map(b => `
    <button class="book ${state.selected === b.id ? 'is-selected' : ''}" role="listitem" data-id="${b.id}"
      aria-label="${esc(b.title)}, de ${esc(b.authors)}">
      <div class="cover">${coverHtml(b)}</div>
      <div class="book-title">${esc(b.title)}</div>
      <div class="book-author">${esc(b.authors)}</div>
      <div class="badges">${badgesHtml(b)}</div>
    </button>`).join('');

  const empty = $('#empty');
  empty.hidden = list.length > 0;
  if (!list.length) {
    if (!all.length) {
      $('#emptyTitle').textContent = 'Sua estante está vazia';
      $('#emptyText').innerHTML = 'Arraste livros para esta janela ou clique em <b>Adicionar livros</b>.';
    } else if (state.query) {
      $('#emptyTitle').textContent = 'Nada encontrado';
      $('#emptyText').textContent = `Nenhum livro combina com “${state.query}”.`;
    } else {
      $('#emptyTitle').textContent = state.filter === 'needs' ? 'Tudo pronto para o Kindle 🎉' : 'Nenhum livro aqui';
      $('#emptyText').textContent = state.filter === 'needs' ? 'Todos os livros já têm um formato que o Kindle lê.' : 'Tente outro filtro.';
    }
  }
}

function renderKindle() {
  const on = !!state.kindle;
  $('#kindleCard').classList.toggle('is-on', on);
  $('#kindleTitle').textContent = on ? 'Kindle conectado' : 'Kindle não conectado';
  $('#kindleSub').textContent = on ? `${state.kindle.label} — pronto para receber livros.` : 'Conecte por cabo ou use o Send to Kindle.';
  if (state.selected) { const b = state.books.find(x => x.id === state.selected); if (b) renderDrawer(b); }
}

// ---------- Painel de detalhes ----------
function openDrawer(id) {
  const b = state.books.find(x => x.id === id);
  if (!b) return;
  state.selected = id;
  renderDrawer(b);
  $('#drawer').classList.add('is-open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  document.querySelectorAll('.book').forEach(el => el.classList.toggle('is-selected', +el.dataset.id === id));
  setTimeout(() => $('#drawerBody .btn-primary')?.focus(), 230);
}

function closeDrawer() {
  const prev = state.selected;
  state.selected = null;
  $('#drawer').classList.remove('is-open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  document.querySelectorAll('.book.is-selected').forEach(el => el.classList.remove('is-selected'));
  document.querySelector(`.book[data-id="${prev}"]`)?.focus();
}

function renderDrawer(b) {
  const busy = state.busy.get(b.id);
  const uniq = b.formats.filter((f, i, a) => a.indexOf(f) === i);
  const defaultTarget = uniq.includes('EPUB') ? (uniq.includes('AZW3') ? 'PDF' : 'AZW3') : 'EPUB';
  const usbHint = state.kindle
    ? (uniq.includes('AZW3') ? 'Copia o AZW3 para o Kindle conectado.' : 'Converte para AZW3 e copia para o Kindle.')
    : 'Conecte o Kindle por cabo para habilitar.';
  const webHint = uniq.includes('EPUB')
    ? 'Abre o Send to Kindle e a pasta com o EPUB: é só arrastar.'
    : 'Converte para EPUB, abre o Send to Kindle e a pasta com o arquivo.';

  $('#drawerBody').innerHTML = `
    <div class="d-cover"><div class="cover">${coverHtml(b)}</div></div>
    <div class="d-head">
      <h2 class="d-title">${esc(b.title)}</h2>
      <div class="d-author">${esc(b.authors)}</div>
      ${b.series ? `<div class="d-series">${esc(b.series)}${b.seriesIndex ? ` · nº ${esc(b.seriesIndex)}` : ''}</div>` : ''}
    </div>

    ${busy ? `
      <div>
        <div class="section-label">Convertendo para ${busy.target}</div>
        <div class="progress" role="progressbar" aria-valuenow="${busy.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${busy.pct}%"></i></div>
        <p class="hint">${esc(busy.msg)}</p>
      </div>` : ''}

    <div>
      <div class="section-label">Enviar ao Kindle</div>
      <div class="actions">
        ${(() => {
          const usb = `<button class="btn ${state.kindle ? 'btn-primary btn-lg' : 'btn-secondary'}" data-act="usb" ${!state.kindle || busy ? 'disabled' : ''}>Copiar para o Kindle (cabo)</button><p class="hint">${usbHint}</p>`;
          const web = `<button class="btn ${state.kindle ? 'btn-secondary' : 'btn-primary btn-lg'}" data-act="web" ${busy ? 'disabled' : ''}>Enviar pelo Send to Kindle</button><p class="hint">${webHint}</p>`;
          return state.kindle ? usb + web : web + usb;
        })()}
      </div>
    </div>

    <div>
      <div class="section-label">Converter</div>
      <div class="convert-row">
        <label for="convTarget" class="sr-only">Formato de destino</label>
        <select id="convTarget" ${busy ? 'disabled' : ''}>
          ${CONVERT_TARGETS.map(f => `<option value="${f}" ${f === defaultTarget ? 'selected' : ''}>${f}${uniq.includes(f) ? ' (já tem)' : ''}</option>`).join('')}
        </select>
        <button class="btn btn-secondary" data-act="convert" ${busy || !uniq.length ? 'disabled' : ''}>Converter</button>
      </div>
      ${!uniq.length ? '<p class="hint">Esse livro não tem arquivo para converter.</p>' : ''}
    </div>

    <div>
      <div class="section-label">Arquivos</div>
      <div class="formats">
        ${uniq.length ? uniq.map(f => `<button class="fmt" data-act="export" data-fmt="${f}" title="Salvar uma cópia em ${f}">${f} ⤓</button>`).join('') : '<span class="hint">Nenhum</span>'}
      </div>
    </div>

    <div class="d-links">
      <button class="btn btn-ghost btn-sm" data-act="read" ${!uniq.length ? 'disabled' : ''}>Ler no leitor do Calibre</button>
      <button class="btn btn-ghost btn-sm" data-act="folder">Abrir pasta</button>
    </div>

    <dl class="meta">
      ${b.publisher ? `<dt>Editora</dt><dd>${esc(b.publisher)}</dd>` : ''}
      ${b.tags.length ? `<dt>Tags</dt><dd>${esc(b.tags.join(', '))}</dd>` : ''}
      ${b.added ? `<dt>Adicionado</dt><dd>${new Date(b.added).toLocaleDateString('pt-BR')}</dd>` : ''}
    </dl>`;
}

// ---------- Ações ----------
async function act(kind, b, extra) {
  if (kind === 'convert') {
    const fmt = $('#convTarget').value;
    if (b.formats.includes(fmt) && !confirm(`Esse livro já tem ${fmt}. Converter de novo e substituir?`)) return;
    const r = await api.convert(b.id, fmt);
    if (r.ok) { toast(`${b.title}`, `Convertido para ${fmt}`, 'ok'); await load(); }
    return;
  }
  if (kind === 'usb') {
    const r = await api.sendUsb(b.id);
    if (r.ok) { toast(b.title, 'Copiado para o Kindle. Desconecte o cabo e o livro aparece na biblioteca do aparelho.', 'ok'); await load(); }
    else if (r.error === 'NO_KINDLE') toast('Kindle não encontrado', 'Conecte o cabo e desbloqueie a tela do Kindle.', 'error');
    else toast('Não deu para copiar', r.error, 'error');
    return;
  }
  if (kind === 'web') {
    const r = await api.sendWeb(b.id);
    if (r.ok) { toast(b.title, 'Arraste o EPUB da pasta aberta para a página do Send to Kindle.', 'ok'); await load(); }
    else toast('Não deu para preparar o envio', r.error, 'error');
    return;
  }
  if (kind === 'export') { const r = await api.exportFile(b.id, extra); if (!r.ok) toast('Não deu para salvar', r.error, 'error'); return; }
  if (kind === 'read') { const r = await api.read(b.id); if (!r.ok) toast('Não deu para abrir', r.error, 'error'); return; }
  if (kind === 'folder') { await api.openFolder(b.id); return; }
}

async function addBooks(files) {
  const t = toast('Adicionando livros…', files?.length ? `${files.length} arquivo(s)` : '', 'run');
  const r = await api.add(files);
  t.remove();
  if (!r.ok) {
    toast('Não deu para adicionar', r.error === 'CALIBRE_OPEN' ? 'Feche o Calibre original e tente de novo.' : r.error, 'error');
    return;
  }
  const { added, skipped } = r.data;
  if (added) toast(added === 1 ? '1 livro adicionado' : `${added} livros adicionados`, skipped ? `${skipped} já estava(m) na estante e foi(ram) ignorado(s).` : '', 'ok');
  else if (skipped) toast('Nada novo para adicionar', skipped === 1 ? 'Esse livro já está na estante.' : 'Esses livros já estão na estante.', 'info');
  await load();
}

// ---------- Links guardados ----------
// Aceita "site.com" sem o https://. Devolve null se não for um link.
function cleanUrl(text) {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}

function renderLinks() {
  $('#cLinks').textContent = state.links.length;
  $('#linkEmpty').hidden = state.links.length > 0;
  $('#linkList').innerHTML = state.links.map(l => `
    <li class="link-item" data-id="${esc(l.id)}">
      <button class="link-main" data-link="open" title="Abrir no navegador">
        <span class="link-name">${esc(l.name)}</span>
        <span class="link-url">${esc(l.url)}</span>
      </button>
      <button class="btn btn-ghost btn-sm" data-link="edit" aria-label="Editar ${esc(l.name)}">Editar</button>
      <button class="btn btn-ghost btn-sm" data-link="remove" aria-label="Apagar ${esc(l.name)}">Apagar</button>
    </li>`).join('');
}

async function storeLinks(next) {
  const r = await api.saveLinks(next);
  if (!r.ok) { toast('Não deu para guardar', r.error, 'error'); return false; }
  state.links = next;
  renderLinks();
  return true;
}

function editLink(l) {
  state.editingLink = l ? l.id : null;
  $('#linkUrl').value = l ? l.url : '';
  $('#linkName').value = l ? l.name : '';
  $('#linkSubmit').textContent = l ? 'Salvar' : 'Guardar';
  $('#linkCancel').hidden = !l;
  $('#linkUrl').focus();
}

$('#linkForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = cleanUrl($('#linkUrl').value);
  if (!url) { toast('Isso não parece um link', 'Cole o endereço do site, como https://exemplo.com', 'error'); $('#linkUrl').focus(); return; }
  if (state.links.some(l => l.url === url && l.id !== state.editingLink)) { toast('Esse link já está guardado', '', 'info'); return; }
  const name = $('#linkName').value.trim() || new URL(url).hostname.replace(/^www\./, '');
  const next = state.editingLink
    ? state.links.map(l => l.id === state.editingLink ? { ...l, url, name } : l)
    : [{ id: String(Date.now()), url, name }, ...state.links];
  if (await storeLinks(next)) editLink(null);
});
$('#linkCancel').onclick = () => editLink(null);

$('#linkList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-link]');
  if (!btn) return;
  const l = state.links.find(x => x.id === btn.closest('li').dataset.id);
  if (btn.dataset.link === 'edit') editLink(l);
  else if (btn.dataset.link === 'open') { const r = await api.openLink(l.url); if (!r.ok) toast('Não deu para abrir', r.error, 'error'); }
  else if (confirm(`Apagar o link “${l.name}”?`) && await storeLinks(state.links.filter(x => x !== l)) && state.editingLink === l.id) editLink(null);
});

// ---------- Avisos e progresso ----------
const jobToasts = new Map();

function toast(title, sub = '', kind = 'info', ttl) {
  const el = document.createElement('div');
  el.className = `toast ${kind === 'error' ? 'is-error' : kind === 'ok' ? 'is-ok' : ''}`;
  el.innerHTML = `<div class="t-row"><span class="t-title">${esc(title)}</span><button aria-label="Fechar aviso">fechar</button></div>${sub ? `<div class="t-sub">${esc(sub)}</div>` : ''}`;
  el.querySelector('button').onclick = () => el.remove();
  $('#tray').appendChild(el);
  if (kind !== 'run') setTimeout(() => el.remove(), ttl ?? (kind === 'error' ? 9000 : 5000));
  return el;
}

api.onJob((j) => {
  let el = jobToasts.get(j.jobId);
  if (j.state === 'running') {
    state.busy.set(j.bookId, { pct: j.pct, msg: j.msg, target: j.target });
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.innerHTML = `<div class="t-row"><span class="t-title"></span><span class="t-pct"></span></div><div class="t-sub"></div><div class="progress"><i></i></div>`;
      $('#tray').appendChild(el);
      jobToasts.set(j.jobId, el);
    }
    el.querySelector('.t-title').textContent = `${j.title} → ${j.target}`;
    el.querySelector('.t-pct').textContent = `${j.pct}%`;
    el.querySelector('.t-sub').textContent = j.msg;
    el.querySelector('.progress > i').style.width = `${j.pct}%`;
  } else {
    state.busy.delete(j.bookId);
    el?.remove(); jobToasts.delete(j.jobId);
    if (j.state === 'error') toast(`Falha ao converter “${j.title}”`, j.msg, 'error');
  }
  // atualiza só o card e o painel do livro afetado
  const card = document.querySelector(`.book[data-id="${j.bookId}"] .badges`);
  const b = state.books.find(x => x.id === j.bookId);
  if (card && b) card.innerHTML = badgesHtml(b);
  if (state.selected === j.bookId && b) renderDrawer(b);
});

function showBanner(text) { $('#bannerText').textContent = text; $('#banner').hidden = false; }
function hideBanner() { $('#banner').hidden = true; }

// ---------- Eventos ----------
$('#grid').addEventListener('click', (e) => {
  const el = e.target.closest('.book');
  if (el?.dataset.id) openDrawer(+el.dataset.id);
});

$('#drawerBody').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  const b = state.books.find(x => x.id === state.selected);
  if (b) act(btn.dataset.act, b, btn.dataset.fmt);
});

$('#drawerClose').onclick = closeDrawer;
$('#btnAdd').onclick = () => addBooks();
$('#bannerRetry').onclick = load;
$('#btnLibrary').onclick = async () => {
  const r = await api.pickLibrary();
  if (r.ok && r.data) { $('#libPath').textContent = r.data; $('#btnLibrary').title = r.data; load(); }
  else if (!r.ok) toast('Biblioteca inválida', r.error, 'error');
};

document.querySelectorAll('.nav-item').forEach(btn => btn.onclick = () => {
  document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('is-active', x === btn));
  state.filter = btn.dataset.filter;
  if (state.filter === 'links' && state.selected) closeDrawer();
  render();
  if (state.filter === 'links') $('#linkUrl').focus();
});

let searchTimer;
$('#search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.query = e.target.value.trim(); render(); }, 120);
});
$('#sort').onchange = (e) => { state.sort = e.target.value; render(); };

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (state.filter === 'links') $('.nav-item[data-filter="all"]').click(); $('#search').focus(); $('#search').select(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); addBooks(); }
  else if (e.key === 'Escape') {
    if (state.selected) closeDrawer();
    else if (document.activeElement === $('#search')) { $('#search').value = ''; state.query = ''; render(); }
  }
});

// arrastar e soltar
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; $('#dropzone').hidden = false; } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropzone').hidden = true; } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault(); dragDepth = 0; $('#dropzone').hidden = true;
  const files = [...(e.dataTransfer?.files || [])].map(f => api.pathFor(f)).filter(Boolean);
  if (files.length) addBooks(files);
});

api.onKindle((drive) => {
  state.kindle = drive;
  renderKindle();
  toast(drive ? 'Kindle conectado' : 'Kindle desconectado', drive ? drive.label : '', drive ? 'ok' : 'info', 3500);
});

// ---------- Início ----------
(async () => {
  const saved = await api.links();
  if (saved.ok) { state.links = saved.data; renderLinks(); }
  else toast('Não consegui ler os links guardados', saved.error, 'error');
  const env = await api.env();
  if (env.ok) {
    $('#libPath').textContent = env.data.library;
    $('#btnLibrary').title = env.data.library;
    state.kindle = env.data.kindle;
    renderKindle();
    if (!env.data.calibreFound) showBanner('Não encontrei o Calibre instalado. Instale em calibre-ebook.com para o Estante funcionar.');
  }
  await load();
})();
