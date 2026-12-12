import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHKEmployeeMpf,
  calculateHKStampDuty,
  getMaxLtvRule,
  calculateMonthlyPayment,
  evaluateScenario,
  findBestMortgagePlan,
  simulateRentVsBuy,
  buildSavingsLadder,
  analyzeRentVsBuyThresholds,
  calculateHsbcMortgage,
  recommendPriceBySavings,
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

test('Rent vs Buy threshold & 10-year 0% rent growth comparison', () => {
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

  // 10Y total rent at 0% growth = 17,500 * 120 = 2,100,000
  assert.equal(analysis.zeroRent10Y.totalRentPaid10Y, 2_100_000);
  assert.equal(analysis.zeroRent10Y.newProp.yearly.length, 10);
  assert.equal(analysis.zeroRent10Y.newProp.yearly[9].cumulativeRentPaid, 2_100_000);
  assert.ok(analysis.zeroRent10Y.newProp.yearly[9].cumulativeBuySunkCost > 0);
  assert.ok(analysis.zeroRent10Y.newProp.yearly[9].equityAtCost > 7_000_000 * 0.2);
  // Sunk parity monthly payment for $17,500 rent & $2,500 maint at 3.5%/30y should be ~$23,094
  assert.ok(
    analysis.sunkParity.monthlyPayment > 22_000 && analysis.sunkParity.monthlyPayment < 24_000,
    `Expected sunk parity payment ~$23,094, got ${analysis.sunkParity.monthlyPayment}`
  );
  // With 5% investment return and only 2% property growth, renting should beat buying at 10Y
  assert.equal(analysis.zeroRent10Y.newProp.beatsRent, false);
  assert.equal(analysis.isBuyingNewWise, false);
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
  assert.equal(res.commission, 70_000);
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
        rec.newProp.monthlyMaintenance -
        rec.newProp.monthlySunkCost
    ) <= 1
  );
  assert.ok(rec.newProp.dsrPercent <= 50);
  assert.ok(rec.newProp.postMoveInSurplus >= 0);
  // With sufficient savings, optimal price should push right up to the sunk-cost-below-rent ceiling
  assert.ok(rec.newProp.recommendedPrice >= 6_000_000);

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
