// Дүкен баптаулары — бағаны осы жерден өзгертесіз.
// stars: Telegram Stars (⭐) бағасы, diamonds: берілетін алмаз (💎) саны.
module.exports = {
  PACKS: [
    { id: 'p50',  stars: 50,  diamonds: 50 },
    { id: 'p100', stars: 100, diamonds: 110 },
    { id: 'p250', stars: 250, diamonds: 300 },
    { id: 'p500', stars: 500, diamonds: 650 }
  ],
  // VIP жоспарлары: VIP тек алмазбен (💎) сатылады. days — қанша күнге, cost — алмаз бағасы
  VIP_PLANS: [
    { id: 'v30', days: 30, cost: 150 }
  ],
  VIP_TRIAL_DAYS: 0,    // тегін VIP сынағы (күн). 0 — өшірулі
  DAILY_DIAMONDS: 0,    // тегін алмаз берілмейді
  REF_DIAMONDS: 0,      // тегін алмаз берілмейді
  // ---- VIP артықшылықтары ----
  VIP_WIN_BONUS: 0.20,  // жеңгенде ұтысқа +20% (ойын өзі қосады)
  VIP_LOSS_BACK: 0.25,  // дурак болса, жоғалтқанның 25%-ы қайтарылады
  VIP_BET_FROM: 5000,   // осы ставкадан бастап үстелдер тек VIP үшін
  EXCHANGE_RATE: 100,   // 1 💎 = 100 ₸ ойын ақшасы
  VIP_DAILY_MULT: 3,    // VIP күнделікті бонусы ×3
  VIP_RESCUE_MULT: 2,   // VIP банкрот көмегі ×2

  // ---- Ай сайын өзі жаңаратын VIP (Telegram Stars жазылымы) ----
  SUB: { stars: 129, days: 30 },   // 129 ⭐ / ай (Telegram талабы: мерзімі тек 30 күн)

  // ---- Безендіру ----
  // Карта сырттары, үстел түстері, аватар жиектері — тек VIP үшін (сатылмайды)
  VIP_BACKS: ['vipgold', 'vipdiamond', 'neon', 'galaxy', 'carbon', 'sakura', 'steppe'],
  VIP_FELTS: ['royal', 'ocean', 'sunset', 'night', 'emerald'],
  VIP_FRAMES: ['f_fire', 'f_ice', 'f_neon', 'f_rainbow'],
  // Алмазға сатылатын заттар: смайлик пакеттері
  ITEMS: [
    { id: 'e_animals',type: 'emo',   price: 40, from: 16, count: 6 },
    { id: 'e_party',  type: 'emo',   price: 40, from: 22, count: 6 },
    { id: 'e_steppe', type: 'emo',   price: 40, from: 28, count: 6 }
  ],

  // ---- Сыйлық ----
  GIFT_MIN: 100, GIFT_MAX: 5000, GIFT_DAY_LIMIT: 10000,   // ₸ сыйлау шектеулері

  // ---- Апталық рейтинг ----
  WEEKLY_PRIZES: [5000, 3000, 1500],   // 1, 2, 3-орынға ₸
  WEEKLY_PTS: { play: 1, win: 2, bigBet: 1 },   // ойнағаны үшін +1, жеңсе +2, ставка 500+ болса тағы +1

  // ---- Турнир ----
  TOURNEY: { sizes: [4, 8, 16], fees: [100, 500, 1000, 5000], waitMin: 30 }   // жеңімпаз бүкіл қорды алады
};
