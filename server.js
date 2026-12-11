// Photo Sorter — local server, no dependencies.
// Folder layout (all next to this app folder):
//   Photos/              working copy of the photos (the pendrive stays untouched as a backup)
//   Removed Photos/      where "remove" photos go when someone presses "Finish for today"
//   sort-database.json   every decision, saved after each swipe
// Run:  node server.js   then open http://localhost:5177

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const PHOTOS = path.join(ROOT, 'Photos');
const REMOVED = path.join(ROOT, 'Removed Photos');
const DB_FILE = path.join(ROOT, 'sort-database.json');
const PORT = Number(process.env.PORT) || 5177;
const HOST = process.env.HOST || '127.0.0.1';      // 0.0.0.0 inside Docker = reachable on the home network
const TTS_URL = process.env.TTS_URL || '';          // Hindi voice service (Piper), set inside Docker
const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp']);
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp' };

if (!fs.existsSync(PHOTOS)) { console.error('Photos folder not found: ' + PHOTOS); process.exit(1); }

// ---------- database ----------
// pending:  decisions made since the last "Finish for today" (can be undone one by one)
// stack:    order of pending decisions, for the Go back button
// final:    rel -> 'keep' | 'removed'   (decisions already finished)
// moved:    rel -> absolute path in Removed Photos
// batches:  each "Finish for today", newest last, so it can be undone
let db = { version: 1, pending: {}, stack: [], final: {}, moved: {}, batches: [] };
if (fs.existsSync(DB_FILE)) db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, DB_FILE);
}
// daily backup of the database, just in case
function backupDb() {
  if (!fs.existsSync(DB_FILE)) return;
  const dir = path.join(ROOT, 'database backups');
  fs.mkdirSync(dir, { recursive: true });
  const day = new Date().toISOString().slice(0, 10);
  const f = path.join(dir, `sort-database ${day}.json`);
  if (!fs.existsSync(f)) fs.copyFileSync(DB_FILE, f);
}
backupDb();

function scan() {
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (IMG_EXT.has(path.extname(e.name).toLowerCase())) out.push(path.relative(PHOTOS, full).split(path.sep).join('/'));
    }
  })(PHOTOS);
  return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
let present = scan();

function state() {
  const unsorted = present.filter(p => !db.pending[p] && !db.final[p]);
  let keep = 0, removed = 0;
  for (const v of Object.values(db.final)) v === 'keep' ? keep++ : removed++;
  const pending = db.stack.map(p => ({ p, d: db.pending[p] }));
  const last = db.batches[db.batches.length - 1];
  return {
    total: unsorted.length + pending.length + keep + removed,
    unsorted, pending,
    done: { keep, removed },
    lastFinish: last ? { at: last.at, removed: last.removed.length, kept: last.kept.length } : null,
    folders: { photos: PHOTOS, removed: REMOVED },
  };
}

function fileFor(rel) {
  if (db.final[rel] === 'removed' && db.moved[rel]) return db.moved[rel];
  return path.join(PHOTOS, ...rel.split('/'));
}
function uniqueDest(dest) {
  if (!fs.existsSync(dest)) return dest;
  const ext = path.extname(dest), base = dest.slice(0, -ext.length);
  for (let i = 1; ; i++) { const p = `${base} (${i})${ext}`; if (!fs.existsSync(p)) return p; }
}

