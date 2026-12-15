/**
 * Hong Kong Home Buying & Rent-vs-Buy Financial Calculation Engine
 * - AVD Stamp Duty (Part 1 of Scale 1 / Scale 2, effective 26 Feb 2026)
 * - HKMC Mortgage Insurance Programme (MIP) LTV & Premium rules (Oct 2024+)
 * - Standard Amortization (HSBC Mortgage Calculator compatible)
 * - Page 1: Rent vs Buy Breakeven & Savings Target Analysis
 * - Page 2: Affordability, Auto-LTV Advisor & Cashflow Simulation
 */

/**
 * Calculate Hong Kong MPF mandatory employee contribution based on monthly relevant income.
 * - < HK$7,100: HK$0
 * - HK$7,100 to HK$30,000: 5% of monthly income
 * - >= HK$30,000: capped at HK$1,500/month
 */
export function calculateHKEmployeeMpf(monthlyGross) {
  const gross = Math.max(0, Number(monthlyGross) || 0);
  if (gross < 7_100) return 0;
  if (gross >= 30_000) return 1_500;
  return Math.round(gross * 0.05);
}

/**
 * Estimate Hong Kong monthly Rates (差餉 5%) + Government Rent (地租 3%) = 8% of estimated Rateable Value.
 * Uses estimated annual rental yield of 3% of property price (RV = price * 3%),
 * giving monthly = price * 0.03 * 0.08 / 12 = price * 0.0002 (e.g. $6M -> $1,200/month).
 */
export function calculateHKMonthlyRatesAndRent(price) {
  const p = Math.max(0, Number(price) || 0);
  const annualRateableValue = p * 0.03;
  const annualRates = annualRateableValue * 0.05;
  const annualGovRent = annualRateableValue * 0.03;
  const annualTotal = annualRates + annualGovRent;
  const monthlyTotal = annualTotal / 12;
  return {
    annualRateableValue: Math.round(annualRateableValue),
    annualRates: Math.round(annualRates),
    annualGovRent: Math.round(annualGovRent),
    annualTotal: Math.round(annualTotal),
    monthlyTotal: Math.round(monthlyTotal),
  };
}

/**
 * Calculate Hong Kong Ad Valorem Stamp Duty (AVD) for residential property.
 * Effective 26 February 2026 (Part 1 of Scale 1 & Scale 2).
 * Rounded up to nearest HK$1 per IRD rules.
 */
export function calculateHKStampDuty(price) {
  const p = Math.max(0, Number(price) || 0);
  if (p === 0) return { amount: 0, effectiveRate: 0, bracketLabel: '$0' };

  let duty = 0;
  let bracketLabel = '';

  if (p <= 4_000_000) {
    duty = 100;
    bracketLabel = '$400萬或以下 ($100)';
  } else if (p <= 4_323_780) {
    duty = 100 + 0.2 * (p - 4_000_000);
    bracketLabel = '$400萬至$432.38萬 (邊際稅階)';
  } else if (p <= 4_500_000) {
    duty = p * 0.015;
    bracketLabel = '$432.38萬至$450萬 (1.5%)';
  } else if (p <= 4_935_480) {
    duty = 67_500 + 0.1 * (p - 4_500_000);
    bracketLabel = '$450萬至$493.55萬 (邊際稅階)';
  } else if (p <= 6_000_000) {
    duty = p * 0.0225;
    bracketLabel = '$493.55萬至$600萬 (2.25%)';
  } else if (p <= 6_642_860) {
    duty = 135_000 + 0.1 * (p - 6_000_000);
    bracketLabel = '$600萬至$664.29萬 (邊際稅階)';
  } else if (p <= 9_000_000) {
    duty = p * 0.03;
    bracketLabel = '$664.29萬至$900萬 (3.0%)';
  } else if (p <= 10_080_000) {
    duty = 270_000 + 0.1 * (p - 9_000_000);
    bracketLabel = '$900萬至$1,008萬 (邊際稅階)';
  } else if (p <= 20_000_000) {
    duty = p * 0.0375;
    bracketLabel = '$1,008萬至$2,000萬 (3.75%)';
  } else if (p <= 21_739_120) {
    duty = 750_000 + 0.1 * (p - 20_000_000);
    bracketLabel = '$2,000萬至$2,173.91萬 (邊際稅階)';
  } else if (p <= 100_000_000) {
    duty = p * 0.0425;
    bracketLabel = '$2,173.91萬至$1億 (4.25%)';
  } else if (p <= 109_574_470) {
    duty = 4_250_000 + 0.3 * (p - 100_000_000);
    bracketLabel = '$1億至$1.0957億 (邊際稅階)';
  } else {
    duty = p * 0.065;
    bracketLabel = '超過$1.0957億 (6.5%)';
  }

  const amount = Math.ceil(duty);
  return {
    amount,
    effectiveRate: p > 0 ? amount / p : 0,
    bracketLabel,
  };
}

/**
 * Determine maximum allowed LTV under Hong Kong rules (Oct 2024 Policy Address + HKMC MIP).
 * Base bank LTV cap (no MIP): 70% for all self-use residential properties.
 * With HKMC MIP (first-time buyer, fixed income, self-use, off-plan <= 12 months):
 *  - <= $10M: up to 90%
 *  - $10M - $11.25M: capped at $9M loan (80% to 90%)
 *  - $11.25M - $15M: up to 80%
 *  - $15M - $17.15M: capped at $12M loan (70% to 80%)
 *  - > $17.15M: 70% (no MIP)
 */
export function getMaxLtvRule(
  price,
  { isNew = false, offPlanMonths = 0, paymentMethod = 'immediate', allowMip = true } = {}
) {
  const baseLtv = 0.7;
  if (!allowMip) {
    return {
      maxLtv: baseLtv,
      maxLoan: price * baseLtv,
      mipEligible: false,
      note: '免按保基本按揭上限 70%',
    };
  }

  if (isNew && paymentMethod !== 'stage' && offPlanMonths > 12) {
    return {
      maxLtv: baseLtv,
      maxLoan: price * baseLtv,
      mipEligible: false,
      offPlanMipBlocked: true,
      note: `樓花期 ${offPlanMonths} 個月超過 12 個月，按保（HKMC）一般只接受 12 個月內落成樓花，即供基本按揭上限為 70%`,
    };
  }

  if (price <= 10_000_000) {
    return {
      maxLtv: 0.9,
      maxLoan: price * 0.9,
      mipEligible: true,
      note: '$1,000萬或以下首置自住最高可借 90%（70%以上需按保）',
    };
  }
  if (price <= 11_250_000) {
    const maxLoan = 9_000_000;
    return {
      maxLtv: maxLoan / price,
      maxLoan,
      mipEligible: true,
      note: '$1,000萬至$1,125萬最高可借 80%–90%（貸款上限 $900萬）',
    };
  }
  if (price <= 15_000_000) {
    return {
      maxLtv: 0.8,
      maxLoan: price * 0.8,
      mipEligible: true,
      note: '$1,125萬至$1,500萬最高可借 80%（70%以上需按保）',
    };
  }
  if (price <= 17_150_000) {
    const maxLoan = 12_000_000;
    return {
      maxLtv: maxLoan / price,
      maxLoan,
      mipEligible: true,
      note: '$1,500萬至$1,715萬最高可借 70%–80%（貸款上限 $1,200萬）',
    };
  }

  return {
    maxLtv: baseLtv,
    maxLoan: price * baseLtv,
    mipEligible: false,
    note: '超過 $1,715萬不設按揭保險，最高可借 70%',
  };
}

/**
 * Standard monthly mortgage payment (PMT) formula matching HSBC & Excel.
 */
export function calculateMonthlyPayment(principal, annualRate, years) {
  const P = Math.max(0, Number(principal) || 0);
  const n = Math.max(1, Math.round((Number(years) || 25) * 12));
  const r = Math.max(0, Number(annualRate) || 0) / 12;

  if (P === 0) return 0;
  if (r === 0) return P / n;

  const factor = Math.pow(1 + r, n);
  return P * ((r * factor) / (factor - 1));
}

/**
 * Official HKMC Mortgage Insurance Programme (MIP) Floating-Rate Premium Rate Sheet
 * Effective 16 October 2024 (Table 3: First-Time Buyer up to HK$15M; Table 4: Non-First-Time up to HK$17.15M).
 * Matches HSBC Hong Kong Mortgage Calculator.
 */
