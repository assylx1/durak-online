// Ойыншыларды сақтау: DATABASE_URL болса MySQL, болмаса жадта (тек тексеру үшін).
const START_COINS = 1000;

function memoryStore() {
  const players = new Map();
  const games = [];
  return {
    kind: 'memory',
    async init() {},
    async upsertPlayer(u) {
      const p = players.get(u.id) || { tg_id: u.id, coins: START_COINS, games: 0, wins: 0, losses: 0 };
      p.name = u.name; p.username = u.username || null;
      players.set(u.id, p);
      return { ...p };
    },
    async getPlayer(id) { const p = players.get(id); return p ? { ...p } : null; },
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
      for (const id of known) {
        const p = players.get(id);
        p.games++;
        if (durakId != null && id === durakId) p.losses++;
        else if (durakId != null) { p.wins++; p.coins += share; }
        res[id] = p.coins;
      }
      games.push({ room, bet, ids, durakId, at: Date.now() });
      return res;
    },
    async top(limit) {
      return [...players.values()].sort((a, b) => b.coins - a.coins).slice(0, limit)
        .map(p => ({ name: p.name, coins: p.coins, wins: p.wins }));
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
    },
    async upsertPlayer(user) {
      await pool.execute(
        'INSERT INTO players (tg_id, name, username) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), username = VALUES(username)',
        [user.id, user.name.slice(0, 128), user.username || null]);
      const [rows] = await pool.execute('SELECT tg_id, name, coins, games, wins, losses FROM players WHERE tg_id = ?', [user.id]);
      return rows[0];
    },
    async getPlayer(id) {
      const [rows] = await pool.execute('SELECT tg_id, name, coins, games, wins, losses FROM players WHERE tg_id = ?', [id]);
      return rows[0] || null;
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
        for (const id of known) {
          if (durakId != null && id === durakId)
            await conn.execute('UPDATE players SET coins = coins - ?, games = games + 1, losses = losses + 1 WHERE tg_id = ?', [paid, id]);
          else if (durakId != null)
            await conn.execute('UPDATE players SET coins = coins + ?, games = games + 1, wins = wins + 1 WHERE tg_id = ?', [share, id]);
          else
            await conn.execute('UPDATE players SET games = games + 1 WHERE tg_id = ?', [id]);
        }
        await conn.execute('INSERT INTO games (room, bet, players, durak_id) VALUES (?, ?, ?, ?)',
          [room, bet, JSON.stringify(ids), durakId != null ? durakId : null]);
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
    async top(limit) {
      const [rows] = await pool.query('SELECT name, coins, wins FROM players ORDER BY coins DESC, wins DESC LIMIT ?', [limit]);
      return rows;
    }
  };
}

module.exports = function createStore() {
  const url = process.env.DATABASE_URL;
  if (url) return mysqlStore(url);
  console.warn('DATABASE_URL жоқ — ойыншылар тек жадта сақталады (сервер қайта қосылса өшеді).');
  return memoryStore();
};
module.exports.START_COINS = START_COINS;
