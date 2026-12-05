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
const P = require('./progress.js');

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
// Бот суреттері
for (const n of ['avatar', 'banner', 'desc', 'vip', 'win', 'weekly', 'bonus', 'treg', 'tq', 'tsemi', 'tfinal']) FILES['/img/' + n + '.jpg'] = 'image/jpeg';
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
    res.writeHead(200, { 'Content-Type': FILES[p], 'Cache-Control': FILES[p] === 'image/jpeg' ? 'public, max-age=86400' : 'no-cache' });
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
  unwatch(conn);
  const room = conn.room && rooms.get(conn.room);
  if (!room) return;
  const seat = room.seats.find(s => s.conn === conn);
  if (!seat) return;
  seat.conn = null;
  if (!room.game && !seat.tg) room.seats = room.seats.filter(s => s !== seat); // ойын басталмаса — орынды босатады (чаттан қосылғандар қалады)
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
    pin: !!room.pin, watchers: room.watchers ? room.watchers.size : 0, tourney: room.tourney ? { id: room.tourney.id, round: room.tourney.r } : null,
    players: room.seats.map(s => ({ id: s.user.id, name: s.user.name, photo: s.user.photo || null, online: !!s.conn, coins: s.coins, vip: isVip(s.user), lvl: s.user.lvl || 1, frame: isVip(s.user) ? s.user.frame || '' : '' }))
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
    players: room.seats.map(s => ({ id: s.user.id, name: s.user.name, vip: isVip(s.user) })),
    results: g && g.over ? room.seats.map((s, i) => ({ id: s.user.id, name: s.user.name, durak: g.over.durak === i, delta: room.result && room.result.deltas ? room.result.deltas[i] | 0 : 0 })) : null,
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
    if (r.tourney || r.game || r.seats.length >= r.max || !r.seats.some(s => s.conn)) continue;
    const host = r.seats.find(s => s.user.id === r.host) || r.seats[0];
    list.push({ code: r.code, host: host.user.name, hostVip: isVip(host.user), players: r.seats.length, max: r.max, bet: r.bet, transfer: r.transfer, cheat: r.cheat, deck: r.deck, turn: r.turnMs / 1000, vipOnly: !!r.vipOnly, pin: !!r.pin });
  }
  return list.sort((a, b) => (b.vipOnly - a.vipOnly) || (b.players - a.players)).slice(0, 30);
}
// Жүріп жатқан ойындар (көруге болатын)
function liveRooms() {
  const list = [];
  for (const r of rooms.values()) {
    if (!r.game || r.game.over || r.pin) continue;
    list.push({ code: r.code, names: r.seats.map(s => s.user.name), bet: r.bet, watchers: r.watchers ? r.watchers.size : 0, tourney: !!r.tourney, vip: r.seats.some(s => isVip(s.user)) });
  }
  return list.sort((a, b) => b.bet - a.bet).slice(0, 15);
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
  // Көрермендер: ешкімнің картасын көрмейді
  if (room.watchers && room.watchers.size) {
    const msg = { t: 'state', room: info, seat: -1, watch: true, view: room.game ? Durak.view(room.game, -1) : null, timeLeft, turnMs: room.turnMs, result: room.result || null };
    for (const c of room.watchers) send(c, msg);
  }
}
function unwatch(conn) {
  const code = conn.watch;
  if (!code) return;
  conn.watch = null;
  const room = rooms.get(code);
  if (room && room.watchers) { room.watchers.delete(conn); broadcast(room); }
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
  notifyTurn(room);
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
  progressAfterGame(room).catch(e => console.error('prog', e.message));
  if (room.tourney) tourneyMatchDone(room);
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
  // Чаттан қосылып, қосымшаны ашпаған ойыншыларға хабар
  if (room.group) room.seats.forEach(s => {
    if (s.conn || !s.tg || s.user.guest) return;
    const ru = room.group.lang === 'ru';
    bot.notify(s.user.id, ru ? `🎮 <b>Игра началась!</b>\nКомната <code>${room.code}</code> · ставка ${room.bet} ₸\nЗаходите, ваш ход скоро 👇` : `🎮 <b>Ойын басталды!</b>\nБөлме <code>${room.code}</code> · ставка ${room.bet} ₸\nКіріңіз, жүрісіңіз жақында 👇`, ru ? '▶ Войти в игру' : '▶ Ойынға кіру', room.code);
  });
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
        const pr = await loadProg(user.id);
        user.lvl = P.levelOf(pr.xp).level; user.frame = pr.eq.frame || '';
      } catch (e) { console.error('db', e.message); }
    }
    send(conn, { t: 'me', id: user.id, name: user.name, photo: user.photo || null, guest: user.guest, coins, stats, bets: BETS, turns: TURNS, daily, admin: isAdmin(user),
      dailyAmount: createStore.DAILY_BONUS * (isVip(user) ? SHOP.VIP_DAILY_MULT : 1), refBonus: createStore.REF_BONUS,
      diamonds, vipUntil: user.vipUntil || 0, vipTrial, shop: { packs: SHOP.PACKS, vip: SHOP.VIP_PLANS, rate: SHOP.EXCHANGE_RATE, trialDays: SHOP.VIP_TRIAL_DAYS, dailyDia: SHOP.DAILY_DIAMONDS, refDia: SHOP.REF_DIAMONDS, dailyMult: SHOP.VIP_DAILY_MULT, rescueMult: SHOP.VIP_RESCUE_MULT, winBonus: SHOP.VIP_WIN_BONUS, lossBack: SHOP.VIP_LOSS_BACK, betFrom: SHOP.VIP_BET_FROM,
        sub: SHOP.SUB, items: SHOP.ITEMS, vipBacks: SHOP.VIP_BACKS, vipFelts: SHOP.VIP_FELTS, vipFrames: SHOP.VIP_FRAMES, giftMin: SHOP.GIFT_MIN, giftMax: SHOP.GIFT_MAX, weeklyPrizes: SHOP.WEEKLY_PRIZES, tourney: SHOP.TOURNEY }, bot: bot.username || null });
    bonuses.forEach(b => send(conn, { t: 'bonus', ...b }));
    if (!user.guest) sendProg(user.id);
    const myT = tourneyOf(user.id);
    if (myT) send(conn, { t: 'tourney', data: tourneyView(myT, user.id) });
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
  if (msg.t === 'rooms') { send(conn, { t: 'rooms', list: openRooms(), live: liveRooms() }); return; }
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

  // ---------- прогресс, заттар, баптаулар ----------
  if (msg.t === 'prog') { if (!user.guest) { await withLock(user.id, () => loadProg(user.id)); sendProg(user.id); } return; }
  if (msg.t === 'buy_item') {
    if (user.guest) return;
    const it = SHOP.ITEMS.find(x => x.id === msg.item);
    if (!it) return;
    await withLock(user.id, async () => {
      const p = await loadProg(user.id);
      if (p.items.includes(it.id)) { send(conn, { t: 'error', msg: 'Бұл зат сізде бар' }); return; }
      const d = await store.addDiamonds(user.id, -it.price);
      if (d == null) { send(conn, { t: 'error', msg: 'Алмаз жетпейді' }); return; }
      p.items.push(it.id);
      await saveProg(user.id, p);
      pushMe(user.id, { diamonds: d });
      connsOf(user.id).forEach(c => send(c, { t: 'bought', item: it.id }));
      sendProg(user.id);
    });
    return;
  }
  if (msg.t === 'equip') {
    if (user.guest) return;
    const slot = ['back', 'felt', 'frame'].includes(msg.slot) ? msg.slot : null;
    if (!slot) return;
    const item = String(msg.item || '');
    await withLock(user.id, async () => {
      const p = await loadProg(user.id);
      const shopIt = SHOP.ITEMS.find(x => x.id === item);
      if (shopIt && !p.items.includes(item)) { send(conn, { t: 'error', msg: 'Алдымен сатып алыңыз' }); return; }
      if (slot === 'frame' && item && !SHOP.VIP_FRAMES.includes(item)) return;
      if (slot === 'frame' && item && !isVip(user)) { send(conn, { t: 'error', msg: 'Бұл тек VIP үшін 👑' }); return; }
      p.eq[slot] = item;
      await saveProg(user.id, p);
      if (slot === 'frame') refreshUser(user.id, { frame: item });
      sendProg(user.id);
    });
    return;
  }
  if (msg.t === 'notif') {
    if (user.guest || !['turn', 'invite', 'daily'].includes(msg.key)) return;
    await withLock(user.id, async () => { const p = await loadProg(user.id); p.notif[msg.key] = !!msg.on; await saveProg(user.id, p); sendProg(user.id); });
    return;
  }
  if (msg.t === 'friends') {
    if (user.guest) { send(conn, { t: 'friends', list: [] }); return; }
    const list = await store.friendList(user.id);
    const online = new Set([...conns].filter(c => c.user).map(c => c.user.id));
    send(conn, { t: 'friends', list: list.map(f => ({ ...f, online: online.has(f.id) })) });
    return;
  }
  if (msg.t === 'weekly') {
    const week = P.weekKey();
    const list = await store.weeklyTop(week, 10);
    const mine = user.guest ? null : await store.weeklyRank(week, user.id);
    send(conn, { t: 'weekly', list, mine, endsAt: P.weekEndsAt(), prizes: SHOP.WEEKLY_PRIZES });
    return;
  }
  // ---------- сыйлық ----------
  if (msg.t === 'gift') {
    if (user.guest) return;
    const to = Number(msg.to);
    if (!to || to === user.id || !(await store.areFriends(user.id, to))) { send(conn, { t: 'error', msg: 'Тек досыңызға сыйлай аласыз' }); return; }
    const target = await store.getPlayer(to);
    if (!target) return;
    let label = '';
    if (msg.kind === 'coins') {
      const amt = Math.trunc(Number(msg.amount));
      if (!(amt >= SHOP.GIFT_MIN && amt <= SHOP.GIFT_MAX)) { send(conn, { t: 'error', msg: `Сома ${SHOP.GIFT_MIN}–${SHOP.GIFT_MAX} ₸ болуы керек` }); return; }
      if (inGame(user.id)) { send(conn, { t: 'error', msg: 'Ойын кезінде ақша сыйлауға болмайды' }); return; }
      const ok = await withLock(user.id, async () => {
        const p = await loadProg(user.id);
        if (p.giftDay !== today()) { p.giftDay = today(); p.giftSum = 0; }
        if ((p.giftSum || 0) + amt > SHOP.GIFT_DAY_LIMIT) { send(conn, { t: 'error', msg: `Күніне ${SHOP.GIFT_DAY_LIMIT} ₸-ден артық сыйлауға болмайды` }); return false; }
        const c = await store.addCoins(user.id, -amt);
        if (c == null) { send(conn, { t: 'error', msg: 'Ақша жетпейді' }); return false; }
        pushMe(user.id, { coins: c });
        p.giftSum = (p.giftSum || 0) + amt;
        await saveProg(user.id, p);
        return true;
      });
      if (!ok) return;
      await giveCoins(to, amt);
      label = `${amt} ₸`;
    } else if (msg.kind === 'item') {
      const it = SHOP.ITEMS.find(x => x.id === msg.item);
      if (!it) return;
      const tp = await withLock(to, () => loadProg(to));
      if (tp.items.includes(it.id)) { send(conn, { t: 'error', msg: 'Досыңызда бұл зат бар' }); return; }
      const d = await store.addDiamonds(user.id, -it.price);
      if (d == null) { send(conn, { t: 'error', msg: 'Алмаз жетпейді' }); return; }
      pushMe(user.id, { diamonds: d });
      await withLock(to, async () => { const q = await loadProg(to); if (!q.items.includes(it.id)) q.items.push(it.id); await saveProg(to, q); sendProg(to); });
      label = 'item:' + it.id;
    } else if (msg.kind === 'vip') {
      const plan = SHOP.VIP_PLANS.find(x => x.id === msg.plan);
      if (!plan) return;
      const d = await store.addDiamonds(user.id, -plan.cost);
      if (d == null) { send(conn, { t: 'error', msg: 'Алмаз жетпейді' }); return; }
      pushMe(user.id, { diamonds: d });
      const until = await store.extendVip(to, plan.days);
      setVip(to, until);
      pushMe(to, { vipUntil: until, dailyAmount: createStore.DAILY_BONUS * SHOP.VIP_DAILY_MULT });
      label = 'vip:' + plan.days;
    } else return;
    // Сыйлаушыға медаль
    await withLock(user.id, async () => {
      const p = await loadProg(user.id);
      p.c.gifts = (p.c.gifts || 0) + 1;
      const evs = []; const add = P.checkAch(p, evs);
      await saveProg(user.id, p);
      if (add) await giveCoins(user.id, add);
      if (evs.length) connsOf(user.id).forEach(c => send(c, { t: 'progev', events: evs, coins: add }));
      sendProg(user.id);
    });
    send(conn, { t: 'gift_ok', to, name: target.name, label });
    connsOf(to).forEach(c => send(c, { t: 'gift_in', from: user.name, label }));
    if (!connsOf(to).length) bot.notify(to, `🎁 <b>${escHtml(user.name)}</b> сізге сыйлық жіберді: <b>${escHtml(giftText(label))}</b>`, '🃏 Ойынды ашу');
    console.log(`[gift] ${user.id} → ${to}: ${label}`);
    return;
  }
  // ---------- VIP жазылым (ай сайын, Stars) ----------
  if (msg.t === 'sub_buy') {
    if (user.guest) return;
    if (!bot.enabled) { send(conn, { t: 'error', msg: 'Төлем әзірге қосылмаған' }); return; }
    const link = await bot.createSubLink(user.id, msg.lang);
    if (!link) { send(conn, { t: 'error', msg: 'Төлем сілтемесін жасау мүмкін болмады' }); return; }
    send(conn, { t: 'invoice', link, sub: true });
    return;
  }
  if (msg.t === 'sub_cancel' || msg.t === 'sub_resume') {
    if (user.guest) return;
    const cancel = msg.t === 'sub_cancel';
    await withLock(user.id, async () => {
      const p = await loadProg(user.id);
      if (!p.sub || !p.sub.charge) { send(conn, { t: 'error', msg: 'Белсенді жазылым жоқ' }); return; }
      const ok = await bot.setSubCanceled(user.id, p.sub.charge, cancel);
      if (!ok) { send(conn, { t: 'error', msg: 'Telegram сұранысты қабылдамады' }); return; }
      p.sub.canceled = cancel;
      await saveProg(user.id, p);
      sendProg(user.id);
    });
    return;
  }
  // ---------- турнир ----------
  if (msg.t && msg.t.startsWith('tourney')) { await onTourneyMessage(conn, user, msg); return; }
  // ---------- көрермен ----------
  if (msg.t === 'watch') {
    const room = rooms.get(String(msg.code || '').toUpperCase().trim());
    if (!room || !room.game || room.game.over) { send(conn, { t: 'error', msg: 'Бұл ойын аяқталған' }); return; }
    if (room.pin) { send(conn, { t: 'error', msg: 'Құпия үстелді көруге болмайды' }); return; }
    if (room.seats.some(x => x.user.id === user.id)) { send(conn, { t: 'error', msg: 'Сіз бұл ойында отырсыз' }); return; }
    leaveRoom(conn);
    unwatch(conn);
    (room.watchers = room.watchers || new Set()).add(conn);
    conn.watch = room.code;
    send(conn, { t: 'watching', code: room.code, chat: room.chat || [] });
    broadcast(room);
    return;
  }
  if (msg.t === 'unwatch') { unwatch(conn); send(conn, { t: 'left' }); return; }

  if (msg.t === 'create') {
    const deck = Durak.DECKS[msg.deck | 0] ? (msg.deck | 0) : 36;
    const max = Math.max(2, Math.min(Durak.maxPlayersFor(deck), msg.max | 0));
    const b = Math.trunc(Number(msg.bet));
    const bet = b >= BET_MIN && b <= BET_MAX ? b : BETS[1];
    const transfer = msg.transfer !== false;
    const cheat = !!msg.cheat;
    const turnMs = (TURNS.includes(msg.turn | 0) ? (msg.turn | 0) : 30) * 1000;
    if (bet > 0 && user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
    if (tourneyOf(user.id)) { send(conn, { t: 'error', msg: 'Сіз турнирге тіркелгенсіз — алдымен турнирді аяқтаңыз немесе тіркеуден шығыңыз' }); return; }
    // VIP үстел: өзі таңдаса немесе ставка жоғары болса — тек VIP ойыншылар кіреді
    const vipOnly = !!msg.vipOnly || bet >= SHOP.VIP_BET_FROM;
    if (vipOnly && !isVip(user)) { send(conn, { t: 'error', msg: bet >= SHOP.VIP_BET_FROM ? `${SHOP.VIP_BET_FROM} ₸ және одан жоғары ставка — тек VIP үшін 👑` : 'VIP үстелді тек VIP аша алады 👑' }); return; }
    const coins = await balanceOf(user);
    if (bet > 0 && (coins == null || coins < bet * (max - 1))) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: кемінде ${bet * (max - 1)} ₸ керек` }); return; }
    const pin = /^\d{4}$/.test(String(msg.pin || '')) ? String(msg.pin) : null;
    leaveRoom(conn); unwatch(conn);
    const code = newCode();
    const room = { code, max, bet, transfer, cheat, deck, turnMs, vipOnly, pin, host: user.id, seats: [], game: null, result: null, touched: Date.now() };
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
    if (room.tourney) { send(conn, { t: 'error', msg: 'Бұл турнир ойыны' }); return; }
    if (tourneyOf(user.id)) { send(conn, { t: 'error', msg: 'Сіз турнирге тіркелгенсіз — алдымен турнирді аяқтаңыз немесе тіркеуден шығыңыз' }); return; }
    if (room.pin && String(msg.pin || '') !== room.pin) { send(conn, { t: 'error', msg: msg.pin ? 'Құпия код қате' : 'Бұл үстелдің құпия коды бар', code: 'pin', room: room.code }); return; }
    if (room.vipOnly && !isVip(user)) { send(conn, { t: 'error', msg: 'Бұл үстел тек VIP үшін 👑' }); return; }
    if (room.kicked && room.kicked.has(user.id)) { send(conn, { t: 'error', msg: 'Сізді бұл үстелден шығарып жіберген' }); return; }
    if (room.bet > 0 && user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
    const coins = await balanceOf(user);
    if (room.bet > 0 && (coins == null || coins < needCoins(room))) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: кемінде ${needCoins(room)} ₸ керек` }); return; }
    leaveRoom(conn, room.code); unwatch(conn);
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
    if (hostOf(room) !== user.id || room.tourney) return;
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

  // Досты бот арқылы шақыру
  if (msg.t === 'invite_friend') {
    const to = Number(msg.to), now = Date.now();
    if (user.guest || !to || now - (conn.lastInvite || 0) < 5000) return;
    if (!(await store.areFriends(user.id, to))) return;
    room.invited = room.invited || new Set();
    if (room.invited.has(to)) { send(conn, { t: 'error', msg: 'Бұл досқа шақыру жіберілген' }); return; }
    conn.lastInvite = now; room.invited.add(to);
    const online = connsOf(to);
    if (online.length) online.forEach(c => send(c, { t: 'invite_in', from: user.name, code: room.code, bet: room.bet }));
    const tp = await loadProg(to).catch(() => null);
    if (!online.length && tp && tp.notif.invite) bot.notify(to, `🃏 <b>${escHtml(user.name)}</b> сізді Дурак ойнауға шақырады!\nСтавка: <b>${room.bet} ₸</b> · Бөлме: <code>${room.code}</code>`, '▶ Ойынға кіру', room.code);
    send(conn, { t: 'invite_ok', to });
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
    const pack = SHOP.ITEMS.find(x => x.type === 'emo' && i >= x.from && i < x.from + x.count);
    if (i < 0 || (i >= EMOTES + VIP_EMOTES && !pack) || now - (conn.lastEmote || 0) < 1200) return;
    if (i >= EMOTES && i < EMOTES + VIP_EMOTES && !isVip(user)) { send(conn, { t: 'error', msg: 'Бұл смайлик тек VIP үшін 👑' }); return; }
    if (pack && !(user.guest ? false : (await loadProg(user.id)).items.includes(pack.id))) { send(conn, { t: 'error', msg: 'Бұл смайлик пакеті сатып алынбаған' }); return; }
    conn.lastEmote = now;
    room.seats.forEach(s => s.conn && send(s.conn, { t: 'emote', seat: seatIdx, i }));
    return;
  }

  if (msg.t === 'start') {
    if (room.tourney || hostOf(room) !== user.id || (room.game && !room.game.over)) return;
    // Желіде жоқтарды шығарып, қайта бастау
    room.seats = room.seats.filter(s => s.conn || s.tg);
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

// ---------- прогресс: XP, медальдар, тапсырмалар, заттар ----------
const progCache = new Map();
const locks = new Map();
// Бір ойыншының прогресін кезекпен өзгерту (бір уақытта екі жазу болмас үшін)
function withLock(id, fn) {
  const prev = locks.get(id) || Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(id, next.then(() => {}, () => {}));
  return next;
}
async function loadProg(id) {
  if (progCache.has(id)) return progCache.get(id);
  const p = P.normProg((await store.getProg(id)) || {});
  progCache.set(id, p);
  return p;
}
async function saveProg(id, p) { progCache.set(id, p); await store.setProg(id, p); }
function connsOf(id) { const r = []; for (const c of conns) if (c.user && c.user.id === id) r.push(c); return r; }
function sendProg(id) {
  const p = progCache.get(id);
  if (!p) return;
  const view = P.progView(p, id, today());
  connsOf(id).forEach(c => send(c, { t: 'prog', prog: view }));
}
// Ойыншының деңгейі/жиегі өзгерсе — бөлмедегілерге көрсету
function refreshUser(id, patch) {
  connsOf(id).forEach(c => Object.assign(c.user, patch));
  for (const r of rooms.values()) { const s = r.seats.find(x => x.user.id === id); if (s) { Object.assign(s.user, patch); broadcast(r); } }
}
async function giveCoins(id, amount) {
  if (!amount) return null;
  const c = await store.addCoins(id, amount);
  if (c != null) {
    pushMe(id, { coins: c });
    for (const r of rooms.values()) { const s = r.seats.find(x => x.user.id === id); if (s) s.coins = c; }
  }
  return c;
}
// Ойын біткенде әр ойыншыға XP, тапсырма, медаль, апталық ұпай
async function progressAfterGame(room) {
  const g = room.game, durak = g.over.durak;
  const real = room.seats.filter(s => !s.user.guest);
  if (real.length < 2) return;
  const week = P.weekKey(), day = today();
  const W = SHOP.WEEKLY_PTS;
  await Promise.all(room.seats.map((s, i) => {
    if (s.user.guest) return null;
    const id = s.user.id;
    const ev = { id, win: durak >= 0 && i !== durak, durak: i === durak, bet: room.bet, n: room.seats.length, cheat: room.cheat,
      transfers: g.stats ? g.stats[i].transfers : 0, caught: g.stats ? g.stats[i].caught : 0, tourney: !!room.tourney };
    return withLock(id, async () => {
      const p = await loadProg(id);
      const r = P.applyGame(p, ev, day);
      await saveProg(id, p);
      if (r.coins) await giveCoins(id, r.coins);
      const lvl = P.levelOf(p.xp).level;
      if (lvl !== s.user.lvl) refreshUser(id, { lvl });
      if (r.events.length) connsOf(id).forEach(c => send(c, { t: 'progev', events: r.events, coins: r.coins }));
      sendProg(id);
      if (room.bet > 0 || room.tourney) {
        const pts = W.play + (ev.win ? W.win : 0) + (ev.win && room.bet >= 500 ? W.bigBet : 0);
        await store.weeklyAdd(week, id, pts, ev.win);
      }
    }).catch(e => console.error('prog', e.message));
  }));
}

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
// Топ чатындағы батырмалар: қосылу / шығу / бастау (қосымшаны ашпай-ақ)
async function groupAction(kind, code, tgUser, lang) {
  const ru = lang === 'ru', L = (kk, r) => ru ? r : kk;
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room || !room.group) return { msg: L('Бұл бөлме жабылған. Жаңа ойын: /play', 'Комната закрыта. Новая игра: /play') };
  const id = Number(tgUser.id);
  const name = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim() || tgUser.username || 'Ойыншы';
  const playing = room.game && !room.game.over;
  const mine = room.seats.find(s => s.user.id === id);
  if (kind === 'join') {
    if (mine) return { ok: true, msg: L('Сіз үстелдесіз ✅', 'Вы уже за столом ✅') };
    if (playing) return { msg: L('Ойын басталып кетті', 'Игра уже идёт') };
    if (room.seats.length >= room.max) return { msg: L('Үстел толы', 'Стол заполнен') };
    if (tourneyOf(id)) return { msg: L('Сіз турнирге тіркелгенсіз', 'Вы записаны на турнир') };
    if (room.kicked && room.kicked.has(id)) return { msg: L('Сізді бұл үстелден шығарған', 'Вас выгнали с этого стола') };
    const { player } = await store.upsertPlayer({ id, name: name.slice(0, 64), username: tgUser.username || null, photo: null });
    const user = { id, name: player.name || name, photo: player.photo || null, vipUntil: Number(player.vip_until || 0) };
    try { const pr = await loadProg(id); user.lvl = P.levelOf(pr.xp).level; user.frame = pr.eq.frame || ''; } catch (e) {}
    if (room.vipOnly && !isVip(user)) return { msg: L('Бұл үстел тек VIP үшін 👑', 'Этот стол только для VIP 👑') };
    if (room.bet > 0 && player.coins < needCoins(room)) return { msg: L(`Балансыңыз жетпейді: кемінде ${needCoins(room)} ₸ керек`, `Не хватает денег: нужно минимум ${needCoins(room)} ₸`) };
    if (room.seats.some(s => s.user.id === id) || room.seats.length >= room.max) return { msg: L('Үстел толы', 'Стол заполнен') };
    room.seats.push({ user, conn: null, coins: player.coins, tg: true });
    room.touched = Date.now();
    if (isVip(user)) sysChat(room, '👑 VIP {0} үстелге келді!', user.name);
    if (!room.game && room.seats.length === room.max) startGame(room);
    else { if (room.game && room.game.over) { room.game = null; room.result = null; } broadcast(room); }
    return { ok: true, msg: L(`Сіз үстелдесіз! ${room.seats.length}/${room.max}`, `Вы за столом! ${room.seats.length}/${room.max}`) };
  }
  if (kind === 'leave') {
    if (!mine) return { msg: L('Сіз бұл үстелде жоқсыз', 'Вас нет за этим столом') };
    if (playing) return { msg: L('Ойын кезінде шығуға болмайды', 'Во время игры выйти нельзя') };
    if (mine.conn) { mine.conn.room = null; send(mine.conn, { t: 'left' }); }
    room.seats = room.seats.filter(s => s !== mine);
    room.touched = Date.now();
    if (!room.seats.length) syncGroup(room); else broadcast(room);
    return { ok: true, msg: L('Үстелден шықтыңыз', 'Вы вышли из-за стола') };
  }
  if (kind === 'start') {
    if (playing) return { msg: L('Ойын жүріп жатыр', 'Игра уже идёт') };
    if (!mine) return { msg: L('Алдымен «Қосылу» басыңыз', 'Сначала нажмите «Войти»') };
    if (hostOf(room) !== id) { const h = room.seats.find(s => s.user.id === hostOf(room)); return { msg: L(`Ойынды үстел иесі бастайды: ${h ? h.user.name : ''}`, `Игру начинает хозяин стола: ${h ? h.user.name : ''}`) }; }
    room.seats = room.seats.filter(s => s.conn || s.tg);
    if (room.seats.length < 2) return { msg: L('Кемінде 2 ойыншы керек', 'Нужно минимум 2 игрока') };
    if (room.bet > 0) for (const s of room.seats) {
      const c = await balanceOf(s.user); s.coins = c;
      if (c == null || c < room.bet * (room.seats.length - 1)) return { msg: L(`${s.user.name}: балансы жетпейді`, `${s.user.name}: не хватает денег`) };
    }
    startGame(room);
    return { ok: true, msg: L('Ойын басталды! 🎮', 'Игра началась! 🎮') };
  }
  return { msg: '' };
}
const escHtml = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const giftText = label => label.startsWith('item:') ? '🎨 безендіру' : label.startsWith('vip:') ? `👑 VIP ${label.slice(4)} күн` : label;

