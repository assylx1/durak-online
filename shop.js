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
    { id: 'v1',  days: 1,  cost: 15 },
    { id: 'v7',  days: 7,  cost: 50 },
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
  VIP_RESCUE_MULT: 2    // VIP банкрот көмегі ×2
};