const HKMC_MIP_TABLE_FTB = {
  75: {
    10: { single: 0.0, y1: 0.0, renew: 0.0 },
    15: { single: 0.0, y1: 0.0, renew: 0.0 },
    20: { single: 0.0, y1: 0.0, renew: 0.0 },
    25: { single: 0.0, y1: 0.0, renew: 0.0 },
    30: { single: 0.0, y1: 0.0, renew: 0.0 },
  },
  80: {
    10: { single: 0.006, y1: 0.0053, renew: 0.0026 },
    15: { single: 0.0071, y1: 0.0064, renew: 0.0026 },
    20: { single: 0.009, y1: 0.0076, renew: 0.0026 },
    25: { single: 0.0097, y1: 0.0081, renew: 0.0026 },
    30: { single: 0.0109, y1: 0.0093, renew: 0.0026 },
  },
  85: {
    10: { single: 0.0101, y1: 0.0076, renew: 0.005 },
    15: { single: 0.012, y1: 0.0087, renew: 0.005 },
    20: { single: 0.0146, y1: 0.0099, renew: 0.005 },
    25: { single: 0.0157, y1: 0.011, renew: 0.005 },
    30: { single: 0.0164, y1: 0.0122, renew: 0.005 },
  },
  90: {
    10: { single: 0.0146, y1: 0.0099, renew: 0.007 },
    15: { single: 0.0172, y1: 0.012, renew: 0.007 },
    20: { single: 0.0208, y1: 0.0142, renew: 0.007 },
    25: { single: 0.0235, y1: 0.0163, renew: 0.007 },
    30: { single: 0.025, y1: 0.0185, renew: 0.007 },
  },
};

const HKMC_MIP_TABLE_NON_FTB = {
  75: {
    10: { single: 0.0015, y1: 0.0015, renew: 0.0 },
    15: { single: 0.0015, y1: 0.0015, renew: 0.0 },
    20: { single: 0.0015, y1: 0.0015, renew: 0.0 },
    25: { single: 0.0015, y1: 0.0015, renew: 0.0 },
    30: { single: 0.0015, y1: 0.0015, renew: 0.0 },
  },
  80: {
    10: { single: 0.0075, y1: 0.0058, renew: 0.0028 },
    15: { single: 0.0086, y1: 0.0069, renew: 0.0028 },
    20: { single: 0.0105, y1: 0.0081, renew: 0.0028 },
    25: { single: 0.0112, y1: 0.0086, renew: 0.0028 },
    30: { single: 0.0124, y1: 0.0098, renew: 0.0028 },
  },
};

export function getHkmcMipRates({ ltv, loanYears = 30, isFirstTime = true }) {
  if (ltv <= 0.70001) {
    return { needsMip: false, singleRate: 0, annualFirstRate: 0, annualRenewalRate: 0 };
  }
  const tenor =
    loanYears <= 10 ? 10 : loanYears <= 15 ? 15 : loanYears <= 20 ? 20 : loanYears <= 25 ? 25 : 30;
  const ltvBand = ltv <= 0.75001 ? 75 : ltv <= 0.80001 ? 80 : ltv <= 0.85001 ? 85 : 90;
  const table = isFirstTime || ltvBand > 80 ? HKMC_MIP_TABLE_FTB : HKMC_MIP_TABLE_NON_FTB;
  const row = table[ltvBand][tenor];
  return {
    needsMip: row.single > 0,
    singleRate: row.single,
    annualFirstRate: row.y1,
    annualRenewalRate: row.renew,
  };
}

/**
 * Calculate MIP (Mortgage Insurance) premium.
 * Automatically uses official HKMC Oct 2024 rate sheet when mipRate is null/undefined.
 */
export function calculateMipPremium(
  loanAmount,
  ltv,
  mipRate = null,
  mipDiscount = 1.0,
  { loanYears = 30, isFirstTime = true } = {}
) {
  if (ltv <= 0.70001 || loanAmount <= 0) {
    return {
      needsMip: false,
      rate: 0,
      annualFirstRate: 0,
      annualRenewalRate: 0,
      grossPremium: 0,
      netPremium: 0,
      annualFirstPremium: 0,
      annualRenewalPremium: 0,
    };
  }
  const auto = getHkmcMipRates({ ltv, loanYears, isFirstTime });
  const effectiveSingleRate =
    typeof mipRate === 'number' && !Number.isNaN(mipRate) ? mipRate : auto.singleRate;
  const effectiveAnnualFirstRate =
    typeof mipRate === 'number' && !Number.isNaN(mipRate) ? mipRate * 0.35 : auto.annualFirstRate;
  const effectiveAnnualRenewalRate =
    typeof mipRate === 'number' && !Number.isNaN(mipRate) ? mipRate * 0.35 : auto.annualRenewalRate;

  if (effectiveSingleRate <= 0) {
    return {
      needsMip: false,
      rate: 0,
      annualFirstRate: 0,
      annualRenewalRate: 0,
      grossPremium: 0,
      netPremium: 0,
      annualFirstPremium: 0,
      annualRenewalPremium: 0,
    };
  }

  const grossPremium = loanAmount * effectiveSingleRate;
  const netPremium = grossPremium * mipDiscount;
  return {
    needsMip: true,
    rate: effectiveSingleRate,
    annualFirstRate: effectiveAnnualFirstRate,
    annualRenewalRate: effectiveAnnualRenewalRate,
    grossPremium,
    netPremium,
    annualFirstPremium: Math.round(loanAmount * effectiveAnnualFirstRate * mipDiscount),
    annualRenewalPremium: Math.round(loanAmount * effectiveAnnualRenewalRate * mipDiscount),
  };
}

/**
 * Calculate upfront purchase costs for a given property price and downpayment ratio.
 */
export function calculateUpfrontCosts({
  price,
  downPaymentRatio,
  legalFee = 10_000,
  fireInsuranceRate = 0.0003,
  commissionRate = 0,
  renovationCost = 0,
  furnitureMovingCost = 0,
  newHandoverMiscCost = 0,
  mipUpfront = 0,
}) {
  const downPayment = price * downPaymentRatio;
  const stampDutyObj = calculateHKStampDuty(price);
  const fireInsurance = price * fireInsuranceRate;
  const commission = price * commissionRate;
  const safeFurniture = Math.max(0, Number(furnitureMovingCost) || 0);
  const safeHandoverMisc = Math.max(0, Number(newHandoverMiscCost) || 0);
  const total =
    downPayment +
    stampDutyObj.amount +
    legalFee +
    fireInsurance +
    commission +
    renovationCost +
    safeFurniture +
    safeHandoverMisc +
    mipUpfront;

  return {
    downPayment,
    stampDuty: stampDutyObj.amount,
    stampDutyRate: stampDutyObj.effectiveRate,
    stampDutyBracket: stampDutyObj.bracketLabel,
    legalFee,
    fireInsurance,
    commission,
    renovationCost,
    furnitureMovingCost: safeFurniture,
    newHandoverMiscCost: safeHandoverMisc,
    mipUpfront,
    total,
  };
}

/**
 * Calculate off-plan period in months from entry date to estimated material/key date (YYYY-MM-DD).
 */
export function calculateOffPlanMonths(entryDateStr, keyDateStr) {
  if (!entryDateStr || !keyDateStr) return 0;
  const eParts = String(entryDateStr).split('-').map(Number);
  const kParts = String(keyDateStr).split('-').map(Number);
  if (eParts.length !== 3 || kParts.length !== 3) return 0;
  if (eParts.some(Number.isNaN) || kParts.some(Number.isNaN)) return 0;
  const [ey, em, ed] = eParts;
  const [ky, km, kd] = kParts;
  const months = (ky - ey) * 12 + (km - em) + (kd - ed) / 30.4375;
  return Math.max(0, Math.round(months));
}

/**
 * Evaluate a specific mortgage scenario (price + downPaymentRatio) for Page 2.
 */
