import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHKEmployeeMpf,
  calculateHKMonthlyRatesAndRent,
  calculateHKStampDuty,
  calculateOffPlanMonths,
  getMaxLtvRule,
  calculateMonthlyPayment,
  evaluateScenario,
  findBestMortgagePlan,
  simulateRentVsBuy,
  buildSavingsLadder,
  analyzeRentVsBuyThresholds,
  calculateHsbcMortgage,
  recommendPriceBySavings,
  findAdditionalSavingsToBuy,
} from '../js/calc.js';

test('HK Stamp Duty (effective 26 Feb 2026) exact tiers', () => {
  // <= $4M -> $100
  assert.equal(calculateHKStampDuty(3_500_000).amount, 100);
  assert.equal(calculateHKStampDuty(4_000_000).amount, 100);

  // Marginal relief: $4,100,000 -> $100 + 20% * 100,000 = $20,100
  assert.equal(calculateHKStampDuty(4_100_000).amount, 20_100);

  // $4,500,000 -> 1.5% = $67,500
  assert.equal(calculateHKStampDuty(4_500_000).amount, 67_500);

  // $6,000,000 -> 2.25% = $135,000
  assert.equal(calculateHKStampDuty(6_000_000).amount, 135_000);

  // $7,000,000 -> 3% = $210,000
  assert.equal(calculateHKStampDuty(7_000_000).amount, 210_000);

  // $9,000,000 -> 3% = $270,000
  assert.equal(calculateHKStampDuty(9_000_000).amount, 270_000);

  // $10,080,000 -> $270,000 + 10% * 1,080,000 = $378,000
  assert.equal(calculateHKStampDuty(10_080_000).amount, 378_000);

  // $12,000,000 -> 3.75% = $450,000
  assert.equal(calculateHKStampDuty(12_000_000).amount, 450_000);
});

test('Monthly mortgage payment matches Excel 買樓.xlsx sheet8', () => {
  // Excel sheet8: $6,375,000 loan, 3.5%, 25 years -> 31,914.75
  const pmt85 = calculateMonthlyPayment(6_375_000, 0.035, 25);
  assert.ok(Math.abs(pmt85 - 31914.75) < 0.1, `Expected ~31914.75, got ${pmt85}`);

  // Excel sheet8: $5,250,000 loan, 3.5%, 25 years -> 26,282.74
  const pmt70 = calculateMonthlyPayment(5_250_000, 0.035, 25);
  assert.ok(Math.abs(pmt70 - 26282.74) < 0.1, `Expected ~26282.74, got ${pmt70}`);
});

test('HKMC MIP LTV rules and off-plan > 12 months restriction', () => {
  assert.equal(getMaxLtvRule(7_000_000, { isNew: true, offPlanMonths: 12 }).maxLtv, 0.9);
  const blocked = getMaxLtvRule(7_000_000, { isNew: true, offPlanMonths: 16 });
  assert.equal(blocked.maxLtv, 0.7);
  assert.equal(blocked.offPlanMipBlocked, true);

  assert.equal(getMaxLtvRule(12_000_000, { isNew: false }).maxLtv, 0.8);
  assert.equal(getMaxLtvRule(18_000_000, { isNew: false }).maxLtv, 0.7);
});

test('Auto-adjust downpayment recommends feasible plan for default user profile', () => {
  // Default profile from plan.md: savings $1,475,301, household net income $91,000, new $7M
  const planNew = findBestMortgagePlan({
    propertyType: 'new',
    price: 7_000_000,
    familySavings: 1_475_301,
    householdNetIncome: 91_000,
    monthlyRent: 17_500,
    monthlyLiving: 30_000,
    monthlyChildcare: 5_000,
    annualInsurance: 10_877.77,
    offPlanMonths: 12,
    rebateRate: 0.01,
    commissionRate: 0,
  });

  // 30% down on $7M needs >$2.3M upfront so it should auto-adjust down to 15% or 10%
  assert.ok(planNew.recommended.downPaymentRatio <= 0.2, 'Should auto-adjust downpayment below 30%');
  assert.ok(planNew.recommended.passDsr, 'DSR should pass <= 50%');
  assert.ok(planNew.recommended.cashAfterUpfront > 0, 'Cash after upfront should be positive');
});

