// Дурак онлайн-сервері: 2–6 ойыншы, переводной, ставка, таймер, MySQL.
// Айнымалылар: PORT, DATABASE_URL (mysql://...), BOT_TOKEN, TURN_SECONDS
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Durak = require('./engine.js');
const createStore = require('./storage.js');

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const TURN_MS = (Number(process.env.TURN_SECONDS) || 30) * 1000;
const BETS = [50, 100, 200, 500];
const HOLD_MS = 1500; // бито/алғаннан кейін карталар үстелде тұратын уақыт
const store = createStore();

// ---------- статикалық файлдар ----------
const FILES = { '/index.html': 'text/html; charset=utf-8', '/engine.js': 'application/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = (req.url || '/').split('?')[0];
  if (p === '/') p = '/index.html';
  if (p === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (!FILES[p]) { res.writeHead(404); res.end('Not found'); return; }
  fs.readFile(path.join(__dirname, p), (err, data) => {
    if (err) { res.writeHead(500); res.end(); return; }
    res.writeHead(200, { 'Content-Type': FILES[p], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- Telegram initData тексеру ----------
function verifyInitData(initData) {
  try {
    const params = new URLSearchParams(initData || '');
    const userRaw = params.get('user');
    if (!userRaw) return null;
    const u = JSON.parse(userRaw);
    if (BOT_TOKEN) {
      const hash = params.get('hash');
      params.delete('hash');
      const dcs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n');
      const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
      const calc = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
      if (!hash || calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) return null;
      const age = Date.now() / 1000 - Number(params.get('auth_date') || 0);
      if (age > 7 * 86400) return null;
    }
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Ойыншы';
    return { id: Number(u.id), name: name.slice(0, 40), username: u.username || null, guest: false };
  } catch (e) { return null; }
}

// ---------- минималды WebSocket ----------
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || !(req.url || '').startsWith('/ws')) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const conn = { socket, alive: true, closed: false, user: null, room: null };
  conns.add(conn);
  let buf = Buffer.alloc(0), frag = null;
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
        Promise.resolve(onMessage(conn, msg)).catch(e => { console.error('handler', e); send(conn, { t: 'error', msg: 'Сервер қатесі' }); });
      }
    }
  });
  socket.on('close', () => close(conn));
  socket.on('error', () => close(conn));
});

const conns = new Set();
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
  conn.closed = true; conns.delete(conn);
  try { conn.socket.destroy(); } catch (e) {}
  const room = conn.room && rooms.get(conn.room);
  if (!room) return;
  const seat = room.seats.find(s => s.conn === conn);
  if (!seat) return;
  seat.conn = null;
  if (!room.game) room.seats = room.seats.filter(s => s !== seat); // ойын басталмаса — орынды босатады
  if (!room.seats.length) { clearTimeout(room.timer); rooms.delete(room.code); return; }
  if (room.host === seat.user.id && !room.seats.includes(seat)) room.host = room.seats[0].user.id;
  if (!room.seats.some(s => s.conn)) room.touched = Date.now();
  broadcast(room);
}