export function evaluateScenario({
  propertyType = 'new', // 'new' | 'old'
  price,
  downPaymentRatio,
  legalFee = 10_000,
  fireInsuranceRate = 0.0003,
  commissionRate = 0,
  rebateRate = 0,
  renovationCost = 0,
  furnitureMovingCost = 0,
  newHandoverMiscCost = 0,
  mipRate = null,
  mipPaymentMode = 'finance', // 'finance' (一筆過加借) | 'lumpSum' (一筆過自付) | 'annual' (每年自付)
  mipDiscount = 1.0,
  isFirstTime = true,
  annualInterestRate = 0.035,
  loanYears = 25,
  isRentingNow = true,
  monthlyRent = 17_500,
  monthlyLiving = 30_000,
  monthlyChildcare = 5_000,
  monthlyMaintenance = 2_500,
  annualInsurance = 10_877.77,
  annualSalariesTax = 0,
  includeInsuranceInCashflow = true,
  familySavings = 1_475_301,
  householdNetIncome = 91_000,
  otherMonthlyDebt = 0,
  offPlanMonths = 12,
  paymentMethod = 'immediate', // 'immediate' (即供) | 'stage' (建期)
  offPlanTargetMonthlySavings = 15_000,
  minSafetyBuffer = 150_000,
}) {
  const isNew = propertyType === 'new';
  const effectiveOffPlan = isNew ? Math.max(0, Number(offPlanMonths) || 0) : 0;
  const effectivePaymentMethod = isNew && paymentMethod === 'stage' ? 'stage' : 'immediate';
  const isStagePayment = effectivePaymentMethod === 'stage';
  const ltv = Math.max(0, Math.min(0.9, 1 - downPaymentRatio));
  const maxRule = getMaxLtvRule(price, {
    isNew,
    offPlanMonths: effectiveOffPlan,
    paymentMethod: effectivePaymentMethod,
    allowMip: true,
  });
  const exceedsMaxLtv = ltv > maxRule.maxLtv + 0.0001;

  const baseLoan = price * ltv;
  const mip = calculateMipPremium(baseLoan, ltv, mipRate, mipDiscount, { loanYears, isFirstTime });
  let mipFinanced = 0;
  let mipUpfront = 0;
  let mipAnnual = 0;
  let mipAnnualRenewal = 0;
  if (mip.needsMip) {
    if (mipPaymentMode === 'finance') {
      mipFinanced = mip.netPremium;
    } else if (mipPaymentMode === 'lumpSum' || mipPaymentMode === 'upfront') {
      mipUpfront = mip.netPremium;
    } else if (mipPaymentMode === 'annual') {
      mipAnnual = mip.annualFirstPremium;
      mipAnnualRenewal = mip.annualRenewalPremium;
      mipUpfront = mipAnnual;
    }
  }
  const monthlyAnnualMip = mipAnnualRenewal > 0 ? mipAnnualRenewal / 12 : mipAnnual / 12;

  const totalLoan = baseLoan + mipFinanced;
  const monthlyPayment = calculateMonthlyPayment(totalLoan, annualInterestRate, loanYears);
  const baseMonthlyPayment = calculateMonthlyPayment(baseLoan, annualInterestRate, loanYears);
  const monthlyMipPortion = monthlyPayment - baseMonthlyPayment;
  const firstMonthInterest = totalLoan * (annualInterestRate / 12);
  const firstMonthPrincipal = monthlyPayment - firstMonthInterest;
  const totalRepayment = monthlyPayment * loanYears * 12;
  const totalInterest = totalRepayment - totalLoan;

  const upfront = calculateUpfrontCosts({
    price,
    downPaymentRatio,
    legalFee,
    fireInsuranceRate,
    commissionRate,
    renovationCost,
    furnitureMovingCost,
    newHandoverMiscCost: isNew ? newHandoverMiscCost : 0,
    mipUpfront,
  });

  const cashRebate = isNew ? price * rebateRate : 0;
  const cashAfterUpfront = familySavings - upfront.total;

  // DSR calculation (conservative: based on householdNetIncome, matching Excel)
  const dsr = householdNetIncome > 0 ? (monthlyPayment + otherMonthlyDebt) / householdNetIncome : 1;
  const passDsr = dsr <= 0.5;
  const minIncomeRequired = (monthlyPayment + otherMonthlyDebt) * 2;

  // Monthly expenses
  const monthlyInsurance = includeInsuranceInCashflow ? annualInsurance / 12 : 0;
  const monthlyTax = Math.max(0, Number(annualSalariesTax) || 0) / 12;
  const ratesAndRent = calculateHKMonthlyRatesAndRent(price);
  const monthlyRatesAndRent = ratesAndRent.monthlyTotal;
  const baseMonthlyExpenses =
    monthlyLiving + monthlyChildcare + monthlyInsurance + monthlyTax + otherMonthlyDebt + monthlyAnnualMip;

  // During off-plan period (if new property & currently renting)
  const rentDuringOffPlan = isRentingNow && effectiveOffPlan > 0 ? monthlyRent : 0;
  const offPlanMortgagePayment = isStagePayment ? 0 : monthlyPayment;
  const monthlyCashflowOffPlan =
    householdNetIncome - offPlanMortgagePayment - rentDuringOffPlan - baseMonthlyExpenses;

  // After moving in (no more rent, management fee + rates & gov rent apply)
  const monthlyCashflowPostMoveIn =
    householdNetIncome - monthlyPayment - baseMonthlyExpenses - monthlyMaintenance - monthlyRatesAndRent;

  // Projected cash balance at handover (after off-plan period + cash rebate)
  const cashAtHandover =
    cashAfterUpfront +
    (effectiveOffPlan > 0 ? monthlyCashflowOffPlan * effectiveOffPlan : 0) +
    cashRebate;

  // Off-plan monthly savings: 家庭總入息 - 按揭每月供款額 - 租金 - 生活費 - 育兒開支 - 月均薪俸稅 + 戶口餘額/樓花期
  const offPlanMonthlySavings =
    effectiveOffPlan > 0
      ? householdNetIncome -
        offPlanMortgagePayment -
        rentDuringOffPlan -
        monthlyLiving -
        monthlyChildcare -
        monthlyTax +
        cashAfterUpfront / effectiveOffPlan
      : null;
  const safeOffPlanTarget = Math.max(0, Number(offPlanTargetMonthlySavings) || 0);
  const passOffPlanSavings =
    !isNew || effectiveOffPlan <= 0 || offPlanMonthlySavings > safeOffPlanTarget;

  // Excel-style "每月餘額直至樓花期完結" metric when off-plan > 0
  const avgMonthlySurplusOffPlan =
    effectiveOffPlan > 0 ? offPlanMonthlySavings : monthlyCashflowPostMoveIn;

  // Total lifetime cost of ownership (Upfront + Total Repayment + Renewal Annual MIP - Cash Rebate)
  const extraAnnualMip = mipAnnualRenewal > 0 ? mipAnnualRenewal * Math.max(0, loanYears - 1) : 0;
  const totalPropertyOutlay = upfront.total + totalRepayment + extraAnnualMip - cashRebate;

  // Affordability verdict
  const reasons = [];
  if (exceedsMaxLtv) {
    reasons.push(`按揭成數 ${(ltv * 100).toFixed(0)}% 超過上限 ${(maxRule.maxLtv * 100).toFixed(0)}%`);
  }
  if (!passDsr) {
    reasons.push(`供款入息比率 DSR ${(dsr * 100).toFixed(1)}% 超過 50% 上限`);
  }
  if (cashAfterUpfront < 0) {
    reasons.push(`前期開支尚欠 HK$${Math.round(Math.abs(cashAfterUpfront)).toLocaleString()}`);
  }
  if (effectiveOffPlan > 0 && cashAtHandover < 0) {
    reasons.push(`樓花期邊租邊供後現金結餘將跌至負數`);
  }
  if (monthlyCashflowPostMoveIn < 0) {
    reasons.push(`入伙後每月現金流出現赤字`);
  }

  let status = 'affordable'; // 'affordable' | 'tight' | 'unaffordable'
  let statusLabel = '負擔得到 ✓';

  if (reasons.length > 0) {
    status = 'unaffordable';
    statusLabel = '超出負擔 ❌';
  } else if (
    cashAfterUpfront < minSafetyBuffer ||
    cashAtHandover < minSafetyBuffer ||
    monthlyCashflowPostMoveIn < 5_000 ||
    dsr > 0.45 ||
    !passOffPlanSavings
  ) {
    status = 'tight';
    statusLabel = '勉強可以 ⚠️';
    if (cashAfterUpfront < minSafetyBuffer) {
      reasons.push(`買後剩餘現金少於建議應急儲備 HK$${minSafetyBuffer.toLocaleString()}`);
    }
    if (effectiveOffPlan > 0 && cashAtHandover < minSafetyBuffer) {
      reasons.push(`交樓時預計餘額少於 HK$${minSafetyBuffer.toLocaleString()}，買傢俬/裝修預算較緊`);
    }
    if (monthlyCashflowPostMoveIn < 5_000) {
      reasons.push(`入伙後月儲蓄少於 HK$5,000`);
    }
    if (dsr > 0.45) {
      reasons.push(`DSR (${(dsr * 100).toFixed(1)}%) 接近 50% 警戒線，加息緩衝較小`);
    }
    if (!passOffPlanSavings) {
      reasons.push(
        `樓花期內月儲蓄 HK$${Math.round(offPlanMonthlySavings).toLocaleString()} 未高於目標 HK$${Math.round(safeOffPlanTarget).toLocaleString()}`
      );
    }
  }

  return {
    propertyType,
    paymentMethod: effectivePaymentMethod,
    effectiveOffPlan,
    price,
    downPaymentRatio,
    ltv,
    maxRule,
    exceedsMaxLtv,
    baseLoan,
    mip,
    mipFinanced,
    mipUpfront,
    mipAnnual,
    monthlyAnnualMip,
    monthlyMaintenance,
    monthlyTax,
    monthlyRatesAndRent,
    ratesAndRent,
    totalLoan,
    monthlyPayment,
    baseMonthlyPayment,
    monthlyMipPortion,
    firstMonthInterest,
    firstMonthPrincipal,
    totalRepayment,
    totalInterest,
    upfront,
    cashRebate,
    cashAfterUpfront,
    dsr,
    passDsr,
    minIncomeRequired,
    monthlyInsurance,
    rentDuringOffPlan,
    offPlanMortgagePayment,
    monthlyCashflowOffPlan,
    monthlyCashflowPostMoveIn,
    cashAtHandover,
    offPlanMonthlySavings,
    offPlanTargetMonthlySavings: safeOffPlanTarget,
    passOffPlanSavings,
    avgMonthlySurplusOffPlan,
    totalPropertyOutlay,
    status,
    statusLabel,
    reasons,
  };
}