// ---------- actions ----------
const actions = {
  decide({ p, d }) {
    if (!present.includes(p) || db.final[p] || db.pending[p]) throw new Error('photo not available');
    if (d !== 'keep' && d !== 'remove') throw new Error('bad decision');
    db.pending[p] = d; db.stack.push(p);
  },
  undo() {
    const p = db.stack.pop();
    if (!p) throw new Error('nothing to undo');
    delete db.pending[p];
    return { p };
  },
  toggle({ p }) {
    if (!db.pending[p]) throw new Error('not a pending photo');
    db.pending[p] = db.pending[p] === 'remove' ? 'keep' : 'remove';
  },
  finish() {
    const batch = { at: new Date().toISOString(), removed: [], kept: [], failed: [] };
    for (const p of db.stack) {
      if (db.pending[p] === 'keep') { db.final[p] = 'keep'; batch.kept.push(p); continue; }
      const src = path.join(PHOTOS, ...p.split('/'));
      const dest = uniqueDest(path.join(REMOVED, ...p.split('/')));
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.renameSync(src, dest);
        db.final[p] = 'removed'; db.moved[p] = dest; batch.removed.push(p);
      } catch (e) { batch.failed.push({ p, error: e.message }); continue; }
    }
    // anything that failed stays pending so nothing is lost
    const failedSet = new Set(batch.failed.map(f => f.p));
    for (const p of db.stack) if (!failedSet.has(p)) delete db.pending[p];
    db.stack = db.stack.filter(p => failedSet.has(p));
    db.batches.push({ at: batch.at, removed: batch.removed, kept: batch.kept });
    return { removed: batch.removed.length, kept: batch.kept.length, failed: batch.failed };
  },
  undoFinish() {
    const batch = db.batches.pop();
    if (!batch) throw new Error('nothing to undo');
    const failed = [];
    // put the batch back as pending decisions, in their original order, so it can be reviewed again
    const restored = [];
    for (const p of [...batch.kept, ...batch.removed]) {
      if (db.final[p] === 'removed') {
        const from = db.moved[p], to = path.join(PHOTOS, ...p.split('/'));
        try {
          if (fs.existsSync(to)) throw new Error('a photo with this name is already back in Photos');
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.renameSync(from, to);
          delete db.moved[p];
        } catch (e) { failed.push({ p, error: e.message }); continue; }
        db.pending[p] = 'remove';
      } else db.pending[p] = 'keep';
      delete db.final[p];
      restored.push(p);
    }
    restored.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    db.stack = [...restored, ...db.stack];
    if (failed.length) db.batches.push({ at: batch.at, removed: failed.map(f => f.p), kept: [] });
    return { restored: restored.length, failed };
  },
};

// ---------- http ----------
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/') return send(res, 200, fs.readFileSync(path.join(__dirname, 'index.html')), 'text/html; charset=utf-8');
  if (req.method === 'GET' && url.pathname === '/api/state') { present = scan(); return send(res, 200, state()); }
  if (req.method === 'GET' && url.pathname === '/api/config') return send(res, 200, { tts: !!TTS_URL });
  if (req.method === 'GET' && url.pathname === '/tts') {
    if (!TTS_URL) return send(res, 404, { error: 'no voice service' });
    const t = (url.searchParams.get('t') || '').slice(0, 600);
    const who = (req.socket.remoteAddress || '').replace('::ffff:', '');
    const ua = /iPhone|iPad/.test(req.headers['user-agent'] || '') ? 'iPhone/iPad' : /Android/.test(req.headers['user-agent'] || '') ? 'Android' : 'computer';
    const up = http.get(TTS_URL + '/tts?t=' + encodeURIComponent(t), r => {
      console.log(`voice ${r.statusCode} -> ${who} (${ua}): ${t.slice(0, 30)}`);
      res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'audio/wav', 'Cache-Control': 'max-age=86400' });
      r.pipe(res);
    });
    up.on('error', () => send(res, 503, { error: 'voice service not ready' }));
    return;
  }
  if (req.method === 'GET' && url.pathname === '/img') {
    const rel = url.searchParams.get('p');
    if (!present.includes(rel) && !db.moved[rel]) return send(res, 404, { error: 'not found' });
    const full = fileFor(rel);
    return fs.stat(full, (err, st) => {
      if (err) return send(res, 404, { error: 'missing' });
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'max-age=600' });
      fs.createReadStream(full).pipe(res);
    });
  }
  const m = url.pathname.match(/^\/api\/(\w+)$/);
  if (req.method === 'POST' && m && actions[m[1]]) {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try {
        const result = actions[m[1]](body ? JSON.parse(body) : {}) || {};
        saveDb();
        if (m[1] === 'finish' || m[1] === 'undoFinish') { present = scan(); console.log(m[1], JSON.stringify(result)); }
        send(res, 200, Object.assign({ ok: true }, result));
      } catch (e) { send(res, 400, { ok: false, error: e.message }); }
    });
    return;
  }
  send(res, 404, { error: 'not found' });
}).listen(PORT, HOST, () => {
  console.log(`Photo Sorter is running. Open http://localhost:${PORT}`);
  console.log(`Photos: ${PHOTOS} (${present.length})`);
  console.log('Keep this window open while sorting. Close it when you are done.');
});
