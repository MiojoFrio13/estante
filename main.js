// Estante — processo principal (Electron).
// Usa o Calibre instalado como motor: calibredb (biblioteca), ebook-convert (conversão), ebook-viewer (leitura).
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { pathToFileURL } = require('url');

// ---------- Localizar o Calibre ----------
const CAL_DIR = ['C:\\Program Files\\Calibre2', 'C:\\Program Files (x86)\\Calibre2']
  .find(d => fs.existsSync(path.join(d, 'calibredb.exe'))) || '';
const bin = name => (CAL_DIR ? path.join(CAL_DIR, name + '.exe') : name);

// ---------- Configurações do Estante ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function loadSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}
function saveSettings(s) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
}

// ---------- Links guardados: [{ id, url, name }] ----------
const linksFile = () => path.join(app.getPath('userData'), 'links.json');
function loadLinks() {
  if (!fs.existsSync(linksFile())) return [];
  return JSON.parse(fs.readFileSync(linksFile(), 'utf8'));
}
function saveLinks(list) {
  fs.mkdirSync(path.dirname(linksFile()), { recursive: true });
  fs.writeFileSync(linksFile(), JSON.stringify(list, null, 2));
}

function libraryPath() {
  const s = loadSettings();
  if (s.library && fs.existsSync(path.join(s.library, 'metadata.db'))) return s.library;
  try {
    const g = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'calibre', 'global.py.json'), 'utf8'));
    if (g.library_path && fs.existsSync(path.join(g.library_path, 'metadata.db'))) return g.library_path;
  } catch {}
  return path.join(os.homedir(), 'Biblioteca do calibre');
}

// ---------- calibredb ----------
function calibredb(args) {
  return new Promise((resolve, reject) => {
    execFile(bin('calibredb'), [...args, '--library-path', libraryPath()],
      { maxBuffer: 128 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const msg = String(stderr || err.message);
        if (/another calibre program|outro programa/i.test(msg)) return reject(new Error('CALIBRE_OPEN'));
        reject(new Error(msg.trim().split(/\r?\n/).pop() || 'Erro no calibredb'));
      });
  });
}

const FIELDS = 'title,authors,formats,cover,tags,series,series_index,timestamp,languages,publisher';

// Dados de exemplo só para testes visuais (ESTANTE_DEMO=1)
const DEMO = [
  ['Dom Casmurro', 'Machado de Assis', ['EPUB']], ['Grande Sertão: Veredas', 'João Guimarães Rosa', ['PDF']],
  ['Sapiens', 'Yuval Noah Harari', ['EPUB', 'AZW3']], ['O Capital — Livro I', 'Karl Marx', ['PDF']],
  ['Cálculo Volume 1', 'James Stewart', ['PDF', 'DOCX']], ['Memórias Póstumas de Brás Cubas', 'Machado de Assis', ['MOBI']],
  ['Pensar, Rápido e Devagar', 'Daniel Kahneman', ['EPUB']], ['A Hora da Estrela', 'Clarice Lispector', ['AZW3']],
].map(([title, authors, formats], i) => ({
  id: i + 1, title, authors, series: i === 4 ? 'Cálculo' : '', seriesIndex: i === 4 ? 1 : null, tags: [], publisher: '',
  added: new Date(Date.now() - i * 4 * 864e5).toISOString(), cover: null, formats,
  files: Object.fromEntries(formats.map(f => [f, `C:\\demo\\${i}.${f.toLowerCase()}`]))
}));

async function listBooks() {
  if (process.env.ESTANTE_DEMO) return DEMO;
  const out = await calibredb(['list', '--for-machine', '--fields', FIELDS]);
  const rows = JSON.parse(out || '[]');
  return rows.map(b => {
    const files = (b.formats || []);
    const formats = files.map(f => path.extname(f).slice(1).toUpperCase());
    return {
      id: b.id,
      title: b.title || 'Sem título',
      authors: b.authors || 'Autor desconhecido',
      series: b.series || '',
      seriesIndex: b.series_index || null,
      tags: b.tags || [],
      publisher: b.publisher || '',
      added: b.timestamp || '',
      cover: b.cover && fs.existsSync(b.cover) ? pathToFileURL(b.cover).href : null,
      formats,
      files: Object.fromEntries(files.map(f => [path.extname(f).slice(1).toUpperCase(), f]))
    };
  });
}