/**
 * Auto-adjust downpayment ratio to find the best feasible mortgage plan for a given price.
 * Prefers highest downpayment (lowest LTV, ideally 70% LTV = 30% down to avoid MIP)
 * that still keeps savings >= safety buffer and passes DSR.
 */
export function findBestMortgagePlan(params) {
  const isNew = params.propertyType === 'new';
  const effectiveOffPlan = isNew ? Math.max(0, Number(params.offPlanMonths) || 0) : 0;
  const maxRule = getMaxLtvRule(params.price, {
    isNew,
    offPlanMonths: effectiveOffPlan,
    paymentMethod: params.paymentMethod || 'immediate',
    allowMip: true,
  });

  // Candidate downpayment ratios from conservative (30%) down to minimum legal downpayment in 1% steps
  const minDown = Math.max(0.1, Number((1 - maxRule.maxLtv).toFixed(4)));
  const candidates = [];
  for (let pct = 30; pct >= 10; pct -= 1) {
    const ratio = pct / 100;
    if (ratio >= minDown - 0.0001) {
      candidates.push(ratio);
    }
  }
  if (!candidates.some((d) => Math.abs(d - minDown) < 0.001)) {
    candidates.push(minDown);
  }
  candidates.sort((a, b) => b - a); // Highest downpayment first (30% -> 10% in 1% steps)

  const evaluations = candidates.map((downPaymentRatio) =>
    evaluateScenario({ ...params, downPaymentRatio })
  );

  // 1. Prefer first 'affordable' (highest downpayment / lowest LTV)
  const bestAffordable = evaluations.find((e) => e.status === 'affordable');
  if (bestAffordable) {
    return {
      recommended: bestAffordable,
      allOptions: evaluations,
      strategyNote: buildStrategyNote(bestAffordable),
    };
  }

  // 2. Otherwise prefer first 'tight'
  const bestTight = evaluations.find((e) => e.status === 'tight');
  if (bestTight) {
    return {
      recommended: bestTight,
      allOptions: evaluations,
      strategyNote: buildStrategyNote(bestTight),
    };
  }

  // 3. Otherwise pick the closest feasible (smallest upfront deficit if DSR passes, else lowest LTV)
  const sorted = [...evaluations].sort((a, b) => {
    if (a.passDsr !== b.passDsr) return a.passDsr ? -1 : 1;
    return b.cashAfterUpfront - a.cashAfterUpfront;
  });
  return {
    recommended: sorted[0],
    allOptions: evaluations,
    strategyNote: buildStrategyNote(sorted[0]),
  };
}

function buildStrategyNote(ev) {
  const ltvPct = Math.round(ev.ltv * 100);
  const dpPct = Math.round(ev.downPaymentRatio * 100);
  if (ev.status === 'affordable') {
    if (!ev.mip.needsMip) {
      return `建議採用 ${ltvPct}% 按揭（首期 ${dpPct}%），無需申請按揭保險，省卻保費與額外利息，且現金流及儲蓄均充裕。`;
    }
    return `建議採用 ${ltvPct}% 高成數按揭（首期 ${dpPct}%）並配合按揭保險，可保留約 HK$${Math.round(ev.cashAfterUpfront).toLocaleString()} 現金作應急及入伙備用，DSR (${(ev.dsr * 100).toFixed(1)}%) 亦在安全水平。`;
  }
  if (ev.status === 'tight') {
    return `此樓價可勉強以 ${ltvPct}% 按揭（首期 ${dpPct}%）入市，但需留意：${ev.reasons.join('；')}。`;
  }
  return `以現時財務狀況暫未能負擔此樓價（即使做 ${ltvPct}% 按揭）：${ev.reasons.join('；')}。`;
}

/**
 * Find maximum recommended safe price and maximum stretch price by scanning price levels.
 */
export function findRecommendedPriceCeiling(baseParams) {
  let maxSafe = 0;
  let maxStretch = 0;
  let maxNoMipSafe = 0;

  for (let price = 3_000_000; price <= 18_000_000; price += 100_000) {
    const { recommended } = findBestMortgagePlan({ ...baseParams, price });
    if (recommended.status === 'affordable') {
      maxSafe = price;
      maxStretch = price;
    } else if (recommended.status === 'tight') {
      maxStretch = price;
    }

    const noMip = evaluateScenario({ ...baseParams, price, downPaymentRatio: 0.3 });
    if (noMip.status === 'affordable') {
      maxNoMipSafe = price;
    }
  }

  return { maxSafe, maxStretch, maxNoMipSafe };
}

/**
 * Page 1: Rent vs Buy Year-by-Year Net Worth & Cumulative Cost Simulation
 * Compares:
 *   - Continue Renting (if investSavings = true, invests upfront cash + any monthly cashflow difference at investReturnRate)
 *   - Buy New Property
 *   - Buy Old Property
 */
export function simulateRentVsBuy({
  targetPrice = 7_000_000,
  downPaymentRatio = 0.2,
  newDownPaymentRatio = downPaymentRatio,
  oldDownPaymentRatio = downPaymentRatio,
  monthlyRent = 17_500,
  investSavings = false,
  investReturnRate = 0.05,
  annualInterestRate = 0.035,
  loanYears = 30,
  horizonYears = 20,
  propertyGrowthRate = 0.02,
  rentGrowthRate = 0.02,
  monthlyMaintenance = 2_500,
  legalFee = 10_000,
  fireInsuranceRate = 0.0003,
  newCommission = false,
  oldCommission = true,
  newRenovation = false,
  oldRenovation = true,
  newRenovationCost = 150_000,
  oldRenovationCost = 300_000,
  furnitureMovingCost = 0,
  newHandoverMiscCost = 0,
  mipRate = null,
  newRebateRate = 0.01,
}) {
  const monthlyRatesAndRent = calculateHKMonthlyRatesAndRent(targetPrice).monthlyTotal;

  const simulateBuy = (type) => {
    const isNew = type === 'new';
    const scenarioDownPaymentRatio = isNew ? newDownPaymentRatio : oldDownPaymentRatio;
    const commRate = isNew ? (newCommission ? 0.01 : 0) : (oldCommission ? 0.01 : 0);
    const renoCost = isNew
      ? (newRenovation ? newRenovationCost : 0)
      : (oldRenovation ? oldRenovationCost : 0);
    const rebate = isNew ? targetPrice * newRebateRate : 0;

    const ltv = Math.max(0, 1 - scenarioDownPaymentRatio);
    const baseLoan = targetPrice * ltv;
    const mip = calculateMipPremium(baseLoan, ltv, mipRate, 1.0, { loanYears, isFirstTime: true });
    const totalLoan = baseLoan + (mip.needsMip ? mip.netPremium : 0);
    const monthlyPayment = calculateMonthlyPayment(totalLoan, annualInterestRate, loanYears);

    const upfront = calculateUpfrontCosts({
      price: targetPrice,
      downPaymentRatio: scenarioDownPaymentRatio,
      legalFee,
      fireInsuranceRate,
      commissionRate: commRate,
      renovationCost: renoCost,
      furnitureMovingCost,
      newHandoverMiscCost: isNew ? newHandoverMiscCost : 0,
      mipUpfront: 0,
    });

    const netUpfrontCash = upfront.total - rebate;

    // Track year-by-year net worth for Buyer vs Renter (starting from same initial capital = netUpfrontCash)
    let remainingLoan = totalLoan;
    const monthlyRate = annualInterestRate / 12;
    const monthlyInvestRate = investSavings ? investReturnRate / 12 : 0;

    let renterPortfolio = netUpfrontCash;
    let cumulativeRentPaid = 0;
    let cumulativeBuyOutflow = netUpfrontCash;
    let cumulativeInterestPaid = 0;
    let cumulativePrincipalPaid = 0;
    let cumulativeMaintenancePaid = 0;
    let cumulativeRatesAndRentPaid = 0;
    let cumulativeMonthlyDiff = 0;
    let cumulativeInvestReturn = 0;
    const upfrontSunkCosts =
      Math.max(0, netUpfrontCash - upfront.downPayment) + (mip.needsMip ? mip.netPremium : 0);
    let currentRent = monthlyRent;
    let currentMaintenance = monthlyMaintenance;
    let currentRatesAndRent = monthlyRatesAndRent;
    let propertyValue = targetPrice;

    const yearly = [];
    let breakevenYear = null;

    for (let yr = 1; yr <= horizonYears; yr++) {
      for (let m = 1; m <= 12; m++) {
        // Mortgage step
        let payment = 0;
        if (remainingLoan > 0.01) {
          const interest = remainingLoan * monthlyRate;
          const principal = Math.min(remainingLoan, monthlyPayment - interest);
          remainingLoan = Math.max(0, remainingLoan - principal);
          cumulativeInterestPaid += interest;
          cumulativePrincipalPaid += principal;
          payment = interest + principal;
        }

        const buyerMonthlyOutflow = payment + currentMaintenance + currentRatesAndRent;
        cumulativeMaintenancePaid += currentMaintenance;
        cumulativeRatesAndRentPaid += currentRatesAndRent;
        cumulativeBuyOutflow += buyerMonthlyOutflow;
        cumulativeRentPaid += currentRent;

        // Renter invests portfolio + monthly cashflow savings (if buyer pays more than rent)
        const monthlyDiff = buyerMonthlyOutflow - currentRent;
        const investGain = renterPortfolio * monthlyInvestRate;
        cumulativeInvestReturn += investGain;
        cumulativeMonthlyDiff += monthlyDiff;
        renterPortfolio = renterPortfolio + investGain + monthlyDiff;
      }

      propertyValue *= 1 + propertyGrowthRate;
      currentRent *= 1 + rentGrowthRate;
      currentMaintenance *= 1 + 0.02;

      // Selling cost assumption (1% agent commission if liquidating)
      const buyerNetWorth = propertyValue * 0.99 - remainingLoan;
      const renterNetWorth = renterPortfolio;
      const buyAdvantage = buyerNetWorth - renterNetWorth;
      const cumulativeBuySunkCost =
        upfrontSunkCosts + cumulativeInterestPaid + cumulativeMaintenancePaid + cumulativeRatesAndRentPaid;
      const equityAtCost = Math.max(0, targetPrice - remainingLoan);

      if (breakevenYear === null && buyAdvantage >= 0) {
        breakevenYear = yr;
      }

      yearly.push({
        year: yr,
        propertyValue: Math.round(propertyValue),
        remainingLoan: Math.round(remainingLoan),
        buyerNetWorth: Math.round(buyerNetWorth),
        renterNetWorth: Math.round(renterNetWorth),
        buyAdvantage: Math.round(buyAdvantage),
        cumulativeRentPaid: Math.round(cumulativeRentPaid),
        cumulativeBuyOutflow: Math.round(cumulativeBuyOutflow),
        cumulativeBuySunkCost: Math.round(cumulativeBuySunkCost),
        upfrontSunkCosts: Math.round(upfrontSunkCosts),
        cumulativeInterestPaid: Math.round(cumulativeInterestPaid),
        cumulativePrincipalPaid: Math.round(cumulativePrincipalPaid),
        cumulativeMaintenancePaid: Math.round(cumulativeMaintenancePaid),
        cumulativeRatesAndRentPaid: Math.round(cumulativeRatesAndRentPaid),
        initialRenterCapital: Math.round(netUpfrontCash),
        cumulativeMonthlyDiff: Math.round(cumulativeMonthlyDiff),
        cumulativeInvestReturn: Math.round(cumulativeInvestReturn),
        downPayment: Math.round(upfront.downPayment),
        equityAtCost: Math.round(equityAtCost),
      });
    }

    // First-month interest vs rent ratio
    const firstMonthInterest = totalLoan * monthlyRate;
    const sunkMonthlyBuyCost = firstMonthInterest + monthlyMaintenance + monthlyRatesAndRent;

    return {
      type,
      upfront,
      netUpfrontCash,
      rebate,
      totalLoan,
      monthlyPayment,
      firstMonthInterest,
      monthlyRatesAndRent,
      sunkMonthlyBuyCost,
      breakevenYear,
      yearly,
    };
  };

  return {
    newProp: simulateBuy('new'),
    oldProp: simulateBuy('old'),
  };
}

