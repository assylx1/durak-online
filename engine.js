// Ойын ережелері: браузерде де, серверде де бірдей жұмыс істейді.
(function (root) {
  const SUITS = ['♠', '♥', '♦', '♣'];

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const sameCard = (a, b) => a && b && a.s === b.s && a.r === b.r;
  const beatsT = (trump, a, d) => (d.s === a.s && d.r > a.r) || (d.s === trump && a.s !== trump);
  const value = (trump, c) => c.r + (c.s === trump ? 100 : 0);
  const sortHand = (trump, h) => h.sort((a, b) => value(trump, a) - value(trump, b) || SUITS.indexOf(a.s) - SUITS.indexOf(b.s));
  const unbeatenOf = table => table.filter(p => !p.d).length;
  const ranksOf = table => new Set(table.flatMap(p => (p.d ? [p.a.r, p.d.r] : [p.a.r])));
  // Карта лақтыруға бола ма (кім қорғанатынына қарамастан, тек оның карта санын білу жеткілікті)
  function canAddT(table, defenderCount, card) {
    if (table.length >= 6) return false;
    if (unbeatenOf(table) >= defenderCount) return false;
    return table.length === 0 || ranksOf(table).has(card.r);
  }

  function createGame() {
    const deck = [];
    for (const s of SUITS) for (let r = 6; r <= 14; r++) deck.push({ s, r });
    shuffle(deck);
    const g = {
      deck, trumpCard: deck[0], trump: deck[0].s,
      hands: [[], []], table: [], attacker: 0, taking: false, over: null,
      last: { type: 'start' }
    };
    draw(g, 0); draw(g, 1);
    const low = h => Math.min(...h.filter(c => c.s === g.trump).map(c => c.r), 99);
    g.attacker = low(g.hands[1]) < low(g.hands[0]) ? 1 : 0;
    g.last = { type: 'start', seat: g.attacker };
    return g;
  }

  function draw(g, seat) {
    const h = g.hands[seat];
    while (h.length < 6 && g.deck.length) h.push(g.deck.pop());
    sortHand(g.trump, h);
  }

  function endRound(g, took) {
    const att = g.attacker, def = 1 - att;
    const cards = g.table.flatMap(p => (p.d ? [p.a, p.d] : [p.a]));
    g.table = []; g.taking = false;
    if (took) { g.hands[def].push(...cards); sortHand(g.trump, g.hands[def]); }
    draw(g, att); draw(g, def);
    if (!took) g.attacker = def;
    g.last = { type: took ? 'took' : 'bito', seat: took ? def : att };
    if (!g.deck.length) {
      const e0 = !g.hands[0].length, e1 = !g.hands[1].length;
      if (e0 && e1) g.over = { winner: -1 };
      else if (e0) g.over = { winner: 0 };
      else if (e1) g.over = { winner: 1 };
    }
  }

  // action: {type:'card', card:{s,r}, target?} | {type:'bito'} | {type:'take'}
  // Қате болса мәтін қайтарады, дұрыс болса null.
  function apply(g, seat, action) {
    if (g.over) return 'Ойын аяқталды';
    const att = g.attacker, def = 1 - att;
    const hand = g.hands[seat];
    if (action.type === 'card') {
      const idx = hand.findIndex(c => sameCard(c, action.card));
      if (idx < 0) return 'Ондай карта жоқ';
      const card = hand[idx];
      if (seat === att) {
        if (!canAddT(g.table, g.hands[def].length, card)) return 'Бұл картаны жүруге болмайды';
        hand.splice(idx, 1);
        g.table.push({ a: card, d: null });
        g.last = { type: 'attack', seat };
        return null;
      }
      if (g.taking) return 'Сіз алып жатырсыз';
      let t = Number.isInteger(action.target) ? action.target : -1;
      if (t < 0 || !g.table[t] || g.table[t].d) t = g.table.findIndex(p => !p.d);
      if (t < 0) return 'Жабатын карта жоқ';
      if (!beatsT(g.trump, g.table[t].a, card)) return 'Бұл картамен жабуға болмайды';
      hand.splice(idx, 1);
      g.table[t].d = card;
      g.last = { type: 'beat', seat };
      return null;
    }
    if (action.type === 'bito') {
      if (seat !== att) return 'Қазір сіздің жүрісіңіз емес';
      if (g.taking) { endRound(g, true); return null; }
      if (g.table.length && !unbeatenOf(g.table)) { endRound(g, false); return null; }
      return 'Әлі бито емес';
    }
    if (action.type === 'take') {
      if (seat !== def || g.taking || !unbeatenOf(g.table)) return 'Қазір алуға болмайды';
      g.taking = true;
      g.last = { type: 'take', seat };
      return null;
    }
    return 'Белгісіз әрекет';
  }

  // Ойыншыға көрінетін бөлік (қарсыластың карталары жасырын)
  function view(g, seat) {
    return {
      me: seat,
      hand: g.hands[seat].slice(),
      oppCount: g.hands[1 - seat].length,
      deckCount: g.deck.length,
      trumpCard: g.deck.length ? g.trumpCard : null,
      trump: g.trump,
      table: g.table.map(p => ({ a: p.a, d: p.d })),
      iAttack: g.attacker === seat,
      taking: g.taking,
      over: g.over ? { result: g.over.winner === -1 ? 'draw' : g.over.winner === seat ? 'win' : 'lose' } : null,
      last: g.last ? { type: g.last.type, mine: g.last.seat === seat } : null
    };
  }

  // Компьютердің келесі әрекеті (немесе null — күтеді)
  function botAction(g, seat) {
    if (g.over) return null;
    const h = g.hands[seat], trump = g.trump, left = g.deck.length;
    if (g.attacker === seat) {
      if (!g.table.length) {
        if (!h.length) return { type: 'bito' };
        const nonTrump = h.filter(c => c.s !== trump);
        return { type: 'card', card: (nonTrump.length ? nonTrump : h)[0] };
      }
      if (unbeatenOf(g.table) && !g.taking) return null;
      const opts = h.filter(c => canAddT(g.table, g.hands[1 - seat].length, c) && (left === 0 || (c.s !== trump && c.r < 12)));
      if (opts.length) return { type: 'card', card: opts[0] };
      return { type: 'bito' };
    }
    if (g.taking || !unbeatenOf(g.table)) return null;
    const pool = h.slice();
    let first = null;
    for (let i = 0; i < g.table.length; i++) {
      const p = g.table[i];
      if (p.d) continue;
      const c = pool.filter(x => beatsT(trump, p.a, x)).sort((x, y) => value(trump, x) - value(trump, y))[0];
      if (!c) return { type: 'take' };
      if (c.s === trump && p.a.s !== trump && left > 10 && c.r >= 13 && g.table.length === 1 && p.a.r < 10) return { type: 'take' };
      pool.splice(pool.indexOf(c), 1);
      if (!first) first = { type: 'card', card: c, target: i };
    }
    return first;
  }

  const api = { SUITS, createGame, apply, view, botAction, beatsT, canAddT, unbeatenOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Durak = api;
})(typeof window !== 'undefined' ? window : globalThis);
