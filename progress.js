// Деңгей, медальдар және күнделікті тапсырмалар (таза функциялар — серверде де, тестте де қолданылады)

// L-деңгейден келесіге өту үшін қажет XP
const needXp = L => 100 + (L - 1) * 50;
function levelOf(xp) {
  let L = 1, rest = Math.max(0, xp | 0);
  while (rest >= needXp(L) && L < 200) { rest -= needXp(L); L++; }
  return { level: L, cur: rest, need: needXp(L) };
}
// Бір ойын үшін XP
function xpFor(ev) {
  let xp = 10;
  if (ev.win) xp += 15;
  xp += Math.min(15, Math.floor((ev.bet || 0) / 100));
  if (ev.tourney) xp += 10;
  return xp;
}
// Жаңа деңгейге шыққандағы сыйлық (₸)
const levelReward = L => Math.min(2000, 50 * L);

// c — ойыншының жинақталған есептегіштері
const ACH = [
  { id: 'first_win', icon: '🥇', kk: 'Алғашқы жеңіс', ru: 'Первая победа', test: c => c.wins >= 1, reward: 100 },
  { id: 'wins10', icon: '🎖', kk: '10 жеңіс', ru: '10 побед', test: c => c.wins >= 10, reward: 200 },
  { id: 'wins100', icon: '🏅', kk: '100 жеңіс', ru: '100 побед', test: c => c.wins >= 100, reward: 1000 },
  { id: 'wins500', icon: '🏆', kk: '500 жеңіс', ru: '500 побед', test: c => c.wins >= 500, reward: 5000 },
  { id: 'games50', icon: '🎴', kk: '50 ойын', ru: '50 игр', test: c => c.games >= 50, reward: 300 },
  { id: 'games500', icon: '🃏', kk: '500 ойын', ru: '500 игр', test: c => c.games >= 500, reward: 2000 },
  { id: 'streak5', icon: '🔥', kk: 'Қатарынан 5 жеңіс', ru: '5 побед подряд', test: c => c.bestStreak >= 5, reward: 500 },
  { id: 'streak10', icon: '☄️', kk: 'Қатарынан 10 жеңіс', ru: '10 побед подряд', test: c => c.bestStreak >= 10, reward: 1500 },
  { id: 'transfer25', icon: '↪️', kk: '25 перевод', ru: '25 переводов', test: c => c.transfers >= 25, reward: 300 },
  { id: 'transfer250', icon: '🌀', kk: '250 перевод', ru: '250 переводов', test: c => c.transfers >= 250, reward: 1500 },
  { id: 'catcher', icon: '🚨', kk: 'Шулерді ұстадым', ru: 'Поймал шулера', test: c => c.caught >= 1, reward: 200 },
  { id: 'sheriff', icon: '👮', kk: '25 шулер ұстау', ru: 'Поймал 25 шулеров', test: c => c.caught >= 25, reward: 1000 },
  { id: 'highroller', icon: '💰', kk: '1000 ₸+ ставкада жеңу', ru: 'Победа при ставке 1000 ₸+', test: c => c.bigWins >= 1, reward: 500 },
  { id: 'tourney', icon: '🏆', kk: 'Турнир чемпионы', ru: 'Чемпион турнира', test: c => c.tourneyWins >= 1, reward: 1000 },
  { id: 'champ', icon: '👑', kk: 'Апта чемпионы', ru: 'Чемпион недели', test: c => c.weeklyChamp >= 1, reward: 2000 },
  { id: 'generous', icon: '🎁', kk: 'Досқа сыйлық жасадым', ru: 'Сделал подарок другу', test: c => c.gifts >= 1, reward: 100 },
  { id: 'level10', icon: '⭐', kk: '10-деңгей', ru: '10-й уровень', test: c => c.level >= 10, reward: 1000 },
  { id: 'level25', icon: '🌟', kk: '25-деңгей', ru: '25-й уровень', test: c => c.level >= 25, reward: 3000 }
];

// Күнделікті тапсырмалар. ev — ойын оқиғасының қай есептегішін арттыратыны
const QUESTS = [
  { id: 'play3', kk: '3 ойын ойна', ru: 'Сыграй 3 игры', key: 'games', goal: 3, reward: 150, xp: 30, group: 'a' },
  { id: 'play6', kk: '6 ойын ойна', ru: 'Сыграй 6 игр', key: 'games', goal: 6, reward: 300, xp: 60, group: 'a' },
  { id: 'win2', kk: '2 рет жең', ru: 'Победи 2 раза', key: 'wins', goal: 2, reward: 200, xp: 40, group: 'b' },
  { id: 'win4', kk: '4 рет жең', ru: 'Победи 4 раза', key: 'wins', goal: 4, reward: 400, xp: 80, group: 'b' },
  { id: 'transfer3', kk: '3 перевод жаса', ru: 'Сделай 3 перевода', key: 'transfers', goal: 3, reward: 150, xp: 30, group: 'c' },
  { id: 'bet200', kk: '200 ₸+ ставкада ойна', ru: 'Сыграй со ставкой 200 ₸+', key: 'bet200', goal: 1, reward: 150, xp: 20, group: 'c' },
  { id: 'big4', kk: '4+ ойыншымен ойна', ru: 'Сыграй с 4+ игроками', key: 'big', goal: 1, reward: 150, xp: 20, group: 'c' },
  { id: 'cheat1', kk: 'Шулер режимінде ойна', ru: 'Сыграй в режиме шулера', key: 'cheat', goal: 1, reward: 100, xp: 20, group: 'c' },
  { id: 'catch1', kk: 'Шулерді ұста', ru: 'Поймай шулера', key: 'caught', goal: 1, reward: 200, xp: 40, group: 'c' },
  { id: 'tourney1', kk: 'Турнирде ойна', ru: 'Сыграй в турнире', key: 'tourney', goal: 1, reward: 200, xp: 40, group: 'c' }
];

