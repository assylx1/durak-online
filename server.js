// Дурак онлайн-сервері: 2–6 ойыншы, переводной/шулер, ставка, таймер, MySQL.
// Айнымалылар: PORT, DATABASE_URL (mysql://...), BOT_TOKEN, ADMIN_IDS, RENDER_EXTERNAL_URL
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Durak = require('./engine.js');
const createStore = require('./storage.js');
const createBot = require('./bot.js');
const SHOP = require('./shop.js');

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const BETS = [50, 100, 200, 500, 1000, 5000, 10000];   // 5000+ — тек VIP үстелдер
const BET_MIN = 10, BET_MAX = 100000;      // өз ставкасын жазғанда
const TURNS = [15, 30, 60];                // жүріс уақыты, секунд
const HOLD_MS = 1500;                      // бито/алғаннан кейін карталар үстелде тұратын уақыт
const HOLD_CHEAT_MS = 3000;                // шулерде «Алдады!» деп үлгеру үшін ұзағырақ
const EMOTES = 12, VIP_EMOTES = 4;          // соңғы 4 смайлик — тек VIP
// Әкімшілер: Telegram id (үтірмен). Ортаның айнымалысы болмаса — бот иесі.
const ADMIN_IDS = new Set(String(process.env.ADMIN_IDS || '7251910412').split(',').map(x => Number(x.trim())).filter(Boolean));
const isAdmin = u => !!u && !u.guest && ADMIN_IDS.has(Number(u.id));
const store = createStore();
const SELF_URL = (process.env.RENDER_EXTERNAL_URL || process.env.SELF_URL || '').replace(/\/$/, '');
const isVipTs = ts => Number(ts || 0) > Date.now();
const isVip = u => !!u && isVipTs(u.vipUntil);
// Қазақстан уақыты бойынша бүгінгі күн (UTC+5)
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

