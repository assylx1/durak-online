// Telegram бот: командалар, сипаттама, топта ойын, inline режим, Telegram Stars төлемі.
const crypto = require('crypto');
const SHOP = require('./shop.js');
const P = require('./progress.js');

const LINE = '━━━━━━━━━━━━━━━';
const fmt = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const isVipP = p => Number(p && p.vip_until) > Date.now();
const bar = (cur, need, n = 10) => { const k = Math.max(0, Math.min(n, Math.round(n * cur / Math.max(1, need)))); return '▰'.repeat(k) + '▱'.repeat(n - k); };
const kzDate = ts => new Date(Number(ts) + 5 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('.');
const MEDALS = ['🥇', '🥈', '🥉'];
// Ойыншы атын басқанда оның Telegram профилі ашылады
const ulink = (id, name) => /^\d+$/.test(String(id || '')) ? `<a href="tg://user?id=${id}">${esc(name)}</a>` : esc(name);

const T = {
  kk: {
    welcome: (name, st) => `🃏 <b>Сәлем, ${name}!</b>\n\n<b>ДУРАК</b> — достарыңмен онлайн карта ойыны.\n\n` +
      `♠️ 2–6 ойыншы · переводной, подкидной, шулер\n🏟 Турнир · 📅 Апталық рейтинг · 🎯 Тапсырмалар\n⭐ Деңгей мен медальдар · 👑 VIP · 🎙 Рация\n\n` +
      (st ? `${LINE}\n⭐ Деңгей <b>${st.level}</b> · 💰 <b>${fmt(st.coins)} ₸</b> · 💎 <b>${fmt(st.diamonds)}</b>${st.vip ? ' · 👑 VIP' : ''}\n${LINE}\n\n`
          : `🎁 Бастағанда <b>1 000 ₸</b> сыйлық!\n👥 Досыңды шақырсаң — екеуіңе <b>+300 ₸</b>\n\n`) +
      `👇 Ойынды ашу үшін төмендегі батырманы бас`,
    play: '🎮 Ойнау', invite: '📨 Досты шақыру', addGroup: '➕ Топқа қосу', bShop: '💎 Дүкен', bTop: '🏆 Рейтинг', bHelp: '❓ Көмек',
    bTour: '🏟 Турнир', bQuest: '🎯 Тапсырмалар', bProfile: '👤 Профиль', bVip: '👑 VIP', bWeek: '📅 Апталық', bAll: '💰 Ақша бойынша',
    openApp: '🎮 Ойынды ашу',
    help: `❓ <b>Дурак боты — көмек</b>\n${LINE}\n` +
      `🎮 /play — ойын бастау\n👤 /profile — менің профилім\n🏆 /top — үздік ойыншылар\n📅 /weekly — апталық рейтинг\n🏟 /tournament — турнирлер\n🎯 /quests — күнделікті тапсырмалар\n💎 /shop — алмаз дүкені\n👑 /vip — VIP мүмкіндіктері\n📜 /rules — ойын ережесі\n${LINE}\n` +
      `👥 <b>Топта ойнау:</b> ботты топқа қосып, <code>/play</code> жазыңыз. Ставка мен ойыншы саны: <code>/play 200 4</code>\n🏟 <b>Топта турнир:</b> <code>/tournament 500 8</code> — жарна мен ойыншы саны\n\n` +
      `📨 <b>Inline:</b> кез келген чатта <code>@BOT</code> деп жазып, досыңызды шақырыңыз.`,
    rules: `📜 <b>Дурак ережесі</b>\n${LINE}\n` +
      `• Әркім 6 картадан алады, соңғы карта — козырь.\n• Шабуылдаушы карта тастайды, қорғанушы оны үлкен картамен немесе козырьмен жабады.\n` +
      `• Басқалар үстелдегі мәндегі карталарды лақтыра алады (6-дан көп емес).\n• Жаба алмасаңыз — «Аламын».\n` +
      `• <b>Перевод</b>: дәл сондай мәндегі картамен шабуылды келесі ойыншыға аударасыз.\n• <b>Шулер</b>: алдауға болады, бірақ ұсталсаңыз — бәрін аласыз.\n` +
      `• Карталарынан соңғы құтылмаған ойыншы — <b>ДУРАК</b> 🃏, ол әр жеңімпазға ставка төлейді.`,
    groupHello: title => `👋 Сәлем, <b>${title}</b>!\n\nМен — <b>Дурак</b> ботымын 🃏\n${LINE}\n▶ Ойын бастау: <code>/play</code>\n💰 Ставка мен ойыншы саны: <code>/play 200 4</code>\n🏟 Турнир: <code>/tournament 500 8</code> (жарна, ойыншы саны)\n🏆 Үздіктер: <code>/top</code>`,
    privateOnly: 'Бұл команда ботпен жеке чатта ғана жұмыс істейді 👉',
    openPrivate: '💬 Ботқа жазу',
    groupLobby: (r, creator) => {
      const lines = r.players.map((p, i) => `${i + 1}. ${p.vip ? '👑 ' : '👤 '}${ulink(p.id, p.name)}`);
      for (let i = r.players.length; i < r.max; i++) lines.push(`${i + 1}. ▫️ <i>бос орын…</i>`);
      const st = r.state === 'playing' ? '🎮 <b>Ойын жүріп жатыр!</b>' : r.state === 'over' ? `🏁 <b>Ойын аяқталды!</b>${r.durak ? `\n🃏 Дурак: <b>${esc(r.durak)}</b>` : ''}${r.winners ? `\n🏆 ${r.winners}` : ''}` : '✋ «Қосылу» басыңыз — қосымшаны ашудың қажеті жоқ.\n▶ Үстел иесі «Бастау» басқанда ойын басталады.';
      return `🃏 <b>ДУРАК</b> · бөлме <code>${r.code}</code>\n${esc(creator)} ойын ашты\n${LINE}\n` +
        `💰 Ставка: <b>${fmt(r.bet)} ₸</b>\n👥 Ойыншы: <b>${r.players.length}/${r.max}</b>\n🎴 ${r.transfer ? 'переводной' : 'подкидной'}${r.cheat ? ' · шулер' : ''}\n${LINE}\n${lines.join('\n')}\n\n${st}`;
    },
    join: '▶ Ойынға кіру', again: '🔄 Қайта ойнау', gJoin: '✋ Қосылу', gLeave: '🚪 Шығу', gStart: '▶ Бастау', gOpen: '🎮 Қосымшада ашу',
    top: list => `🏆 <b>Үздік ойыншылар</b> · ақша бойынша\n${LINE}\n` + (list.length ? list.map((p, i) => `${MEDALS[i] || '<b>' + (i + 1) + '.</b>'} ${isVipP(p) ? '👑 ' : ''}${esc(p.name)} — <b>${fmt(p.coins)} ₸</b>`).join('\n') : 'Әзірге бос'),
    weekly: (list, mine, endsAt) => {
      const left = Math.max(0, endsAt - Date.now()), d = Math.floor(left / 86400e3), h = Math.floor(left / 3600e3) % 24;
      return `📅 <b>Апталық рейтинг</b>\n⏳ Аяқталуына: <b>${d} күн ${h} сағ</b>\n🎁 ${SHOP.WEEKLY_PRIZES.map((p, i) => `${MEDALS[i]} ${fmt(p)} ₸`).join(' · ')}\n${LINE}\n` +
        (list.length ? list.map((p, i) => `${MEDALS[i] || '<b>' + (i + 1) + '.</b>'} ${isVipP(p) ? '👑 ' : ''}${esc(p.name)} — <b>${p.pts}</b> ұпай`).join('\n') : 'Бұл аптада әлі ешкім ойнаған жоқ — бірінші бол! 🚀') +
        (mine ? `\n${LINE}\n👤 Сіз: <b>${mine.rank}-орын</b> · ${mine.pts} ұпай` : '') + `\n\n<i>Ұпай: ойын +1, жеңіс +2, 500+ ставкамен жеңіс +1</i>`;
    },
    profile: (p, st, wk) => `👤 <b>${esc(p.name)}</b>${isVipP(p) ? ' · 👑 VIP' : ''}\n${LINE}\n` +
      `⭐ Деңгей <b>${st.level}</b>\n${bar(st.cur, st.need)} ${st.cur}/${st.need} XP\n\n💰 <b>${fmt(p.coins)} ₸</b>   💎 <b>${fmt(p.diamonds)}</b>\n${LINE}\n` +
      `🎮 Ойын: <b>${p.games}</b> · 🏆 Жеңіс: <b>${p.wins}</b> · 🃏 Дурак: <b>${p.losses}</b>\n📈 Жеңіс үлесі: <b>${p.games ? Math.round(100 * p.wins / p.games) : 0}%</b>\n🏅 Медальдар: <b>${st.medals}/${st.medalsAll}</b>` +
      (wk ? `\n📅 Осы апта: <b>${wk.rank}-орын</b> · ${wk.pts} ұпай` : '') +
      (isVipP(p) ? `\n👑 VIP: <b>${kzDate(p.vip_until)}</b> дейін` : ''),
    noProfile: 'Алдымен ойынды бір рет ашыңыз 🎮',
    tour: `🏟 <b>Турнирлер</b>\n${LINE}\n👥 4, 8 немесе 16 ойыншы\n💰 Жарна: ${SHOP.TOURNEY.fees.map(fmt).join(' / ')} ₸\n🏆 Жеңімпаз <b>бүкіл қорды</b> алады!\n⏱ ${SHOP.TOURNEY.waitMin} минутта адам жиналмаса — жарна қайтарылады\n\n👇 Турнирге қосылу`,
    quests: `🎯 <b>Күнделікті тапсырмалар</b>\n${LINE}\nКүн сайын 3 жаңа тапсырма: ойна, жең, аудар, ұста — және ₸ мен XP ал!\n⭐ Деңгей көтерілген сайын сыйлық\n🏅 18 медаль жинап көр\n\n👇 Тапсырмаларды көру`,
    shop: d => `💎 <b>Алмаз дүкені</b>\n${LINE}\nСізде: <b>${fmt(d)} 💎</b>\n\nАлмазбен:\n👑 VIP (${SHOP.VIP_PLANS.map(v => v.days + ' күн — ' + v.cost + ' 💎').join(', ')})\n😎 Смайлик пакеттері\n💱 Ойын ақшасы (1 💎 = ${SHOP.EXCHANGE_RATE} ₸)\n\nТөлем Telegram Stars ⭐ арқылы:`,
    pack: p => `${p.diamonds} 💎 — ${p.stars} ⭐`,
    invTitle: p => `${p.diamonds} алмаз`, invDesc: p => `Дурак ойынына ${p.diamonds} 💎 алмаз. VIP сатып алуға немесе ойын ақшасына айырбастауға болады.`,
    paidSub: (until) => `👑 <b>VIP жазылым белсенді!</b>\n${LINE}\nКелесі жаңару: <b>${until}</b>\n\nЖазылымды кез келген уақытта ойындағы 💎 Дүкен бөлімінен тоқтатуға болады.`,
    subTitle: 'VIP жазылым (ай сайын)',
    subDesc: (d) => `${d} күн VIP: ұтыс +20%, қайтару 25%, VIP үстелдер, бонус ×3. Әр ай сайын өзі жаңарады, кез келген уақытта тоқтатуға болады.`,
    paid: (d, total) => `✅ <b>Төлем қабылданды!</b>\n${LINE}\n💎 +${d} алмаз\nБарлығы: <b>${fmt(total)} 💎</b>\n\nОйынды ашып, VIP немесе ойын ақшасын алыңыз 👇`,
    vip: `👑 <b>VIP мүмкіндіктері</b>\n${LINE}\n` +
      `🏆 Жеңгенде ұтыс <b>+${Math.round(SHOP.VIP_WIN_BONUS * 100)}%</b>\n` +
      `🛡 Дурак болсаң, ақшаның <b>${Math.round(SHOP.VIP_LOSS_BACK * 100)}%</b>-ы қайтады\n` +
      `💰 ${fmt(SHOP.VIP_BET_FROM)} ₸+ ставкалы VIP үстелдер\n🔒 Тек VIP кіретін жабық үстел\n🚪 Үстеліңнен ойыншыны шығару\n📣 Үстелге кіргеніңді бәрі көреді\n` +
      `🎁 Күнделікті бонус ×${SHOP.VIP_DAILY_MULT}\n🆘 Ақша таусылғанда көмек ×${SHOP.VIP_RESCUE_MULT}\n🎨 Ерекше карта сырттары, үстел түстері, аватар жиектері\n${LINE}\n` +
      SHOP.VIP_PLANS.map(v => `💎 ${v.days} күн — <b>${v.cost} 💎</b>`).join('\n') + `\n⭐ Ай сайынғы жазылым — <b>${SHOP.SUB.stars} ⭐</b>\n\nVIP-ті ойындағы 💎 Дүкен бөлімінен аласыз 👇`,
    paysupport: `💬 <b>Төлем бойынша көмек</b>\n\nТөлемге қатысты сұрағыңыз болса, осы чатқа жазыңыз немесе бот иесіне хабарласыңыз. Алмаз жеткізілмесе немесе қате төлем болса, Telegram Stars қайтарылады.`,
    terms: `📄 <b>Шарттар</b>\n\n• Алмаз (💎) және ойын ақшасы (₸) — тек ойын ішіндегі виртуалды бірлік, нақты ақшаға айырбасталмайды және шығарылмайды.\n• Сатып алынған алмаз бірден аккаунтқа түседі.\n• Қате төлем болса /paysupport арқылы жазыңыз — Stars қайтарылады.\n• Ережені бұзғандардың аккаунты шектелуі мүмкін.`,
    inlineTitle: '🃏 Дурак ойнайық!', inlineDesc: 'Досыңызды ойынға шақыру (екеуіңізге +300 ₸)',
    inlineText: name => `🃏 <b>${esc(name)}</b> сізді <b>Дурак</b> ойнауға шақырады!\n\n🎁 Сілтеме арқылы кірсеңіз, екеуіңізге <b>+300 ₸</b>`,
    gameOver: 'Ойын аяқталды',
    cmds: { play: '🎮 Ойын бастау', profile: '👤 Менің профилім', top: '🏆 Үздік ойыншылар', weekly: '📅 Апталық рейтинг', tournament: '🏟 Турнирлер', quests: '🎯 Күнделікті тапсырмалар', shop: '💎 Алмаз дүкені', vip: '👑 VIP мүмкіндіктері', rules: '📜 Ойын ережесі', help: '❓ Көмек', paysupport: '💬 Төлем бойынша көмек', terms: '📄 Шарттар' },
    desc: '🃏 ДУРАК — достарыңмен онлайн карта ойыны!\n\n♠️ 2–6 ойыншы · переводной, подкидной, шулер\n🏟 Турнирлер — жеңімпаз бүкіл қорды алады\n📅 Апталық рейтинг — топ-3 жүлде\n🎯 Күнделікті тапсырмалар, ⭐ деңгей, 🏅 медаль\n👥 Топта ойнау · 🎙 Рация · 💬 Чат\n👑 VIP · 💎 Алмаз\n\nБастау үшін «Start» басыңыз 👇',
    short: '🃏 Дурак — достармен онлайн карта ойыны. Турнир, апталық рейтинг, VIP, топта ойнау!'
  },
  ru: {
    welcome: (name, st) => `🃏 <b>Привет, ${name}!</b>\n\n<b>ДУРАК</b> — карточная игра онлайн с друзьями.\n\n` +
      `♠️ 2–6 игроков · переводной, подкидной, шулер\n🏟 Турниры · 📅 Недельный рейтинг · 🎯 Задания\n⭐ Уровни и медали · 👑 VIP · 🎙 Рация\n\n` +
      (st ? `${LINE}\n⭐ Уровень <b>${st.level}</b> · 💰 <b>${fmt(st.coins)} ₸</b> · 💎 <b>${fmt(st.diamonds)}</b>${st.vip ? ' · 👑 VIP' : ''}\n${LINE}\n\n`
          : `🎁 На старте <b>1 000 ₸</b> в подарок!\n👥 Пригласи друга — вам обоим <b>+300 ₸</b>\n\n`) +
      `👇 Нажмите кнопку ниже, чтобы открыть игру`,
    play: '🎮 Играть', invite: '📨 Пригласить друга', addGroup: '➕ В группу', bShop: '💎 Магазин', bTop: '🏆 Рейтинг', bHelp: '❓ Помощь',
    bTour: '🏟 Турнир', bQuest: '🎯 Задания', bProfile: '👤 Профиль', bVip: '👑 VIP', bWeek: '📅 Недельный', bAll: '💰 По деньгам',
    openApp: '🎮 Открыть игру',
    help: `❓ <b>Бот Дурак — помощь</b>\n${LINE}\n` +
      `🎮 /play — начать игру\n👤 /profile — мой профиль\n🏆 /top — лучшие игроки\n📅 /weekly — недельный рейтинг\n🏟 /tournament — турниры\n🎯 /quests — ежедневные задания\n💎 /shop — магазин алмазов\n👑 /vip — возможности VIP\n📜 /rules — правила\n${LINE}\n` +
      `👥 <b>Игра в группе:</b> добавьте бота в группу и напишите <code>/play</code>. Ставка и игроки: <code>/play 200 4</code>\n🏟 <b>Турнир в группе:</b> <code>/tournament 500 8</code> — взнос и число игроков\n\n` +
      `📨 <b>Inline:</b> в любом чате напишите <code>@BOT</code> и пригласите друга.`,
    rules: `📜 <b>Правила дурака</b>\n${LINE}\n` +
      `• Каждому по 6 карт, последняя карта — козырь.\n• Атакующий ходит, защищающийся бьёт старшей картой той же масти или козырем.\n` +
      `• Остальные подкидывают карты тех же достоинств (не больше 6).\n• Не можете отбиться — «Беру».\n` +
      `• <b>Перевод</b>: картой того же достоинства переводите атаку на следующего.\n• <b>Шулер</b>: можно жульничать, но если поймают — берёте всё.\n` +
      `• Кто последним остался с картами — <b>ДУРАК</b> 🃏, он платит ставку каждому победителю.`,
    groupHello: title => `👋 Привет, <b>${title}</b>!\n\nЯ — бот <b>Дурак</b> 🃏\n${LINE}\n▶ Начать игру: <code>/play</code>\n💰 Ставка и игроки: <code>/play 200 4</code>\n🏟 Турнир: <code>/tournament 500 8</code> (взнос, игроков)\n🏆 Лучшие: <code>/top</code>`,
    privateOnly: 'Эта команда работает только в личном чате с ботом 👉',
    openPrivate: '💬 Написать боту',
    groupLobby: (r, creator) => {
      const lines = r.players.map((p, i) => `${i + 1}. ${p.vip ? '👑 ' : '👤 '}${ulink(p.id, p.name)}`);
      for (let i = r.players.length; i < r.max; i++) lines.push(`${i + 1}. ▫️ <i>свободно…</i>`);
      const st = r.state === 'playing' ? '🎮 <b>Игра идёт!</b>' : r.state === 'over' ? `🏁 <b>Игра окончена!</b>${r.durak ? `\n🃏 Дурак: <b>${esc(r.durak)}</b>` : ''}${r.winners ? `\n🏆 ${r.winners}` : ''}` : '✋ Нажмите «Войти» — открывать приложение не нужно.\n▶ Игра начнётся, когда хозяин стола нажмёт «Начать».';
      return `🃏 <b>ДУРАК</b> · комната <code>${r.code}</code>\n${esc(creator)} открыл игру\n${LINE}\n` +
        `💰 Ставка: <b>${fmt(r.bet)} ₸</b>\n👥 Игроков: <b>${r.players.length}/${r.max}</b>\n🎴 ${r.transfer ? 'переводной' : 'подкидной'}${r.cheat ? ' · шулер' : ''}\n${LINE}\n${lines.join('\n')}\n\n${st}`;
    },
    join: '▶ Войти в игру', again: '🔄 Сыграть ещё', gJoin: '✋ Войти', gLeave: '🚪 Выйти', gStart: '▶ Начать', gOpen: '🎮 Открыть в приложении',
    top: list => `🏆 <b>Лучшие игроки</b> · по деньгам\n${LINE}\n` + (list.length ? list.map((p, i) => `${MEDALS[i] || '<b>' + (i + 1) + '.</b>'} ${isVipP(p) ? '👑 ' : ''}${esc(p.name)} — <b>${fmt(p.coins)} ₸</b>`).join('\n') : 'Пока пусто'),
    weekly: (list, mine, endsAt) => {
      const left = Math.max(0, endsAt - Date.now()), d = Math.floor(left / 86400e3), h = Math.floor(left / 3600e3) % 24;
      return `📅 <b>Недельный рейтинг</b>\n⏳ До конца: <b>${d} дн ${h} ч</b>\n🎁 ${SHOP.WEEKLY_PRIZES.map((p, i) => `${MEDALS[i]} ${fmt(p)} ₸`).join(' · ')}\n${LINE}\n` +
        (list.length ? list.map((p, i) => `${MEDALS[i] || '<b>' + (i + 1) + '.</b>'} ${isVipP(p) ? '👑 ' : ''}${esc(p.name)} — <b>${p.pts}</b> очк.`).join('\n') : 'На этой неделе ещё никто не играл — будь первым! 🚀') +
        (mine ? `\n${LINE}\n👤 Вы: <b>${mine.rank}-е место</b> · ${mine.pts} очк.` : '') + `\n\n<i>Очки: игра +1, победа +2, победа со ставкой 500+ ещё +1</i>`;
    },
    profile: (p, st, wk) => `👤 <b>${esc(p.name)}</b>${isVipP(p) ? ' · 👑 VIP' : ''}\n${LINE}\n` +
      `⭐ Уровень <b>${st.level}</b>\n${bar(st.cur, st.need)} ${st.cur}/${st.need} XP\n\n💰 <b>${fmt(p.coins)} ₸</b>   💎 <b>${fmt(p.diamonds)}</b>\n${LINE}\n` +
      `🎮 Игр: <b>${p.games}</b> · 🏆 Побед: <b>${p.wins}</b> · 🃏 Дурак: <b>${p.losses}</b>\n📈 Доля побед: <b>${p.games ? Math.round(100 * p.wins / p.games) : 0}%</b>\n🏅 Медали: <b>${st.medals}/${st.medalsAll}</b>` +
      (wk ? `\n📅 Эта неделя: <b>${wk.rank}-е место</b> · ${wk.pts} очк.` : '') +
      (isVipP(p) ? `\n👑 VIP до <b>${kzDate(p.vip_until)}</b>` : ''),
    noProfile: 'Сначала откройте игру хотя бы раз 🎮',
    tour: `🏟 <b>Турниры</b>\n${LINE}\n👥 4, 8 или 16 игроков\n💰 Взнос: ${SHOP.TOURNEY.fees.map(fmt).join(' / ')} ₸\n🏆 Победитель забирает <b>весь банк</b>!\n⏱ Если за ${SHOP.TOURNEY.waitMin} минут не набрались — взнос вернётся\n\n👇 Вступить в турнир`,
    quests: `🎯 <b>Ежедневные задания</b>\n${LINE}\nКаждый день 3 новых задания: играй, побеждай, переводи, лови — и получай ₸ и XP!\n⭐ Подарок за каждый новый уровень\n🏅 Собери 18 медалей\n\n👇 Открыть задания`,
    shop: d => `💎 <b>Магазин алмазов</b>\n${LINE}\nУ вас: <b>${fmt(d)} 💎</b>\n\nЗа алмазы:\n👑 VIP (${SHOP.VIP_PLANS.map(v => v.days + ' дн. — ' + v.cost + ' 💎').join(', ')})\n😎 Наборы смайликов\n💱 Игровые деньги (1 💎 = ${SHOP.EXCHANGE_RATE} ₸)\n\nОплата Telegram Stars ⭐:`,
    pack: p => `${p.diamonds} 💎 — ${p.stars} ⭐`,
    invTitle: p => `${p.diamonds} алмазов`, invDesc: p => `${p.diamonds} 💎 алмазов для игры Дурак. Можно купить VIP или обменять на игровые деньги.`,
    paidSub: (until) => `👑 <b>Подписка VIP активна!</b>\n${LINE}\nСледующее продление: <b>${until}</b>\n\nОтменить подписку можно в любой момент в разделе 💎 Магазин в игре.`,
    subTitle: 'Подписка VIP (ежемесячно)',
    subDesc: (d) => `${d} дней VIP: выигрыш +20%, возврат 25%, VIP-столы, бонус ×3. Продлевается каждый месяц, отменить можно в любой момент.`,
    paid: (d, total) => `✅ <b>Оплата получена!</b>\n${LINE}\n💎 +${d} алмазов\nВсего: <b>${fmt(total)} 💎</b>\n\nОткройте игру и возьмите VIP или игровые деньги 👇`,
    vip: `👑 <b>Возможности VIP</b>\n${LINE}\n` +
      `🏆 Выигрыш <b>+${Math.round(SHOP.VIP_WIN_BONUS * 100)}%</b>\n` +
      `🛡 Если остался дураком — вернётся <b>${Math.round(SHOP.VIP_LOSS_BACK * 100)}%</b>\n` +
      `💰 VIP-столы со ставкой от ${fmt(SHOP.VIP_BET_FROM)} ₸\n🔒 Закрытые столы только для VIP\n🚪 Выгонять игроков со своего стола\n📣 Все видят, когда ты входишь\n` +
      `🎁 Ежедневный бонус ×${SHOP.VIP_DAILY_MULT}\n🆘 Помощь при нуле ×${SHOP.VIP_RESCUE_MULT}\n🎨 Особые рубашки, цвета стола, рамки аватара\n${LINE}\n` +
      SHOP.VIP_PLANS.map(v => `💎 ${v.days} дн. — <b>${v.cost} 💎</b>`).join('\n') + `\n⭐ Ежемесячная подписка — <b>${SHOP.SUB.stars} ⭐</b>\n\nVIP покупается в разделе 💎 Магазин в игре 👇`,
    paysupport: `💬 <b>Поддержка по оплате</b>\n\nЕсли есть вопрос по оплате, напишите в этот чат или владельцу бота. Если алмазы не пришли или оплата ошибочна, Stars будут возвращены.`,
    terms: `📄 <b>Условия</b>\n\n• Алмазы (💎) и игровые деньги (₸) — только виртуальные единицы в игре, не обмениваются на реальные деньги и не выводятся.\n• Купленные алмазы зачисляются сразу.\n• При ошибочной оплате напишите /paysupport — Stars вернут.\n• За нарушения аккаунт может быть ограничен.`,
    inlineTitle: '🃏 Сыграем в дурака!', inlineDesc: 'Пригласить друга (вам обоим +300 ₸)',
    inlineText: name => `🃏 <b>${esc(name)}</b> приглашает вас сыграть в <b>Дурака</b>!\n\n🎁 Зайдите по ссылке — вам обоим <b>+300 ₸</b>`,
    gameOver: 'Игра окончена',
    cmds: { play: '🎮 Начать игру', profile: '👤 Мой профиль', top: '🏆 Лучшие игроки', weekly: '📅 Недельный рейтинг', tournament: '🏟 Турниры', quests: '🎯 Ежедневные задания', shop: '💎 Магазин алмазов', vip: '👑 Возможности VIP', rules: '📜 Правила', help: '❓ Помощь', paysupport: '💬 Поддержка по оплате', terms: '📄 Условия' },
    desc: '🃏 ДУРАК — онлайн карточная игра с друзьями!\n\n♠️ 2–6 игроков · переводной, подкидной, шулер\n🏟 Турниры — победитель забирает весь банк\n📅 Недельный рейтинг — призы топ-3\n🎯 Ежедневные задания, ⭐ уровни, 🏅 медали\n👥 Игра в группе · 🎙 Рация · 💬 Чат\n👑 VIP · 💎 Алмазы\n\nНажмите «Start», чтобы начать 👇',
    short: '🃏 Дурак — онлайн карточная игра с друзьями. Турниры, недельный рейтинг, VIP, игра в группе!'
  }
};
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
const langOf = u => (u && /^(ru|uk|be)/.test(u.language_code || '') ? 'ru' : 'kk');
const userName = u => [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Ойыншы';

module.exports = function createBot({ token, publicUrl, store, hooks }) {
  if (!token) return { enabled: false, handle: async () => {}, path: null, setup: async () => {}, createInvoiceLink: async () => null, createSubLink: async () => null, setSubCanceled: async () => null, notify: async () => null, updateLobby() {}, announce() {}, tourneyReg() {}, tourneyRound() {}, tourneyMatch() {}, tourneyChamp() {}, tourneyCancel() {}, refund: async () => ({ error: 'бот жоқ' }) };
  const API = 'https://api.telegram.org/bot' + token + '/';
  const secret = crypto.createHash('sha256').update('durak-webhook:' + token).digest('hex').slice(0, 40);
  const path = '/tg/' + secret.slice(0, 24);
  let me = { username: process.env.BOT_USERNAME || 'durak_oiyn_kz_bot' };
  const appLink = (param) => `https://t.me/${me.username}/play` + (param ? '?startapp=' + encodeURIComponent(param) : '');

  async function api(method, params) {
    try {
      const r = await fetch(API + method, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params || {}) });
      const j = await r.json();
      if (!j.ok) console.warn('[bot]', method, j.description);
      return j.ok ? j.result : null;
    } catch (e) { console.warn('[bot]', method, e.message); return null; }
  }
  const send = (chat_id, text, extra) => api('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(extra || {}) });
  // Суреттер: /img/<name>.jpg (сервер береді). Сурет жіберілмесе — мәтінмен жібереміз
  const IMG_V = '3';
  const img = name => publicUrl ? publicUrl.replace(/\/$/, '') + '/img/' + name + '.jpg?v=' + IMG_V : null;
  async function sendPhoto(chat_id, name, caption, extra) {
    const url = img(name);
    if (url && caption.length <= 1024) {
      const r = await api('sendPhoto', { chat_id, photo: url, caption, parse_mode: 'HTML', ...(extra || {}) });
      if (r) return r;
    }
    return send(chat_id, caption, extra);
  }
  // Ойыншы статистикасы (деңгей, медаль)
  async function statsOf(id) {
    const p = await store.getPlayer(id).catch(() => null);
    if (!p) return null;
    const prog = P.normProg(await store.getProg(id).catch(() => null) || {});
    const L = P.levelOf(prog.xp);
    return { p, st: { ...L, medals: Object.keys(prog.ach).length, medalsAll: P.ACH.length, coins: p.coins, diamonds: p.diamonds, vip: Number(p.vip_until) > Date.now() } };
  }
  const appBtn = (text, param) => ({ text, url: appLink(param) });

  async function setup() {
    const info = await api('getMe');
    if (info) me = info;
    if (publicUrl) {
      await api('setWebhook', {
        url: publicUrl.replace(/\/$/, '') + path, secret_token: secret, drop_pending_updates: false,
        allowed_updates: ['message', 'callback_query', 'inline_query', 'pre_checkout_query', 'my_chat_member']
      });
    }
    for (const lc of ['kk', 'ru']) {
      const t = T[lc], language_code = lc === 'kk' ? undefined : 'ru';
      const c = t.cmds;
      const priv = ['play', 'profile', 'top', 'weekly', 'tournament', 'quests', 'shop', 'vip', 'rules', 'help', 'paysupport', 'terms'].map(k => ({ command: k, description: c[k] }));
      const grp = ['play', 'tournament', 'top', 'weekly', 'rules', 'help'].map(k => ({ command: k, description: c[k] }));
      await api('setMyCommands', { commands: priv, scope: { type: 'all_private_chats' }, language_code });
      await api('setMyCommands', { commands: grp, scope: { type: 'all_group_chats' }, language_code });
      await api('setMyDescription', { description: t.desc, language_code });
      await api('setMyShortDescription', { short_description: t.short, language_code });
    }
    if (publicUrl) await api('setChatMenuButton', { menu_button: { type: 'web_app', text: '🃏 Ойнау', web_app: { url: publicUrl } } });
    console.log('[bot] дайын: @' + me.username);
  }

  function mainKeyboard(t, ref) {
    const url = publicUrl + (ref ? '?ref=' + encodeURIComponent(ref) : '');
    return { inline_keyboard: [
      [{ text: t.play, web_app: { url } }],
      [appBtn(t.bTour, 'go_tour'), appBtn(t.bQuest, 'go_quest')],
      [{ text: t.bProfile, callback_data: 'profile' }, { text: t.bTop, callback_data: 'top' }],
      [{ text: t.bShop, callback_data: 'shop' }, { text: t.bVip, callback_data: 'vip' }],
      [{ text: t.invite, switch_inline_query: '' }, { text: t.addGroup, url: `https://t.me/${me.username}?startgroup=play` }],
      [{ text: t.bHelp, callback_data: 'help' }]
    ] };
  }
  function shopKeyboard(t) {
    const rows = [];
    for (let i = 0; i < SHOP.PACKS.length; i += 2) rows.push(SHOP.PACKS.slice(i, i + 2).map(p => ({ text: t.pack(p), callback_data: 'buy:' + p.id })));
    rows.push([{ text: t.openApp, web_app: { url: publicUrl } }]);
    return { inline_keyboard: rows };
  }
  const payloadFor = (uid, pack) => `dia:${pack.id}:${uid}:${crypto.randomBytes(4).toString('hex')}`;
  function invoiceParams(t, uid, pack) {
    return { title: t.invTitle(pack), description: t.invDesc(pack), payload: payloadFor(uid, pack), currency: 'XTR', prices: [{ label: t.invTitle(pack), amount: pack.stars }] };
  }
  async function createInvoiceLink(uid, packId, lc) {
    const pack = SHOP.PACKS.find(p => p.id === packId);
    if (!pack) return null;
    return api('createInvoiceLink', invoiceParams(T[lc === 'ru' ? 'ru' : 'kk'], uid, pack));
  }
  // Ай сайын жаңаратын VIP жазылымы (Telegram Stars subscription)
  async function createSubLink(uid, lc) {
    const t = T[lc === 'ru' ? 'ru' : 'kk'];
    return api('createInvoiceLink', {
      title: t.subTitle, description: t.subDesc(SHOP.SUB.days), currency: 'XTR',
      payload: `sub:${uid}:${crypto.randomBytes(4).toString('hex')}`,
      prices: [{ label: t.subTitle, amount: SHOP.SUB.stars }], subscription_period: 2592000
    });
  }
  async function setSubCanceled(uid, chargeId, canceled) {
    return api('editUserStarSubscription', { user_id: uid, telegram_payment_charge_id: chargeId, is_canceled: !!canceled });
  }
  // Хабарландыру (ойыншы ботқа /start басқан болса ғана жетеді)
  async function notify(uid, text, btnText, startParam, image) {
    const extra = btnText ? { reply_markup: { inline_keyboard: [[{ text: btnText, url: appLink(startParam || '') }]] } } : undefined;
    return image ? sendPhoto(uid, image, text, extra) : send(uid, text, extra);
  }
  // Топтағы бөлме батырмалары
  function groupKb(t, info) {
    const code = info.code;
    if (info.state === 'playing') return { inline_keyboard: [[{ text: t.join, url: appLink(code) }]] };
    return { inline_keyboard: [
      [{ text: t.gJoin, callback_data: 'gj:' + code }, { text: t.gLeave, callback_data: 'gl:' + code }],
      [{ text: info.state === 'over' ? t.again : t.gStart, callback_data: 'gs:' + code }],
      [{ text: t.gOpen, url: appLink(code) }]
    ] };
  }
  const topKb = (t, scope) => ({ inline_keyboard: [[
    { text: (scope === 'all' ? '• ' : '') + t.bAll, callback_data: 'top' }, { text: (scope === 'week' ? '• ' : '') + t.bWeek, callback_data: 'week' }
  ], [{ text: t.openApp, web_app: { url: publicUrl } }]] });
  async function topText(t, scope, uid) {
    if (scope === 'week') {
      const wk = P.weekKey();
      const list = await store.weeklyTop(wk, 10).catch(() => []);
      const mine = uid ? await store.weeklyRank(wk, uid).catch(() => null) : null;
      return t.weekly(list, mine && !list.some(x => x.id === uid) ? mine : null, P.weekEndsAt());
    }
    return t.top(await store.top(10).catch(() => []));
  }
  async function showTop(chatId, t, scope, uid, editMsg, isGroup) {
    const text = await topText(t, scope, uid);
    const reply_markup = isGroup ? undefined : topKb(t, scope);
    if (editMsg) return api('editMessageText', { chat_id: chatId, message_id: editMsg, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup });
    return send(chatId, text, reply_markup ? { reply_markup } : undefined);
  }
  async function showProfile(chatId, from, t) {
    const s = await statsOf(from.id);
    if (!s) return send(chatId, t.noProfile, { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: publicUrl } }]] } });
    const wk = await store.weeklyRank(P.weekKey(), from.id).catch(() => null);
    return send(chatId, t.profile(s.p, s.st, wk), { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: publicUrl } }], [{ text: t.bTop, callback_data: 'top' }, { text: t.bWeek, callback_data: 'week' }]] } });
  }
  const showVip = (chatId, t) => sendPhoto(chatId, 'vip', t.vip, { reply_markup: { inline_keyboard: [[appBtn(t.bShop, 'go_shop')]] } });
  const parseSub = payload => { const m = String(payload || '').match(/^sub:(\d+):/); return m ? { uid: Number(m[1]) } : null; };
  function parsePayload(payload) {
    const m = String(payload || '').match(/^dia:(\w+):(\d+):/);
    if (!m) return null;
    const pack = SHOP.PACKS.find(p => p.id === m[1]);
    return pack ? { pack, uid: Number(m[2]) } : null;
  }

  async function onCommand(msg, cmd, args) {
    const chat = msg.chat, from = msg.from || {}, t = T[langOf(from)];
    const isGroup = chat.type === 'group' || chat.type === 'supergroup';
    const name = userName(from);
    if (cmd === 'start') {
      if (isGroup) return send(chat.id, t.groupHello(esc(chat.title || '')));
      const param = args[0] || '';
      if (param === 'shop') return cmdShop(chat.id, from, t);
      const ref = (param.match(/^ref(\d+)$/) || [])[1] || '';
      return cmdStart(chat.id, from, t, ref);
    }
    if (cmd === 'help') return send(chat.id, t.help.replace('@BOT', '@' + me.username));
    if (cmd === 'rules') return send(chat.id, t.rules);
    if (cmd === 'top') return showTop(chat.id, t, 'all', from.id, null, isGroup);
    if (cmd === 'weekly') return showTop(chat.id, t, 'week', from.id, null, isGroup);
    if (cmd === 'play') {
      if (!isGroup) return cmdStart(chat.id, from, t, '');
      const bet = Math.trunc(Number(args[0])) || 100;
      const max = Math.trunc(Number(args[1])) || 4;
      const room = hooks.createGroupRoom({ chatId: chat.id, title: chat.title, lang: langOf(from), creator: { id: from.id, name } }, { bet, max });
      const info = hooks.lobbyInfo(room);
      const m = await send(chat.id, t.groupLobby(info, name), { reply_markup: groupKb(t, info) });
      if (m) room.group.msgId = m.message_id;
      return;
    }
    if (isGroup && cmd === 'tournament') {
      const fee = Math.trunc(Number(args[0])) || SHOP.TOURNEY.fees[0];
      const size = Math.trunc(Number(args[1])) || SHOP.TOURNEY.sizes[0];
      const info = hooks.createGroupTourney({ chatId: chat.id, title: chat.title, lang: langOf(from), creator: { id: from.id, name } }, { fee, size });
      return tourneyReg(hooks.tourneyGroup(info.id), info);
    }
    if (isGroup && ['profile', 'shop', 'vip', 'paysupport', 'terms', 'quests'].includes(cmd))
      return send(chat.id, t.privateOnly, { reply_markup: { inline_keyboard: [[{ text: t.openPrivate, url: `https://t.me/${me.username}?start=${cmd === 'shop' ? 'shop' : 'x'}` }]] } });
    if (cmd === 'profile') return showProfile(chat.id, from, t);
    if (cmd === 'shop') return cmdShop(chat.id, from, t);
    if (cmd === 'vip') return showVip(chat.id, t);
    if (cmd === 'tournament') return sendPhoto(chat.id, 'win', t.tour, { reply_markup: { inline_keyboard: [[appBtn(t.bTour, 'go_tour')]] } });
    if (cmd === 'quests') return sendPhoto(chat.id, 'bonus', t.quests, { reply_markup: { inline_keyboard: [[appBtn(t.bQuest, 'go_quest')]] } });
    if (cmd === 'paysupport') return send(chat.id, t.paysupport);
    if (cmd === 'terms') return send(chat.id, t.terms);
  }
  async function cmdStart(chatId, from, t, ref) {
    const s = await statsOf(from.id);
    return sendPhoto(chatId, 'banner', t.welcome(esc(userName(from)), s && s.st), { reply_markup: mainKeyboard(t, ref) });
  }
  async function cmdShop(chatId, from, t) {
    const p = await store.getPlayer(from.id).catch(() => null);
    return send(chatId, t.shop(p ? p.diamonds : 0), { reply_markup: shopKeyboard(t) });
  }

  async function handle(u) {
    if (u.message) {
      const msg = u.message;
      if (msg.successful_payment) return onPaid(msg);
      if (msg.new_chat_members && msg.new_chat_members.some(m => m.username === me.username))
        return send(msg.chat.id, T[langOf(msg.from)].groupHello(esc(msg.chat.title || '')));
      const text = msg.text || '';
      const m = text.match(/^\/([a-z_]+)(?:@(\w+))?(?:\s+(.*))?$/i);
      if (!m) return;
      if (m[2] && m[2].toLowerCase() !== String(me.username).toLowerCase()) return;
      return onCommand(msg, m[1].toLowerCase(), (m[3] || '').trim().split(/\s+/).filter(Boolean));
    }
    if (u.my_chat_member) {
      const c = u.my_chat_member;
      if (['member', 'administrator'].includes(c.new_chat_member.status) && ['left', 'kicked'].includes(c.old_chat_member.status) && c.chat.type !== 'private')
        return send(c.chat.id, T[langOf(c.from)].groupHello(esc(c.chat.title || '')));
      return;
    }
    if (u.callback_query) {
      const q = u.callback_query, t = T[langOf(q.from)], chatId = q.message ? q.message.chat.id : q.from.id;
      const tg = String(q.data || '').match(/^t([jl]):(T\w+)$/);
      if (tg) {
        let r = { msg: '' };
        try { r = await hooks.groupTourneyAction(tg[1] === 'j' ? 'join' : 'leave', tg[2], q.from, langOf(q.from)); } catch (e) { console.warn('[bot] tourneyAction', e.message); }
        return api('answerCallbackQuery', { callback_query_id: q.id, text: r.msg || undefined, show_alert: !r.ok && !!r.msg });
      }
      const g = String(q.data || '').match(/^g([jls]):([A-Z0-9]{5})$/);
      if (g) {
        const kind = { j: 'join', l: 'leave', s: 'start' }[g[1]];
        let r = { msg: '' };
        try { r = await hooks.groupAction(kind, g[2], q.from, langOf(q.from)); } catch (e) { console.warn('[bot] groupAction', e.message); }
        return api('answerCallbackQuery', { callback_query_id: q.id, text: r.msg || undefined, show_alert: !r.ok && !!r.msg });
      }
      await api('answerCallbackQuery', { callback_query_id: q.id });
      if (q.data === 'shop') return cmdShop(chatId, q.from, t);
      if (q.data === 'top' || q.data === 'week') {
        const scope = q.data === 'week' ? 'week' : 'all';
        const own = q.message && q.message.text && /^(🏆|📅)/.test(q.message.text);
        return showTop(chatId, t, scope, q.from.id, own ? q.message.message_id : null, false);
      }
      if (q.data === 'profile') return showProfile(chatId, q.from, t);
      if (q.data === 'vip') return showVip(chatId, t);
      if (q.data === 'help') return send(chatId, t.help.replace('@BOT', '@' + me.username));
      const b = String(q.data || '').match(/^buy:(\w+)$/);
      if (b) {
        const pack = SHOP.PACKS.find(p => p.id === b[1]);
        if (pack) return api('sendInvoice', { chat_id: q.from.id, ...invoiceParams(t, q.from.id, pack) });
      }
      return;
    }
    if (u.inline_query) {
      const q = u.inline_query, t = T[langOf(q.from)];
      return api('answerInlineQuery', {
        inline_query_id: q.id, cache_time: 30, is_personal: true,
        results: [{
          type: 'article', id: 'invite', title: t.inlineTitle, description: t.inlineDesc,
          thumbnail_url: img('avatar') || undefined,
          input_message_content: { message_text: t.inlineText(userName(q.from)), parse_mode: 'HTML' },
          reply_markup: { inline_keyboard: [[{ text: t.play, url: appLink('ref' + q.from.id) }]] }
        }]
      });
    }
    if (u.pre_checkout_query) {
      const q = u.pre_checkout_query, p = parsePayload(q.invoice_payload), sb = parseSub(q.invoice_payload);
      if (sb) {
        const okSub = q.currency === 'XTR' && q.total_amount === SHOP.SUB.stars && sb.uid === q.from.id && !!(await store.getPlayer(q.from.id).catch(() => null));
        return api('answerPreCheckoutQuery', okSub ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: 'Қате төлем / Ошибка оплаты. /start' });
      }
      const ok = !!p && q.currency === 'XTR' && q.total_amount === p.pack.stars && p.uid === q.from.id && !!(await store.getPlayer(q.from.id).catch(() => null));
      return api('answerPreCheckoutQuery', ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: 'Қате төлем / Ошибка оплаты. /start' });
    }
  }

  async function onPaid(msg) {
    const sp = msg.successful_payment, from = msg.from, t = T[langOf(from)];
    const sb = parseSub(sp.invoice_payload);
    if (sb && sp.currency === 'XTR') {
      const res = await store.addPayment({ chargeId: sp.telegram_payment_charge_id, id: from.id, stars: sp.total_amount, diamonds: 0, payload: sp.invoice_payload });
      if (!res) return;
      const exp = Number(sp.subscription_expiration_date || 0) * 1000 || Date.now() + SHOP.SUB.days * 86400e3;
      console.log(`[sub] ${from.id} VIP → ${new Date(exp).toISOString()} (${sp.total_amount}⭐)`);
      await hooks.onSub(from.id, exp, sp.telegram_payment_charge_id);
      const d = new Date(exp + 5 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('.');
      return send(msg.chat.id, t.paidSub(d), { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: publicUrl } }]] } });
    }
    const p = parsePayload(sp.invoice_payload);
    if (!p || sp.currency !== 'XTR') return;
    const res = await store.addPayment({ chargeId: sp.telegram_payment_charge_id, id: from.id, stars: sp.total_amount, diamonds: p.pack.diamonds, payload: sp.invoice_payload });
    if (!res) return; // қайталанған хабар
    console.log(`[pay] ${from.id} +${p.pack.diamonds}💎 (${sp.total_amount}⭐)`);
    hooks.onDiamonds(from.id, res.diamonds, p.pack.diamonds);
    return send(msg.chat.id, t.paid(p.pack.diamonds, res.diamonds), { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: publicUrl } }]] } });
  }

  async function refund(chargeId) {
    const pay = await store.getPayment(chargeId);
    if (!pay || pay.refunded) return { error: 'Төлем табылмады немесе қайтарылған' };
    const ok = await api('refundStarPayment', { user_id: pay.tg_id, telegram_payment_charge_id: chargeId });
    if (!ok) return { error: 'Telegram қайтаруды қабылдамады' };
    const r = await store.refundPayment(chargeId);
    return { ok: true, ...r };
  }

  // Топтағы бөлме хабарын жаңарту (жиі емес)
  const pendingEdits = new Map();
  function updateLobby(room) {
    if (!room.group || !room.group.msgId) return;
    clearTimeout(pendingEdits.get(room.code));
    pendingEdits.set(room.code, setTimeout(() => {
      pendingEdits.delete(room.code);
      if (!room.group.msgId) return;
      const info = hooks.lobbyInfo(room);
      if (info.state === 'over') return;   // нәтижені announce жібереді, жиын хабары өшіріледі
      const t = T[room.group.lang] || T.kk;
      api('editMessageText', {
        chat_id: room.group.chatId, message_id: room.group.msgId, parse_mode: 'HTML',
        text: t.groupLobby(hooks.lobbyInfo(room), room.group.creator.name),
        link_preview_options: { is_disabled: true },
        reply_markup: groupKb(t, hooks.lobbyInfo(room))
      });
    }, 1200));
  }

  // ---------- Топтағы турнир ----------
  const TT = {
    kk: { reg: 'ТУРНИР', players: 'Ойыншы', fee: 'Жарна', pool: 'Қор', free: 'бос орын…', regHint: m => `✋ «Қатысу» басыңыз — жарна балансыңыздан алынады.\n▶ Толған кезде турнир <b>өзі басталады</b>.\n⏱ ${m} минутта толмаса — жарна қайтарылады.`,
      started: '🎮 <b>Турнир басталды!</b> Кестені төмендегі хабарлардан көріңіз.', join: '✋ Қатысу', leave: '🚪 Шығу',
      q: 'ІРІКТЕУ', semi: 'ЖАРТЫЛАЙ ФИНАЛ', fin: 'ФИНАЛ', prevDone: '✅ Алдыңғы кезең аяқталды! Бот келесі кезеңді өзі бастады.', bye: 'келесі кезеңге жұпсыз өтті',
      go: '👇 Ойыншылар, матчыңызға кіріңіз! Кірмесеңіз, жүрісті уақыт жасайды.', won: (w, l, st) => `✅ <b>${w}</b> жеңді! <b>${l}</b> турнирден шықты · ${st}`, left: n => `⏳ Осы кезеңде қалған матч: <b>${n}</b>`,
      next: '⏭ Кезең аяқталды — келесі кезең 5 секундтан кейін басталады!',
      champ: (n, p) => `🏆 <b>ТУРНИР ЧЕМПИОНЫ: ${n}!</b>\n${LINE}\n💰 Жүлде: <b>+${fmt(p)} ₸</b>\n\nҚұттықтаймыз! 🎉\nЖаңа турнир ашу: <code>/tournament</code>`,
      cancel: '❌ Турнир толмады — жарна барлығына қайтарылды.\nЖаңа турнир: <code>/tournament</code>' },
    ru: { reg: 'ТУРНИР', players: 'Игроков', fee: 'Взнос', pool: 'Банк', free: 'свободно…', regHint: m => `✋ Нажмите «Участвовать» — взнос спишется с баланса.\n▶ Когда наберутся все, турнир <b>начнётся сам</b>.\n⏱ Если за ${m} минут не набралось — взнос вернётся.`,
      started: '🎮 <b>Турнир начался!</b> Сетка — в сообщениях ниже.', join: '✋ Участвовать', leave: '🚪 Выйти',
      q: 'ОТБОРОЧНЫЙ ТУР', semi: 'ПОЛУФИНАЛ', fin: 'ФИНАЛ', prevDone: '✅ Предыдущий этап завершён! Бот сам начал следующий.', bye: 'проходит дальше без пары',
      go: '👇 Игроки, заходите в свой матч! Если не зайдёте, ходы сделает таймер.', won: (w, l, st) => `✅ <b>${w}</b> победил! <b>${l}</b> выбывает · ${st}`, left: n => `⏳ Осталось матчей в этапе: <b>${n}</b>`,
      next: '⏭ Этап завершён — следующий начнётся через 5 секунд!',
      champ: (n, p) => `🏆 <b>ЧЕМПИОН ТУРНИРА: ${n}!</b>\n${LINE}\n💰 Приз: <b>+${fmt(p)} ₸</b>\n\nПоздравляем! 🎉\nНовый турнир: <code>/tournament</code>`,
      cancel: '❌ Турнир не набрался — взносы всем вернули.\nНовый турнир: <code>/tournament</code>' }
  };
  const tl = g => TT[g.lang === 'ru' ? 'ru' : 'kk'];
  const stage = (g, n) => n <= 2 ? { name: tl(g).fin, img: 'tfinal' } : n <= 4 ? { name: tl(g).semi, img: 'tsemi' } : { name: tl(g).q, img: 'tq' };
  function regCaption(g, i) {
    const x = tl(g);
    const lines = i.players.map((n, k) => `${k + 1}. 👤 ${ulink(i.ids && i.ids[k], n)}`);
    for (let k = i.players.length; k < i.size; k++) lines.push(`${k + 1}. ▫️ <i>${x.free}</i>`);
    return `🏟 <b>${x.reg}</b> · <code>${i.id}</code>\n${LINE}\n👥 ${x.players}: <b>${i.players.length}/${i.size}</b>\n💰 ${x.fee}: <b>${fmt(i.fee)} ₸</b> · 🏆 ${x.pool}: <b>${fmt(i.fee * i.size)} ₸</b>\n${LINE}\n${lines.join('\n')}\n${LINE}\n` +
      (i.state === 'wait' ? x.regHint(i.waitMin) : i.state === 'cancel' ? '❌' : x.started);
  }
  const regKb = (g, i) => i.state === 'wait' ? { inline_keyboard: [[{ text: `${tl(g).join} · ${fmt(i.fee)} ₸`, callback_data: 'tj:' + i.id }, { text: tl(g).leave, callback_data: 'tl:' + i.id }]] } : { inline_keyboard: [] };
  const regTimers = new Map();
  async function tourneyReg(g, i) {
    if (!g) return;
    if (!g.msgId) {
      if (g.sending) return; g.sending = true;
      const m = await sendPhoto(g.chatId, 'treg', regCaption(g, i), { reply_markup: regKb(g, i) });
      g.sending = false;
      if (m) g.msgId = m.message_id;
      return;
    }
    clearTimeout(regTimers.get(i.id));
    regTimers.set(i.id, setTimeout(() => {
      regTimers.delete(i.id);
      api('editMessageCaption', { chat_id: g.chatId, message_id: g.msgId, caption: regCaption(g, i), parse_mode: 'HTML', reply_markup: regKb(g, i) });
    }, 800));
  }
  async function tourneyRound(g, i) {
    const x = tl(g), st = stage(g, i.n);
    if (i.round === 0) tourneyReg(g, i);
    const rows = i.matches.map((m, k) => m.b ? `${k + 1}. <b>${ulink(m.aId, m.a)}</b> 🆚 <b>${ulink(m.bId, m.b)}</b>` : `${k + 1}. <b>${ulink(m.aId, m.a)}</b> — ${x.bye}`);
    const cap = `⚔️ <b>${st.name}</b> · <code>${i.id}</code>\n` + (i.round > 0 ? x.prevDone + '\n' : '') + `${LINE}\n${rows.join('\n')}\n${LINE}\n🏆 ${x.pool}: <b>${fmt(i.pool)} ₸</b>\n\n${x.go}`;
    const kb = i.matches.filter(m => m.b && m.room && !m.w).slice(0, 8).map(m => [{ text: `▶ ${m.a} — ${m.b}`.slice(0, 60), url: appLink(m.room) }]);
    await sendPhoto(g.chatId, st.img, cap, kb.length ? { reply_markup: { inline_keyboard: kb } } : undefined);
  }
  function tourneyMatch(g, i, w, l) {
    const x = tl(g), left = i.matches.filter(m => m.b && !m.w).length;
    send(g.chatId, x.won(esc(w), esc(l), stage(g, i.n).name) + (left ? '\n' + x.left(left) : i.n > 2 ? '\n' + x.next : ''));
  }
  function tourneyChamp(g, i) { if (i.winner) sendPhoto(g.chatId, 'win', tl(g).champ(esc(i.winner), i.pool)); }
  function tourneyCancel(g, i) { tourneyReg(g, { ...i, state: 'cancel' }); send(g.chatId, tl(g).cancel); }

  // Ойын біткенде топқа жаңа хабар (хабарландыру барлығына келеді)
  function announce(room, info) {
    if (!room.group) return;
    const t = T[room.group.lang] || T.kk;
    const ru = room.group.lang === 'ru';
    const res = info.results || [];
    const sign = d => d > 0 ? `+${fmt(d)} ₸` : d < 0 ? `−${fmt(-d)} ₸` : '';
    const lines = res.filter(r => !r.durak).map(r => `🏆 ${ulink(r.id, r.name)}${r.delta ? ' · <b>' + sign(r.delta) + '</b>' : ''}`)
      .concat(res.filter(r => r.durak).map(r => `🃏 ${ru ? 'Дурак' : 'Дурак'}: ${ulink(r.id, r.name)}${r.delta ? ' · <b>' + sign(r.delta) + '</b>' : ''} 😅`));
    const text = `🏁 <b>${t.gameOver}!</b> · <code>${room.code}</code>\n${LINE}\n` +
      (lines.length ? lines.join('\n') : (info.winners ? `🏆 ${esc(info.winners)}\n` : '') + (info.durak ? `🃏 Дурак: <b>${esc(info.durak)}</b> 😅` : '')) +
      `\n${LINE}\n${ru ? 'Ещё партию? Напишите' : 'Тағы ойнайық па? Жазыңыз:'} <code>/play</code>`;
    // Жиын (набор) хабарын өшіріп, тек нәтижені қалдырамыз
    const old = room.group.msgId;
    room.group.msgId = null;
    clearTimeout(pendingEdits.get(room.code)); pendingEdits.delete(room.code);
    send(room.group.chatId, text);
    if (old) api('deleteMessage', { chat_id: room.group.chatId, message_id: old }).then(ok => {
      if (!ok) api('editMessageText', { chat_id: room.group.chatId, message_id: old, parse_mode: 'HTML', text: `🃏 <b>ДУРАК</b> · <code>${room.code}</code> — ${t.gameOver} ✅`, reply_markup: { inline_keyboard: [] } });
    });
  }

  return { enabled: true, path, secret, handle, setup, createInvoiceLink, createSubLink, setSubCanceled, notify, appLink, refund, updateLobby, announce, tourneyReg, tourneyRound, tourneyMatch, tourneyChamp, tourneyCancel, get username() { return me.username; } };
};
module.exports.T = T;