/**
 * Page 1: Generate savings requirement ladder across property prices.
 */
export function buildSavingsLadder({
  prices = [4_000_000, 4_500_000, 5_000_000, 5_500_000, 6_000_000, 6_500_000, 7_000_000, 7_500_000, 8_000_000, 9_000_000, 10_000_000],
  currentSavings = 1_475_301,
  monthlySavingsCapacity = 36_000,
  downPaymentRatio = 0.2,
  autoMortgageParams = null,
  legalFee = 10_000,
  fireInsuranceRate = 0.0003,
  newCommission = false,
  oldCommission = true,
  newRenovation = false,
  oldRenovation = true,
  newRenovationCost = 150_000,
  oldRenovationCost = 300_000,
  furnitureMovingCost = 0,
  newHandoverMiscCost = 0,
  safetyBuffer = 0,
}) {
  const purchaseAt = (price, propertyType) => {
    const isNew = propertyType === 'new';
    const costs = {
      price,
      legalFee,
      fireInsuranceRate,
      commissionRate: (isNew ? newCommission : oldCommission) ? 0.01 : 0,
      renovationCost: isNew
        ? (newRenovation ? newRenovationCost : 0)
        : (oldRenovation ? oldRenovationCost : 0),
      furnitureMovingCost,
      newHandoverMiscCost: isNew ? newHandoverMiscCost : 0,
    };
    if (autoMortgageParams) {
      return findBestMortgagePlan({
        ...autoMortgageParams[propertyType],
        ...costs,
        propertyType,
        familySavings: currentSavings,
        minSafetyBuffer: safetyBuffer,
      }).recommended;
    }
    return { upfront: calculateUpfrontCosts({ ...costs, downPaymentRatio }), downPaymentRatio };
  };

  return prices.map((price) => {
    const newPurchase = purchaseAt(price, 'new');
    const oldPurchase = purchaseAt(price, 'old');
    const newUp = newPurchase.upfront;
    const oldUp = oldPurchase.upfront;
    const newRequired = newUp.total + safetyBuffer;
    const oldRequired = oldUp.total + safetyBuffer;
    const newGap = newRequired - currentSavings;
    const oldGap = oldRequired - currentSavings;

    const calcMonths = (gap) => {
      if (gap <= 0) return 0;
      if (monthlySavingsCapacity <= 0) return null;
      return Math.ceil(gap / monthlySavingsCapacity);
    };

    return {
      price,
      stampDuty: newUp.stampDuty,
      stampDutyRate: newUp.stampDutyRate,
      downPayment: newUp.downPayment,
      newDownPaymentRatio: newPurchase.downPaymentRatio,
      oldDownPayment: oldUp.downPayment,
      oldDownPaymentRatio: oldPurchase.downPaymentRatio,
      newRequired,
      newGap,
      newMonths: calcMonths(newGap),
      newReady: newGap <= 0,
      newExtras: newUp.total - newUp.downPayment,
      oldRequired,
      oldGap,
      oldMonths: calcMonths(oldGap),
      oldReady: oldGap <= 0,
      oldExtras: oldUp.total - oldUp.downPayment,
    };
  });
}

/**
 * Page 1: Analyze Rent vs Buy Thresholds & 10-Year Zero-Rent-Growth (0%) Comparison
 * Separates "Can I afford to buy?" from "Is buying smarter than renting right now?"
 */
