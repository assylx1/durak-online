// Ойыншыларды сақтау: DATABASE_URL болса MySQL/TiDB, болмаса жадта (тек тексеру үшін).
const START_COINS = 1000;
const DAILY_BONUS = 100;      // күнделікті бонус
const RESCUE_BELOW = 50;      // балансы осыдан аз болса — көмек
const RESCUE_AMOUNT = 200;    // банкрот көмегі (тәулігіне бір рет)
const REF_BONUS = 300;        // шақырған және шақырылған досқа
const DAY_MS = 86400e3;

function memoryStore() {
  const players = new Map();
  const games = [];            // {id, room, bet, at, rows:[{id, delta, durak}]}
  const friends = new Set();   // "a:b"
  const payments = new Map();  // charge_id -> {...}
  const weekly = new Map();    // week -> Map(id -> {pts, wins, games})
  const kv = new Map();
  const pub = p => ({ tg_id: p.tg_id, name: p.name, username: p.username, photo: p.photo, coins: p.coins, games: p.games, wins: p.wins, losses: p.losses, last_daily: p.last_daily, diamonds: p.diamonds, vip_until: p.vip_until, vip_trial: p.vip_trial || 0 });
  const addFriends = ids => { for (const a of ids) for (const b of ids) if (a !== b) friends.add(a + ':' + b); };
  return {
    kind: 'memory',
    async init() {},
    async upsertPlayer(u) {
      const isNew = !players.has(u.id);
      const p = players.get(u.id) || { tg_id: u.id, coins: START_COINS, games: 0, wins: 0, losses: 0, last_daily: null, last_rescue: 0, referred_by: null, created: Date.now(), diamonds: 0, vip_until: 0, vip_trial: 0 };
      p.name = u.name; p.username = u.username || null; p.photo = u.photo || p.photo || null; p.last_seen = Date.now();
      players.set(u.id, p);
      return { player: pub(p), isNew };
    },
    async getPlayer(id) { const p = players.get(id); return p ? pub(p) : null; },
    async settle({ room, bet, ids, durakId, vipIds, winBonus, lossBack }) {
      const res = {};
      const isV = id => (vipIds || []).includes(id);
      const known = ids.filter(id => players.has(id));
      const winners = known.filter(id => id !== durakId);
      let paid = 0;
      if (durakId != null && players.has(durakId) && bet > 0 && winners.length) {
        const d = players.get(durakId);
        paid = Math.min(d.coins, bet * winners.length);
        d.coins -= paid;
      }
      const share = winners.length ? Math.floor(paid / winners.length) : 0;
      const rows = [];
      for (const id of known) {
        const p = players.get(id);
        p.games++;
        let delta = 0;
        if (durakId != null && id === durakId) {
          const back = isV(id) ? Math.floor(paid * (lossBack || 0)) : 0;
          p.losses++; p.coins += back; delta = back - paid;
        } else if (durakId != null) {
          const win = share + (isV(id) ? Math.floor(share * (winBonus || 0)) : 0);
          p.wins++; p.coins += win; delta = win;
        }
        rows.push({ id, delta, durak: id === durakId });
        res[id] = p.coins;
      }
      games.push({ id: games.length + 1, room, bet, at: Date.now(), n: ids.length, rows });
      addFriends(known);
      return res;
    },
    async top(limit, forId) {
      let list = [...players.values()];
      if (forId != null) list = list.filter(p => p.tg_id === forId || friends.has(forId + ':' + p.tg_id));
      return list.sort((a, b) => b.coins - a.coins || b.wins - a.wins).slice(0, limit)
        .map(p => ({ id: p.tg_id, name: p.name, photo: p.photo, coins: p.coins, wins: p.wins, vip_until: p.vip_until }));
    },
    async rank(id) {
      const p = players.get(id);
      if (!p) return null;
      return 1 + [...players.values()].filter(x => x.coins > p.coins || (x.coins === p.coins && x.wins > p.wins)).length;
    },
    async claimDaily(id, today, amount, dia) {
      const p = players.get(id);
      if (!p || p.last_daily === today) return null;
      p.last_daily = today; p.coins += amount || DAILY_BONUS; p.diamonds += dia || 0;
      return p.coins;
    },
    async rescue(id, amount) {
      const p = players.get(id);
      if (!p || p.coins >= RESCUE_BELOW || Date.now() - (p.last_rescue || 0) < DAY_MS) return null;
      p.last_rescue = Date.now(); p.coins += amount || RESCUE_AMOUNT;
      return p.coins;
    },
    async addPayment({ chargeId, id, stars, diamonds, payload }) {
      if (payments.has(chargeId)) return null;
      const p = players.get(id);
      if (!p) return null;
      payments.set(chargeId, { charge_id: chargeId, tg_id: id, name: p.name, stars, diamonds, payload, refunded: 0, at: Date.now() });
      p.diamonds += diamonds;
      return { diamonds: p.diamonds };
    },
    async refundPayment(chargeId) {
      const x = payments.get(chargeId);
      if (!x || x.refunded) return null;
      x.refunded = 1;
      const p = players.get(x.tg_id); p.diamonds = Math.max(0, p.diamonds - x.diamonds);
      return { id: x.tg_id, stars: x.stars, diamonds: p.diamonds };
    },
    async getPayment(chargeId) { return payments.get(chargeId) || null; },
    async listPayments(limit) { return [...payments.values()].reverse().slice(0, limit || 30); },
    async buyVip(id, cost, days, cur) {
      const p = players.get(id);
      const f = cur === 'coins' ? 'coins' : 'diamonds';
      if (!p || !(cost > 0) || p[f] < cost) return null;
      p[f] -= cost;
      p.vip_until = Math.max(Date.now(), p.vip_until || 0) + days * DAY_MS;
      return { diamonds: p.diamonds, coins: p.coins, vip_until: p.vip_until };
    },
    async trialVip(id, days) {
      const p = players.get(id);
      if (!p || p.vip_trial) return null;
      p.vip_trial = 1;
      p.vip_until = Math.max(Date.now(), p.vip_until || 0) + days * DAY_MS;
      return { vip_until: p.vip_until };
    },
    async exchange(id, diamonds, rate) {
      const p = players.get(id);
      if (!p || diamonds <= 0 || p.diamonds < diamonds) return null;
      p.diamonds -= diamonds; p.coins += diamonds * rate;
      return { diamonds: p.diamonds, coins: p.coins };
    },
    async adminDiamonds(id, delta) {
      const p = players.get(id);
      if (!p) return null;
      p.diamonds = Math.max(0, p.diamonds + delta);
      return p.diamonds;
    },
    async referral(newId, refId, dia) {
      const n = players.get(newId), r = players.get(refId);
      if (!n || !r || newId === refId || n.referred_by) return false;
      n.referred_by = refId; n.coins += REF_BONUS; r.coins += REF_BONUS;
      n.diamonds += dia || 0; r.diamonds += dia || 0;
      addFriends([newId, refId]);
      return true;
    },
    async profile(id) {
      const p = players.get(id);
      if (!p) return null;
      const recent = games.filter(g => g.rows.some(r => r.id === id)).slice(-10).reverse()
        .map(g => { const r = g.rows.find(x => x.id === id); return { at: g.at, bet: g.bet, n: g.n, delta: r.delta, durak: r.durak }; });
      const invited = [...players.values()].filter(x => x.referred_by === id).length;
      return { player: pub(p), recent, invited };
    },
    async adminStats(today) {
      const list = [...players.values()];
      return { players: list.length, coins: list.reduce((a, p) => a + p.coins, 0), games: games.length,
        gamesToday: games.filter(g => Date.now() - g.at < DAY_MS).length };
    },
    async adminSearch(q) {
      q = String(q || '').toLowerCase();
      return [...players.values()].filter(p => !q || String(p.name).toLowerCase().includes(q) || String(p.username || '').toLowerCase().includes(q) || String(p.tg_id) === q)
        .sort((a, b) => b.coins - a.coins).slice(0, 50).map(pub);
    },
    async adminCoins(id, delta) {
      const p = players.get(id);
      if (!p) return null;
      p.coins = Math.max(0, p.coins + delta);
      return p.coins;
    },
    // ---------- прогресс (XP, медальдар, тапсырмалар, заттар, баптаулар) ----------
    async getProg(id) { const p = players.get(id); return p ? JSON.parse(JSON.stringify(p.prog || {})) : null; },
    async setProg(id, prog) { const p = players.get(id); if (p) p.prog = JSON.parse(JSON.stringify(prog)); },
    // delta < 0 болса — жеткілікті болғанда ғана шегереді
    async addCoins(id, delta) {
      const p = players.get(id);
      if (!p || (delta < 0 && p.coins < -delta)) return null;
      p.coins += delta; return p.coins;
    },
    async addDiamonds(id, delta) {
      const p = players.get(id);
      if (!p || (delta < 0 && p.diamonds < -delta)) return null;
      p.diamonds += delta; return p.diamonds;
    },
    async setVipUntil(id, ts) {
      const p = players.get(id);
      if (!p) return null;
      p.vip_until = Math.max(Number(p.vip_until || 0), ts); return p.vip_until;
    },
    async extendVip(id, days) {
      const p = players.get(id);
      if (!p) return null;
      p.vip_until = Math.max(Date.now(), Number(p.vip_until || 0)) + days * DAY_MS; return p.vip_until;
    },
    async weeklyAdd(week, id, pts, win) {
      if (!weekly.has(week)) weekly.set(week, new Map());
      const w = weekly.get(week), r = w.get(id) || { pts: 0, wins: 0, games: 0 };
      r.pts += pts; r.wins += win ? 1 : 0; r.games++; w.set(id, r);
    },
    async weeklyTop(week, limit) {
      const w = weekly.get(week) || new Map();
      return [...w.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].wins - a[1].wins).slice(0, limit)
        .map(([id, r]) => { const p = players.get(id) || {}; return { id, name: p.name, photo: p.photo, vip_until: p.vip_until, ...r }; });
    },
    async weeklyRank(week, id) {
      const w = weekly.get(week) || new Map(), me = w.get(id);
      if (!me) return null;
      return { rank: 1 + [...w.values()].filter(r => r.pts > me.pts || (r.pts === me.pts && r.wins > me.wins)).length, ...me };
    },
    async kvGet(k) { return kv.has(k) ? JSON.parse(kv.get(k)) : null; },
    async kvSet(k, v) { if (v == null) kv.delete(k); else kv.set(k, JSON.stringify(v)); },
    async friendList(id) {
      return [...friends].filter(x => x.startsWith(id + ':')).map(x => players.get(Number(x.split(':')[1]))).filter(Boolean)
        .map(p => ({ id: p.tg_id, name: p.name, photo: p.photo, vip_until: p.vip_until }));
    },
    async areFriends(a, b) { return friends.has(a + ':' + b); },
    async dailyCandidates(today, since) {
      return [...players.values()].filter(p => p.last_daily !== today && (p.last_seen || p.created || 0) >= since).map(p => p.tg_id);
    }
  };
}