test('Rent vs Buy simulation produces valid yearly timeline and investment toggle effect', () => {
  const noInvest = simulateRentVsBuy({
    targetPrice: 6_500_000,
    monthlyRent: 17_500,
    investSavings: false,
  });
  const withInvest = simulateRentVsBuy({
    targetPrice: 6_500_000,
    monthlyRent: 17_500,
    investSavings: true,
    investReturnRate: 0.06,
  });

  assert.equal(noInvest.newProp.yearly.length, 20);
  // With 6% investment return, renter's final net worth should be strictly higher than without investment
  const lastNoInv = noInvest.newProp.yearly[19].renterNetWorth;
  const lastWithInv = withInvest.newProp.yearly[19].renterNetWorth;
  assert.ok(lastWithInv > lastNoInv, `Expected ${lastWithInv} > ${lastNoInv}`);
});

test('Savings ladder marks affordable tiers accurately', () => {
  const ladder = buildSavingsLadder({
    prices: [4_000_000, 7_000_000, 10_000_000],
    currentSavings: 1_475_301,
    downPaymentRatio: 0.2,
  });
  assert.equal(ladder[0].newReady, true);
  assert.equal(ladder[2].newReady, false);
});

test('Savings ladder adjusts each price and property type only when Auto-Adjust is configured', () => {
  const params = {
    prices: [4_000_000, 7_000_000],
    currentSavings: 1_475_301,
    safetyBuffer: 150_000,
    downPaymentRatio: 0.2,
  };
  const [lower, higher] = buildSavingsLadder({
    ...params,
    autoMortgageParams: { new: { offPlanMonths: 16 }, old: {} },
  });
  assert.equal(lower.downPayment, 1_200_000);
  assert.equal(higher.downPayment, 2_100_000);
  assert.equal(higher.newReady, false);
  assert.ok(higher.oldDownPaymentRatio < lower.oldDownPaymentRatio);
  assert.ok(higher.oldDownPayment < higher.downPayment);

  const [, manual] = buildSavingsLadder(params);
  assert.equal(manual.downPayment, 1_400_000);
  assert.equal(manual.oldDownPayment, 1_400_000);
});

test('Renovation toggles zero out renovation costs when disabled', () => {
  const sim = simulateRentVsBuy({
    targetPrice: 6_000_000,
    newRenovation: false,
    oldRenovation: false,
    newRenovationCost: 150_000,
    oldRenovationCost: 300_000,
  });
  assert.equal(sim.newProp.upfront.renovationCost, 0);
  assert.equal(sim.oldProp.upfront.renovationCost, 0);

  const ladderWithOldReno = buildSavingsLadder({
    prices: [6_000_000],
    oldRenovation: true,
    oldRenovationCost: 300_000,
  });
  const ladderWithoutOldReno = buildSavingsLadder({
    prices: [6_000_000],
    oldRenovation: false,
    oldRenovationCost: 300_000,
  });
  assert.equal(ladderWithOldReno[0].oldRequired - ladderWithoutOldReno[0].oldRequired, 300_000);
});

test('Rent vs Buy threshold & 30-year 0% rent growth comparison', () => {
  const analysis = analyzeRentVsBuyThresholds({
    targetPrice: 7_000_000,
    downPaymentRatio: 0.2,
    monthlyRent: 17_500,
    investSavings: true,
    investReturnRate: 0.05,
    annualInterestRate: 0.035,
    loanYears: 30,
    propertyGrowthRate: 0.02,
    monthlyMaintenance: 2_500,
  });

  // 30Y total rent at 0% growth = 17,500 * 360 = 6,300,000
  assert.equal(analysis.zeroRent30Y.totalRentPaid30Y, 6_300_000);
  assert.equal(analysis.zeroRent30Y.newProp.yearly.length, 30);
  assert.equal(analysis.zeroRent30Y.newProp.yearly[29].cumulativeRentPaid, 6_300_000);
  assert.ok(analysis.zeroRent30Y.newProp.yearly[29].cumulativeBuySunkCost > 0);
  assert.ok(analysis.zeroRent30Y.newProp.yearly[29].equityAtCost > 7_000_000 * 0.2);
  // Sunk parity monthly payment for $17,500 rent & $2,500 maint + auto rates & gov rent at 3.5%/30y should be ~$21,289
  assert.ok(
    analysis.sunkParity.monthlyPayment > 20_500 && analysis.sunkParity.monthlyPayment < 22_000,
    `Expected sunk parity payment ~$21,289, got ${analysis.sunkParity.monthlyPayment}`
  );
  // With 5% investment return and only 2% property growth, renting should beat buying at 30Y
  assert.equal(analysis.zeroRent30Y.newProp.beatsRent, false);
  assert.equal(analysis.isBuyingNewWise, false);
});

