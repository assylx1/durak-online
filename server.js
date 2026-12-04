// Дурак онлайн-сервері. Сыртқы кітапханасыз, тек Node.js (18+).
// Іске қосу: node server.js   (порт: PORT айнымалысы немесе 3000)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Durak = require('./engine.js');

const PORT = process.env.PORT || 3000;
const PUBLIC = __dirname;
const ALLOWED = new Set(['/index.html', '/engine.js']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

// ---------- статикалық файлдар ----------
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  if (p === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (!ALLOWED.has(p)) { res.writeHead(404); res.end('Not found'); return; }
  const file = path.join(PUBLIC, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- минималды WebSocket ----------
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || !(req.url || '').startsWith('/ws')) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const conn = { socket, alive: true, room: null, seat: -1, closed: false };
  let buf = Buffer.alloc(0);
  let frag = null;

  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) { socket.destroy(); return; }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let payload = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const m = buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3];
      }
      buf = buf.subarray(need);
      if (op === 8) { close(conn); return; }
      if (op === 9) { sendFrame(conn, 0x8a, payload); continue; }
      if (op === 10) { conn.alive = true; continue; }
      if (op === 1 || op === 0) {
        frag = frag ? Buffer.concat([frag, payload]) : payload;
        if (!fin) continue;
        const text = frag.toString('utf8'); frag = null;
        let msg; try { msg = JSON.parse(text); } catch (e) { continue; }
        onMessage(conn, msg);
      }
    }
  });
  socket.on('close', () => close(conn));
  socket.on('error', () => close(conn));
});

function sendFrame(conn, first, payload) {
  if (conn.closed) return;
  const len = payload.length;
  let head;
  if (len < 126) head = Buffer.from([first, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = first; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = first; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  try { conn.socket.write(Buffer.concat([head, payload])); } catch (e) {}
}
const send = (conn, obj) => conn && sendFrame(conn, 0x81, Buffer.from(JSON.stringify(obj)));

function close(conn) {
  if (conn.closed) return;
  conn.closed = true;
  try { conn.socket.destroy(); } catch (e) {}
  const room = conn.room && rooms.get(conn.room);
  if (room && room.conns[conn.seat] === conn) {
    room.conns[conn.seat] = null;
    send(room.conns[1 - conn.seat], { t: 'peer', online: false });
    room.touched = Date.now();
  }
}

// Прокси байланысты үзіп тастамас үшін әр 25 секундта ping
setInterval(() => {
  for (const room of rooms.values()) for (const c of room.conns) {
    if (!c) continue;
    if (!c.alive) { close(c); continue; }
    c.alive = false; sendFrame(c, 0x89, Buffer.alloc(0));
  }
}, 25000);

// ---------- бөлмелер ----------
const rooms = new Map();
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  let c;
  do { c = Array.from({ length: 5 }, () => ALPH[crypto.randomInt(ALPH.length)]).join(''); } while (rooms.has(c));
  return c;
}

function broadcast(room) {
  for (let s = 0; s < 2; s++) {
    const c = room.conns[s];
    if (!c) continue;
    send(c, {
      t: 'state',
      view: room.game ? Durak.view(room.game, s) : null,
      names: [room.names[s], room.names[1 - s]],
      peerOnline: !!room.conns[1 - s],
      code: room.code,
      score: [room.score[s], room.score[1 - s]]
    });
  }
}

function seatInto(room, seat, conn, name) {
  const old = room.conns[seat];
  if (old && old !== conn) { old.room = null; close(old); }
  room.conns[seat] = conn;
  conn.room = room.code; conn.seat = seat;
  if (name) room.names[seat] = String(name).slice(0, 32);
  room.touched = Date.now();
  send(conn, { t: 'joined', code: room.code, seat, token: room.tokens[seat] });
  send(room.conns[1 - seat], { t: 'peer', online: true });
}

function onMessage(conn, msg) {
  if (msg.t === 'create') {
    const code = newCode();
    const room = {
      code, conns: [null, null], names: ['Ойыншы 1', 'Ойыншы 2'],
      tokens: [crypto.randomUUID(), crypto.randomUUID()], game: null, score: [0, 0], touched: Date.now()
    };
    rooms.set(code, room);
    seatInto(room, 0, conn, msg.name);
    broadcast(room);
    return;
  }
  if (msg.t === 'join') {
    const room = rooms.get(String(msg.code || '').toUpperCase().trim());
    if (!room) { send(conn, { t: 'error', msg: 'Мұндай бөлме табылмады' }); return; }
    // Токен сәйкес келсе — өз орнына қайта қосылады, әйтпесе бос орынға отырады
    let seat = msg.token ? room.tokens.indexOf(msg.token) : -1;
    if (seat < 0) seat = !room.conns[1] ? 1 : !room.conns[0] ? 0 : -1;
    if (seat < 0) { send(conn, { t: 'error', msg: 'Бөлме толы' }); return; }
    seatInto(room, seat, conn, msg.name);
    if (!room.game && room.conns[0] && room.conns[1]) room.game = Durak.createGame();
    broadcast(room);
    return;
  }
  const room = conn.room && rooms.get(conn.room);
  if (!room) return;
  if (msg.t === 'restart') {
    if (room.game && !room.game.over) return;
    if (!room.conns[0] || !room.conns[1]) return;
    room.game = Durak.createGame();
    broadcast(room);
    return;
  }
  if (msg.t === 'action' && room.game) {
    const err = Durak.apply(room.game, conn.seat, msg.action || {});
    if (err) { send(conn, { t: 'error', msg: err }); return; }
    if (room.game.over && !room.game.counted) {
      room.game.counted = true;
      const w = room.game.over.winner;
      if (w >= 0) room.score[w]++;
    }
    room.touched = Date.now();
    broadcast(room);
  }
}

// Ескі бөлмелерді тазалау (2 сағат әрекетсіз)
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (!room.conns[0] && !room.conns[1] && now - room.touched > 2 * 3600e3) rooms.delete(code);
  }
}, 600e3);

server.listen(PORT, () => console.log('Дурак сервері іске қосылды: http://localhost:' + PORT));
