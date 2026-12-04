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
  const pub = p => ({ tg_id: p.tg_id, name: p.name, username: p.username, photo: p.photo, coins: p.coins, games: p.games, wins: p.wins, losses: p.losses, last_daily: p.last_daily });
  const addFriends = ids => { for (const a of ids) for (const b of ids) if (a !== b) friends.add(a + ':' + b); };
  return {
    kind: 'memory',
    async init() {},
    async upsertPlayer(u) {
      const isNew = !players.has(u.id);
      const p = players.get(u.id) || { tg_id: u.id, coins: START_COINS, games: 0, wins: 0, losses: 0, last_daily: null, last_rescue: 0, referred_by: null, created: Date.now() };
      p.name = u.name; p.username = u.username || null; p.photo = u.photo || p.photo || null;
      players.set(u.id, p);
      return { player: pub(p), isNew };
    },
    async getPlayer(id) { const p = players.get(id); return p ? pub(p) : null; },
    async settle({ room, bet, ids, durakId }) {
      const res = {};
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
        if (durakId != null && id === durakId) { p.losses++; delta = -paid; }
        else if (durakId != null) { p.wins++; p.coins += share; delta = share; }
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
        .map(p => ({ id: p.tg_id, name: p.name, photo: p.photo, coins: p.coins, wins: p.wins }));
    },
    async claimDaily(id, today) {
      const p = players.get(id);
      if (!p || p.last_daily === today) return null;
      p.last_daily = today; p.coins += DAILY_BONUS;
      return p.coins;
    },
    async rescue(id) {
      const p = players.get(id);
      if (!p || p.coins >= RESCUE_BELOW || Date.now() - (p.last_rescue || 0) < DAY_MS) return null;
      p.last_rescue = Date.now(); p.coins += RESCUE_AMOUNT;
      return p.coins;
    },
    async referral(newId, refId) {
      const n = players.get(newId), r = players.get(refId);
      if (!n || !r || newId === refId || n.referred_by) return false;
      n.referred_by = refId; n.coins += REF_BONUS; r.coins += REF_BONUS;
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
  const COLS = 'tg_id, name, username, photo, coins, games, wins, losses, last_daily';
  const norm = r => r && ({ ...r, tg_id: Number(r.tg_id) });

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
        referred_by: 'BIGINT NULL'
      };
      for (const [c, def] of Object.entries(add)) if (!have.has(c)) await pool.query(`ALTER TABLE players ADD COLUMN ${c} ${def}`);
    },
    async upsertPlayer(user) {
      const [ex] = await pool.execute('SELECT tg_id FROM players WHERE tg_id = ?', [user.id]);
      await pool.execute(
        'INSERT INTO players (tg_id, name, username, photo) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), username = VALUES(username), photo = COALESCE(VALUES(photo), photo)',
        [user.id, user.name.slice(0, 128), user.username || null, user.photo ? String(user.photo).slice(0, 512) : null]);
      return { player: await this.getPlayer(user.id), isNew: !ex.length };
    },
    async getPlayer(id) {
      const [rows] = await pool.execute(`SELECT ${COLS} FROM players WHERE tg_id = ?`, [id]);
      return norm(rows[0]) || null;
    },
    // Дурак әр жеңімпазға ставка төлейді (балансы жетпесе — барынша)
    async settle({ room, bet, ids, durakId }) {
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
            await conn.execute('UPDATE players SET coins = coins - ?, games = games + 1, losses = losses + 1 WHERE tg_id = ?', [paid, id]);
            deltas[id] = -paid;
          } else if (durakId != null) {
            await conn.execute('UPDATE players SET coins = coins + ?, games = games + 1, wins = wins + 1 WHERE tg_id = ?', [share, id]);
            deltas[id] = share;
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
          `SELECT tg_id AS id, name, photo, coins, wins FROM players
           WHERE tg_id = ? OR tg_id IN (SELECT b FROM friends WHERE a = ?)
           ORDER BY coins DESC, wins DESC LIMIT ${lim}`, [forId, forId]);
        return rows.map(r => ({ ...r, id: Number(r.id) }));
      }
      const [rows] = await pool.query(`SELECT tg_id AS id, name, photo, coins, wins FROM players ORDER BY coins DESC, wins DESC LIMIT ${lim}`);
      return rows.map(r => ({ ...r, id: Number(r.id) }));
    },
    async claimDaily(id, today) {
      const [r] = await pool.execute(
        'UPDATE players SET coins = coins + ?, last_daily = ? WHERE tg_id = ? AND (last_daily IS NULL OR last_daily <> ?)',
        [DAILY_BONUS, today, id, today]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).coins;
    },
    async rescue(id) {
      const now = Date.now();
      const [r] = await pool.execute(
        'UPDATE players SET coins = coins + ?, last_rescue = ? WHERE tg_id = ? AND coins < ? AND last_rescue < ?',
        [RESCUE_AMOUNT, now, id, RESCUE_BELOW, now - DAY_MS]);
      if (!r.affectedRows) return null;
      return (await this.getPlayer(id)).coins;
    },
    async referral(newId, refId) {
      if (newId === refId) return false;
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [ref] = await conn.execute('SELECT tg_id FROM players WHERE tg_id = ?', [refId]);
        const [r] = await conn.execute('UPDATE players SET referred_by = ?, coins = coins + ? WHERE tg_id = ? AND referred_by IS NULL', [refId, REF_BONUS, newId]);
        if (!ref.length || !r.affectedRows) { await conn.rollback(); return false; }
        await conn.execute('UPDATE players SET coins = coins + ? WHERE tg_id = ?', [REF_BONUS, refId]);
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