setInterval(() => {
  for (const c of conns) {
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
const needCoins = room => room.bet * (room.max - 1);

async function balanceOf(user) {
  if (user.guest) return null;
  const p = await store.getPlayer(user.id);
  return p ? p.coins : null;
}

function roomInfo(room) {
  return {
    code: room.code, max: room.max, bet: room.bet, host: room.host, transfer: room.transfer,
    players: room.seats.map(s => ({ id: s.user.id, name: s.user.name, online: !!s.conn, coins: s.coins }))
  };
}

function broadcast(room) {
  const info = roomInfo(room);
  const timeLeft = room.deadline ? Math.max(0, room.deadline - Date.now()) : null;
  room.seats.forEach((s, i) => {
    if (!s.conn) return;
    send(s.conn, {
      t: 'state', room: info, seat: i,
      view: room.game ? Durak.view(room.game, i) : null,
      timeLeft, turnMs: TURN_MS, result: room.result || null
    });
  });
}

function schedule(room) {
  clearTimeout(room.timer);
  room.deadline = null;
  const g = room.game;
  if (!g || g.over) return;
  if (g.closing != null) {
    // Бәрі көріп үлгеруі үшін кідіріс
    room.timer = setTimeout(() => {
      if (room.game !== g || g.closing == null) return;
      Durak.closeRound(g);
      afterChange(room);
    }, HOLD_MS);
    return;
  }
  const seq = g.seq;
  room.deadline = Date.now() + TURN_MS;
  room.timer = setTimeout(() => {
    if (room.game !== g || g.over || g.seq !== seq) return;
    Durak.timeout(g);
    afterChange(room);
  }, TURN_MS + 200);
}

function afterChange(room) {
  const g = room.game;
  if (g && g.over && !g.settled) {
    g.settled = true;
    finishGame(room).catch(e => console.error('settle', e));
  }
  schedule(room);
  broadcast(room);
}

async function finishGame(room) {
  const g = room.game;
  const durakSeat = g.over.durak;
  const ids = room.seats.filter(s => !s.user.guest).map(s => s.user.id);
  const durakId = durakSeat >= 0 ? room.seats[durakSeat].user.id : null;
  const before = {};
  room.seats.forEach(s => { before[s.user.id] = s.coins; });
  let after = {};
  if (ids.length) after = await store.settle({ room: room.code, bet: room.bet, ids, durakId });
  room.result = {
    durak: durakSeat,
    deltas: room.seats.map(s => (after[s.user.id] != null && before[s.user.id] != null ? after[s.user.id] - before[s.user.id] : 0))
  };
  room.seats.forEach(s => { if (after[s.user.id] != null) { s.coins = after[s.user.id]; if (s.conn) send(s.conn, { t: 'me', coins: s.coins }); } });
  broadcast(room);
}

function startGame(room) {
  room.game = Durak.createGame(room.seats.length, { transfer: room.transfer, hold: true });
  room.result = null;
  afterChange(room);
}

async function onMessage(conn, msg) {
  if (msg.t === 'hello') {
    let user = verifyInitData(msg.initData);
    if (!user) {
      const gid = String(msg.guestId || '').replace(/[^a-z0-9]/gi, '').slice(0, 16) || crypto.randomBytes(6).toString('hex');
      user = { id: 'g' + gid, name: String(msg.name || 'Қонақ').slice(0, 24), guest: true };
    }
    conn.user = user;
    let coins = null, stats = null;
    if (!user.guest) {
      try { const p = await store.upsertPlayer(user); coins = p.coins; stats = { games: p.games, wins: p.wins, losses: p.losses }; }
      catch (e) { console.error('db', e.message); }
    }
    send(conn, { t: 'me', id: user.id, name: user.name, guest: user.guest, coins, stats, bets: BETS });
    return;
  }
  if (!conn.user) { send(conn, { t: 'error', msg: 'Алдымен кіріңіз' }); return; }
  const user = conn.user;

  if (msg.t === 'top') {
    try { send(conn, { t: 'top', list: await store.top(10) }); } catch (e) { send(conn, { t: 'top', list: [] }); }
    return;
  }

  if (msg.t === 'create') {
    const max = Math.max(2, Math.min(6, msg.max | 0));
    const bet = BETS.includes(msg.bet | 0) ? (msg.bet | 0) : BETS[1];
    const transfer = msg.transfer !== false;
    if (bet > 0 && user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
    const coins = await balanceOf(user);
    if (bet > 0 && (coins == null || coins < bet * (max - 1))) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: кемінде ${bet * (max - 1)} ₸ керек` }); return; }
    leaveRoom(conn);
    const code = newCode();
    const room = { code, max, bet, transfer, host: user.id, seats: [], game: null, result: null, touched: Date.now() };
    rooms.set(code, room);
    room.seats.push({ user, conn, coins });
    conn.room = code;
    send(conn, { t: 'joined', code });
    broadcast(room);
    return;
  }

  if (msg.t === 'join') {
    const room = rooms.get(String(msg.code || '').toUpperCase().trim());
    if (!room) { send(conn, { t: 'error', msg: 'Мұндай бөлме табылмады' }); return; }
    const mine = room.seats.find(s => s.user.id === user.id);
    if (mine) {
      if (mine.conn && mine.conn !== conn) { mine.conn.room = null; send(mine.conn, { t: 'error', msg: 'Басқа құрылғыдан кірдіңіз' }); }
      leaveRoom(conn, room.code);
      mine.conn = conn; mine.user = user; conn.room = room.code;
      send(conn, { t: 'joined', code: room.code });
      broadcast(room);
      return;
    }
    if (room.game && !room.game.over) { send(conn, { t: 'error', msg: 'Ойын басталып кетті' }); return; }
    if (room.seats.length >= room.max) { send(conn, { t: 'error', msg: 'Бөлме толы' }); return; }
    if (room.bet > 0 && user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
    const coins = await balanceOf(user);
    if (room.bet > 0 && (coins == null || coins < needCoins(room))) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: кемінде ${needCoins(room)} ₸ керек` }); return; }
    leaveRoom(conn, room.code);
    room.seats.push({ user, conn, coins });
    conn.room = room.code;
    send(conn, { t: 'joined', code: room.code });
    if (!room.game && room.seats.length === room.max) startGame(room);
    else broadcast(room);
    return;
  }

  const room = conn.room && rooms.get(conn.room);
  if (!room) return;
  const seatIdx = room.seats.findIndex(s => s.conn === conn);
  if (seatIdx < 0) return;

  if (msg.t === 'leave') { leaveRoom(conn); send(conn, { t: 'left' }); return; }

  if (msg.t === 'start') {
    if (room.host !== user.id || (room.game && !room.game.over)) return;
    // Желіде жоқтарды шығарып, қайта бастау
    room.seats = room.seats.filter(s => s.conn);
    if (room.seats.length < 2) { send(conn, { t: 'error', msg: 'Кемінде 2 ойыншы керек' }); return; }
    if (room.bet > 0) {
      for (const s of room.seats) {
        const c = await balanceOf(s.user);
        s.coins = c;
        if (c == null || c < room.bet * (room.seats.length - 1)) { send(conn, { t: 'error', msg: `${s.user.name}: балансы жетпейді` }); broadcast(room); return; }
      }
    }
    startGame(room);
    return;
  }

  if (msg.t === 'action' && room.game) {
    const err = Durak.apply(room.game, seatIdx, msg.action || {});
    if (err) { send(conn, { t: 'error', msg: err }); return; }
    room.touched = Date.now();
    afterChange(room);
  }
}

function leaveRoom(conn, exceptCode) {
  const code = conn.room;
  if (!code || code === exceptCode) return;
  conn.room = null;
  const room = rooms.get(code);
  if (!room) return;
  const seat = room.seats.find(s => s.conn === conn);
  if (!seat) return;
  if (room.game && !room.game.over) seat.conn = null; // ойын жүріп жатса — орны қалады, таймер жүреді
  else room.seats = room.seats.filter(s => s !== seat);
  if (room.host === conn.user.id && room.seats.length) {
    const next = room.seats.find(s => s.conn) || room.seats[0];
    room.host = next.user.id;
  }
  if (!room.seats.length) { clearTimeout(room.timer); rooms.delete(code); return; }
  broadcast(room);
}

// Ескі бөлмелерді тазалау
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (!room.seats.some(s => s.conn) && now - room.touched > 30 * 60e3) { clearTimeout(room.timer); rooms.delete(code); }
  }
}, 60e3);

store.init()
  .then(() => console.log('Деректер қоры дайын:', store.kind))
  .catch(e => console.error('Деректер қорына қосылу қатесі:', e.message))
  .finally(() => server.listen(PORT, () => console.log('Дурак сервері іске қосылды: http://localhost:' + PORT, BOT_TOKEN ? '(Telegram тексеру қосулы)' : '(BOT_TOKEN жоқ — тексерусіз)')));