test('30-year comparison uses the down payment for each property type', () => {
  const params = {
    targetPrice: 6_000_000,
    downPaymentRatio: 0.25,
    annualInterestRate: 0.035,
    propertyGrowthRate: 0,
  };
  const manual = analyzeRentVsBuyThresholds(params);
  const adjusted = analyzeRentVsBuyThresholds({
    ...params,
    newDownPaymentRatio: 0.3,
    oldDownPaymentRatio: 0.15,
  });
  const { newProp, oldProp } = adjusted.zeroRent30Y;

  assert.equal(newProp.yearly[29].downPayment, 1_800_000);
  assert.equal(oldProp.yearly[29].downPayment, 900_000);
  assert.ok(
    newProp.yearly[29].cumulativeBuySunkCost < manual.zeroRent30Y.newProp.yearly[29].cumulativeBuySunkCost
  );
  assert.ok(oldProp.monthlyPayment > manual.zeroRent30Y.oldProp.monthlyPayment);
  assert.equal(manual.zeroRent30Y.newProp.yearly[29].downPayment, 1_500_000);
  assert.equal(manual.zeroRent30Y.oldProp.yearly[29].downPayment, 1_500_000);
});

test('Savings target clears the recommended price ceiling, not just upfront costs', () => {
  const sim = { targetPrice: 7_000_000, monthlyRent: 24_000, downPaymentRatio: 0.2 };
  const profile = { currentSavings: 500_000, monthlyRent: sim.monthlyRent };
  const extra = findAdditionalSavingsToBuy(sim, profile);
  assert.ok(extra > 0);
  const recommendedAt = (gap) =>
    recommendPriceBySavings({ ...profile, currentSavings: profile.currentSavings + gap }).newProp.recommendedPrice;
  assert.equal(recommendedAt(extra - 1), sim.targetPrice);
  assert.ok(recommendedAt(extra) > sim.targetPrice);
});

test('Savings target recalculates Auto-Adjust until the 30-year cost is lower than rent', () => {
  const sim = { targetPrice: 7_000_000, monthlyRent: 13_750, monthlyMaintenance: 7_000, annualInterestRate: 0.01 };
  const profile = { ...sim, currentSavings: 1_250_000 };
  const mortgage = { ...sim, propertyType: 'new', price: sim.targetPrice, loanYears: 30, offPlanMonths: 5 };
  const extra = findAdditionalSavingsToBuy(sim, profile, mortgage);
  assert.ok(extra > 0);
  const costDifferenceAt = (gap) => {
    const familySavings = profile.currentSavings + gap;
    const { recommended } = findBestMortgagePlan({ ...mortgage, familySavings });
    const { newProp } = simulateRentVsBuy({
      ...sim, newDownPaymentRatio: recommended.downPaymentRatio, rentGrowthRate: 0, horizonYears: 30,
    });
    const year = newProp.yearly.at(-1);
    return year.cumulativeBuySunkCost - year.cumulativeRentPaid;
  };
  assert.ok(recommendPriceBySavings(profile).newProp.recommendedPrice > sim.targetPrice);
  assert.ok(costDifferenceAt(extra - 1) >= 0);
  assert.ok(costDifferenceAt(extra) < 0);
});

test('Savings alone cannot overcome insufficient income or higher buying costs', () => {
  const sim = { targetPrice: 7_000_000, monthlyRent: 24_000, downPaymentRatio: 0.2 };
  const profile = { currentSavings: 500_000, monthlyRent: sim.monthlyRent };
  assert.equal(findAdditionalSavingsToBuy(sim, { ...profile, householdIncome: 10_000 }), null);
  assert.equal(
    findAdditionalSavingsToBuy({ ...sim, monthlyRent: 1_000 }, { ...profile, monthlyRent: 1_000 }),
    null
  );
});