function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// Әр ойыншыға әр күні 3 тапсырма: a, b және c топтарынан бір-бірден
function questsFor(id, day) {
  const pick = (g, salt) => { const pool = QUESTS.filter(q => q.group === g); return pool[hash(id + ':' + day + ':' + salt) % pool.length]; };
  return [pick('a', 1), pick('b', 2), pick('c', 3)].map(q => ({ id: q.id, p: 0, done: false }));
}
const questDef = id => QUESTS.find(q => q.id === id);

// Апта кілті (Қазақстан уақытымен, дүйсенбіден басталады): '2026-W49'
function weekKey(ts) {
  const d = new Date((ts || Date.now()) + 5 * 3600e3);
  const day = (d.getUTCDay() + 6) % 7;            // дүйсенбі = 0
  const th = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const y = th.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((th - jan4) / 86400e3 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
// Келесі дүйсенбі 00:00 (Қазақстан уақыты) — миллисекундпен
function weekEndsAt(ts) {
  const now = ts || Date.now();
  const d = new Date(now + 5 * 3600e3);
  const day = (d.getUTCDay() + 6) % 7;
  const mon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 7);
  return mon - 5 * 3600e3;
}

// Прогресс объектісін толтыру (ескі ойыншыларға да)
function normProg(p) {
  p = p || {};
  p.xp = p.xp | 0;
  p.c = Object.assign({ games: 0, wins: 0, streak: 0, bestStreak: 0, transfers: 0, caught: 0, bigWins: 0, tourneyWins: 0, weeklyChamp: 0, gifts: 0, level: 1 }, p.c || {});
  p.ach = p.ach || {};                 // id -> алған уақыты
  p.items = Array.isArray(p.items) ? p.items : [];
  p.eq = Object.assign({ back: 'red', felt: 'green', frame: '' }, p.eq || {});
  p.notif = Object.assign({ turn: true, invite: true, daily: true }, p.notif || {});
  p.q = p.q || null;                   // { day, list }
  return p;
}

// Ойын нәтижесін қолдану. Қайтарады: { coins: сыйлық ₸, events: [...] }
function applyGame(p, ev, day) {
  normProg(p);
  const out = { coins: 0, events: [] };
  const c = p.c;
  c.games++;
  if (ev.win) { c.wins++; c.streak++; c.bestStreak = Math.max(c.bestStreak, c.streak); if ((ev.bet || 0) >= 1000) c.bigWins++; }
  else if (ev.durak) c.streak = 0;
  c.transfers += ev.transfers || 0;
  c.caught += ev.caught || 0;
  // XP және деңгей
  const before = levelOf(p.xp).level;
  p.xp += xpFor(ev);
  // Тапсырмалар
  if (!p.q || p.q.day !== day) p.q = { day, list: questsFor(ev.id, day) };
  const inc = { games: 1, wins: ev.win ? 1 : 0, transfers: ev.transfers || 0, caught: ev.caught || 0,
    bet200: (ev.bet || 0) >= 200 ? 1 : 0, big: (ev.n || 0) >= 4 ? 1 : 0, cheat: ev.cheat ? 1 : 0, tourney: ev.tourney ? 1 : 0 };
  for (const q of p.q.list) {
    if (q.done) continue;
    const d = questDef(q.id);
    if (!d) continue;
    q.p = Math.min(d.goal, q.p + (inc[d.key] || 0));
    if (q.p >= d.goal) {
      q.done = true; out.coins += d.reward; p.xp += d.xp;
      out.events.push({ kind: 'quest', id: d.id, reward: d.reward });
    }
  }
  const after = levelOf(p.xp).level;
  c.level = after;
  for (let L = before + 1; L <= after; L++) { out.coins += levelReward(L); out.events.push({ kind: 'level', level: L, reward: levelReward(L) }); }
  out.coins += checkAch(p, out.events);
  return out;
}
// Жаңа медальдарды тексеру; сыйлық сомасын қайтарады
function checkAch(p, events) {
  normProg(p);
  let coins = 0;
  for (const a of ACH) {
    if (p.ach[a.id] || !a.test(p.c)) continue;
    p.ach[a.id] = Date.now(); coins += a.reward;
    events.push({ kind: 'ach', id: a.id, reward: a.reward });
  }
  return coins;
}
// Клиентке жіберілетін қысқаша көрініс
function progView(p, id, day) {
  normProg(p);
  if (!p.q || p.q.day !== day) p.q = { day, list: questsFor(id, day) };
  const lv = levelOf(p.xp);
  return {
    xp: p.xp, level: lv.level, cur: lv.cur, need: lv.need, c: p.c,
    ach: ACH.map(a => ({ id: a.id, icon: a.icon, kk: a.kk, ru: a.ru, reward: a.reward, at: p.ach[a.id] || 0 })),
    quests: p.q.list.map(q => { const d = questDef(q.id) || {}; return { id: q.id, kk: d.kk, ru: d.ru, goal: d.goal, p: q.p, done: q.done, reward: d.reward }; }),
    items: p.items, eq: p.eq, notif: p.notif, sub: p.sub || null
  };
}

module.exports = { needXp, levelOf, xpFor, levelReward, ACH, QUESTS, questsFor, weekKey, weekEndsAt, normProg, applyGame, checkAch, progView };