// ---------- Kindle por cabo (modo "armazenamento USB") ----------
function findKindleDrive() {
  for (const L of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = L + ':\\';
    try {
      if (fs.existsSync(root + 'documents') && fs.existsSync(root + 'system')) return root;
    } catch {}
  }
  return null;
}

// ---------- Kindle por MTP (modelos novos: "Dispositivo portátil", sem letra) ----------
const MTP_SCRIPT = path.join(__dirname, 'kindle-mtp.ps1');
function runMtp(args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', MTP_SCRIPT, ...args],
      { windowsHide: true, timeout }, (err, stdout) => resolve(String(stdout || '').trim().split(/\r?\n/).pop() || (err ? 'ERRO' : '')));
  });
}

// Estado do Kindle: { type: 'usb', root, label } | { type: 'mtp', label } | null
async function detectKindle() {
  const root = findKindleDrive();
  if (root) return { type: 'usb', root, label: `Unidade ${root.replace('\\', '')}` };
  const out = await runMtp(['-Mode', 'detect']);
  if (out.startsWith('MTP|')) return { type: 'mtp', label: `${out.slice(4)} (cabo USB)` };
  return null;
}

// ---------- Conversão com progresso ----------
const SOURCE_PRIORITY = ['EPUB', 'AZW3', 'MOBI', 'KFX', 'DOCX', 'FB2', 'RTF', 'HTMLZ', 'TXT', 'PDF', 'CBZ', 'CBR'];
let jobSeq = 0;

function pickSource(book, target) {
  for (const f of SOURCE_PRIORITY) if (f !== target && book.files[f]) return book.files[f];
  const other = Object.keys(book.files).find(f => f !== target);
  return other ? book.files[other] : null;
}

function safeName(s) {
  return s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'livro';
}

function convert(win, book, target) {
  return new Promise((resolve, reject) => {
    const src = pickSource(book, target);
    if (!src) return reject(new Error('Esse livro não tem nenhum arquivo para converter.'));
    const jobId = ++jobSeq;
    const dir = path.join(os.tmpdir(), 'estante');
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `${book.id}-${Date.now()}.${target.toLowerCase()}`);
    const send = (data) => win.webContents.send('job', { jobId, bookId: book.id, title: book.title, target, ...data });
    send({ state: 'running', pct: 0, msg: 'Preparando…' });

    const p = spawn(bin('ebook-convert'), [src, out], { windowsHide: true });
    let lastErr = '';
    const onData = chunk => {
      for (const line of String(chunk).split(/\r?\n/)) {
        const m = line.match(/^\s*(\d{1,3})%\s*(.*)$/);
        if (m) send({ state: 'running', pct: Math.min(99, +m[1]), msg: traduz(m[2]) });
        else if (line.trim()) lastErr = line.trim();
      }
    };
    p.stdout.on('data', onData);
    p.stderr.on('data', onData);
    p.on('error', e => { send({ state: 'error', msg: e.message }); reject(e); });
    p.on('close', async code => {
      if (code !== 0 || !fs.existsSync(out)) {
        const e = new Error(lastErr || 'A conversão falhou.');
        send({ state: 'error', msg: e.message });
        return reject(e);
      }
      try {
        send({ state: 'running', pct: 99, msg: 'Salvando na biblioteca…' });
        await calibredb(['add_format', String(book.id), out]);
        send({ state: 'done', pct: 100, msg: `${target} pronto` });
        resolve(out);
      } catch (e) {
        send({ state: 'error', msg: e.message === 'CALIBRE_OPEN' ? 'Feche o Calibre original e tente de novo.' : e.message });
        reject(e);
      }
    });
  });
}