test('HSBC Mortgage Calculator computes loan, downpayment, total interest, and principal/interest split', () => {
  const res = calculateHsbcMortgage({
    propertyPrice: 7_000_000,
    isFirstTimeHkpr: true,
    loanMode: 'percent',
    loanPercent: 70,
    annualInterestRate: 0.035,
    loanYears: 30,
    mipPaymentOption: 'finance',
    legalFee: 10_000,
    commissionMode: 'percent',
    commissionPercent: 1,
  });

  assert.equal(res.totalLoan, 4_900_000);
  assert.equal(res.downPayment, 2_100_000);
  assert.equal(res.needsMip, false);
  assert.equal(res.stampDuty, 210_000);
  assert.equal(res.commission, 70_000);
  assert.equal(res.upfrontTotal, 2_100_000 + 210_000 + 10_000 + 70_000);
  assert.equal(res.grandTotalCost, res.upfrontTotal + res.totalRepayment);
  // First month principal + first month interest should equal monthlyPayment (within rounding of 1)
  assert.ok(Math.abs(res.firstMonthPrincipal + res.firstMonthInterest - res.monthlyPayment) <= 1);
  // Total interest over 30 years at 3.5% on $4.9M is ~$3,021,150
  assert.ok(res.totalInterest > 3_000_000 && res.totalInterest < 3_050_000);
  assert.equal(res.yearlySchedule.length, 30);
  assert.equal(res.yearlySchedule[29].remainingLoan, 0);
});

test('recommendPriceBySavings recommends optimal LTV considering savings, income, expenses, and sunk cost < rent', () => {
  const rec = recommendPriceBySavings({
    currentSavings: 1_475_301,
    householdIncome: 91_000,
    monthlyRent: 17_500,
    monthlyLiving: 30_000,
    monthlyChildcare: 5_000,
    annualInsurance: 10_877.77,
    monthlyMaintenance: 2_500,
    safetyBuffer: 150_000,
    annualInterestRate: 0.035,
    loanYears: 30,
    oldCommission: true,
    oldRenovation: true,
    oldRenovationCost: 300_000,
  });

  assert.equal(rec.newProp.affordable, true);
  assert.equal(rec.oldProp.affordable, true);
  assert.ok(rec.newProp.ltvPercent >= 50 && rec.newProp.ltvPercent <= 90);
  assert.ok(rec.newProp.upfrontTotal + 150_000 <= 1_475_301);
  assert.ok(rec.oldProp.upfrontTotal + 150_000 <= 1_475_301);
  assert.ok(rec.newProp.monthlySunkCost < 17_500);
  assert.ok(rec.oldProp.monthlySunkCost < 17_500);
  assert.ok(
    Math.abs(
      rec.newProp.baseLoanInterest +
        rec.newProp.mipLoanInterest +
        rec.newProp.monthlyMaintenance +
        rec.newProp.monthlyRatesAndRent -
        rec.newProp.monthlySunkCost
    ) <= 1
  );
  assert.ok(rec.newProp.dsrPercent <= 50);
  assert.ok(rec.newProp.postMoveInSurplus >= 0);
  // With sufficient savings, optimal price should push right up to the sunk-cost-below-rent ceiling
  assert.ok(rec.newProp.recommendedPrice >= 5_500_000);

  // High living + childcare expenses should tighten recommended price
  const highExp = recommendPriceBySavings({
    currentSavings: 3_000_000,
    householdIncome: 60_000,
    monthlyRent: 17_500,
    monthlyLiving: 40_000,
    monthlyChildcare: 8_000,
    annualInsurance: 24_000,
    monthlyMaintenance: 2_500,
  });
  assert.ok(highExp.newProp.postMoveInSurplus >= 0);
  assert.ok(highExp.newProp.recommendedPrice < rec.newProp.recommendedPrice);
});

test('HK MPF employee mandatory contribution follows statutory tiers', () => {
  assert.equal(calculateHKEmployeeMpf(0), 0);
  assert.equal(calculateHKEmployeeMpf(7_099), 0);
  assert.equal(calculateHKEmployeeMpf(7_100), 355);
  assert.equal(calculateHKEmployeeMpf(20_000), 1_000);
  assert.equal(calculateHKEmployeeMpf(30_000), 1_500);
  assert.equal(calculateHKEmployeeMpf(56_000), 1_500);
});

test('evaluateScenario supports all 3 MIP payment modes (finance, lumpSum, annual)', () => {
  const base = {
    propertyType: 'new',
    price: 7_000_000,
    downPaymentRatio: 0.2,
    annualInterestRate: 0.035,
    loanYears: 30,
  };
  const fin = evaluateScenario({ ...base, mipPaymentMode: 'finance' });
  const lump = evaluateScenario({ ...base, mipPaymentMode: 'lumpSum' });
  const ann = evaluateScenario({ ...base, mipPaymentMode: 'annual' });

  assert.ok(fin.mipFinanced > 0 && fin.mipUpfront === 0);
  assert.ok(lump.mipFinanced === 0 && lump.mipUpfront > 0);
  assert.ok(ann.mipFinanced === 0 && ann.mipAnnual > 0 && ann.mipUpfront === ann.mipAnnual);
  assert.ok(ann.monthlyAnnualMip > 0);
  assert.ok(ann.monthlyCashflowPostMoveIn < lump.monthlyCashflowPostMoveIn);

  const maint0 = evaluateScenario({ ...base, monthlyMaintenance: 0 });
  const maint2500 = evaluateScenario({ ...base, monthlyMaintenance: 2_500 });
  assert.equal(Math.round(maint0.monthlyCashflowPostMoveIn - maint2500.monthlyCashflowPostMoveIn), 2_500);
  assert.equal(Math.round(maint0.monthlyCashflowOffPlan - maint2500.monthlyCashflowOffPlan), 0);
});