// ---------- статикалық файлдар ----------
const FILES = { '/index.html': 'text/html; charset=utf-8', '/engine.js': 'application/javascript; charset=utf-8', '/icon.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = (req.url || '/').split('?')[0];
  if (p === '/') p = '/index.html';
  if (p === '/health') { res.writeHead(200); res.end('ok'); return; }
  // Telegram webhook
  if (bot.enabled && p === bot.path && req.method === 'POST') {
    if (req.headers['x-telegram-bot-api-secret-token'] !== bot.secret) { res.writeHead(403); res.end(); return; }
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      res.writeHead(200); res.end('ok');
      let u; try { u = JSON.parse(body); } catch (e) { return; }
      Promise.resolve(bot.handle(u)).catch(e => console.error('[bot] handle', e));
    });
    return;
  }
  if (!FILES[p]) { res.writeHead(404); res.end('Not found'); return; }
  fs.readFile(path.join(__dirname, p), (err, data) => {
    if (err) { res.writeHead(500); res.end(); return; }
    res.writeHead(200, { 'Content-Type': FILES[p], 'Cache-Control': p === '/icon.jpg' ? 'public, max-age=86400' : 'no-cache' });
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
    const photo = /^https:\/\//.test(u.photo_url || '') ? u.photo_url : null;
    return { id: Number(u.id), name: name.slice(0, 40), username: u.username || null, photo, guest: false, startParam: params.get('start_param') || '' };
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
  if (conn.talking) room.seats.forEach(s => s.conn && send(s.conn, { t: 'vc_state', seat: room.seats.indexOf(seat), on: false }));
  if (!room.seats.length && !room.group) { clearTimeout(room.timer); rooms.delete(room.code); return; }
  if (!room.seats.length) { room.touched = Date.now(); syncGroup(room); return; }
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

// Бөлме иесі отырмаса (топта ашылған бөлме) — бірінші отырған ойыншы басқарады
function hostOf(room) {
  if (room.seats.some(s => s.user.id === room.host)) return room.host;
  return room.seats.length ? room.seats[0].user.id : room.host;
}
function roomInfo(room) {
  return {
    code: room.code, max: room.max, bet: room.bet, host: hostOf(room), transfer: room.transfer,
    cheat: room.cheat, deck: room.deck, turn: room.turnMs / 1000, vipOnly: !!room.vipOnly, group: room.group ? room.group.title || '' : null,
    players: room.seats.map(s => ({ id: s.user.id, name: s.user.name, photo: s.user.photo || null, online: !!s.conn, coins: s.coins, vip: isVip(s.user) }))
  };
}
function lobbyInfo(room) {
  const g = room.game;
  let durak = null, winners = null;
  if (g && g.over) {
    if (g.over.durak >= 0 && room.seats[g.over.durak]) durak = room.seats[g.over.durak].user.name;
    if (room.result && room.result.deltas) winners = room.seats.map((s, i) => room.result.deltas[i] > 0 ? `${s.user.name} +${room.result.deltas[i]} ₸` : null).filter(Boolean).join(', ') || null;
  }
  return { code: room.code, bet: room.bet, max: room.max, transfer: room.transfer, cheat: room.cheat,
    players: room.seats.map(s => ({ name: s.user.name, vip: isVip(s.user) })),
    state: g ? (g.over ? 'over' : 'playing') : 'lobby', durak, winners };
}
function syncGroup(room) {
  if (!room.group) return;
  const sig = JSON.stringify(lobbyInfo(room));
  if (sig === room.group.sig) return;
  room.group.sig = sig;
  bot.updateLobby(room);
}
// Ашық бөлмелер тізімі (әлі басталмаған, бос орны бар)
function openRooms() {
  const list = [];
  for (const r of rooms.values()) {
    if (r.game || r.seats.length >= r.max || !r.seats.some(s => s.conn)) continue;
    const host = r.seats.find(s => s.user.id === r.host) || r.seats[0];
    list.push({ code: r.code, host: host.user.name, hostVip: isVip(host.user), players: r.seats.length, max: r.max, bet: r.bet, transfer: r.transfer, cheat: r.cheat, deck: r.deck, turn: r.turnMs / 1000, vipOnly: !!r.vipOnly });
  }
  return list.sort((a, b) => (b.vipOnly - a.vipOnly) || (b.players - a.players)).slice(0, 30);
}

function broadcast(room) {
  syncGroup(room);
  const info = roomInfo(room);
  const timeLeft = room.deadline ? Math.max(0, room.deadline - Date.now()) : null;
  room.seats.forEach((s, i) => {
    if (!s.conn) return;
    send(s.conn, {
      t: 'state', room: info, seat: i,
      view: room.game ? Durak.view(room.game, i) : null,
      timeLeft, turnMs: room.turnMs, result: room.result || null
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
    }, g.cheatOn ? HOLD_CHEAT_MS : HOLD_MS);
    return;
  }
  const seq = g.seq;
  room.deadline = Date.now() + room.turnMs;
  room.timer = setTimeout(() => {
    if (room.game !== g || g.over || g.seq !== seq) return;
    Durak.timeout(g);
    afterChange(room);
  }, room.turnMs + 200);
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
  const vipIds = room.seats.filter(s => !s.user.guest && isVip(s.user)).map(s => s.user.id);
  if (ids.length) after = await store.settle({ room: room.code, bet: room.bet, ids, durakId, vipIds, winBonus: SHOP.VIP_WIN_BONUS, lossBack: SHOP.VIP_LOSS_BACK });
  room.result = {
    durak: durakSeat,
    deltas: room.seats.map(s => (after[s.user.id] != null && before[s.user.id] != null ? after[s.user.id] - before[s.user.id] : 0)),
    vip: room.seats.map(s => vipIds.includes(s.user.id))
  };
  for (const s of room.seats) {
    if (after[s.user.id] == null) continue;
    s.coins = after[s.user.id];
    const p = await store.getPlayer(s.user.id).catch(() => null);
    if (s.conn) send(s.conn, p ? { t: 'me', coins: p.coins, stats: { games: p.games, wins: p.wins, losses: p.losses } } : { t: 'me', coins: s.coins });
  }
  broadcast(room);
  if (room.group) bot.announce(room, lobbyInfo(room));
  // Ақшасы таусылғандарға көмек
  for (const s of room.seats) {
    if (s.user.guest || s.coins == null || s.coins >= createStore.RESCUE_BELOW) continue;
    const amt = createStore.RESCUE_AMOUNT * (isVip(s.user) ? SHOP.VIP_RESCUE_MULT : 1);
    const c = await store.rescue(s.user.id, amt).catch(() => null);
    if (c != null) { s.coins = c; if (s.conn) send(s.conn, { t: 'bonus', kind: 'rescue', amount: amt, coins: c }); }
  }
}

function startGame(room) {
  room.game = Durak.createGame(room.seats.length, { transfer: room.transfer, hold: true, deck: room.deck, cheat: room.cheat });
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
    let coins = null, stats = null, daily = false, diamonds = 0, vipTrial = 1;
    const bonuses = [];
    if (!user.guest) {
      try {
        const { player, isNew } = await store.upsertPlayer(user);
        let p = player;
        // Шақыру сілтемесі: startapp=ref123 немесе ROOM_123
        const refRaw = String(msg.ref || '').match(/^\d{3,15}$/) ? msg.ref : ((user.startParam || '').match(/(?:^ref|_)(\d{3,15})$/) || [])[1];
        const refId = Number(refRaw);
        if (isNew && refId && refId !== user.id && await store.referral(user.id, refId, SHOP.REF_DIAMONDS)) {
          p = await store.getPlayer(user.id);
          bonuses.push({ kind: 'ref', amount: createStore.REF_BONUS, coins: p.coins, dia: SHOP.REF_DIAMONDS });
          for (const c of conns) if (c.user && c.user.id === refId) {
            const rp = await store.getPlayer(refId);
            send(c, { t: 'bonus', kind: 'refby', amount: createStore.REF_BONUS, coins: rp.coins, name: user.name, dia: SHOP.REF_DIAMONDS });
            send(c, { t: 'me', diamonds: rp.diamonds });
          }
        }
        user.vipUntil = Number(p.vip_until || 0);
        if (p.coins < createStore.RESCUE_BELOW) {
          const amt = createStore.RESCUE_AMOUNT * (isVip(user) ? SHOP.VIP_RESCUE_MULT : 1);
          const c = await store.rescue(user.id, amt);
          if (c != null) { p.coins = c; bonuses.push({ kind: 'rescue', amount: amt, coins: c }); }
        }
        coins = p.coins; stats = { games: p.games, wins: p.wins, losses: p.losses };
        daily = p.last_daily !== today();
        diamonds = p.diamonds; vipTrial = Number(p.vip_trial || 0);
      } catch (e) { console.error('db', e.message); }
    }
    send(conn, { t: 'me', id: user.id, name: user.name, photo: user.photo || null, guest: user.guest, coins, stats, bets: BETS, turns: TURNS, daily, admin: isAdmin(user),
      dailyAmount: createStore.DAILY_BONUS * (isVip(user) ? SHOP.VIP_DAILY_MULT : 1), refBonus: createStore.REF_BONUS,
      diamonds, vipUntil: user.vipUntil || 0, vipTrial, shop: { packs: SHOP.PACKS, vip: SHOP.VIP_PLANS, rate: SHOP.EXCHANGE_RATE, trialDays: SHOP.VIP_TRIAL_DAYS, dailyDia: SHOP.DAILY_DIAMONDS, refDia: SHOP.REF_DIAMONDS, dailyMult: SHOP.VIP_DAILY_MULT, rescueMult: SHOP.VIP_RESCUE_MULT, winBonus: SHOP.VIP_WIN_BONUS, lossBack: SHOP.VIP_LOSS_BACK, betFrom: SHOP.VIP_BET_FROM }, bot: bot.username || null });
    bonuses.forEach(b => send(conn, { t: 'bonus', ...b }));
    return;
  }
  if (!conn.user) { send(conn, { t: 'error', msg: 'Алдымен кіріңіз' }); return; }
  const user = conn.user;

  if (msg.t === 'top') {
    const friends = msg.scope === 'friends' && !user.guest;
    try {
      const list = await store.top(10, friends ? user.id : null);
      let mine = null;
      if (!friends && !user.guest && !list.some(p => p.id === user.id)) {
        const [rank, p] = await Promise.all([store.rank(user.id), store.getPlayer(user.id)]);
        if (rank && p) mine = { rank, id: user.id, name: p.name, photo: p.photo, coins: p.coins, wins: p.wins, vip_until: p.vip_until };
      }
      send(conn, { t: 'top', scope: friends ? 'friends' : 'all', list, mine });
    }
    catch (e) { send(conn, { t: 'top', scope: msg.scope, list: [] }); }
    return;
  }
  if (msg.t === 'rooms') { send(conn, { t: 'rooms', list: openRooms() }); return; }
  if (msg.t === 'daily') {
    if (user.guest) return;
    const amt = createStore.DAILY_BONUS * (isVip(user) ? SHOP.VIP_DAILY_MULT : 1);
    const c = await store.claimDaily(user.id, today(), amt, SHOP.DAILY_DIAMONDS);
    if (c == null) { send(conn, { t: 'error', msg: 'Бүгінгі бонусты алып қойдыңыз. Ертең келіңіз!' }); send(conn, { t: 'me', daily: false }); return; }
    const pd = await store.getPlayer(user.id);
    send(conn, { t: 'me', coins: c, daily: false, diamonds: pd ? pd.diamonds : undefined });
    send(conn, { t: 'bonus', kind: 'daily', amount: amt, coins: c, dia: SHOP.DAILY_DIAMONDS });
    return;
  }
  // ---------- дүкен ----------
  if (msg.t === 'buy') {
    if (user.guest) return;
    if (!bot.enabled) { send(conn, { t: 'error', msg: 'Төлем әзірге қосылмаған' }); return; }
    const link = await bot.createInvoiceLink(user.id, String(msg.pack || ''), msg.lang);
    if (!link) { send(conn, { t: 'error', msg: 'Төлем сілтемесін жасау мүмкін болмады' }); return; }
    send(conn, { t: 'invoice', link, pack: msg.pack });
    return;
  }
  if (msg.t === 'vip_buy') {
    if (user.guest) return;
    const plan = SHOP.VIP_PLANS.find(v => v.id === msg.plan);
    if (!plan) return;
    // VIP тек алмазбен сатылады
    const r = await store.buyVip(user.id, plan.cost, plan.days, 'diamonds');
    if (!r) { send(conn, { t: 'error', msg: 'Алмаз жетпейді' }); return; }
    setVip(user.id, r.vip_until);
    pushMe(user.id, { diamonds: r.diamonds, coins: r.coins, vipUntil: r.vip_until, dailyAmount: createStore.DAILY_BONUS * SHOP.VIP_DAILY_MULT });
    send(conn, { t: 'bonus', kind: 'vip', amount: plan.days, coins: null });
    return;
  }
  if (msg.t === 'vip_trial') {
    if (user.guest || !(SHOP.VIP_TRIAL_DAYS > 0)) return;
    const r = await store.trialVip(user.id, SHOP.VIP_TRIAL_DAYS);
    if (!r) { send(conn, { t: 'error', msg: 'Тегін VIP бұрын алынған' }); pushMe(user.id, { vipTrial: 1 }); return; }
    setVip(user.id, r.vip_until);
    pushMe(user.id, { vipUntil: r.vip_until, vipTrial: 1, dailyAmount: createStore.DAILY_BONUS * SHOP.VIP_DAILY_MULT });
    send(conn, { t: 'bonus', kind: 'vip', amount: SHOP.VIP_TRIAL_DAYS, coins: null });
    return;
  }
  if (msg.t === 'exchange') {
    if (user.guest) return;
    const d = Math.trunc(Number(msg.diamonds));
    if (!(d > 0 && d <= 1000000)) { send(conn, { t: 'error', msg: 'Соманы дұрыс жазыңыз' }); return; }
    const r = await store.exchange(user.id, d, SHOP.EXCHANGE_RATE);
    if (!r) { send(conn, { t: 'error', msg: 'Алмаз жетпейді' }); return; }
    pushMe(user.id, { diamonds: r.diamonds, coins: r.coins });
    send(conn, { t: 'bonus', kind: 'exchange', amount: d * SHOP.EXCHANGE_RATE, coins: r.coins });
    return;
  }
  if (msg.t === 'profile') {
    if (user.guest) { send(conn, { t: 'profile', data: null }); return; }
    send(conn, { t: 'profile', data: await store.profile(user.id) });
    return;
  }
  // ---------- әкімші ----------
  if (msg.t && msg.t.startsWith('admin')) {
    if (!isAdmin(user)) { send(conn, { t: 'error', msg: 'Рұқсат жоқ' }); return; }
    if (msg.t === 'admin_stats') {
      send(conn, { t: 'admin_stats', stats: { ...(await store.adminStats(today())), online: conns.size, rooms: rooms.size, playing: [...rooms.values()].filter(r => r.game && !r.game.over).length } });
    } else if (msg.t === 'admin_search') {
      send(conn, { t: 'admin_list', list: await store.adminSearch(msg.q) });
    } else if (msg.t === 'admin_coins') {
      const id = Number(msg.id), delta = Math.trunc(Number(msg.delta));
      if (!id || !delta || Math.abs(delta) > 10000000) { send(conn, { t: 'error', msg: 'Соманы дұрыс жазыңыз' }); return; }
      const c = await store.adminCoins(id, delta);
      if (c == null) { send(conn, { t: 'error', msg: 'Ойыншы табылмады' }); return; }
      console.log(`[admin] ${user.name} (${user.id}): ${id} ${delta > 0 ? '+' : ''}${delta} → ${c}`);
      send(conn, { t: 'admin_done', id, coins: c });
      for (const cc of conns) if (cc.user && cc.user.id === id) send(cc, { t: 'me', coins: c });
      for (const r of rooms.values()) { const s = r.seats.find(x => x.user.id === id); if (s) { s.coins = c; broadcast(r); } }
    } else if (msg.t === 'admin_diamonds') {
      const id = Number(msg.id), delta = Math.trunc(Number(msg.delta));
      if (!id || !delta || Math.abs(delta) > 1000000) { send(conn, { t: 'error', msg: 'Соманы дұрыс жазыңыз' }); return; }
      const d = await store.adminDiamonds(id, delta);
      if (d == null) { send(conn, { t: 'error', msg: 'Ойыншы табылмады' }); return; }
      console.log(`[admin] ${user.name} (${user.id}): ${id} ${delta > 0 ? '+' : ''}${delta}💎 → ${d}`);
      send(conn, { t: 'admin_done', id, diamonds: d });
      pushMe(id, { diamonds: d });
    } else if (msg.t === 'admin_payments') {
      send(conn, { t: 'admin_payments', list: await store.listPayments(30) });
    } else if (msg.t === 'admin_refund') {
      const r = await bot.refund(String(msg.charge || ''));
      if (r.error) { send(conn, { t: 'error', msg: r.error }); return; }
      console.log(`[admin] refund ${msg.charge} → ${r.id}`);
      pushMe(r.id, { diamonds: r.diamonds });
      send(conn, { t: 'admin_payments', list: await store.listPayments(30) });
    }
    return;
  }

  if (msg.t === 'create') {
    const deck = Durak.DECKS[msg.deck | 0] ? (msg.deck | 0) : 36;
    const max = Math.max(2, Math.min(Durak.maxPlayersFor(deck), msg.max | 0));
    const b = Math.trunc(Number(msg.bet));
    const bet = b >= BET_MIN && b <= BET_MAX ? b : BETS[1];
    const transfer = msg.transfer !== false;
    const cheat = !!msg.cheat;
    const turnMs = (TURNS.includes(msg.turn | 0) ? (msg.turn | 0) : 30) * 1000;
    if (bet > 0 && user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
    // VIP үстел: өзі таңдаса немесе ставка жоғары болса — тек VIP ойыншылар кіреді
    const vipOnly = !!msg.vipOnly || bet >= SHOP.VIP_BET_FROM;
    if (vipOnly && !isVip(user)) { send(conn, { t: 'error', msg: bet >= SHOP.VIP_BET_FROM ? `${SHOP.VIP_BET_FROM} ₸ және одан жоғары ставка — тек VIP үшін 👑` : 'VIP үстелді тек VIP аша алады 👑' }); return; }
    const coins = await balanceOf(user);
    if (bet > 0 && (coins == null || coins < bet * (max - 1))) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: кемінде ${bet * (max - 1)} ₸ керек` }); return; }
    leaveRoom(conn);
    const code = newCode();
    const room = { code, max, bet, transfer, cheat, deck, turnMs, vipOnly, host: user.id, seats: [], game: null, result: null, touched: Date.now() };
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
      send(conn, { t: 'joined', code: room.code, chat: room.chat || [] });
      broadcast(room);
      return;
    }
    if (room.game && !room.game.over) { send(conn, { t: 'error', msg: 'Ойын басталып кетті' }); return; }
    if (room.seats.length >= room.max) { send(conn, { t: 'error', msg: 'Бөлме толы' }); return; }
    if (room.vipOnly && !isVip(user)) { send(conn, { t: 'error', msg: 'Бұл үстел тек VIP үшін 👑' }); return; }
    if (room.kicked && room.kicked.has(user.id)) { send(conn, { t: 'error', msg: 'Сізді бұл үстелден шығарып жіберген' }); return; }
    if (room.bet > 0 && user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
    const coins = await balanceOf(user);
    if (room.bet > 0 && (coins == null || coins < needCoins(room))) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: кемінде ${needCoins(room)} ₸ керек` }); return; }
    leaveRoom(conn, room.code);
    room.seats.push({ user, conn, coins });
    conn.room = room.code;
    send(conn, { t: 'joined', code: room.code, chat: room.chat || [] });
    if (isVip(user)) sysChat(room, '👑 VIP {0} үстелге келді!', user.name);
    if (!room.game && room.seats.length === room.max) startGame(room);
    else broadcast(room);
    return;
  }

  const room = conn.room && rooms.get(conn.room);
  if (!room) return;
  const seatIdx = room.seats.findIndex(s => s.conn === conn);
  if (seatIdx < 0) return;

  if (msg.t === 'leave') { leaveRoom(conn); send(conn, { t: 'left' }); return; }

  // VIP үстел иесі ойын басталғанға дейін ойыншыны шығара алады
  if (msg.t === 'kick') {
    if (hostOf(room) !== user.id) return;
    if (!isVip(user)) { send(conn, { t: 'error', msg: 'Ойыншыны шығару — тек VIP үшін 👑' }); return; }
    if (room.game && !room.game.over) { send(conn, { t: 'error', msg: 'Ойын кезінде шығаруға болмайды' }); return; }
    const target = room.seats[msg.seat | 0];
    if (!target || target.user.id === user.id) return;
    room.seats = room.seats.filter(x => x !== target);
    (room.kicked = room.kicked || new Set()).add(target.user.id);
    if (target.conn) { target.conn.room = null; send(target.conn, { t: 'left' }); send(target.conn, { t: 'error', msg: 'Үстел иесі сізді шығарып жіберді' }); }
    broadcast(room);
    return;
  }

  if (msg.t === 'chat') {
    const text = String(msg.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    const now = Date.now();
    if (!text || now - (conn.lastChat || 0) < 300) return;
    conn.lastChat = now;
    const m = { t: 'chat', seat: seatIdx, id: user.id, name: user.name, text, at: now, vip: isVip(user) };
    room.chat = (room.chat || []).concat([m]).slice(-40);
    room.seats.forEach(s => s.conn && send(s.conn, m));
    return;
  }

  // ---------- рация: дауысты бөлмедегілерге тікелей жеткізу ----------
  if (msg.t === 'vc') {
    const d = typeof msg.d === 'string' ? msg.d : '';
    if (!d || d.length > 16000) return;
    const now = Date.now();
    if (now - (conn.vcWin || 0) > 1000) { conn.vcWin = now; conn.vcBytes = 0; }
    conn.vcBytes += d.length;
    if (conn.vcBytes > 48000) return; // секундына ~36 КБ-тан артық емес
    room.seats.forEach((s, i) => { if (s.conn && s.conn !== conn) send(s.conn, { t: 'vc', seat: seatIdx, d, r: msg.r | 0 }); });
    return;
  }
  if (msg.t === 'vc_state') {
    conn.talking = !!msg.on;
    room.seats.forEach(s => { if (s.conn && s.conn !== conn) send(s.conn, { t: 'vc_state', seat: seatIdx, on: conn.talking }); });
    return;
  }

  if (msg.t === 'emote') {
    const i = msg.i | 0, now = Date.now();
    if (i < 0 || i >= EMOTES + VIP_EMOTES || now - (conn.lastEmote || 0) < 1200) return;
    if (i >= EMOTES && !isVip(user)) { send(conn, { t: 'error', msg: 'Бұл смайлик тек VIP үшін 👑' }); return; }
    conn.lastEmote = now;
    room.seats.forEach(s => s.conn && send(s.conn, { t: 'emote', seat: seatIdx, i }));
    return;
  }

  if (msg.t === 'start') {
    if (hostOf(room) !== user.id || (room.game && !room.game.over)) return;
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
  if (!room.seats.length && !room.group) { clearTimeout(room.timer); rooms.delete(code); return; }
  if (!room.seats.length) { room.touched = Date.now(); syncGroup(room); return; }
  broadcast(room);
}

// Ескі бөлмелерді тазалау
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (!room.seats.some(s => s.conn) && now - room.touched > (room.group ? 3 * 3600e3 : 30 * 60e3)) { clearTimeout(room.timer); rooms.delete(code); }
  }
}, 60e3);