export function analyzeRentVsBuyThresholds(params) {
  const {
    downPaymentRatio = 0.2,
    newDownPaymentRatio = downPaymentRatio,
    monthlyRent = 17_500,
    annualInterestRate = 0.035,
    loanYears = 30,
    monthlyMaintenance = 2_500,
    mipRate = null,
  } = params;

  // 1. 30-Year simulation strictly under 0% rent growth
  const sim30ZeroRent = simulateRentVsBuy({
    ...params,
    rentGrowthRate: 0,
    horizonYears: 30,
  });

  const newY30 = sim30ZeroRent.newProp.yearly[29];
  const oldY30 = sim30ZeroRent.oldProp.yearly[29];

  // 2. "Interest + Maintenance <= Monthly Rent" (Sunk Cost Parity) threshold
  const ltv = Math.max(0.01, 1 - newDownPaymentRatio);
  const autoMip = getHkmcMipRates({ ltv, loanYears, isFirstTime: true });
  const effectiveMipRate =
    typeof mipRate === 'number' && !Number.isNaN(mipRate) ? mipRate : autoMip.singleRate;
  const mipMultiplier = ltv > 0.70001 ? 1 + effectiveMipRate : 1;
  const monthlyRate = Math.max(0, annualInterestRate) / 12;
  const maxSunkInterest = Math.max(0, monthlyRent - monthlyMaintenance);

  let sunkParityLoan = 0;
  let sunkParityPrice = 0;
  let sunkParityMonthlyPayment = 0;

  if (monthlyRate > 0 && maxSunkInterest > 0) {
    // Solve: price * ltv * mipMultiplier * monthlyRate + price * 0.0002 (rates & gov rent) = maxSunkInterest
    sunkParityPrice = maxSunkInterest / (ltv * mipMultiplier * monthlyRate + 0.0002);
    sunkParityLoan = sunkParityPrice * ltv * mipMultiplier;
    sunkParityMonthlyPayment = calculateMonthlyPayment(sunkParityLoan, annualInterestRate, loanYears);
  }

  // 3. Binary search for max monthly payment / price where 30Y Net Worth (0% rent growth) Buy >= Rent
  const find30YZeroRentBreakeven = (propKey) => {
    const evalAtPrice = (price) => {
      const s = simulateRentVsBuy({
        ...params,
        targetPrice: price,
        rentGrowthRate: 0,
        horizonYears: 30,
      });
      const p = s[propKey];
      return {
        advantage: p.yearly[29].buyAdvantage,
        monthlyPayment: p.monthlyPayment,
      };
    };

    const lowEval = evalAtPrice(1_500_000);
    const highEval = evalAtPrice(20_000_000);

    // If even at $1.5M buying loses to renting, buying is unfavourable at any normal HK price
    if (lowEval.advantage < 0 && highEval.advantage < 0) {
      return { reachable: false, alwaysBetter: false, price: 0, monthlyPayment: 0 };
    }
    // If buying beats renting across the entire tested range (e.g. high appreciation + 0% invest)
    if (lowEval.advantage >= 0 && highEval.advantage >= 0) {
      return {
        reachable: true,
        alwaysBetter: true,
        price: 20_000_000,
        monthlyPayment: highEval.monthlyPayment,
      };
    }

    // Standard case: cheaper price favours buying, expensive price favours renting -> binary search
    if (lowEval.advantage >= 0 && highEval.advantage < 0) {
      let lo = 1_500_000;
      let hi = 20_000_000;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (evalAtPrice(mid).advantage >= 0) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const res = evalAtPrice(lo);
      return {
        reachable: true,
        alwaysBetter: false,
        price: Math.round(lo / 10_000) * 10_000,
        monthlyPayment: Math.round(res.monthlyPayment),
      };
    }

    // Reverse case (leveraged appreciation dominates at high prices when invest=false)
    let lo = 1_500_000;
    let hi = 20_000_000;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (evalAtPrice(mid).advantage < 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const res = evalAtPrice(hi);
    return {
      reachable: true,
      alwaysBetter: false,
      isMinimumPrice: true,
      price: Math.round(hi / 10_000) * 10_000,
      monthlyPayment: Math.round(res.monthlyPayment),
    };
  };

  const breakeven30YNew = find30YZeroRentBreakeven('newProp');
  const breakeven30YOld = find30YZeroRentBreakeven('oldProp');

  // Current target payment & sunk cost check
  const currentNewPayment = sim30ZeroRent.newProp.monthlyPayment;
  const currentOldPayment = sim30ZeroRent.oldProp.monthlyPayment;
  const newSunkCost = sim30ZeroRent.newProp.sunkMonthlyBuyCost;
  const oldSunkCost = sim30ZeroRent.oldProp.sunkMonthlyBuyCost;

  // Smart recommendation: Buying is financially wiser right now only if:
  // (a) 30Y 0%-rent-growth net worth beats renting, AND
  // (b) Monthly sunk cost (interest + maint) is not excessively above rent (<= rent * 1.15)
  const newBeatsRent30Y = newY30.buyAdvantage >= 0;
  const oldBeatsRent30Y = oldY30.buyAdvantage >= 0;
  const newSunkReasonable = newSunkCost <= monthlyRent * 1.15;
  const oldSunkReasonable = oldSunkCost <= monthlyRent * 1.15;

  const isBuyingNewWise = newBeatsRent30Y && newSunkReasonable;
  const isBuyingOldWise = oldBeatsRent30Y && oldSunkReasonable;

  return {
    zeroRent30Y: {
      totalRentPaid30Y: Math.round(monthlyRent * 360),
      newProp: {
        monthlyPayment: Math.round(currentNewPayment),
        sunkMonthlyCost: Math.round(newSunkCost),
        buyerNetWorth: newY30.buyerNetWorth,
        renterNetWorth: newY30.renterNetWorth,
        buyAdvantage: newY30.buyAdvantage,
        propertyValue: newY30.propertyValue,
        remainingLoan: newY30.remainingLoan,
        cumulativeBuyOutflow: newY30.cumulativeBuyOutflow,
        upfrontCash: Math.round(sim30ZeroRent.newProp.netUpfrontCash),
        beatsRent: newBeatsRent30Y,
        yearly: sim30ZeroRent.newProp.yearly,
      },
      oldProp: {
        monthlyPayment: Math.round(currentOldPayment),
        sunkMonthlyCost: Math.round(oldSunkCost),
        buyerNetWorth: oldY30.buyerNetWorth,
        renterNetWorth: oldY30.renterNetWorth,
        buyAdvantage: oldY30.buyAdvantage,
        propertyValue: oldY30.propertyValue,
        remainingLoan: oldY30.remainingLoan,
        cumulativeBuyOutflow: oldY30.cumulativeBuyOutflow,
        upfrontCash: Math.round(sim30ZeroRent.oldProp.netUpfrontCash),
        beatsRent: oldBeatsRent30Y,
        yearly: sim30ZeroRent.oldProp.yearly,
      },
    },
    sunkParity: {
      maxSunkInterest: Math.round(maxSunkInterest),
      loan: Math.round(sunkParityLoan),
      price: Math.round(sunkParityPrice),
      monthlyPayment: Math.round(sunkParityMonthlyPayment),
    },
    breakeven30YNew,
    breakeven30YOld,
    isBuyingNewWise,
    isBuyingOldWise,
    newSunkReasonable,
    oldSunkReasonable,
  };
}

/**
 * Page 4: HSBC Hong Kong Mortgage Calculator / Budget Planner
 * Mirrors HSBC HK "置業預算評估" inputs & outputs with monthly principal/interest breakdown.
 */
export function calculateHsbcMortgage({
  propertyPrice = 7_000_000,
  isFirstTimeHkpr = true,
  loanMode = 'percent', // 'percent' | 'amount'
  loanPercent = 70, // 10 - 90
  loanAmountInput = 4_900_000,
  annualInterestRate = 0.035,
  loanYears = 30, // 5 - 30
  mipPaymentOption = 'finance', // 'none' | 'finance' | 'upfront' | 'annual'
  mipRate = null,
  legalFee = 10_000,
  commissionMode = 'percent', // 'percent' | 'amount'
  commissionPercent = 1,
  commissionAmountInput = 70_000,
}) {
  const safePrice = Math.max(0, Number(propertyPrice) || 0);
  const safeYears = Math.min(30, Math.max(5, Math.round(Number(loanYears) || 30)));
  const safeRate = Math.max(0, Number(annualInterestRate) || 0);

  let baseLoan = 0;
  if (loanMode === 'amount') {
    baseLoan = Math.min(safePrice, Math.max(0, Number(loanAmountInput) || 0));
  } else {
    const pct = Math.min(90, Math.max(0, Number(loanPercent) || 0));
    baseLoan = safePrice * (pct / 100);
  }

  const ltv = safePrice > 0 ? baseLoan / safePrice : 0;
  const downPayment = Math.max(0, safePrice - baseLoan);
  const downPaymentPercent = safePrice > 0 ? (downPayment / safePrice) * 100 : 0;

  const maxLtvRule = getMaxLtvRule(safePrice, {
    isNew: false,
    offPlanMonths: 0,
    allowMip: isFirstTimeHkpr,
  });
  const exceedsMaxLtv = ltv > maxLtvRule.maxLtv + 0.0001;

  const mip = calculateMipPremium(baseLoan, ltv, mipRate, 1.0, {
    loanYears: safeYears,
    isFirstTime: isFirstTimeHkpr,
  });
  let mipFinanced = 0;
  let mipUpfront = 0;
  let mipAnnual = 0;
  let mipAnnualRenewal = 0;

  if (mip.needsMip) {
    if (mipPaymentOption === 'finance') {
      mipFinanced = mip.netPremium;
    } else if (mipPaymentOption === 'upfront') {
      mipUpfront = mip.netPremium;
    } else if (mipPaymentOption === 'annual') {
      mipAnnual = mip.annualFirstPremium;
      mipAnnualRenewal = mip.annualRenewalPremium;
      mipUpfront = mipAnnual;
    }
  }

  const totalLoan = baseLoan + mipFinanced;
  const months = safeYears * 12;
  const monthlyRate = safeRate / 12;
  const monthlyPayment = calculateMonthlyPayment(totalLoan, safeRate, safeYears);
  const totalRepayment = monthlyPayment * months;
  const totalInterest = Math.max(0, totalRepayment - totalLoan);

  const firstMonthInterest = totalLoan * monthlyRate;
  const firstMonthPrincipal = Math.max(0, monthlyPayment - firstMonthInterest);
  const avgMonthlyPrincipal = months > 0 ? totalLoan / months : 0;
  const avgMonthlyInterest = months > 0 ? totalInterest / months : 0;

  let remainingLoan = totalLoan;
  let cumulativePrincipal = 0;
  let cumulativeInterest = 0;
  const yearlySchedule = [];

  for (let yr = 1; yr <= safeYears; yr++) {
    let yearPrincipal = 0;
    let yearInterest = 0;
    let month1Principal = 0;
    let month1Interest = 0;

    for (let m = 1; m <= 12; m++) {
      if (remainingLoan <= 0.01) break;
      const interest = remainingLoan * monthlyRate;
      const principal = Math.min(remainingLoan, monthlyPayment - interest);
      remainingLoan = Math.max(0, remainingLoan - principal);
      yearInterest += interest;
      yearPrincipal += principal;
      if (m === 1) {
        month1Principal = principal;
        month1Interest = interest;
      }
    }

    cumulativePrincipal += yearPrincipal;
    cumulativeInterest += yearInterest;

    yearlySchedule.push({
      year: yr,
      monthlyPrincipal: Math.round(month1Principal),
      monthlyInterest: Math.round(month1Interest),
      yearPrincipal: Math.round(yearPrincipal),
      yearInterest: Math.round(yearInterest),
      cumulativePrincipal: Math.round(cumulativePrincipal),
      cumulativeInterest: Math.round(cumulativeInterest),
      remainingLoan: Math.round(remainingLoan),
    });
  }

  const stampDuty = calculateHKStampDuty(safePrice).amount;
  const commission =
    commissionMode === 'amount'
      ? Math.max(0, Number(commissionAmountInput) || 0)
      : safePrice * (Math.max(0, Number(commissionPercent) || 0) / 100);
  const safeLegalFee = Math.max(0, Number(legalFee) || 0);

  const upfrontTotal = downPayment + stampDuty + safeLegalFee + commission + mipUpfront;
  const extraAnnualMip =
    mip.needsMip && mipPaymentOption === 'annual' ? mipAnnualRenewal * Math.max(0, safeYears - 1) : 0;
  const grandTotalCost = upfrontTotal + totalRepayment + extraAnnualMip;

  return {
    propertyPrice: safePrice,
    baseLoan: Math.round(baseLoan),
    mipRate: mip.rate,
    mipFinanced: Math.round(mipFinanced),
    mipUpfront: Math.round(mipUpfront),
    mipAnnual: Math.round(mipAnnual),
    needsMip: mip.needsMip,
    totalLoan: Math.round(totalLoan),
    ltv,
    ltvPercent: ltv * 100,
    maxAllowedLtv: maxLtvRule.maxLtv,
    maxLtvReason: maxLtvRule.note,
    exceedsMaxLtv,
    downPayment: Math.round(downPayment),
    downPaymentPercent,
    loanYears: safeYears,
    annualInterestRate: safeRate,
    monthlyPayment: Math.round(monthlyPayment),
    firstMonthPrincipal: Math.round(firstMonthPrincipal),
    firstMonthInterest: Math.round(firstMonthInterest),
    avgMonthlyPrincipal: Math.round(avgMonthlyPrincipal),
    avgMonthlyInterest: Math.round(avgMonthlyInterest),
    totalInterest: Math.round(totalInterest),
    totalRepayment: Math.round(totalRepayment),
    stampDuty,
    legalFee: Math.round(safeLegalFee),
    commission: Math.round(commission),
    upfrontTotal: Math.round(upfrontTotal),
    grandTotalCost: Math.round(grandTotalCost),
    yearlySchedule,
  };
}

/**
 * Page 1: Recommend optimal property price & optimal mortgage LTV based on ALL user factors:
 * 1) Current savings + safety buffer
 * 2) Household total net income (DSR <= 50%)
 * 3) Monthly sunk cost (first-month interest + maintenance) < monthly rent
 * 4) Full household post-move-in cashflow (living + childcare + insurance/12 + maintenance + other debt)
 */
function createSavingsPriceSearch({
  householdIncome = 91_000,
  otherMonthlyDebt = 0,
  monthlyRent = 17_500,
  monthlyLiving = 30_000,
  monthlyChildcare = 5_000,
  annualInsurance = 10_877.77,
  annualSalariesTax = 0,
  monthlyMaintenance = 2_500,
  downPaymentRatio = 0.2,
  safetyBuffer = 150_000,
  annualInterestRate = 0.035,
  loanYears = 30,
  legalFee = 10_000,
  fireInsuranceRate = 0.0003,
  newCommission = false,
  oldCommission = true,
  newRenovation = false,
  oldRenovation = true,
  newRenovationCost = 150_000,
  oldRenovationCost = 300_000,
  furnitureMovingCost = 0,
  newHandoverMiscCost = 0,
  mipRate = null,
}) {
  const monthlyRate = Math.max(0, annualInterestRate) / 12;
  const monthlyInsurance = Math.max(0, Number(annualInsurance) || 0) / 12;
  const monthlyTax = Math.max(0, Number(annualSalariesTax) || 0) / 12;
  const fixedMonthlyExpenses =
    (Number(monthlyLiving) || 0) +
    (Number(monthlyChildcare) || 0) +
    monthlyInsurance +
    monthlyTax +
    (Number(otherMonthlyDebt) || 0);

  const solveFor = (isNew, dpRatio, currentSavings) => {
    const commRate = isNew ? (newCommission ? 0.01 : 0) : (oldCommission ? 0.01 : 0);
    const renoCost = isNew
      ? (newRenovation ? newRenovationCost : 0)
      : (oldRenovation ? oldRenovationCost : 0);

    const evalPrice = (price) => {
      const rule = getMaxLtvRule(price, { isNew, offPlanMonths: 0, allowMip: true });
      const effectiveLtv = Math.min(Math.max(0, 1 - dpRatio), rule.maxLtv);
      const effectiveDp = 1 - effectiveLtv;
      const upfront = calculateUpfrontCosts({
        price,
        downPaymentRatio: effectiveDp,
        legalFee,
        fireInsuranceRate,
        commissionRate: commRate,
        renovationCost: renoCost,
        furnitureMovingCost,
        newHandoverMiscCost: isNew ? newHandoverMiscCost : 0,
        mipUpfront: 0,
      });
      const baseLoan = price * effectiveLtv;
      const mip = calculateMipPremium(baseLoan, effectiveLtv, mipRate, 1.0, {
        loanYears,
        isFirstTime: true,
      });
      const totalLoan = baseLoan + (mip.needsMip ? mip.netPremium : 0);
      const monthlyPayment = calculateMonthlyPayment(totalLoan, annualInterestRate, loanYears);
      const baseLoanInterest = baseLoan * monthlyRate;
      const mipLoanInterest = (mip.needsMip ? mip.netPremium : 0) * monthlyRate;
      const firstMonthInterest = baseLoanInterest + mipLoanInterest;
      const monthlyRatesAndRent = calculateHKMonthlyRatesAndRent(price).monthlyTotal;
      const monthlySunkCost = firstMonthInterest + monthlyMaintenance + monthlyRatesAndRent;
      const dsr = householdIncome > 0 ? (monthlyPayment + otherMonthlyDebt) / householdIncome : 1;
      const postMoveInSurplus =
        householdIncome - monthlyPayment - fixedMonthlyExpenses - monthlyMaintenance - monthlyRatesAndRent;

      const passSavings = upfront.total + safetyBuffer <= currentSavings;
      const passIncome = householdIncome > 0 && dsr <= 0.5;
      const passSunkCost = monthlySunkCost < monthlyRent;
      const passCashflow = postMoveInSurplus >= 0;

      return {
        upfront,
        effectiveLtv,
        effectiveDp,
        baseLoan,
        mip,
        totalLoan,
        monthlyPayment,
        baseLoanInterest,
        mipLoanInterest,
        firstMonthInterest,
        monthlyRatesAndRent,
        monthlySunkCost,
        dsr,
        postMoveInSurplus,
        passSavings,
        passIncome,
        passSunkCost,
        passCashflow,
        passAll: passSavings && passIncome && passSunkCost && passCashflow,
      };
    };

    const minPrice = 1_000_000;
    const maxPrice = 30_000_000;
    const minEval = evalPrice(minPrice);
    if (!minEval.passAll) {
      const failReasons = [];
      if (!minEval.passSavings) failReasons.push('現有儲蓄不足');
      if (!minEval.passIncome) failReasons.push('家庭總入息 DSR 超過 50%');
      if (!minEval.passSunkCost) failReasons.push('消耗成本未能低於月租');
      if (!minEval.passCashflow) failReasons.push('扣除生活/育兒/保費後每月入不敷支');
      return {
        affordable: false,
        recommendedPrice: 0,
        ltvPercent: Math.round((1 - dpRatio) * 100),
        downPaymentPercent: Math.round(dpRatio * 100),
        downPayment: 0,
        totalLoan: 0,
        monthlyPayment: 0,
        baseLoanInterest: 0,
        mipLoanInterest: 0,
        monthlyMaintenance: Math.round(monthlyMaintenance),
        firstMonthInterest: 0,
        monthlySunkCost: Math.round(minEval.monthlySunkCost),
        sunkSavingsVsRent: Math.round(monthlyRent - minEval.monthlySunkCost),
        dsrPercent: Math.round(minEval.dsr * 1000) / 10,
        postMoveInSurplus: Math.round(minEval.postMoveInSurplus),
        upfrontTotal: 0,
        needsMip: 1 - dpRatio > 0.70001,
        remainingSavings: Math.round(currentSavings),
        bindingConstraint: failReasons.join('、'),
        recommendationReason: '現有條件未能達標',
      };
    }

    let lo = minPrice;
    let hi = maxPrice;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (evalPrice(mid).passAll) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const recommendedPrice = Math.floor(lo / 10_000) * 10_000;
    const ev = evalPrice(recommendedPrice);

    const nextEv = evalPrice(recommendedPrice + 10_000);
    const caps = [];
    if (!nextEv.passSunkCost) caps.push('消耗成本需低於月租');
    if (!nextEv.passSavings) caps.push('現有儲蓄上限');
    if (!nextEv.passIncome) caps.push('家庭入息 DSR ≤ 50%');
    if (!nextEv.passCashflow) caps.push('家庭生活/育兒/保費現金流上限');
    const bindingConstraint = caps.length ? caps.join(' / ') : '符合所有條件';

    return {
      affordable: true,
      recommendedPrice,
      ltvPercent: Math.round(ev.effectiveLtv * 1000) / 10,
      downPaymentPercent: Math.round(ev.effectiveDp * 1000) / 10,
      downPayment: Math.round(ev.upfront.downPayment),
      baseLoan: Math.round(ev.baseLoan),
      mipPremium: ev.mip.needsMip ? Math.round(ev.mip.netPremium) : 0,
      mipRate: ev.mip.rate,
      totalLoan: Math.round(ev.totalLoan),
      monthlyPayment: Math.round(ev.monthlyPayment),
      baseLoanInterest: Math.round(ev.baseLoanInterest),
      mipLoanInterest: Math.round(ev.mipLoanInterest),
      monthlyMaintenance: Math.round(monthlyMaintenance),
      monthlyRatesAndRent: Math.round(ev.monthlyRatesAndRent),
      monthlyTax: Math.round(monthlyTax),
      firstMonthInterest: Math.round(ev.firstMonthInterest),
      monthlySunkCost: Math.round(ev.monthlySunkCost),
      sunkSavingsVsRent: Math.round(monthlyRent - ev.monthlySunkCost),
      dsrPercent: Math.round(ev.dsr * 1000) / 10,
      postMoveInSurplus: Math.round(ev.postMoveInSurplus),
      upfrontTotal: Math.round(ev.upfront.total),
      stampDuty: ev.upfront.stampDuty,
      legalFee: Math.round(ev.upfront.legalFee),
      fireInsurance: Math.round(ev.upfront.fireInsurance),
      commission: Math.round(ev.upfront.commission),
      renovationCost: Math.round(ev.upfront.renovationCost),
      furnitureMovingCost: Math.round(ev.upfront.furnitureMovingCost),
      newHandoverMiscCost: Math.round(ev.upfront.newHandoverMiscCost),
      needsMip: ev.mip.needsMip,
      remainingSavings: Math.round(currentSavings - ev.upfront.total),
      bindingConstraint,
    };
  };

  // Scan 50%-90% LTV in 1% increments.
  const scan = (isNew, currentSavings) =>
    Array.from({ length: 41 }, (_, i) => solveFor(isNew, (50 - i) / 100, currentSavings));
  const fallback = (isNew, currentSavings) => solveFor(isNew, downPaymentRatio, currentSavings);

  const recommend = (isNew, currentSavings) => {
    const chosen = pickSavingsPrice(scan(isNew, currentSavings));
    if (!chosen) return fallback(isNew, currentSavings);

    const reason = chosen.needsMip
      ? '在儲蓄、入息及日常開支許可下，可達致「消耗成本低於月租」的最高價位'
      : '免按保且已達「消耗成本低於月租」的最高價位';

    return {
      ...chosen,
      recommendationReason: reason,
    };
  };

  return { scan, fallback, recommend, solveFor };
}

function pickSavingsPrice(candidates) {
  const feasible = candidates.filter((r) => r.affordable);
  const safe = feasible.filter((r) => r.postMoveInSurplus >= 5_000);
  return (safe.length ? safe : feasible).sort((a, b) => {
    if (b.recommendedPrice !== a.recommendedPrice) return b.recommendedPrice - a.recommendedPrice;
    if (a.needsMip !== b.needsMip) return a.needsMip ? 1 : -1;
    return a.ltvPercent - b.ltvPercent;
  })[0];
}

export function recommendPriceBySavings({ currentSavings = 1_475_301, ...params } = {}) {
  const { recommend, solveFor } = createSavingsPriceSearch(params);
  return {
    newProp: recommend(true, currentSavings),
    oldProp: recommend(false, currentSavings),
    newProp90: solveFor(true, 0.1, currentSavings),
    oldProp90: solveFor(false, 0.1, currentSavings),
  };
}

/** Minimum additional whole dollars needed for the Page 1 buy verdict, or null if unreachable. */
export function findAdditionalSavingsToBuy(simParams, savingsParams, autoMortgageParams) {
  const { targetPrice } = simParams;
  const { currentSavings } = savingsParams;
  const { scan, fallback } = createSavingsPriceSearch(savingsParams);
  const costByRatio = new Map();
  const beatsRent = (newDownPaymentRatio) => {
    if (!costByRatio.has(newDownPaymentRatio)) {
      const { newProp } = simulateRentVsBuy({
        ...simParams,
        newDownPaymentRatio,
        horizonYears: 30,
        rentGrowthRate: 0,
      });
      const year = newProp.yearly.at(-1);
      costByRatio.set(newDownPaymentRatio, year.cumulativeBuySunkCost < year.cumulativeRentPaid);
    }
    return costByRatio.get(newDownPaymentRatio);
  };
  const snapshot = (extra) => {
    const savings = currentSavings + extra;
    const plan = autoMortgageParams && findBestMortgagePlan({
      ...autoMortgageParams,
      price: targetPrice,
      familySavings: savings,
    });
    const quotes = scan(true, savings);
    const chosen = pickSavingsPrice(quotes);
    return {
      extra,
      quotes,
      chosen,
      fallback: !chosen && fallback(true, savings),
      costPass: beatsRent(plan ? plan.recommended.downPaymentRatio : simParams.newDownPaymentRatio),
      options: plan?.allOptions ?? [],
    };
  };
  const qualifies = (point) =>
    point.costPass && (point.chosen || point.fallback).recommendedPrice > targetPrice;
  const samePlans = (a, b) => a.options.every((option, i) => option.status === b.options[i].status);

  const lower = snapshot(0);
  if (qualifies(lower)) return 0;
  if (!lower.costPass && !lower.options.some((option) => beatsRent(option.downPaymentRatio))) {
    return null;
  }

  const unlimited = snapshot(Infinity);
  const fallbackLimit = fallback(true, Infinity).recommendedPrice;
  if (
    !unlimited.quotes.some((quote) => quote.recommendedPrice > targetPrice) &&
    !(lower.fallback && fallbackLimit > targetPrice)
  ) {
    return null;
  }

  const settled = (point) =>
    samePlans(point, unlimited) &&
    point.quotes.every((quote, i) => quote.recommendedPrice === unlimited.quotes[i].recommendedPrice) &&
    (!point.fallback || point.fallback.recommendedPrice === fallbackLimit);
  let upper = snapshot(10_000);
  while (!settled(upper) && !qualifies(upper)) {
    upper = snapshot(upper.extra * 2);
  }

  const search = (low, high) => {
    if (qualifies(low)) return low.extra;
    if (!low.costPass && samePlans(low, high)) return null;

    // Candidate prices rise with savings, but the preferred candidate can change.
    // Within a single MIP tier, post-move-in surplus falls as the candidate's price rises.
    const sameTier = (i) =>
      low.quotes[i].affordable && low.quotes[i].mipRate === high.quotes[i].mipRate;
    const alwaysSafe = high.quotes.some((quote, i) => sameTier(i) && quote.postMoveInSurplus >= 5_000);
    const couldPass = high.quotes.some(
      (quote, i) =>
        quote.recommendedPrice > targetPrice &&
        (!alwaysSafe || !sameTier(i) || low.quotes[i].postMoveInSurplus >= 5_000)
    );
    const fallbackCouldPass =
      low.fallback &&
      (high.fallback ? high.fallback.recommendedPrice : fallbackLimit) > targetPrice;
    if (!couldPass && !fallbackCouldPass) return null;
    if (high.extra - low.extra <= 1) return qualifies(high) ? high.extra : null;

    const mid = snapshot(Math.floor((low.extra + high.extra) / 2));
    return search(low, mid) ?? search(mid, high);
  };
  return search(lower, upper);
}

/**
 * Helper: Format HKD currency cleanly
 */
export function formatHKD(value, decimals = 0) {
  const num = Number(value) || 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  return `${sign}$${abs.toLocaleString('en-HK', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatWan(value) {
  const num = Number(value) || 0;
  return `$${(num / 10_000).toLocaleString('en-HK', { maximumFractionDigits: 1 })}萬`;
}