test('Auto HKMC MIP rate matches HSBC Mortgage Calculator ($6M, 15% down, 3.5%, 30Y = $23,277)', () => {
  const res = calculateHsbcMortgage({
    propertyPrice: 6_000_000,
    isFirstTimeHkpr: true,
    loanMode: 'percent',
    loanPercent: 85,
    annualInterestRate: 0.035,
    loanYears: 30,
    mipPaymentOption: 'finance',
  });
  assert.equal(res.mipRate, 0.0164);
  assert.equal(res.monthlyPayment, 23_277);

  const ev = evaluateScenario({
    propertyType: 'new',
    price: 6_000_000,
    downPaymentRatio: 0.15,
    annualInterestRate: 0.035,
    loanYears: 30,
    mipPaymentMode: 'finance',
  });
  assert.equal(Math.round(ev.monthlyPayment), 23_277);
});

test('Off-plan date calculation, payment method (immediate vs stage), and off-plan monthly savings target', () => {
  assert.equal(calculateOffPlanMonths('2027-01-01', '2027-06-01'), 5);
  assert.equal(calculateOffPlanMonths('2027-01-01', '2028-07-01'), 18);
  assert.equal(calculateOffPlanMonths('2027-06-01', '2027-01-01'), 0);

  // Stage payment allows > 12 months off-plan MIP (up to 90% LTV), whereas immediate caps at 70%
  assert.equal(getMaxLtvRule(7_000_000, { isNew: true, offPlanMonths: 18, paymentMethod: 'immediate' }).maxLtv, 0.7);
  assert.equal(getMaxLtvRule(7_000_000, { isNew: true, offPlanMonths: 18, paymentMethod: 'stage' }).maxLtv, 0.9);

  // Formula check: 家庭總入息 - 按揭每月供款額 - 租金 - 生活費 - 育兒開支 + 買後餘額/樓花期
  const base = {
    propertyType: 'new',
    price: 6_000_000,
    downPaymentRatio: 0.2,
    annualInterestRate: 0.035,
    loanYears: 30,
    familySavings: 1_500_000,
    householdNetIncome: 91_000,
    monthlyRent: 17_500,
    monthlyLiving: 30_000,
    monthlyChildcare: 5_000,
    offPlanMonths: 5,
    offPlanTargetMonthlySavings: 15_000,
  };
  const imm = evaluateScenario({ ...base, paymentMethod: 'immediate' });
  const expectedImm =
    91_000 - imm.monthlyPayment - 17_500 - 30_000 - 5_000 + imm.cashAfterUpfront / 5;
  assert.ok(Math.abs(imm.offPlanMonthlySavings - expectedImm) < 0.01);

  const stage = evaluateScenario({ ...base, paymentMethod: 'stage' });
  const expectedStage = 91_000 - 0 - 17_500 - 30_000 - 5_000 + stage.cashAfterUpfront / 5;
  assert.ok(Math.abs(stage.offPlanMonthlySavings - expectedStage) < 0.01);
  assert.ok(stage.offPlanMonthlySavings > imm.offPlanMonthlySavings);

  // High target forces passOffPlanSavings = false and prevents 'affordable'
  const strict = evaluateScenario({ ...base, paymentMethod: 'immediate', offPlanTargetMonthlySavings: 100_000 });
  assert.equal(strict.passOffPlanSavings, false);
  assert.notEqual(strict.status, 'affordable');
});