function mysqlStore(url) {
  const mysql = require('mysql2/promise');
  const u = new URL(url);
  const pool = mysql.createPool({
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: (u.pathname || '/').slice(1) || 'defaultdb',
    ssl: /ssl|aiven|tidb|planetscale/i.test(url) || process.env.DB_SSL === '1' ? { rejectUnauthorized: false } : undefined,
    waitForConnections: true,
    connectionLimit: 5,
    charset: 'utf8mb4'
  });
  const COLS = 'tg_id, name, username, photo, coins, games, wins, losses, last_daily, diamonds, vip_until, vip_trial';
  const norm = r => r && ({ ...r, tg_id: Number(r.tg_id), vip_until: Number(r.vip_until || 0) });

  return {
    kind: 'mysql',
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS players (
        tg_id BIGINT NOT NULL PRIMARY KEY,
        name VARCHAR(128) NOT NULL DEFAULT '',
        username VARCHAR(64) NULL,
        coins INT NOT NULL DEFAULT ${START_COINS},
        games INT NOT NULL DEFAULT 0,
        wins INT NOT NULL DEFAULT 0,
        losses INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) CHARACTER SET utf8mb4`);
      await pool.query(`CREATE TABLE IF NOT EXISTS games (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        room VARCHAR(8) NOT NULL,
        bet INT NOT NULL,
        players JSON NOT NULL,
        durak_id BIGINT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) CHARACTER SET utf8mb4`);
      await pool.query(`CREATE TABLE IF NOT EXISTS game_players (
        game_id INT NOT NULL,
        tg_id BIGINT NOT NULL,
        delta INT NOT NULL DEFAULT 0,
        durak TINYINT NOT NULL DEFAULT 0,
        PRIMARY KEY (game_id, tg_id),
        KEY idx_gp_player (tg_id)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS payments (
        charge_id VARCHAR(191) NOT NULL PRIMARY KEY,
        tg_id BIGINT NOT NULL,
        stars INT NOT NULL,
        diamonds INT NOT NULL,
        payload VARCHAR(128) NULL,
        refunded TINYINT NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_pay_player (tg_id)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS friends (
        a BIGINT NOT NULL,
        b BIGINT NOT NULL,
        PRIMARY KEY (a, b)
      )`);
      // Ескі кестеге жаңа бағандарды қосу
      const [cols] = await pool.query("SELECT COLUMN_NAME AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'players'");
      const have = new Set(cols.map(r => String(r.c).toLowerCase()));
      const add = {
        photo: 'VARCHAR(512) NULL',
        last_daily: 'VARCHAR(10) NULL',
        last_rescue: 'BIGINT NOT NULL DEFAULT 0',
        referred_by: 'BIGINT NULL',
        diamonds: 'INT NOT NULL DEFAULT 0',
        vip_until: 'BIGINT NOT NULL DEFAULT 0',
        vip_trial: 'TINYINT NOT NULL DEFAULT 0',
        prog: 'MEDIUMTEXT NULL',
        last_seen: 'BIGINT NOT NULL DEFAULT 0'
      };
      for (const [c, def] of Object.entries(add)) if (!have.has(c)) await pool.query(`ALTER TABLE players ADD COLUMN ${c} ${def}`);
      await pool.query(`CREATE TABLE IF NOT EXISTS weekly (
        week VARCHAR(10) NOT NULL,
        tg_id BIGINT NOT NULL,
        pts INT NOT NULL DEFAULT 0,
        wins INT NOT NULL DEFAULT 0,
        games INT NOT NULL DEFAULT 0,
        PRIMARY KEY (week, tg_id),
        KEY idx_week_pts (week, pts)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS kv (
        k VARCHAR(191) NOT NULL PRIMARY KEY,
        v MEDIUMTEXT NOT NULL
      ) CHARACTER SET utf8mb4`);
    },
    async upsertPlayer(user) {
      const [ex] = await pool.execute('SELECT tg_id FROM players WHERE tg_id = ?', [user.id]);
      await pool.execute(
        'INSERT INTO players (tg_id, name, username, photo, last_seen) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), username = VALUES(username), photo = COALESCE(VALUES(photo), photo), last_seen = VALUES(last_seen)',
        [user.id, user.name.slice(0, 128), user.username || null, user.photo ? String(user.photo).slice(0, 512) : null, Date.now()]);
      return { player: await this.getPlayer(user.id), isNew: !ex.length };
    },
    async getPlayer(id) {
      const [rows] = await pool.execute(`SELECT ${COLS} FROM players WHERE tg_id = ?`, [id]);
      return norm(rows[0]) || null;
    },
    // Дурак әр жеңімпазға ставка төлейді (балансы жетпесе — барынша)
    async settle({ room, bet, ids, durakId, vipIds, winBonus, lossBack }) {
      const isV = id => (vipIds || []).includes(id);
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.query('SELECT tg_id, coins FROM players WHERE tg_id IN (?) FOR UPDATE', [ids]);
        const known = rows.map(r => Number(r.tg_id));
        const winners = known.filter(id => id !== durakId);
        let paid = 0;
        const d = rows.find(r => Number(r.tg_id) === durakId);
        if (d && bet > 0 && winners.length) paid = Math.min(d.coins, bet * winners.length);
        const share = winners.length ? Math.floor(paid / winners.length) : 0;
        const deltas = {};
        for (const id of known) {
          if (durakId != null && id === durakId) {
            const back = isV(id) ? Math.floor(paid * (lossBack || 0)) : 0;
            await conn.execute('UPDATE players SET coins = coins - ?, games = games + 1, losses = losses + 1 WHERE tg_id = ?', [paid - back, id]);
            deltas[id] = back - paid;
          } else if (durakId != null) {
            const win = share + (isV(id) ? Math.floor(share * (winBonus || 0)) : 0);
            await conn.execute('UPDATE players SET coins = coins + ?, games = games + 1, wins = wins + 1 WHERE tg_id = ?', [win, id]);
            deltas[id] = win;
          } else {
            await conn.execute('UPDATE players SET games = games + 1 WHERE tg_id = ?', [id]);
            deltas[id] = 0;
          }
        }
        const [ins] = await conn.execute('INSERT INTO games (room, bet, players, durak_id) VALUES (?, ?, ?, ?)',
          [room, bet, JSON.stringify(ids), durakId != null ? durakId : null]);
        for (const id of known)
          await conn.execute('INSERT INTO game_players (game_id, tg_id, delta, durak) VALUES (?, ?, ?, ?)', [ins.insertId, id, deltas[id], id === durakId ? 1 : 0]);
        for (const a of known) for (const b of known) if (a !== b)
          await conn.execute('INSERT IGNORE INTO friends (a, b) VALUES (?, ?)', [a, b]);
        await conn.commit();
        const [after] = await conn.query('SELECT tg_id, coins FROM players WHERE tg_id IN (?)', [ids]);
        const res = {};
        for (const r of after) res[Number(r.tg_id)] = r.coins;
        return res;
      } catch (e) {
        try { await conn.rollback(); } catch (e2) {}
        throw e;
      } finally {
        conn.release();
      }
    },
    async top(limit, forId) {
      const lim = Math.max(1, Math.min(100, limit | 0));
      if (forId != null) {
        const [rows] = await pool.query(
          `SELECT tg_id AS id, name, photo, coins, wins, vip_until FROM players
           WHERE tg_id = ? OR tg_id IN (SELECT b FROM friends WHERE a = ?)
           ORDER BY coins DESC, wins DESC LIMIT ${lim}`, [forId, forId]);
        return rows.map(r => ({ ...r, id: Number(r.id) }));
      }
      const [rows] = await pool.query(`SELECT tg_id AS id, name, photo, coins, wins, vip_until FROM players ORDER BY coins DESC, wins DESC LIMIT ${lim}`);
      return rows.map(r => ({ ...r, id: Number(r.id) }));
    },
    async rank(id) {
      const [me] = await pool.execute('SELECT coins, wins FROM players WHERE tg_id = ?', [id]);
      if (!me.length) return null;
      const [[r]] = await pool.execute('SELECT COUNT(*) AS n FROM players WHERE coins > ? OR (coins = ? AND wins > ?)', [me[0].coins, me[0].coins, me[0].wins]);
      return Number(r.n) + 1;
    },
    async claimDaily(id, today, amount, dia) {
      const [r] = await pool.execute(
        'UPDATE players SET coins = coins + ?, diamonds = diamonds + ?, last_daily = ? WHERE tg_id = ? AND (last_daily IS NULL OR last_daily <> ?)',
        [amount || DAILY_BONUS, dia || 0, today, id, today]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).coins;
    },
    async rescue(id, amount) {
      const now = Date.now();
      const [r] = await pool.execute(
        'UPDATE players SET coins = coins + ?, last_rescue = ? WHERE tg_id = ? AND coins < ? AND last_rescue < ?',
        [amount || RESCUE_AMOUNT, now, id, RESCUE_BELOW, now - DAY_MS]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).coins;
    },
    // Stars төлемі: бір charge_id екі рет есептелмейді
    async addPayment({ chargeId, id, stars, diamonds, payload }) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [ins] = await conn.execute('INSERT IGNORE INTO payments (charge_id, tg_id, stars, diamonds, payload) VALUES (?, ?, ?, ?, ?)',
          [chargeId, id, stars, diamonds, String(payload || '').slice(0, 128)]);
        if (!ins.affectedRows) { await conn.rollback(); return null; }
        await conn.execute('UPDATE players SET diamonds = diamonds + ? WHERE tg_id = ?', [diamonds, id]);
        await conn.commit();
      } catch (e) { try { await conn.rollback(); } catch (e2) {} throw e; } finally { conn.release(); }
      return { diamonds: (await this.getPlayer(id)).diamonds };
    },
    async refundPayment(chargeId) {
      const conn = await pool.getConnection();
      let row;
      try {
        await conn.beginTransaction();
        const [rows] = await conn.execute('SELECT tg_id, stars, diamonds FROM payments WHERE charge_id = ? AND refunded = 0 FOR UPDATE', [chargeId]);
        row = rows[0];
        if (!row) { await conn.rollback(); return null; }
        await conn.execute('UPDATE payments SET refunded = 1 WHERE charge_id = ?', [chargeId]);
        await conn.execute('UPDATE players SET diamonds = GREATEST(0, diamonds - ?) WHERE tg_id = ?', [row.diamonds, row.tg_id]);
        await conn.commit();
      } catch (e) { try { await conn.rollback(); } catch (e2) {} throw e; } finally { conn.release(); }
      const id = Number(row.tg_id);
      return { id, stars: row.stars, diamonds: (await this.getPlayer(id)).diamonds };
    },
    async getPayment(chargeId) {
      const [rows] = await pool.execute('SELECT charge_id, tg_id, stars, diamonds, refunded FROM payments WHERE charge_id = ?', [chargeId]);
      return rows[0] ? { ...rows[0], tg_id: Number(rows[0].tg_id) } : null;
    },
    async listPayments(limit) {
      const lim = Math.max(1, Math.min(100, limit | 0 || 30));
      const [rows] = await pool.query(`SELECT p.charge_id, p.tg_id, pl.name, p.stars, p.diamonds, p.refunded, p.created_at AS at
        FROM payments p LEFT JOIN players pl ON pl.tg_id = p.tg_id ORDER BY p.created_at DESC LIMIT ${lim}`);
      return rows.map(r => ({ ...r, tg_id: Number(r.tg_id), at: new Date(r.at).getTime() }));
    },
    async buyVip(id, cost, days, cur) {
      if (!(cost > 0)) return null;
      const f = cur === 'coins' ? 'coins' : 'diamonds';
      const now = Date.now();
      const [r] = await pool.execute(
        `UPDATE players SET ${f} = ${f} - ?, vip_until = GREATEST(vip_until, ?) + ? WHERE tg_id = ? AND ${f} >= ?`,
        [cost, now, days * DAY_MS, id, cost]);
      if (!r.affectedRows) return null;
      const p = await this.getPlayer(id);
      return { diamonds: p.diamonds, coins: p.coins, vip_until: p.vip_until };
    },
    async trialVip(id, days) {
      const [r] = await pool.execute(
        'UPDATE players SET vip_trial = 1, vip_until = GREATEST(vip_until, ?) + ? WHERE tg_id = ? AND vip_trial = 0',
        [Date.now(), days * DAY_MS, id]);
      if (!r.affectedRows) return null;
      const p = await this.getPlayer(id);
      return { vip_until: p.vip_until };
    },
    async exchange(id, diamonds, rate) {
      if (!(diamonds > 0)) return null;
      const [r] = await pool.execute('UPDATE players SET diamonds = diamonds - ?, coins = coins + ? WHERE tg_id = ? AND diamonds >= ?',
        [diamonds, diamonds * rate, id, diamonds]);
      if (!r.affectedRows) return null;
      const p = await this.getPlayer(id);
      return { diamonds: p.diamonds, coins: p.coins };
    },
    async adminDiamonds(id, delta) {
      const [r] = await pool.execute('UPDATE players SET diamonds = GREATEST(0, diamonds + ?) WHERE tg_id = ?', [delta, id]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).diamonds;
    },
    async referral(newId, refId, dia) {
      if (newId === refId) return false;
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [ref] = await conn.execute('SELECT tg_id FROM players WHERE tg_id = ?', [refId]);
        const [r] = await conn.execute('UPDATE players SET referred_by = ?, coins = coins + ?, diamonds = diamonds + ? WHERE tg_id = ? AND referred_by IS NULL', [refId, REF_BONUS, dia || 0, newId]);
        if (!ref.length || !r.affectedRows) { await conn.rollback(); return false; }
        await conn.execute('UPDATE players SET coins = coins + ?, diamonds = diamonds + ? WHERE tg_id = ?', [REF_BONUS, dia || 0, refId]);
        await conn.execute('INSERT IGNORE INTO friends (a, b) VALUES (?, ?), (?, ?)', [newId, refId, refId, newId]);
        await conn.commit();
        return true;
      } catch (e) {
        try { await conn.rollback(); } catch (e2) {}
        throw e;
      } finally {
        conn.release();
      }
    },
    async profile(id) {
      const player = await this.getPlayer(id);
      if (!player) return null;
      const [rows] = await pool.execute(
        `SELECT g.created_at AS at, g.bet, JSON_LENGTH(g.players) AS n, gp.delta, gp.durak
         FROM game_players gp JOIN games g ON g.id = gp.game_id
         WHERE gp.tg_id = ? ORDER BY gp.game_id DESC LIMIT 10`, [id]);
      const [[inv]] = await pool.execute('SELECT COUNT(*) AS c FROM players WHERE referred_by = ?', [id]);
      return {
        player,
        recent: rows.map(r => ({ at: new Date(r.at).getTime(), bet: r.bet, n: Number(r.n), delta: r.delta, durak: !!r.durak })),
        invited: Number(inv.c)
      };
    },
    async adminStats(today) {
      const [[p]] = await pool.query('SELECT COUNT(*) AS players, COALESCE(SUM(coins), 0) AS coins FROM players');
      const [[g]] = await pool.query('SELECT COUNT(*) AS games FROM games');
      const [[t]] = await pool.query('SELECT COUNT(*) AS c FROM games WHERE created_at >= NOW() - INTERVAL 24 HOUR');
      return { players: Number(p.players), coins: Number(p.coins), games: Number(g.games), gamesToday: Number(t.c) };
    },
    async adminSearch(q) {
      q = String(q || '').trim();
      let rows;
      if (!q) [rows] = await pool.query(`SELECT ${COLS} FROM players ORDER BY updated_at DESC LIMIT 50`);
      else [rows] = await pool.execute(
        `SELECT ${COLS} FROM players WHERE name LIKE ? OR username LIKE ? OR CAST(tg_id AS CHAR) = ? ORDER BY coins DESC LIMIT 50`,
        ['%' + q + '%', '%' + q.replace(/^@/, '') + '%', q]);
      return rows.map(norm);
    },
    async adminCoins(id, delta) {
      const [r] = await pool.execute('UPDATE players SET coins = GREATEST(0, coins + ?) WHERE tg_id = ?', [delta, id]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).coins;
    },
    // ---------- прогресс ----------
    async getProg(id) {
      const [rows] = await pool.execute('SELECT prog FROM players WHERE tg_id = ?', [id]);
      if (!rows.length) return null;
      try { return JSON.parse(rows[0].prog || '{}') || {}; } catch (e) { return {}; }
    },
    async setProg(id, prog) { await pool.execute('UPDATE players SET prog = ? WHERE tg_id = ?', [JSON.stringify(prog), id]); },
    async addCoins(id, delta) {
      const [r] = await pool.execute('UPDATE players SET coins = coins + ? WHERE tg_id = ? AND coins + ? >= 0', [delta, id, delta]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).coins;
    },
    async addDiamonds(id, delta) {
      const [r] = await pool.execute('UPDATE players SET diamonds = diamonds + ? WHERE tg_id = ? AND diamonds + ? >= 0', [delta, id, delta]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).diamonds;
    },
    async setVipUntil(id, ts) {
      const [r] = await pool.execute('UPDATE players SET vip_until = GREATEST(vip_until, ?) WHERE tg_id = ?', [ts, id]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).vip_until;
    },
    async extendVip(id, days) {
      const [r] = await pool.execute('UPDATE players SET vip_until = GREATEST(vip_until, ?) + ? WHERE tg_id = ?', [Date.now(), days * DAY_MS, id]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).vip_until;
    },
    async weeklyAdd(week, id, pts, win) {
      await pool.execute('INSERT INTO weekly (week, tg_id, pts, wins, games) VALUES (?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE pts = pts + VALUES(pts), wins = wins + VALUES(wins), games = games + 1',
        [week, id, pts, win ? 1 : 0]);
    },
    async weeklyTop(week, limit) {
      const [rows] = await pool.query(
        `SELECT w.tg_id AS id, w.pts, w.wins, w.games, p.name, p.photo, p.vip_until FROM weekly w JOIN players p ON p.tg_id = w.tg_id
         WHERE w.week = ? ORDER BY w.pts DESC, w.wins DESC LIMIT ${Number(limit) | 0}`, [week]);
      return rows.map(r => ({ ...r, id: Number(r.id), vip_until: Number(r.vip_until || 0) }));
    },
    async weeklyRank(week, id) {
      const [me] = await pool.execute('SELECT pts, wins, games FROM weekly WHERE week = ? AND tg_id = ?', [week, id]);
      if (!me.length) return null;
      const [[r]] = await pool.execute('SELECT COUNT(*) AS n FROM weekly WHERE week = ? AND (pts > ? OR (pts = ? AND wins > ?))', [week, me[0].pts, me[0].pts, me[0].wins]);
      return { rank: Number(r.n) + 1, pts: me[0].pts, wins: me[0].wins, games: me[0].games };
    },
    async kvGet(k) {
      const [rows] = await pool.execute('SELECT v FROM kv WHERE k = ?', [k]);
      try { return rows.length ? JSON.parse(rows[0].v) : null; } catch (e) { return null; }
    },
    async kvSet(k, v) {
      if (v == null) await pool.execute('DELETE FROM kv WHERE k = ?', [k]);
      else await pool.execute('INSERT INTO kv (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, JSON.stringify(v)]);
    },
    async friendList(id) {
      const [rows] = await pool.execute('SELECT p.tg_id AS id, p.name, p.photo, p.vip_until FROM friends f JOIN players p ON p.tg_id = f.b WHERE f.a = ? ORDER BY p.name LIMIT 100', [id]);
      return rows.map(r => ({ ...r, id: Number(r.id), vip_until: Number(r.vip_until || 0) }));
    },
    async areFriends(a, b) {
      const [rows] = await pool.execute('SELECT 1 FROM friends WHERE a = ? AND b = ?', [a, b]);
      return rows.length > 0;
    },
    async dailyCandidates(today, since) {
      const [rows] = await pool.execute('SELECT tg_id FROM players WHERE (last_daily IS NULL OR last_daily <> ?) AND last_seen >= ? LIMIT 5000', [today, since]);
      return rows.map(r => Number(r.tg_id));
    }
  };
}

module.exports = function createStore() {
  const url = process.env.DATABASE_URL;
  if (url) return mysqlStore(url);
  console.warn('DATABASE_URL жоқ — ойыншылар тек жадта сақталады (сервер қайта қосылса өшеді).');
  return memoryStore();
};
Object.assign(module.exports, { START_COINS, DAILY_BONUS, RESCUE_BELOW, RESCUE_AMOUNT, REF_BONUS });