function traduz(msg) {
  const t = [
    [/Converting input to HTML/i, 'Lendo o livro…'],
    [/Running transforms on e-book/i, 'Ajustando o conteúdo…'],
    [/Creating .* Output/i, 'Gerando o arquivo…'],
    [/Output saved to/i, 'Arquivo gerado'],
  ];
  for (const [re, pt] of t) if (re.test(msg)) return pt;
  return 'Convertendo…';
}

async function bookById(id) {
  const books = await listBooks();
  const b = books.find(x => x.id === id);
  if (!b) throw new Error('Livro não encontrado na biblioteca.');
  return b;
}

// Garante o formato pedido; converte se faltar. Retorna o caminho do arquivo.
async function ensureFormat(win, id, target) {
  const b = await bookById(id);
  if (b.files[target]) return { file: b.files[target], book: b };
  await convert(win, b, target);
  const nb = await bookById(id);
  return { file: nb.files[target], book: nb };
}

// ---------- IPC ----------
function wrap(fn) {
  return async (...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (e) { return { ok: false, error: e.message }; }
  };
}

function registerIpc(win) {
  ipcMain.handle('env', wrap(async () => ({
    calibreFound: !!CAL_DIR,
    library: libraryPath(),
    kindle: await detectKindle()
  })));

  ipcMain.handle('books', wrap(listBooks));

  ipcMain.handle('add', wrap(async (_e, files) => {
    let list = files;
    if (!list || !list.length) {
      const r = await dialog.showOpenDialog(win, {
        title: 'Adicionar livros', properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Livros', extensions: ['epub', 'pdf', 'mobi', 'azw3', 'azw', 'docx', 'txt', 'fb2', 'rtf', 'cbz', 'cbr', 'html', 'odt', 'kfx'] }]
      });
      if (r.canceled) return { added: 0, skipped: 0 };
      list = r.filePaths;
    }
    // Conta antes/depois: funciona em qualquer idioma do Calibre
    const count = async () => JSON.parse(await calibredb(['list', '--for-machine', '--fields', 'title']) || '[]').length;
    const before = await count();
    await calibredb(['add', ...list]);
    const added = Math.max(0, (await count()) - before);
    return { added, skipped: Math.max(0, list.length - added) };
  }));

  ipcMain.handle('links', wrap(async () => loadLinks()));
  ipcMain.handle('saveLinks', wrap(async (_e, list) => saveLinks(list)));
  ipcMain.handle('openLink', wrap(async (_e, url) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('Esse link não é de um site.');
    await shell.openExternal(url);
  }));

  ipcMain.handle('convert', wrap(async (_e, id, target) => {
    const b = await bookById(id);
    await convert(win, b, target);
    return true;
  }));

  // Kindle por cabo: AZW3 (o Kindle não abre EPUB pelo USB)
  ipcMain.handle('sendUsb', wrap(async (_e, id) => {
    const kindle = await detectKindle();
    if (!kindle) throw new Error('NO_KINDLE');
    const { file, book } = await ensureFormat(win, id, 'AZW3');
    const niceName = `${safeName(book.title)} - ${safeName(book.authors)}.azw3`;
    if (kindle.type === 'usb') {
      const dest = path.join(kindle.root, 'documents', niceName);
      fs.copyFileSync(file, dest);
      return { dest };
    }
    // MTP: copia com o nome bonito para uma pasta temporária e manda pelo Shell do Windows
    const tmpDir = path.join(os.tmpdir(), 'estante', 'kindle');
    fs.mkdirSync(tmpDir, { recursive: true });
    const tmp = path.join(tmpDir, niceName);
    fs.copyFileSync(file, tmp);
    const r = await runMtp(['-Mode', 'copy', '-File', tmp], 150000);
    if (r === 'OK') return { dest: `Kindle\\documents\\${niceName}` };
    if (r === 'NONE') throw new Error('NO_KINDLE');
    if (r === 'NODOCS') throw new Error('Não achei a pasta "documents" no Kindle. Desbloqueie a tela do aparelho e tente de novo.');
    throw new Error('A cópia para o Kindle não terminou. Desbloqueie a tela do Kindle e tente de novo.');
  }));

  // Send to Kindle (Amazon): EPUB + abre a página oficial e a pasta com o arquivo
  ipcMain.handle('sendWeb', wrap(async (_e, id) => {
    const { file, book } = await ensureFormat(win, id, 'EPUB');
    const dir = path.join(app.getPath('downloads'), 'Estante - Para o Kindle');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${safeName(book.title)} - ${safeName(book.authors)}.epub`);
    fs.copyFileSync(file, dest);
    shell.showItemInFolder(dest);
    shell.openExternal('https://www.amazon.com/sendtokindle');
    return { dest };
  }));

  ipcMain.handle('export', wrap(async (_e, id, fmt) => {
    const b = await bookById(id);
    const src = b.files[fmt];
    if (!src) throw new Error(`Esse livro não tem ${fmt}.`);
    const r = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('downloads'), `${safeName(b.title)}.${fmt.toLowerCase()}`)
    });
    if (r.canceled) return null;
    fs.copyFileSync(src, r.filePath);
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  }));

  ipcMain.handle('read', wrap(async (_e, id) => {
    const b = await bookById(id);
    const fmt = ['EPUB', 'AZW3', 'MOBI', 'PDF'].find(f => b.files[f]) || Object.keys(b.files)[0];
    if (!fmt) throw new Error('Esse livro não tem arquivo.');
    spawn(bin('ebook-viewer'), [b.files[fmt]], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return true;
  }));

  ipcMain.handle('openFolder', wrap(async (_e, id) => {
    const b = await bookById(id);
    const f = Object.values(b.files)[0];
    if (f) shell.showItemInFolder(f); else shell.openPath(libraryPath());
    return true;
  }));

  ipcMain.handle('pickLibrary', wrap(async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Escolha a pasta da biblioteca do Calibre', properties: ['openDirectory'] });
    if (r.canceled) return null;
    const dir = r.filePaths[0];
    if (!fs.existsSync(path.join(dir, 'metadata.db'))) throw new Error('Essa pasta não é uma biblioteca do Calibre (falta o metadata.db).');
    saveSettings({ ...loadSettings(), library: dir });
    return dir;
  }));
}

// ---------- Janela ----------
function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    title: 'Estante',
    backgroundColor: '#F4F1EA',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  registerIpc(win);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Captura de tela para testes (ESTANTE_SHOT=caminho.png [ESTANTE_SHOT_JS=código a rodar antes])
  if (process.env.ESTANTE_SHOT) {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 1500));
      if (process.env.ESTANTE_SHOT_JS) { await win.webContents.executeJavaScript(process.env.ESTANTE_SHOT_JS); await new Promise(r => setTimeout(r, 700)); }
      win.show(); win.focus(); win.setAlwaysOnTop(true);
      let img;
      for (let i = 0; i < 8; i++) {
        win.webContents.invalidate();
        await new Promise(r => setTimeout(r, 600));
        img = await win.webContents.capturePage();
        if (!img.isEmpty()) break;
      }
      fs.writeFileSync(process.env.ESTANTE_SHOT, img.toPNG());
      app.quit();
    });
  }
  // Avisa a interface quando um Kindle é plugado/desplugado
  let last = null, checking = false;
  detectKindle().then(k => { last = k ? k.label : null; });
  setInterval(async () => {
    if (checking || win.isDestroyed()) return;
    checking = true;
    try {
      const k = await detectKindle();
      const key = k ? k.label : null;
      if (key !== last) { last = key; if (!win.isDestroyed()) win.webContents.send('kindle', k); }
    } finally { checking = false; }
  }, 4000);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