// ======================= ТУРНИР =======================
// Олимпиадалық жүйе: 1×1 матчтар, жеңген келесі кезеңге өтеді, чемпион бүкіл қорды алады
const tourneys = new Map();
let tSeq = 1;
function tourneyOf(uid) { for (const t of tourneys.values()) if (t.state !== 'done' && t.players.some(p => p.id === uid)) return t; return null; }
function tourneyView(t, uid) {
  return {
    id: t.id, size: t.size, fee: t.fee, pool: t.fee * t.players.length, state: t.state, round: t.round, creator: t.creatorName,
    players: t.players.map(p => ({ id: p.id, name: p.name, photo: p.photo || null, out: !!p.out })),
    rounds: t.rounds.map(r => r.map(m => ({ a: m.a ? m.a.name : null, b: m.b ? m.b.name : null, aId: m.a ? m.a.id : null, bId: m.b ? m.b.id : null, w: m.w || null, room: m.room || null }))),
    winner: t.winner ? t.winner.name : null, me: t.players.some(p => p.id === uid),
    waitEnds: t.created + SHOP.TOURNEY.waitMin * 60e3
  };
}
// Топқа жіберілетін турнир мәліметі
function tourneyInfo(t) {
  const r = t.rounds[t.round] || [];
  const nm = id => { const p = t.players.find(x => x.id === id); return p ? p.name : ''; };
  return {
    id: t.id, size: t.size, fee: t.fee, pool: t.fee * t.players.length, state: t.state, round: t.round,
    players: t.players.map(p => p.name), ids: t.players.map(p => p.id), n: r.length * 2 - r.filter(m => !m.b).length,
    matches: r.map(m => ({ a: m.a ? m.a.name : null, b: m.b ? m.b.name : null, aId: m.a ? m.a.id : null, bId: m.b ? m.b.id : null, w: m.w ? nm(m.w) : null, room: m.room || null })),
    winner: t.winner ? t.winner.name : null, waitMin: SHOP.TOURNEY.waitMin
  };
}
function tourneyList(uid) {
  return [...tourneys.values()].filter(t => t.state === 'wait' || t.players.some(p => p.id === uid)).map(t => tourneyView(t, uid));
}
function pushTourney(t) {
  const ids = new Set(t.players.map(p => p.id));
  for (const c of conns) if (c.user && (ids.has(c.user.id) || c.tview)) send(c, { t: 'tourney', data: tourneyView(t, c.user.id) });
}
async function persistTourneys() {
  const list = [...tourneys.values()].filter(t => t.state !== 'done').map(t => ({ id: t.id, fee: t.fee, players: t.players.map(p => p.id) }));
  await store.kvSet('tourneys', list).catch(e => console.error('tourney save', e.message));
}
async function onTourneyMessage(conn, user, msg) {
  if (msg.t === 'tourneys') { conn.tview = true; send(conn, { t: 'tourneys', list: tourneyList(user.id) }); return; }
  if (msg.t === 'tourney_close') { conn.tview = false; return; }
  if (msg.t === 'tourney_get') {
    const t = tourneys.get(String(msg.id || '')) || tourneyOf(user.id);
    send(conn, { t: 'tourney', data: t ? tourneyView(t, user.id) : null });
    return;
  }
  if (user.guest) { send(conn, { t: 'error', msg: 'Ойнау үшін ботты Telegram ішінен ашыңыз' }); return; }
  if (msg.t === 'tourney_create' || msg.t === 'tourney_join') {
    if (tourneyOf(user.id)) { send(conn, { t: 'error', msg: 'Сіз басқа турнирге тіркелгенсіз' }); return; }
    if (inGame(user.id)) { send(conn, { t: 'error', msg: 'Алдымен ойынды аяқтаңыз' }); return; }
    let t;
    if (msg.t === 'tourney_create') {
      const size = SHOP.TOURNEY.sizes.includes(msg.size | 0) ? msg.size | 0 : SHOP.TOURNEY.sizes[0];
      const fee = SHOP.TOURNEY.fees.includes(msg.fee | 0) ? msg.fee | 0 : SHOP.TOURNEY.fees[0];
      t = { id: 'T' + (tSeq++) + crypto.randomBytes(2).toString('hex').toUpperCase(), size, fee, players: [], state: 'wait', round: 0, rounds: [], created: Date.now(), creatorName: user.name };
    } else {
      t = tourneys.get(String(msg.id || ''));
      if (!t || t.state !== 'wait') { send(conn, { t: 'error', msg: 'Турнир табылмады немесе басталып кетті' }); return; }
      if (t.players.length >= t.size) { send(conn, { t: 'error', msg: 'Турнир толы' }); return; }
    }
    const c = await store.addCoins(user.id, -t.fee);
    if (c == null) { send(conn, { t: 'error', msg: `Балансыңыз жетпейді: ${t.fee} ₸ керек` }); return; }
    pushMe(user.id, { coins: c });
    if (msg.t === 'tourney_create') tourneys.set(t.id, t);
    if (t.state !== 'wait' || t.players.length >= t.size || tourneyOf(user.id)) { await giveCoins(user.id, t.fee); send(conn, { t: 'error', msg: 'Үлгермей қалдыңыз — турнир толды' }); return; }
    t.players.push({ id: user.id, name: user.name, photo: user.photo || null });
    console.log(`[tourney] ${t.id}: ${user.name} (${t.players.length}/${t.size})`);
    await persistTourneys();
    if (t.group) bot.tourneyReg(t.group, tourneyInfo(t));
    if (t.players.length === t.size) startTourney(t); else pushTourney(t);
    send(conn, { t: 'tourneys', list: tourneyList(user.id) });
    return;
  }
  if (msg.t === 'tourney_leave') {
    const t = tourneyOf(user.id);
    if (!t) return;
    if (t.state !== 'wait') { send(conn, { t: 'error', msg: 'Турнир басталғаннан кейін шығуға болмайды' }); return; }
    t.players = t.players.filter(p => p.id !== user.id);
    await giveCoins(user.id, t.fee);
    if (!t.players.length && !t.group) tourneys.delete(t.id);
    if (t.group) bot.tourneyReg(t.group, tourneyInfo(t));
    await persistTourneys();
    pushTourney(t);
    send(conn, { t: 'tourneys', list: tourneyList(user.id) });
    return;
  }
  if (msg.t === 'tourney_play') {
    const t = tourneyOf(user.id);
    const m = t && t.rounds[t.round] && t.rounds[t.round].find(x => !x.w && x.room && ((x.a && x.a.id === user.id) || (x.b && x.b.id === user.id)));
    if (m && rooms.has(m.room)) await onMessage(conn, { t: 'join', code: m.room });
    else send(conn, { t: 'tourney', data: t ? tourneyView(t, user.id) : null });
  }
}
// Топта турнир ашу (/tournament [жарна] [өлшем])
function createGroupTourney(group, opts) {
  const size = SHOP.TOURNEY.sizes.includes(opts.size | 0) ? opts.size | 0 : SHOP.TOURNEY.sizes[0];
  const fee = SHOP.TOURNEY.fees.includes(opts.fee | 0) ? opts.fee | 0 : SHOP.TOURNEY.fees[0];
  const t = { id: 'T' + (tSeq++) + crypto.randomBytes(2).toString('hex').toUpperCase(), size, fee, players: [], state: 'wait', round: 0, rounds: [], created: Date.now(), creatorName: group.creator.name, group: { chatId: group.chatId, lang: group.lang, title: group.title, msgId: null } };
  tourneys.set(t.id, t);
  console.log(`[tourney] ${t.id} топта ашылды: ${group.title} (${size} ойыншы, ${fee} ₸)`);
  return tourneyInfo(t);
}
async function groupTourneyAction(kind, id, tgUser, lang) {
  const ru = lang === 'ru', L = (kk, r) => ru ? r : kk;
  const t = tourneys.get(String(id || ''));
  if (!t || t.state === 'done') return { msg: L('Турнир жабылған. Жаңасы: /tournament', 'Турнир закрыт. Новый: /tournament') };
  const uid = Number(tgUser.id);
  const name = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim() || tgUser.username || 'Ойыншы';
  const inIt = t.players.some(p => p.id === uid);
  if (kind === 'join') {
    if (inIt) return { ok: true, msg: L('Сіз тіркелгенсіз ✅', 'Вы уже записаны ✅') };
    if (t.state !== 'wait') return { msg: L('Турнир басталып кетті', 'Турнир уже начался') };
    if (t.players.length >= t.size) return { msg: L('Турнир толы', 'Турнир заполнен') };
    if (tourneyOf(uid)) return { msg: L('Сіз басқа турнирге тіркелгенсіз', 'Вы записаны на другой турнир') };
    if (inGame(uid)) return { msg: L('Алдымен ойынды аяқтаңыз', 'Сначала закончите игру') };
    const { player } = await store.upsertPlayer({ id: uid, name: name.slice(0, 64), username: tgUser.username || null, photo: null });
    const c = await store.addCoins(uid, -t.fee);
    if (c == null) return { msg: L(`Балансыңыз жетпейді: ${t.fee} ₸ керек`, `Не хватает денег: нужно ${t.fee} ₸`) };
    pushMe(uid, { coins: c });
    if (t.state !== 'wait' || t.players.length >= t.size || tourneyOf(uid)) { await giveCoins(uid, t.fee); return { msg: L('Үлгермей қалдыңыз — турнир толды', 'Не успели — турнир заполнен') }; }
    t.players.push({ id: uid, name: player.name || name, photo: player.photo || null });
    console.log(`[tourney] ${t.id}: ${name} чаттан (${t.players.length}/${t.size})`);
    await persistTourneys();
    bot.tourneyReg(t.group, tourneyInfo(t));
    if (t.players.length === t.size) startTourney(t); else pushTourney(t);
    return { ok: true, msg: L(`Тіркелдіңіз! −${t.fee} ₸ · ${t.players.length}/${t.size}`, `Вы записаны! −${t.fee} ₸ · ${t.players.length}/${t.size}`) };
  }
  if (kind === 'leave') {
    if (!inIt) return { msg: L('Сіз тіркелмегенсіз', 'Вы не записаны') };
    if (t.state !== 'wait') return { msg: L('Турнир басталғаннан кейін шығуға болмайды', 'После начала выйти нельзя') };
    t.players = t.players.filter(p => p.id !== uid);
    await giveCoins(uid, t.fee);
    await persistTourneys();
    bot.tourneyReg(t.group, tourneyInfo(t));
    pushTourney(t);
    return { ok: true, msg: L(`Шықтыңыз, +${t.fee} ₸ қайтарылды`, `Вы вышли, +${t.fee} ₸ возвращено`) };
  }
  return { msg: '' };
}
function shuffled(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function startTourney(t) {
  t.state = 'run'; t.round = 0;
  const pl = shuffled(t.players);
  const pairs = [];
  for (let i = 0; i < pl.length; i += 2) pairs.push({ a: pl[i], b: pl[i + 1] || null });
  t.rounds = [pairs];
  console.log(`[tourney] ${t.id} басталды: ${t.size} ойыншы, қор ${t.fee * t.size} ₸`);
  startRound(t);
}
function startRound(t) {
  t.rounds[t.round].forEach((m, mi) => {
    if (!m.b) { m.w = m.a.id; return; }   // жұбы жоқ — келесі кезеңге өтеді
    createMatchRoom(t, m, mi);
  });
  pushTourney(t);
  if (t.group) bot.tourneyRound(t.group, tourneyInfo(t));
  if (t.rounds[t.round].every(m => m.w)) advanceTourney(t);
}
function createMatchRoom(t, m, mi) {
  const code = newCode();
  const room = { code, max: 2, bet: 0, transfer: true, cheat: false, deck: 36, turnMs: 30000, host: m.a.id, seats: [], game: null, result: null, touched: Date.now(), tourney: { id: t.id, r: t.round, m: mi } };
  rooms.set(code, room);
  m.room = code;
  for (const pl of [m.a, m.b]) {
    const c = connsOf(pl.id).find(x => !x.closed) || null;
    const user = c ? c.user : { id: pl.id, name: pl.name, photo: pl.photo, lvl: 1 };
    if (c) { leaveRoom(c); unwatch(c); c.room = code; }
    room.seats.push({ user, conn: c, coins: null });
    if (c) send(c, { t: 'joined', code, chat: [] });
    else loadProg(pl.id).then(pr => { if (pr.notif.turn) bot.notify(pl.id, `🏆 <b>Турнир матчың басталды!</b>\nҚарсылас: <b>${escHtml((pl === m.a ? m.b : m.a).name)}</b>`, '▶ Ойынға кіру', code); }).catch(() => {});
  }
  startGame(room);
}
function tourneyMatchDone(room) {
  const t = tourneys.get(room.tourney.id);
  if (!t || t.state !== 'run') return;
  const m = t.rounds[room.tourney.r] && t.rounds[room.tourney.r][room.tourney.m];
  if (!m || m.w) return;
  const durak = room.game.over.durak;
  if (durak < 0) {   // тең — қайта ойнайды
    sysChat(room, '🤝 Тең түсті — матч қайта басталады', '');
    setTimeout(() => { if (rooms.get(room.code) === room) startGame(room); }, 4000);
    return;
  }
  const winSeat = room.seats[1 - durak], loseSeat = room.seats[durak];
  m.w = winSeat.user.id;
  const loser = t.players.find(p => p.id === loseSeat.user.id);
  if (loser) loser.out = true;
  pushTourney(t);
  if (t.group) bot.tourneyMatch(t.group, tourneyInfo(t), winSeat.user.name, loseSeat.user.name);
  if (t.rounds[t.round].every(x => x.w)) setTimeout(() => advanceTourney(t), 5000);
}
function advanceTourney(t) {
  if (t.state !== 'run') return;
  const winners = t.rounds[t.round].map(m => t.players.find(p => p.id === m.w)).filter(Boolean);
  if (winners.length <= 1) return finishTourney(t, winners[0]);
  const pairs = [];
  for (let i = 0; i < winners.length; i += 2) pairs.push({ a: winners[i], b: winners[i + 1] || null });
  t.rounds.push(pairs);
  t.round++;
  startRound(t);
}
async function finishTourney(t, champ) {
  t.state = 'done';
  t.winner = champ || null;
  const pool = t.fee * t.players.length;
  if (champ) {
    await giveCoins(champ.id, pool);
    await withLock(champ.id, async () => {
      const p = await loadProg(champ.id);
      p.c.tourneyWins = (p.c.tourneyWins || 0) + 1;
      const evs = [{ kind: 'tourney', reward: pool }]; const add = P.checkAch(p, evs);
      await saveProg(champ.id, p);
      if (add) await giveCoins(champ.id, add);
      connsOf(champ.id).forEach(c => send(c, { t: 'progev', events: evs, coins: pool + add }));
      sendProg(champ.id);
    }).catch(e => console.error('tourney prog', e.message));
    bot.notify(champ.id, `🏆 <b>Турнирде жеңдіңіз!</b>\nЖүлде: <b>+${pool} ₸</b>\n\nҚұттықтаймыз, чемпион! 🎉`, '🃏 Ойынды ашу', '', 'win');
    console.log(`[tourney] ${t.id} чемпион: ${champ.name} +${pool} ₸`);
  }
  pushTourney(t);
  if (t.group) bot.tourneyChamp(t.group, tourneyInfo(t));
  await persistTourneys();
  setTimeout(() => tourneys.delete(t.id), 15 * 60e3);
}
// Уақытында толмаған турнирлерді болдырмау, ақшаны қайтару
setInterval(async () => {
  const now = Date.now();
  for (const t of tourneys.values()) {
    if (t.state !== 'wait' || now - t.created < SHOP.TOURNEY.waitMin * 60e3) continue;
    t.state = 'done';
    for (const p of t.players) await giveCoins(p.id, t.fee).catch(() => {});
    console.log(`[tourney] ${t.id} толмады — ${t.players.length} ойыншыға ақша қайтарылды`);
    pushTourney(t);
    if (t.group) bot.tourneyCancel(t.group, tourneyInfo(t));
    tourneys.delete(t.id);
    await persistTourneys();
  }
}, 60e3);
// Сервер қайта қосылса — аяқталмаған турнирлердің ақшасын қайтару
async function restoreTourneys() {
  const list = (await store.kvGet('tourneys').catch(() => null)) || [];
  for (const t of list) for (const id of t.players || []) await store.addCoins(id, t.fee).catch(() => {});
  if (list.length) console.log(`[tourney] қайта қосылу: ${list.length} турнирдің ақшасы қайтарылды`);
  await store.kvSet('tourneys', []).catch(() => {});
}

// ======================= ХАБАРЛАНДЫРУЛАР =======================
const turnNotified = new Map();
function notifyTurn(room) {
  const g = room.game;
  const p = g && !g.over && Durak.pending(g);
  if (!p) return;
  const now = Date.now();
  for (const si of p.seats) {
    const s = room.seats[si];
    if (!s || s.conn || s.user.guest) continue;
    const key = room.code + ':' + s.user.id;
    if (now - (turnNotified.get(key) || 0) < 3 * 60e3) continue;
    turnNotified.set(key, now);
    loadProg(s.user.id).then(pr => {
      if (pr.notif.turn) bot.notify(s.user.id, `⏰ <b>Кезегің келді!</b>\nОйын жалғасып жатыр, ${Math.round(room.turnMs / 1000)} секунд ішінде жүрмесең, жүрісті уақыт жасайды.`, '▶ Ойынға оралу', room.code);
    }).catch(() => {});
  }
}
setInterval(() => { const now = Date.now(); for (const [k, v] of turnNotified) if (now - v > 3600e3) turnNotified.delete(k); }, 600e3);

// Күн сайын 12:00-ден кейін: «бонусың дайын» (кешегі 7 күнде кірген, бүгін бонус алмағандарға)
async function dailyJob() {
  if (!bot.enabled) return;
  const d = new Date(Date.now() + 5 * 3600e3);
  if (d.getUTCHours() < 12) return;
  const day = today();
  if ((await store.kvGet('daily_notify')) === day) return;
  await store.kvSet('daily_notify', day);
  const ids = await store.dailyCandidates(day, Date.now() - 7 * 86400e3);
  let sent = 0;
  for (const id of ids) {
    if (connsOf(id).length) continue;
    const pr = P.normProg((await store.getProg(id).catch(() => null)) || {});
    if (!pr.notif.daily) continue;
    const ok = await bot.notify(id, '🎁 <b>Бүгінгі бонусың дайын!</b>\nКіріп, тегін ₸ ал және күнделікті тапсырмаларды орында 🃏', '🎁 Бонусты алу', 'go_quest', 'bonus');
    if (ok) sent++;
    await new Promise(r => setTimeout(r, 60));
  }
  console.log(`[notify] күнделікті бонус: ${sent}/${ids.length}`);
}
// Апта аяқталғанда топ-3 ойыншыға жүлде
async function weeklyJob() {
  const prev = P.weekKey(Date.now() - 7 * 86400e3);
  if ((await store.kvGet('weekly_paid')) === prev) return;
  await store.kvSet('weekly_paid', prev);
  const top = await store.weeklyTop(prev, SHOP.WEEKLY_PRIZES.length);
  for (let i = 0; i < top.length; i++) {
    const prize = SHOP.WEEKLY_PRIZES[i];
    if (!prize || !(top[i].pts > 0)) continue;
    await giveCoins(top[i].id, prize);
    if (i === 0) await withLock(top[i].id, async () => {
      const p = await loadProg(top[i].id);
      p.c.weeklyChamp = (p.c.weeklyChamp || 0) + 1;
      const evs = []; const add = P.checkAch(p, evs);
      await saveProg(top[i].id, p);
      if (add) await giveCoins(top[i].id, add);
      sendProg(top[i].id);
    }).catch(() => {});
    connsOf(top[i].id).forEach(c => send(c, { t: 'progev', events: [{ kind: 'weekly', place: i + 1, reward: prize }], coins: prize }));
    bot.notify(top[i].id, `🏆 <b>Апталық рейтинг: ${i + 1}-орын!</b>\nЖүлде: <b>+${prize} ₸</b>. Жаңа апта басталды — тағы жеңіске!`, '🃏 Ойынды ашу', 'go_week', 'weekly');
  }
  console.log(`[weekly] ${prev}: жүлде берілді (${top.length})`);
}
setInterval(() => { dailyJob().catch(e => console.error('daily job', e.message)); weeklyJob().catch(e => console.error('weekly job', e.message)); }, 10 * 60e3);

// Stars жазылымы төленгенде
async function onSub(id, exp, charge) {
  const until = await store.setVipUntil(id, exp + 6 * 3600e3);
  await withLock(id, async () => {
    const p = await loadProg(id);
    p.sub = { charge, exp, canceled: false };
    await saveProg(id, p);
  });
  if (until != null) {
    setVip(id, until);
    pushMe(id, { vipUntil: until, dailyAmount: createStore.DAILY_BONUS * SHOP.VIP_DAILY_MULT });
  }
  sendProg(id);
  connsOf(id).forEach(c => send(c, { t: 'bonus', kind: 'sub', amount: SHOP.SUB.days, coins: null }));
}

const bot = createBot({
  token: BOT_TOKEN, publicUrl: SELF_URL, store,
  hooks: {
    createGroupRoom, lobbyInfo, onSub, groupAction, createGroupTourney, groupTourneyAction,
    tourneyGroup: id => { const t = tourneys.get(id); return t ? t.group : null; },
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
  .then(() => restoreTourneys())
  .then(() => { weeklyJob().catch(e => console.error('weekly job', e.message)); })
  .catch(e => console.error('Деректер қорына қосылу қатесі:', e.message))
  .finally(() => server.listen(PORT, () => {
    console.log('Дурак сервері іске қосылды: http://localhost:' + PORT, BOT_TOKEN ? '(Telegram тексеру қосулы)' : '(BOT_TOKEN жоқ — тексерусіз)');
    if (bot.enabled && !process.env.NO_BOT_SETUP) bot.setup().catch(e => console.error('[bot] setup', e.message));
  }));