test('findBestMortgagePlan resolves downpayment/LTV to 1% precision instead of 5% steps', () => {
  // Choose savings so 18% down is affordable while 19% down falls below safetyBuffer
  const probe18 = evaluateScenario({
    propertyType: 'old',
    price: 6_000_000,
    downPaymentRatio: 0.18,
    annualInterestRate: 0.035,
    loanYears: 30,
    familySavings: 2_000_000,
    safetyBuffer: 200_000,
  });
  const targetSavings = Math.ceil(probe18.upfront.total + 200_000 + 5_000);
  const plan = findBestMortgagePlan({
    propertyType: 'old',
    price: 6_000_000,
    annualInterestRate: 0.035,
    loanYears: 30,
    familySavings: targetSavings,
    safetyBuffer: 200_000,
  });
  assert.equal(Math.round(plan.recommended.downPaymentRatio * 100), 18);
  assert.equal(Math.round(plan.recommended.ltv * 100), 82);
  assert.equal(plan.allOptions.length, 21); // 30% down to 10% in 1% steps
});

test('New expense parameters: furniture/moving, new handover misc, salaries tax, and auto rates & gov rent', () => {
  // 1. Auto rates & government rent: $6M -> 3% RV = $180k/yr -> 8% = $14,400/yr -> $1,200/mo
  const rates6M = calculateHKMonthlyRatesAndRent(6_000_000);
  assert.equal(rates6M.monthlyTotal, 1_200);
  assert.equal(calculateHKMonthlyRatesAndRent(7_000_000).monthlyTotal, 1_400);

  // 2. Page 2 evaluateScenario includes furnitureMovingCost (both), newHandoverMiscCost (new only),
  //    annualSalariesTax (/12 in cashflow/savings, NOT DSR), and auto monthlyRatesAndRent (post-move-in only)
  const baseEv = evaluateScenario({
    propertyType: 'new',
    price: 6_000_000,
    downPaymentRatio: 0.2,
    annualInterestRate: 0.035,
    loanYears: 30,
    offPlanMonths: 5,
    furnitureMovingCost: 0,
    newHandoverMiscCost: 0,
    annualSalariesTax: 0,
  });
  const withExpensesEv = evaluateScenario({
    propertyType: 'new',
    price: 6_000_000,
    downPaymentRatio: 0.2,
    annualInterestRate: 0.035,
    loanYears: 30,
    offPlanMonths: 5,
    furnitureMovingCost: 100_000,
    newHandoverMiscCost: 20_000,
    annualSalariesTax: 40_000,
  });
  assert.equal(withExpensesEv.upfront.total - baseEv.upfront.total, 120_000);
  assert.equal(withExpensesEv.dsr, baseEv.dsr); // Salaries tax does not alter DSR
  assert.equal(withExpensesEv.monthlyRatesAndRent, 1_200);
  assert.ok(Math.abs(baseEv.monthlyCashflowPostMoveIn - withExpensesEv.monthlyCashflowPostMoveIn - 40_000 / 12) < 0.01);

  // Old property ignores newHandoverMiscCost even if passed
  const oldEv = evaluateScenario({
    propertyType: 'old',
    price: 6_000_000,
    downPaymentRatio: 0.2,
    furnitureMovingCost: 100_000,
    newHandoverMiscCost: 20_000,
  });
  assert.equal(oldEv.upfront.furnitureMovingCost, 100_000);
  assert.equal(oldEv.upfront.newHandoverMiscCost, 0);

  // 3. Page 1 simulateRentVsBuy & buildSavingsLadder include furniture + newHandoverMisc + rates & gov rent
  const simNoExtra = simulateRentVsBuy({ targetPrice: 6_000_000, downPaymentRatio: 0.2, horizonYears: 30 });
  const simExtra = simulateRentVsBuy({
    targetPrice: 6_000_000,
    downPaymentRatio: 0.2,
    horizonYears: 30,
    furnitureMovingCost: 100_000,
    newHandoverMiscCost: 20_000,
  });
  assert.equal(simExtra.newProp.upfront.total - simNoExtra.newProp.upfront.total, 120_000);
  assert.equal(simExtra.oldProp.upfront.total - simNoExtra.oldProp.upfront.total, 100_000);
  assert.equal(simExtra.newProp.monthlyRatesAndRent, 1_200);
  assert.equal(simExtra.newProp.yearly[0].cumulativeRatesAndRentPaid, 14_400);

  const ladder = buildSavingsLadder({
    prices: [6_000_000],
    downPaymentRatio: 0.2,
    furnitureMovingCost: 100_000,
    newHandoverMiscCost: 20_000,
  });
  const ladderBase = buildSavingsLadder({ prices: [6_000_000], downPaymentRatio: 0.2 });
  assert.equal(ladder[0].newRequired - ladderBase[0].newRequired, 120_000);
  assert.equal(ladder[0].oldRequired - ladderBase[0].oldRequired, 100_000);
});

