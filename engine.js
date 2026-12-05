// Переводной дурак, 2–6 ойыншы. Браузер мен сервер бірдей қолданады.
(function (root) {
  const SUITS = ['♠', '♥', '♦', '♣'];

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const key = c => c.s + c.r;
  const same = (a, b) => a && b && a.s === b.s && a.r === b.r;
  const beatsT = (trump, a, d) => (d.s === a.s && d.r > a.r) || (d.s === trump && a.s !== trump);
  const value = (trump, c) => c.r + (c.s === trump ? 100 : 0);
  const sortHand = (trump, h) => h.sort((a, b) => value(trump, a) - value(trump, b) || SUITS.indexOf(a.s) - SUITS.indexOf(b.s));
  const unbeatenOf = t => t.filter(p => !p.d).length;
  const ranksOf = t => new Set(t.flatMap(p => (p.d ? [p.a.r, p.d.r] : [p.a.r])));

  // Үстелде орын бар ма (мәнге қарамай): шулер режимінде осы ғана тексеріледі
  function roomOnTable(table, defenderCount) {
    return table.length < 6 && unbeatenOf(table) < defenderCount;
  }
  // Лақтыруға бола ма: үстел шегі, қорғанушының карта саны, мән сәйкестігі
  function canAddT(table, defenderCount, card) {
    if (!roomOnTable(table, defenderCount)) return false;
    return table.length === 0 || ranksOf(table).has(card.r);
  }
  const DECKS = { 24: 9, 36: 6, 52: 2 };   // колода өлшемі → ең кіші мән
  const maxPlayersFor = size => (size === 24 ? 4 : 6);
  // Перевод: әлі ештеңе жабылмаған, бәрі бір мәнде, келесі қорғанушыда карта жеткілікті
  function canTransferT(table, card, nextDefCount) {
    if (!table.length || table.some(p => p.d)) return false;
    if (table[0].a.r !== card.r) return false;
    return table.length + 1 <= Math.min(6, nextDefCount);
  }

  function createGame(n, opts) {
    opts = opts || {};
    const deckSize = DECKS[opts.deck] ? opts.deck : 36;
    n = Math.max(2, Math.min(maxPlayersFor(deckSize), n | 0));
    const deck = [];
    for (const s of SUITS) for (let r = DECKS[deckSize]; r <= 14; r++) deck.push({ s, r });
    shuffle(deck);
    const g = {
      n, deck, trumpCard: deck[0], trump: deck[0].s,
      hands: Array.from({ length: n }, () => []),
      table: [], attacker: 0, defender: 1, taking: false, passed: [],
      out: [], over: null, last: { type: 'start' }, seq: 0,
      transferOn: opts.transfer !== false,  // перевод бар ма
      holdRound: !!opts.hold,               // раунд соңында кідіріс (серверде)
      closing: null,                        // кідіріс кезінде: true — алады, false — бито
      deckSize, cheatOn: !!opts.cheat,      // шулер: ережеге сай емес жүріс жасауға болады
      badCatch: [],                         // осы раундта бекер «алдады» дегендер
      stats: Array.from({ length: n }, () => ({ transfers: 0, caught: 0, took: 0 }))  // медаль/тапсырма үшін
    };
    for (let s = 0; s < n; s++) draw(g, s);
    // Ең кіші козыры бар ойыншы бастайды
    let best = 99, who = 0;
    g.hands.forEach((h, s) => h.forEach(c => { if (c.s === g.trump && c.r < best) { best = c.r; who = s; } }));
    g.attacker = who; g.defender = nextActive(g, who);
    g.last = { type: 'start', seat: who };
    return g;
  }

  function draw(g, s) {
    const h = g.hands[s];
    while (h.length < 6 && g.deck.length) h.push(g.deck.pop());
    sortHand(g.trump, h);
  }
  const isActive = (g, s) => !g.out.includes(s) && (g.hands[s].length > 0 || g.deck.length > 0);
  function nextActive(g, s) {
    for (let i = 1; i <= g.n; i++) { const t = (s + i) % g.n; if (isActive(g, t)) return t; }
    return s;
  }
  const throwers = g => { const r = []; for (let s = 0; s < g.n; s++) if (s !== g.defender && isActive(g, s)) r.push(s); return r; };
  const canThrowAny = (g, s) => g.table.length > 0 && g.hands[s].some(c => canAddT(g.table, g.hands[g.defender].length, c));
  // Ойыншы «Бито» батырмасын өзі басуы керек (картасы болмаса да).
  // Тек үстелге енді ешнәрсе қосу мүмкін болмаса (қорғанушыда карта жоқ / үстел толы) немесе қолы бос болса — автоматты.
  const hasPassed = (g, s) => g.passed.includes(s) || !g.hands[s].length || !roomOnTable(g.table, g.hands[g.defender].length);

  function tableChanged(g) { g.passed = []; g.seq++; }

  function maybeEndRound(g) {
    if (!g.table.length) return;
    const allPassed = throwers(g).every(s => hasPassed(g, s));
    if (!allPassed) return;
    let took;
    if (g.taking) took = true;
    else if (!unbeatenOf(g.table)) took = false;
    else return;
    if (g.holdRound) { g.closing = took; g.seq++; g.last = { type: took ? 'taking' : 'bitoing', seat: took ? g.defender : g.attacker }; return; }
    endRound(g, took);
  }
  // Кідірістен кейін раундты аяқтау
  function closeRound(g) {
    if (g.closing == null) return;
    const took = g.closing;
    g.closing = null;
    endRound(g, took);
  }

  function endRound(g, took) {
    const att = g.attacker, def = g.defender;
    const cards = g.table.flatMap(p => (p.d ? [p.a, p.d] : [p.a]));
    g.table = []; g.taking = false; g.passed = []; g.badCatch = [];
    if (took) { g.hands[def].push(...cards); sortHand(g.trump, g.hands[def]); if (g.stats) g.stats[def].took++; }
    // Карта алу реті: шабуылдаушы, қалғандары сағат тілімен, қорғанушы соңында
    for (let i = 0; i < g.n; i++) { const s = (att + i) % g.n; if (s !== def) draw(g, s); }
    draw(g, def);
    if (!g.deck.length) for (let i = 0; i < g.n; i++) {
      const s = (att + i) % g.n;
      if (!g.hands[s].length && !g.out.includes(s)) g.out.push(s);
    }
    g.last = { type: took ? 'took' : 'bito', seat: took ? def : att };
    g.seq++;
    const alive = []; for (let s = 0; s < g.n; s++) if (isActive(g, s)) alive.push(s);
    if (alive.length <= 1) { g.over = { durak: alive.length ? alive[0] : -1, order: g.out.slice() }; return; }
    // Алса — келесі ойыншы жүреді, бито болса — қорғанушының өзі
    g.attacker = took ? nextActive(g, def) : (isActive(g, def) ? def : nextActive(g, def));
    g.defender = nextActive(g, g.attacker);
  }

  // action: {type:'card', card, target?} | {type:'transfer', card} | {type:'take'} | {type:'pass'}
  function apply(g, seat, action) {
    if (g.over) return 'Ойын аяқталды';
    if (action.type === 'catch') return doCatch(g, seat);
    if (g.closing != null) return 'Күте тұрыңыз…';
    if (!isActive(g, seat)) return 'Сіз ойыннан шықтыңыз';
    const hand = g.hands[seat], def = g.defender;
    const idx = action.card ? hand.findIndex(c => same(c, action.card)) : -1;
    if (action.type === 'card' || action.type === 'transfer') {
      if (idx < 0) return 'Ондай карта жоқ';
    }
    const card = idx >= 0 ? hand[idx] : null;

    if (action.type === 'transfer') {
      if (!g.transferOn) return 'Бұл ойында перевод жоқ';
      if (seat !== def || g.taking) return 'Перевод жасауға болмайды';
      const nd = nextActive(g, def);
      if (nd === def || !canTransferT(g.table, card, g.hands[nd].length)) return 'Перевод жасауға болмайды';
      hand.splice(idx, 1);
      g.table.push({ a: card, d: null, by: seat });
      g.attacker = def; g.defender = nd;
      if (g.stats) g.stats[seat].transfers++;
      g.last = { type: 'transfer', seat };
      tableChanged(g);
      return null;
    }
    if (action.type === 'card') {
      if (seat === def) {
        if (g.taking) return 'Сіз алып жатырсыз';
        let t = Number.isInteger(action.target) ? action.target : -1;
        if (t < 0 || !g.table[t] || g.table[t].d) t = g.table.findIndex(p => !p.d);
        if (t < 0) return 'Жабатын карта жоқ';
        const honest = beatsT(g.trump, g.table[t].a, card);
        if (!honest && !g.cheatOn) return 'Бұл картамен жабуға болмайды';
        hand.splice(idx, 1);
        g.table[t].d = card;
        if (!honest) g.table[t].dc = true; // алдап жапты
        g.last = { type: 'beat', seat };
        tableChanged(g);
        maybeEndRound(g);
        return null;
      }
      if (!g.table.length && seat !== g.attacker) return 'Алдымен шабуылдаушы жүреді';
      const honest = canAddT(g.table, g.hands[def].length, card);
      if (!honest && !(g.cheatOn && roomOnTable(g.table, g.hands[def].length))) return 'Бұл картаны жүруге болмайды';
      hand.splice(idx, 1);
      g.table.push(honest ? { a: card, d: null, by: seat } : { a: card, d: null, by: seat, ac: true });
      g.last = { type: g.table.length === 1 ? 'attack' : 'throw', seat };
      tableChanged(g);
      maybeEndRound(g);
      return null;
    }
    if (action.type === 'take') {
      if (seat !== def || g.taking || !unbeatenOf(g.table)) return 'Қазір алуға болмайды';
      g.taking = true; g.passed = []; g.seq++;
      g.last = { type: 'take', seat };
      maybeEndRound(g);
      return null;
    }
    if (action.type === 'pass') {
      if (seat === def || !g.table.length) return 'Қазір бито айтуға болмайды';
      if (!g.passed.includes(seat)) g.passed.push(seat);
      g.seq++;
      maybeEndRound(g);
      return null;
    }
    return 'Белгісіз әрекет';
  }

  // «Алдады!» — шулер режимінде біреудің алдағанын ұстау
  function doCatch(g, seat) {
    if (!g.cheatOn) return 'Бұл ойында шулер режимі жоқ';
    if (!g.table.length) return 'Үстел бос';
    if (g.badCatch.includes(seat)) return 'Бұл раундта енді айта алмайсыз';
    const def = g.defender;
    const atk = g.table.filter(p => p.ac && p.by !== seat);
    const dfn = seat !== def ? g.table.filter(p => p.dc) : [];
    if (!atk.length && !dfn.length) {
      g.badCatch.push(seat);
      g.last = { type: 'falsecatch', seat };
      g.seq++;
      return null;
    }
    let cheater = def;
    // Ережесіз лақтырылған карта иесіне қайтады (жапқан картасы — қорғанушыға)
    for (const p of atk) {
      g.table.splice(g.table.indexOf(p), 1);
      g.hands[p.by].push(p.a); sortHand(g.trump, g.hands[p.by]);
      if (p.d) { g.hands[def].push(p.d); sortHand(g.trump, g.hands[def]); }
      cheater = p.by;
    }
    if (dfn.length) {
      // Алдап жапқан қорғанушы бәрін алады
      dfn.forEach(p => { delete p.dc; });
      cheater = def;
      g.taking = true;
    }
    g.last = { type: 'caught', seat: cheater, by: seat };
    if (g.stats) g.stats[seat].caught++;
    const wasClosing = g.closing != null;
    g.closing = null;
    tableChanged(g);
    if (!g.table.length) return null; // шабуылдаушы қайта жүреді
    if (wasClosing || g.taking) maybeEndRound(g);
    return null;
  }

  // Кім әрекет етуі керек (таймер үшін): 'attack' | 'defend' | 'throw'
  function pending(g) {
    if (g.over) return null;
    if (g.closing != null) return { phase: 'closing', seats: [] };
    if (!g.table.length) return { phase: 'attack', seats: [g.attacker] };
    if (!g.taking && unbeatenOf(g.table)) return { phase: 'defend', seats: [g.defender] };
    return { phase: 'throw', seats: throwers(g).filter(s => !hasPassed(g, s)) };
  }

  // Уақыт біткенде орындалатын әрекет
  function timeout(g) {
    if (g.closing != null) { closeRound(g); return; }
    const p = pending(g);
    if (!p) return;
    if (p.phase === 'attack') {
      const h = g.hands[g.attacker];
      const c = h.filter(x => x.s !== g.trump)[0] || h[0];
      if (c) apply(g, g.attacker, { type: 'card', card: c });
    } else if (p.phase === 'defend') {
      apply(g, g.defender, { type: 'take' });
    } else {
      for (const s of p.seats) apply(g, s, { type: 'pass' });
    }
  }

  function view(g, seat) {
    const players = [];
    for (let s = 0; s < g.n; s++) players.push({
      seat: s, count: g.hands[s].length, out: g.out.includes(s) || !isActive(g, s),
      attacker: s === g.attacker, defender: s === g.defender,
      passed: g.table.length > 0 && s !== g.defender && g.passed.includes(s)
    });
    const p = pending(g);
    return {
      me: seat, n: g.n, players,
      hand: seat >= 0 ? g.hands[seat].slice() : [],
      deckCount: g.deck.length, trumpCard: g.deck.length ? g.trumpCard : null, trump: g.trump,
      table: g.table.map(x => ({ a: x.a, d: x.d, by: x.by })),
      attacker: g.attacker, defender: g.defender, taking: g.taking,
      transferOn: g.transferOn, closing: g.closing, cheatOn: g.cheatOn, deckSize: g.deckSize,
      nextDefCount: nextActive(g, g.defender) === g.defender ? 0 : g.hands[nextActive(g, g.defender)].length,
      pending: p, seq: g.seq,
      over: g.over ? { durak: g.over.durak, order: g.over.order } : null,
      last: g.last
    };
  }

  // ---------- Компьютер ----------
  function botAction(g, seat) {
    if (g.over || !isActive(g, seat)) return null;
    const h = g.hands[seat], trump = g.trump, left = g.deck.length;
    if (seat === g.defender) {
      if (g.taking || !unbeatenOf(g.table)) return null;
      // Перевод: арзан карта болса
      const nd = nextActive(g, seat);
      const tr = (nd === seat || !g.transferOn) ? [] : h.filter(c => c.s !== trump && canTransferT(g.table, c, g.hands[nd].length));
      if (tr.length && (left > 0 || h.length > 2)) return { type: 'transfer', card: tr[0] };
      const pool = h.slice();
      let first = null;
      for (let i = 0; i < g.table.length; i++) {
        const p = g.table[i];
        if (p.d) continue;
        const c = pool.filter(x => beatsT(trump, p.a, x)).sort((x, y) => value(trump, x) - value(trump, y))[0];
        if (!c) return { type: 'take' };
        if (c.s === trump && p.a.s !== trump && left > 10 && c.r >= 13 && p.a.r < 10) return { type: 'take' };
        pool.splice(pool.indexOf(c), 1);
        if (!first) first = { type: 'card', card: c, target: i };
      }
      return first;
    }
    if (!g.table.length) {
      if (seat !== g.attacker) return null;
      const nonTrump = h.filter(c => c.s !== trump);
      // Колода біткенде кездейсоқ таңдайды — ойын шексіз қайталанбас үшін
      if (!left) return { type: 'card', card: h[Math.floor(Math.random() * h.length)] };
      return { type: 'card', card: (nonTrump.length ? nonTrump : h)[0] };
    }
    if (hasPassed(g, seat)) return null;
    if (unbeatenOf(g.table) && !g.taking) return null; // қорғанушыны күтеді
    const opts = h.filter(c => canAddT(g.table, g.hands[g.defender].length, c) && (left === 0 || (c.s !== trump && c.r < 12)));
    if (opts.length) return { type: 'card', card: opts[0] };
    return { type: 'pass' };
  }

  const api = { SUITS, DECKS, key, createGame, apply, closeRound, view, botAction, timeout, pending, beatsT, canAddT, roomOnTable, canTransferT, unbeatenOf, isActive, maxPlayersFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Durak = api;
})(typeof window !== 'undefined' ? window : globalThis);
