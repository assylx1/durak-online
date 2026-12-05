// Telegram бот: командалар, сипаттама, топта ойын, inline режим, Telegram Stars төлемі.
const crypto = require('crypto');
const SHOP = require('./shop.js');

const T = {
  kk: {
    welcome: name => `🃏 <b>Сәлем, ${name}!</b>\n\n<b>Дурак</b> — достарыңызбен онлайн ойнайтын карта ойыны.\n\n` +
      `♠️ 2–6 ойыншы · переводной, подкидной, шулер\n💰 Бастағанда 1000 ₸ ойын ақшасы\n🎁 Күн сайын бонус, досты шақырсаңыз +300 ₸\n💎 Алмаз, 👑 VIP, 🎙 рация, 💬 чат\n\n` +
      `👇 Ойынды ашу үшін төмендегі батырманы басыңыз.`,
    play: '🎮 Ойнау', invite: '📨 Досты шақыру', addGroup: '➕ Топқа қосу', bShop: '💎 Алмаз дүкені', bTop: '🏆 Рейтинг', bHelp: '❓ Көмек',
    openApp: '🎮 Ойынды ашу',
    help: `<b>🃏 Дурак боты — командалар</b>\n\n` +
      `/play — ойын бастау (топта: бөлме ашады)\n/top — үздік ойыншылар\n/profile — менің балансым\n/shop — 💎 алмаз сатып алу\n/vip — 👑 VIP туралы\n/rules — ойын ережесі\n/help — көмек\n\n` +
      `<b>Топта ойнау:</b> ботты топқа қосып, <code>/play</code> жазыңыз. Қаласаңыз ставка мен ойыншы санын жазыңыз: <code>/play 200 4</code>\n\n` +
      `<b>Inline:</b> кез келген чатта <code>@BOT</code> деп жазып, досыңызды шақырыңыз.`,
    rules: `<b>📜 Дурак ережесі</b>\n\n` +
      `• Әркім 6 картадан алады, соңғы карта — козырь.\n• Шабуылдаушы карта тастайды, қорғанушы оны үлкен картамен немесе козырьмен жабады.\n` +
      `• Басқалар үстелдегі мәндегі карталарды лақтыра алады (6-дан көп емес).\n• Жаба алмасаңыз — «Аламын».\n` +
      `• <b>Перевод</b>: дәл сондай мәндегі картамен шабуылды келесі ойыншыға аударасыз.\n• <b>Шулер</b>: алдауға болады, бірақ ұсталсаңыз — бәрін аласыз.\n` +
      `• Карталарынан соңғы құтылмаған ойыншы — <b>ДУРАК</b> 🃏, ол әр жеңімпазға ставка төлейді.`,
    groupHello: title => `👋 Сәлем, <b>${title}</b>!\n\nМен — <b>Дурак</b> ботымын 🃏\nОйын бастау үшін <code>/play</code> жазыңыз.\nСтавка мен ойыншы саны: <code>/play 200 4</code>`,
    privateOnly: 'Бұл команда ботпен жеке чатта ғана жұмыс істейді 👉',
    openPrivate: '💬 Ботқа жазу',
    groupLobby: (r, creator) => {
      const lines = r.players.map((p, i) => `${i + 1}. ${p.vip ? '👑 ' : ''}${esc(p.name)}`);
      for (let i = r.players.length; i < r.max; i++) lines.push(`${i + 1}. <i>бос орын…</i>`);
      const st = r.state === 'playing' ? '🎮 <b>Ойын жүріп жатыр!</b>' : r.state === 'over' ? `🏁 <b>Ойын аяқталды!</b>${r.durak ? `\n🃏 Дурак: <b>${esc(r.durak)}</b>` : ''}${r.winners ? `\n🏆 ${r.winners}` : ''}` : '▶ Қосылу үшін төмендегі батырманы басыңыз';
      return `🃏 <b>ДУРАК</b> · бөлме <code>${r.code}</code>\n${esc(creator)} ойын ашты\n\n` +
        `💰 Ставка: <b>${r.bet} ₸</b> · 👥 ${r.players.length}/${r.max}\n${r.transfer ? '↪ переводной' : '➡ подкидной'}${r.cheat ? ' · 🃏 шулер' : ''}\n\n${lines.join('\n')}\n\n${st}`;
    },
    join: '▶ Ойынға кіру', again: '🔄 Қайта ойнау',
    top: list => `🏆 <b>Үздік ойыншылар</b>\n\n` + (list.length ? list.map((p, i) => `${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'} ${Number(p.vip_until) > Date.now() ? '👑 ' : ''}${esc(p.name)} — <b>${p.coins} ₸</b>`).join('\n') : 'Әзірге бос'),
    profile: p => `👤 <b>${esc(p.name)}</b>${Number(p.vip_until) > Date.now() ? ' 👑 VIP' : ''}\n\n💰 ${p.coins} ₸\n💎 ${p.diamonds} алмаз\n🎮 Ойын: ${p.games} · 🏆 Жеңіс: ${p.wins} · 🃏 Дурак: ${p.losses}` +
      (Number(p.vip_until) > Date.now() ? `\n👑 VIP: ${new Date(Number(p.vip_until)).toLocaleDateString('ru-RU')} дейін` : ''),
    noProfile: 'Алдымен ойынды бір рет ашыңыз 🎮',
    shop: d => `💎 <b>Алмаз дүкені</b>\n\nСізде: <b>${d} 💎</b>\n\nАлмазбен:\n👑 VIP сатып алу\n💰 Ойын ақшасына айырбастау (1 💎 = ${SHOP.EXCHANGE_RATE} ₸)\n\nТөлем Telegram Stars ⭐ арқылы:`,
    pack: p => `${p.diamonds} 💎 — ${p.stars} ⭐`,
    invTitle: p => `${p.diamonds} алмаз`, invDesc: p => `Дурак ойынына ${p.diamonds} 💎 алмаз. VIP сатып алуға немесе ойын ақшасына айырбастауға болады.`,
    paidSub: (until) => `👑 <b>VIP жазылым белсенді!</b>\nКелесі жаңару: <b>${until}</b>\n\nЖазылымды кез келген уақытта ойындағы 💎 Дүкен бөлімінен тоқтатуға болады.`,
    subTitle: 'VIP жазылым (ай сайын)',
    subDesc: (d) => `${d} күн VIP: ұтыс +20%, қайтару 25%, VIP үстелдер, бонус ×3. Әр ай сайын өзі жаңарады, кез келген уақытта тоқтатуға болады.`,
    paid: (d, total) => `✅ Төлем қабылданды!\n💎 +${d} алмаз. Барлығы: <b>${total} 💎</b>\n\nОйынды ашып, VIP немесе ойын ақшасын алыңыз 👇`,
    vip: `👑 <b>VIP мүмкіндіктері</b>\n\n` +
      `🏆 Жеңгенде ұтыс <b>+${Math.round(SHOP.VIP_WIN_BONUS * 100)}%</b>\n` +
      `🛡 Дурак болсаң, ақшаның <b>${Math.round(SHOP.VIP_LOSS_BACK * 100)}%</b>-ы қайтады\n` +
      `💰 ${SHOP.VIP_BET_FROM} ₸+ ставкалы VIP үстелдер\n🔒 Тек VIP кіретін жабық үстел\n🚪 Үстеліңнен ойыншыны шығару\n📣 Үстелге кіргеніңді бәрі көреді\n` +
      `🎁 Күнделікті бонус ×${SHOP.VIP_DAILY_MULT}\n🆘 Ақша таусылғанда көмек ×${SHOP.VIP_RESCUE_MULT}\n👑 Алтын жиек, алтын есім, VIP карталар мен смайликтер\n\n` +
      SHOP.VIP_PLANS.map(v => `${v.days} күн — <b>${v.cost} 💎</b>`).join('\n') + `\n\nVIP-ті ойындағы 💎 Дүкен бөлімінен аласыз.`,
    paysupport: `💬 <b>Төлем бойынша көмек</b>\n\nТөлемге қатысты сұрағыңыз болса, осы чатқа жазыңыз немесе бот иесіне хабарласыңыз. Алмаз жеткізілмесе немесе қате төлем болса, Telegram Stars қайтарылады.`,
    terms: `📄 <b>Шарттар</b>\n\n• Алмаз (💎) және ойын ақшасы (₸) — тек ойын ішіндегі виртуалды бірлік, нақты ақшаға айырбасталмайды және шығарылмайды.\n• Сатып алынған алмаз бірден аккаунтқа түседі.\n• Қате төлем болса /paysupport арқылы жазыңыз — Stars қайтарылады.\n• Ережені бұзғандардың аккаунты шектелуі мүмкін.`,
    inlineTitle: '🃏 Дурак ойнайық!', inlineDesc: 'Досыңызды ойынға шақыру (екеуіңізге +300 ₸)',
    inlineText: name => `🃏 <b>${esc(name)}</b> сізді <b>Дурак</b> ойнауға шақырады!\n\nСілтеме арқылы кірсеңіз, екеуіңізге +300 ₸ бонус 🎁`,
    cmds: { play: 'Ойын бастау', top: 'Үздік ойыншылар', profile: 'Менің балансым', shop: 'Алмаз дүкені', vip: 'VIP туралы', rules: 'Ойын ережесі', help: 'Көмек', paysupport: 'Төлем бойынша көмек', terms: 'Шарттар' },
    desc: '🃏 Дурак — достарыңызбен онлайн карта ойыны!\n\n♠️ 2–6 ойыншы · переводной, подкидной, шулер\n👥 Топта ойнау: ботты топқа қосып /play жазыңыз\n🎁 Күнделікті бонус · 🏆 Рейтинг\n💎 Алмаз · 👑 VIP · 🎙 Рация · 💬 Чат\n\nБастау үшін «Start» басыңыз 👇',
    short: '🃏 Дурак — достармен онлайн карта ойыны. Топта да ойнауға болады! 💎👑🎙'
  },
  ru: {
    welcome: name => `🃏 <b>Привет, ${name}!</b>\n\n<b>Дурак</b> — карточная игра онлайн с друзьями.\n\n` +
      `♠️ 2–6 игроков · переводной, подкидной, шулер\n💰 На старте 1000 ₸ игровых денег\n🎁 Ежедневный бонус, за друга +300 ₸\n💎 Алмазы, 👑 VIP, 🎙 рация, 💬 чат\n\n` +
      `👇 Нажмите кнопку ниже, чтобы открыть игру.`,
    play: '🎮 Играть', invite: '📨 Пригласить друга', addGroup: '➕ Добавить в группу', bShop: '💎 Магазин алмазов', bTop: '🏆 Рейтинг', bHelp: '❓ Помощь',
    openApp: '🎮 Открыть игру',
    help: `<b>🃏 Бот Дурак — команды</b>\n\n` +
      `/play — начать игру (в группе: открыть комнату)\n/top — лучшие игроки\n/profile — мой баланс\n/shop — 💎 купить алмазы\n/vip — 👑 о VIP\n/rules — правила\n/help — помощь\n\n` +
      `<b>Игра в группе:</b> добавьте бота в группу и напишите <code>/play</code>. Можно указать ставку и игроков: <code>/play 200 4</code>\n\n` +
      `<b>Inline:</b> в любом чате напишите <code>@BOT</code> и пригласите друга.`,
    rules: `<b>📜 Правила дурака</b>\n\n` +
      `• Каждому по 6 карт, последняя карта — козырь.\n• Атакующий ходит, защищающийся бьёт старшей картой той же масти или козырем.\n` +
      `• Остальные подкидывают карты тех же достоинств (не больше 6).\n• Не можете отбиться — «Беру».\n` +
      `• <b>Перевод</b>: картой того же достоинства переводите атаку на следующего.\n• <b>Шулер</b>: можно жульничать, но если поймают — берёте всё.\n` +
      `• Кто последним остался с картами — <b>ДУРАК</b> 🃏, он платит ставку каждому победителю.`,
    groupHello: title => `👋 Привет, <b>${title}</b>!\n\nЯ — бот <b>Дурак</b> 🃏\nЧтобы начать игру, напишите <code>/play</code>.\nСтавка и число игроков: <code>/play 200 4</code>`,
    privateOnly: 'Эта команда работает только в личном чате с ботом 👉',
    openPrivate: '💬 Написать боту',
    groupLobby: (r, creator) => {
      const lines = r.players.map((p, i) => `${i + 1}. ${p.vip ? '👑 ' : ''}${esc(p.name)}`);
      for (let i = r.players.length; i < r.max; i++) lines.push(`${i + 1}. <i>свободно…</i>`);
      const st = r.state === 'playing' ? '🎮 <b>Игра идёт!</b>' : r.state === 'over' ? `🏁 <b>Игра окончена!</b>${r.durak ? `\n🃏 Дурак: <b>${esc(r.durak)}</b>` : ''}${r.winners ? `\n🏆 ${r.winners}` : ''}` : '▶ Нажмите кнопку ниже, чтобы присоединиться';
      return `🃏 <b>ДУРАК</b> · комната <code>${r.code}</code>\n${esc(creator)} открыл игру\n\n` +
        `💰 Ставка: <b>${r.bet} ₸</b> · 👥 ${r.players.length}/${r.max}\n${r.transfer ? '↪ переводной' : '➡ подкидной'}${r.cheat ? ' · 🃏 шулер' : ''}\n\n${lines.join('\n')}\n\n${st}`;
    },
    join: '▶ Войти в игру', again: '🔄 Сыграть ещё',
    top: list => `🏆 <b>Лучшие игроки</b>\n\n` + (list.length ? list.map((p, i) => `${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'} ${Number(p.vip_until) > Date.now() ? '👑 ' : ''}${esc(p.name)} — <b>${p.coins} ₸</b>`).join('\n') : 'Пока пусто'),
    profile: p => `👤 <b>${esc(p.name)}</b>${Number(p.vip_until) > Date.now() ? ' 👑 VIP' : ''}\n\n💰 ${p.coins} ₸\n💎 ${p.diamonds} алмазов\n🎮 Игр: ${p.games} · 🏆 Побед: ${p.wins} · 🃏 Дурак: ${p.losses}` +
      (Number(p.vip_until) > Date.now() ? `\n👑 VIP до ${new Date(Number(p.vip_until)).toLocaleDateString('ru-RU')}` : ''),
    noProfile: 'Сначала откройте игру хотя бы раз 🎮',
    shop: d => `💎 <b>Магазин алмазов</b>\n\nУ вас: <b>${d} 💎</b>\n\nЗа алмазы:\n👑 VIP\n💰 Обмен на игровые деньги (1 💎 = ${SHOP.EXCHANGE_RATE} ₸)\n\nОплата Telegram Stars ⭐:`,
    pack: p => `${p.diamonds} 💎 — ${p.stars} ⭐`,
    invTitle: p => `${p.diamonds} алмазов`, invDesc: p => `${p.diamonds} 💎 алмазов для игры Дурак. Можно купить VIP или обменять на игровые деньги.`,
    paidSub: (until) => `👑 <b>Подписка VIP активна!</b>\nСледующее продление: <b>${until}</b>\n\nОтменить подписку можно в любой момент в разделе 💎 Магазин в игре.`,
    subTitle: 'Подписка VIP (ежемесячно)',
    subDesc: (d) => `${d} дней VIP: выигрыш +20%, возврат 25%, VIP-столы, бонус ×3. Продлевается каждый месяц, отменить можно в любой момент.`,
    paid: (d, total) => `✅ Оплата получена!\n💎 +${d} алмазов. Всего: <b>${total} 💎</b>\n\nОткройте игру и возьмите VIP или игровые деньги 👇`,
    vip: `👑 <b>Возможности VIP</b>\n\n` +
      `🏆 Выигрыш <b>+${Math.round(SHOP.VIP_WIN_BONUS * 100)}%</b>\n` +
      `🛡 Если остался дураком — вернётся <b>${Math.round(SHOP.VIP_LOSS_BACK * 100)}%</b>\n` +
      `💰 VIP-столы со ставкой от ${SHOP.VIP_BET_FROM} ₸\n🔒 Закрытые столы только для VIP\n🚪 Выгонять игроков со своего стола\n📣 Все видят, когда ты входишь\n` +
      `🎁 Ежедневный бонус ×${SHOP.VIP_DAILY_MULT}\n🆘 Помощь при нуле ×${SHOP.VIP_RESCUE_MULT}\n👑 Золотая рамка, золотое имя, VIP-рубашки и смайлики\n\n` +
      SHOP.VIP_PLANS.map(v => `${v.days} дн. — <b>${v.cost} 💎</b>`).join('\n') + `\n\nVIP покупается в разделе 💎 Магазин в игре.`,
    paysupport: `💬 <b>Поддержка по оплате</b>\n\nЕсли есть вопрос по оплате, напишите в этот чат или владельцу бота. Если алмазы не пришли или оплата ошибочна, Stars будут возвращены.`,
    terms: `📄 <b>Условия</b>\n\n• Алмазы (💎) и игровые деньги (₸) — только виртуальные единицы в игре, не обмениваются на реальные деньги и не выводятся.\n• Купленные алмазы зачисляются сразу.\n• При ошибочной оплате напишите /paysupport — Stars вернут.\n• За нарушения аккаунт может быть ограничен.`,
    inlineTitle: '🃏 Сыграем в дурака!', inlineDesc: 'Пригласить друга (вам обоим +300 ₸)',
    inlineText: name => `🃏 <b>${esc(name)}</b> приглашает вас сыграть в <b>Дурака</b>!\n\nЗайдите по ссылке — вам обоим бонус +300 ₸ 🎁`,
    cmds: { play: 'Начать игру', top: 'Лучшие игроки', profile: 'Мой баланс', shop: 'Магазин алмазов', vip: 'О VIP', rules: 'Правила', help: 'Помощь', paysupport: 'Поддержка по оплате', terms: 'Условия' },
    desc: '🃏 Дурак — онлайн карточная игра с друзьями!\n\n♠️ 2–6 игроков · переводной, подкидной, шулер\n👥 Игра в группе: добавьте бота и напишите /play\n🎁 Ежедневный бонус · 🏆 Рейтинг\n💎 Алмазы · 👑 VIP · 🎙 Рация · 💬 Чат\n\nНажмите «Start», чтобы начать 👇',
    short: '🃏 Дурак — онлайн карточная игра с друзьями. Можно играть в группе! 💎👑🎙'
  }
};
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
const langOf = u => (u && /^(ru|uk|be)/.test(u.language_code || '') ? 'ru' : 'kk');
const userName = u => [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Ойыншы';

module.exports = function createBot({ token, publicUrl, store, hooks }) {
  if (!token) return { enabled: false, handle: async () => {}, path: null, setup: async () => {}, createInvoiceLink: async () => null, createSubLink: async () => null, setSubCanceled: async () => null, notify: async () => null, updateLobby() {}, announce() {}, refund: async () => ({ error: 'бот жоқ' }) };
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
      const priv = ['play', 'top', 'profile', 'shop', 'vip', 'rules', 'help', 'paysupport', 'terms'].map(k => ({ command: k, description: c[k] }));
      const grp = ['play', 'top', 'rules', 'help'].map(k => ({ command: k, description: c[k] }));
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
      [{ text: t.invite, switch_inline_query: '' }, { text: t.addGroup, url: `https://t.me/${me.username}?startgroup=play` }],
      [{ text: t.bShop, callback_data: 'shop' }, { text: t.bTop, callback_data: 'top' }],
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
  async function notify(uid, text, btnText, startParam) {
    return send(uid, text, btnText ? { reply_markup: { inline_keyboard: [[{ text: btnText, url: appLink(startParam || '') }]] } } : undefined);
  }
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
      return send(chat.id, t.welcome(esc(name)), { reply_markup: mainKeyboard(t, ref) });
    }
    if (cmd === 'help') return send(chat.id, t.help.replace('@BOT', '@' + me.username));
    if (cmd === 'rules') return send(chat.id, t.rules);
    if (cmd === 'top') return send(chat.id, t.top(await store.top(10).catch(() => [])));
    if (cmd === 'play') {
      if (!isGroup) return send(chat.id, t.welcome(esc(name)), { reply_markup: mainKeyboard(t) });
      const bet = Math.trunc(Number(args[0])) || 100;
      const max = Math.trunc(Number(args[1])) || 4;
      const room = hooks.createGroupRoom({ chatId: chat.id, title: chat.title, lang: langOf(from), creator: { id: from.id, name } }, { bet, max });
      const m = await send(chat.id, t.groupLobby(hooks.lobbyInfo(room), name), { reply_markup: { inline_keyboard: [[{ text: t.join, url: appLink(room.code) }]] } });
      if (m) room.group.msgId = m.message_id;
      return;
    }
    if (isGroup && ['profile', 'shop', 'vip', 'paysupport', 'terms'].includes(cmd))
      return send(chat.id, t.privateOnly, { reply_markup: { inline_keyboard: [[{ text: t.openPrivate, url: `https://t.me/${me.username}?start=${cmd === 'shop' ? 'shop' : 'x'}` }]] } });
    if (cmd === 'profile') {
      const p = await store.getPlayer(from.id).catch(() => null);
      return send(chat.id, p ? t.profile(p) : t.noProfile, { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: publicUrl } }]] } });
    }
    if (cmd === 'shop') return cmdShop(chat.id, from, t);
    if (cmd === 'vip') return send(chat.id, t.vip, { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: publicUrl } }]] } });
    if (cmd === 'paysupport') return send(chat.id, t.paysupport);
    if (cmd === 'terms') return send(chat.id, t.terms);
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
      await api('answerCallbackQuery', { callback_query_id: q.id });
      if (q.data === 'shop') return cmdShop(chatId, q.from, t);
      if (q.data === 'top') return send(chatId, t.top(await store.top(10).catch(() => [])));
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
          thumbnail_url: publicUrl ? publicUrl.replace(/\/$/, '') + '/icon.jpg' : undefined,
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
      const t = T[room.group.lang] || T.kk;
      api('editMessageText', {
        chat_id: room.group.chatId, message_id: room.group.msgId, parse_mode: 'HTML',
        text: t.groupLobby(hooks.lobbyInfo(room), room.group.creator.name),
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: room.game && room.game.over ? [] : [[{ text: t.join, url: appLink(room.code) }]] }
      });
    }, 1200));
  }

  // Ойын біткенде топқа жаңа хабар (хабарландыру барлығына келеді)
  function announce(room, info) {
    if (!room.group) return;
    const t = T[room.group.lang] || T.kk;
    const ru = room.group.lang === 'ru';
    const text = `🏁 <b>${ru ? 'Игра окончена' : 'Ойын аяқталды'}!</b> · <code>${room.code}</code>\n` +
      (info.durak ? `🃏 ${ru ? 'Дурак' : 'Дурак'}: <b>${esc(info.durak)}</b>\n` : '') + (info.winners ? `🏆 ${esc(info.winners)}` : '');
    send(room.group.chatId, text, { reply_parameters: room.group.msgId ? { message_id: room.group.msgId, allow_sending_without_reply: true } : undefined });
  }

  return { enabled: true, path, secret, handle, setup, createInvoiceLink, createSubLink, setSubCanceled, notify, appLink, refund, updateLobby, announce, get username() { return me.username; } };
};
module.exports.T = T;
