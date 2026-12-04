// Дүкен баптаулары — бағаны осы жерден өзгертесіз.
// stars: Telegram Stars (⭐) бағасы, diamonds: берілетін алмаз (💎) саны.
module.exports = {
  PACKS: [
    { id: 'p50',  stars: 50,  diamonds: 50 },
    { id: 'p100', stars: 100, diamonds: 110 },
    { id: 'p250', stars: 250, diamonds: 300 },
    { id: 'p500', stars: 500, diamonds: 650 }
  ],
  // VIP жоспарлары: days — қанша күнге,
  // cost — алмазбен (💎) бағасы, coins — ойын ақшасымен (₸) бағасы (0 болса ₸-мен сатылмайды)
  VIP_PLANS: [
    { id: 'v1',  days: 1,  cost: 15,  coins: 2000 },
    { id: 'v7',  days: 7,  cost: 50,  coins: 10000 },
    { id: 'v30', days: 30, cost: 150, coins: 0 }
  ],
  VIP_TRIAL_DAYS: 1,    // әр ойыншыға бір рет тегін VIP (күн)
  DAILY_DIAMONDS: 2,    // күнделікті бонуспен бірге берілетін тегін алмаз
  REF_DIAMONDS: 10,     // дос шақырғанда екеуіне де берілетін алмаз
  EXCHANGE_RATE: 100,   // 1 💎 = 100 ₸ ойын ақшасы
  VIP_DAILY_MULT: 3,    // VIP күнделікті бонусы ×3
  VIP_RESCUE_MULT: 2    // VIP банкрот көмегі ×2
};