// Пайдаланушының барлық қосылымдарына 'me' жаңартуын жіберу
function sysChat(room, text, name) {
  const m = { t: 'chat', sys: true, seat: -1, id: 0, name: '', text, arg: name || '', at: Date.now(), vip: true };
  room.chat = (room.chat || []).concat([m]).slice(-40);
  room.seats.forEach(s => s.conn && send(s.conn, m));
}
function inGame(id) { for (const r of rooms.values()) if (r.game && !r.game.over && r.seats.some(x => x.user && x.user.id === id)) return true; return false; }
function pushMe(id, data) { for (const c of conns) if (c.user && c.user.id === id) send(c, { t: 'me', ...data }); }
function setVip(id, until) {
  for (const c of conns) if (c.user && c.user.id === id) c.user.vipUntil = until;
  for (const r of rooms.values()) { const s = r.seats.find(x => x.user.id === id); if (s) { s.user.vipUntil = until; broadcast(r); } }
}
// Топта ашылған бөлме (/play командасы)
function createGroupRoom(group, opts) {
  const bet = Math.min(BET_MAX, Math.max(BET_MIN, opts.bet | 0 || 100));
  const max = Math.min(6, Math.max(2, opts.max | 0 || 4));
  const code = newCode();
  const room = { code, max, bet, transfer: true, cheat: false, deck: 36, turnMs: 30000, vipOnly: bet >= SHOP.VIP_BET_FROM, host: group.creator.id, seats: [], game: null, result: null, touched: Date.now(), group: { ...group, msgId: null, sig: null } };
  rooms.set(code, room);
  room.group.sig = JSON.stringify(lobbyInfo(room));
  console.log(`[group] ${group.title} (${group.chatId}): бөлме ${code}`);
  return room;
}
const bot = createBot({
  token: BOT_TOKEN, publicUrl: SELF_URL, store,
  hooks: {
    createGroupRoom, lobbyInfo,
    onDiamonds(id, total, added) {
      pushMe(id, { diamonds: total });
      for (const c of conns) if (c.user && c.user.id === id) send(c, { t: 'bonus', kind: 'diamonds', amount: added, coins: null });
    }
  }
});

// Render тегін серверін ұйықтатпау: 10 минут сайын өзіне сұраныс жібереді
if (SELF_URL) setInterval(() => {
  https.get(SELF_URL.replace(/\/$/, '') + '/health', res => res.resume()).on('error', () => {});
}, 5 * 60e3);

store.init()
  .then(() => console.log('Деректер қоры дайын:', store.kind))
  .catch(e => console.error('Деректер қорына қосылу қатесі:', e.message))
  .finally(() => server.listen(PORT, () => {
    console.log('Дурак сервері іске қосылды: http://localhost:' + PORT, BOT_TOKEN ? '(Telegram тексеру қосулы)' : '(BOT_TOKEN жоқ — тексерусіз)');
    if (bot.enabled && !process.env.NO_BOT_SETUP) bot.setup().catch(e => console.error('[bot] setup', e.message));
  }));
