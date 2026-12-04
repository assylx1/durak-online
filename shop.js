// Дүкен баптаулары — бағаны осы жерден өзгертесіз.
// stars: Telegram Stars (⭐) бағасы, diamonds: берілетін алмаз (💎) саны.
module.exports = {
  PACKS: [
    { id: 'p50',  stars: 50,  diamonds: 50 },
    { id: 'p100', stars: 100, diamonds: 110 },
    { id: 'p250', stars: 250, diamonds: 300 },
    { id: 'p500', stars: 500, diamonds: 650 }
  ],
  // VIP: cost — алмазбен бағасы, days — қанша күнге
  VIP_PLANS: [
    { id: 'v7',  days: 7,  cost: 50 },
    { id: 'v30', days: 30, cost: 150 }
  ],
  EXCHANGE_RATE: 100,   // 1 💎 = 100 ₸ ойын ақшасы
  VIP_DAILY_MULT: 3,    // VIP күнделікті бонусы ×3
  VIP_RESCUE_MULT: 2    // VIP банкрот көмегі ×2
};
