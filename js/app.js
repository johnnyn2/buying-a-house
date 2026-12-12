import {
  calculateHKEmployeeMpf,
  calculateHKStampDuty,
  getHkmcMipRates,
  evaluateScenario,
  findBestMortgagePlan,
  findRecommendedPriceCeiling,
  simulateRentVsBuy,
  buildSavingsLadder,
  analyzeRentVsBuyThresholds,
  calculateHsbcMortgage,
  recommendPriceBySavings,
  formatHKD,
  formatWan,
} from './calc.js?v=20261212h';
import {
  renderRentVsBuyChart,
  renderSavingsLadderChart,
  renderCashflowChart,
  renderLtvComparisonChart,
} from './charts.js?v=20261212h';

const STORAGE_KEY = 'hk_buying_house_planner_v1';

const DEFAULT_STATE = {
  // Shared core
  monthlyRent: 17_500,
  familySavings: 1_475_301,

  // Page 1 specific
  p1TargetPrice: 7_000_000,
  p1DownPaymentRatio: 0.2,
  p1InvestToggle: false,
  p1InvestRate: 5.0,
  p1NewCommission: false,
  p1OldCommission: true,
  p1NewRenovation: false,
  p1OldRenovation: true,
  p1InterestRate: 3.5,
  p1LoanYears: 30,
  p1OldRenoCost: 300_000,
  p1NewRenoCost: 0,
  p1PropGrowth: 2.0,
  p1RentGrowth: 2.0,
  p1MonthlyMaint: 2_500,
  p1Buffer: 150_000,
  p1LadderMode: 'selected', // 'selected' | '0.3' | '0.1'

  // Page 2 specific (all defaults directly from plan.md)
  p2NewPrice: 7_000_000,
  p2OldPrice: 6_000_000,
  p2AutoDp: true,
  p2ManualDpPct: 30,
  p2LegalFee: 10_000,
  p2FireRate: 0.0003,
  p2NewCommPct: 0,
  p2OldCommPct: 1,
  p2NewRebatePct: 1,
  p2MipRatePct: 2.15,
  p2MipMode: 'finance',
  p2IsRentingNow: true,
  p2MonthlyLiving: 30_000,
  p2MonthlyChildcare: 5_000,
  p2AnnualInsurance: 10_877.77,
  p2Mpf: 1_500,
  p2UserGross: 56_000,
  p2PartnerMpf: 1_500,
  p2PartnerGross: 38_000,
  p2PartnerNet: 36_500,
  p2OffPlanMonths: 12,
  p2InterestRate: 3.5,
  p2LoanYears: 25,
  p2OtherDebt: 0,
  p2OldRenoCost: 300_000,
  p2Focus: 'new', // 'new' | 'old'
  p1ZeroRentType: 'new', // 'new' | 'old'

  // Page 4: HSBC Mortgage Calculator (Budget Planner)
  hsbcPrice: 7_000_000,
  hsbcFirstTime: true,
  hsbcMipOption: 'finance', // 'finance' | 'upfront' | 'annual'
  hsbcLoanMode: 'percent', // 'percent' | 'amount'
  hsbcLoanPct: 70,
  hsbcLoanAmt: 4_900_000,
  hsbcRate: 3.5,
  hsbcYears: 30,
  hsbcLegalFee: 10_000,
  hsbcCommMode: 'percent', // 'percent' | 'amount'
  hsbcCommPct: 1,
  hsbcCommAmt: 70_000,
};

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_STATE, ...parsed };
    if (parsed.p2PartnerGross === undefined && parsed.p2PartnerNet !== undefined) {
      merged.p2PartnerGross = Number(parsed.p2PartnerNet) + Number(merged.p2PartnerMpf || 0);
    }
    return merged;
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function getHouseholdNumbers() {
  const userMpf = calculateHKEmployeeMpf(state.p2UserGross);
  const partnerMpf = calculateHKEmployeeMpf(state.p2PartnerGross);
  state.p2Mpf = userMpf;
  state.p2PartnerMpf = partnerMpf;
  const userNet = Math.max(0, state.p2UserGross - userMpf);
  const partnerNet = Math.max(0, state.p2PartnerGross - partnerMpf);
  state.p2PartnerNet = partnerNet;
  const totalNet = userNet + partnerNet;
  const currentRent = state.p2IsRentingNow ? state.monthlyRent : 0;
  const monthlyIns = state.p2AnnualInsurance / 12;
  const monthlySavingsCapacity = Math.max(
    0,
    totalNet - currentRent - state.p2MonthlyLiving - state.p2MonthlyChildcare - monthlyIns - state.p2OtherDebt
  );
  return { userMpf, partnerMpf, userNet, partnerNet, totalNet, monthlyIns, monthlySavingsCapacity };
}

/* ==================== DOM BINDING ==================== */
function setVal(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.type === 'checkbox') {
    el.checked = Boolean(value);
  } else {
    if (el === document.activeElement && el.type === 'number') return;
    el.value = value;
  }
}

function syncInputsFromState() {
  // Unified shared sidebar (Page 1 & Page 2)
  state.p1TargetPrice = state.p2NewPrice;
  state.p2InterestRate = state.p1InterestRate;
  state.p2LoanYears = state.p1LoanYears;
  state.p2NewCommPct = state.p1NewCommission ? 1 : 0;
  state.p2OldCommPct = state.p1OldCommission ? 1 : 0;

  if (!state.p1NewRenovation) {
    state.p1NewRenoCost = 0;
  }
  if (!state.p1OldRenovation) {
    state.p1OldRenoCost = 0;
  }
  state.p2OldRenoCost = state.p1OldRenoCost;

  setVal('shared-rent', state.monthlyRent);
  setVal('shared-savings', state.familySavings);
  setVal('shared-rate', state.p1InterestRate);
  setVal('shared-years', String(state.p1LoanYears));

  const p1DpPct = Number((state.p1DownPaymentRatio * 100).toFixed(1));
  setVal('p1-dp-ratio', p1DpPct);
  const p1DpHint = document.getElementById('p1-dp-ratio-hint');
  if (p1DpHint) {
    const ltvPct = Number((100 - p1DpPct).toFixed(1));
    p1DpHint.textContent = `借 ${ltvPct}% · ${ltvPct > 70 ? '需按保' : '免按保'}`;
  }
  setVal('p1-invest', state.p1InvestToggle);
  setVal('p1-invest-rate', state.p1InvestRate);
  setVal('p1-new-comm', state.p1NewCommission);
  setVal('p1-old-comm', state.p1OldCommission);
  setVal('p1-new-reno', state.p1NewRenovation);
  setVal('p1-old-reno', state.p1OldRenovation);
  setVal('p1-old-reno-cost', state.p1OldRenoCost);
  setVal('p1-new-reno-cost', state.p1NewRenoCost);
  document.getElementById('p1-new-reno-cost').disabled = !state.p1NewRenovation;
  document.getElementById('p1-old-reno-cost').disabled = !state.p1OldRenovation;
  setVal('p1-prop-growth', state.p1PropGrowth);
  setVal('p1-rent-growth', state.p1RentGrowth);
  setVal('p1-maint', state.p1MonthlyMaint);
  setVal('p1-buffer', state.p1Buffer);

  document.getElementById('p1-invest-rate-wrap').style.display = state.p1InvestToggle ? 'block' : 'none';

  setVal('p2-new-price', state.p2NewPrice);
  setVal('p2-old-price', state.p2OldPrice);
  setVal('p2-auto-dp', state.p2AutoDp);
  setVal('p2-offplan', state.p2OffPlanMonths);
  setVal('p2-legal', state.p2LegalFee);
  const hh = getHouseholdNumbers();
  setVal('p2-user-gross', state.p2UserGross);
  setVal('p2-mpf', hh.userMpf);
  setVal('p2-partner-gross', state.p2PartnerGross);
  setVal('p2-partner-mpf', hh.partnerMpf);
  setVal('p2-is-renting', state.p2IsRentingNow);
  setVal('p2-living', state.p2MonthlyLiving);
  setVal('p2-childcare', state.p2MonthlyChildcare);
  setVal('p2-insurance', state.p2AnnualInsurance);
  setVal('p2-rebate', state.p2NewRebatePct);
  setVal('p2-fire', state.p2FireRate);
  setVal('p2-mip-rate', state.p2MipRatePct);
  setVal('p2-mip-mode', state.p2MipMode);
  setVal('p2-other-debt', state.p2OtherDebt);

  setVal('p2-user-net', hh.userNet);
  setVal('p2-partner-net', hh.partnerNet);
  setVal('p2-total-income', hh.totalNet);
  document.getElementById('p2-ins-monthly').textContent = `約 ${formatHKD(hh.monthlyIns)} / 月`;

  // Page 4: HSBC Mortgage Calculator
  setVal('hsbc-price', state.hsbcPrice);
  setVal('hsbc-first-time', state.hsbcFirstTime);
  setVal('hsbc-mip-option', state.hsbcMipOption);
  setVal('hsbc-loan-pct', state.hsbcLoanPct);
  setVal('hsbc-loan-amt', state.hsbcLoanAmt);
  setVal('hsbc-rate', state.hsbcRate);
  setVal('hsbc-years', state.hsbcYears);
  setVal('hsbc-legal', state.hsbcLegalFee);
  setVal('hsbc-comm-pct', state.hsbcCommPct);
  setVal('hsbc-comm-amt', state.hsbcCommAmt);

  document.getElementById('hsbc-loan-pct-wrap').style.display = state.hsbcLoanMode === 'percent' ? 'block' : 'none';
  document.getElementById('hsbc-loan-amt-wrap').style.display = state.hsbcLoanMode === 'amount' ? 'block' : 'none';
  document.getElementById('hsbc-comm-pct-wrap').style.display = state.hsbcCommMode === 'percent' ? 'block' : 'none';
  document.getElementById('hsbc-comm-amt-wrap').style.display = state.hsbcCommMode === 'amount' ? 'block' : 'none';

  document.querySelectorAll('#hsbc-loan-mode button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === state.hsbcLoanMode);
  });
  document.querySelectorAll('#hsbc-comm-mode button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === state.hsbcCommMode);
  });
}

function bindInput(id, key, parser = Number, onAfter = null) {
  const el = document.getElementById(id);
  if (!el) return;
  const handler = () => {
    if (el.type === 'checkbox') {
      state[key] = el.checked;
    } else {
      const parsed = parser(el.value);
      state[key] = parser === Number && Number.isNaN(parsed) ? 0 : parsed;
    }
    if (onAfter) onAfter();
    saveState();
    syncInputsFromState();
    renderAll();
  };
  if (el.type === 'checkbox' || el.tagName === 'SELECT') {
    el.addEventListener('change', handler);
  } else {
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  }
}

function setupEventListeners() {
  // Tabs
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Reset
  document.getElementById('btn-reset').addEventListener('click', () => {
    state = { ...DEFAULT_STATE };
    saveState();
    syncInputsFromState();
    renderAll();
  });

  // Shared Sidebar bindings (Page 1 & Page 2)
  bindInput('shared-rent', 'monthlyRent');
  bindInput('shared-savings', 'familySavings');
  bindInput('shared-rate', 'p1InterestRate', Number, () => {
    state.p2InterestRate = state.p1InterestRate;
  });
  bindInput('shared-years', 'p1LoanYears', Number, () => {
    state.p2LoanYears = state.p1LoanYears;
  });

  bindInput('p2-new-price', 'p2NewPrice', Number, () => {
    state.p1TargetPrice = state.p2NewPrice;
  });
  bindInput('p2-old-price', 'p2OldPrice');
  bindInput(
    'p1-dp-ratio',
    'p1DownPaymentRatio',
    (v) => {
      const pct = Number(v);
      if (Number.isNaN(pct)) return 0.1;
      return Math.min(0.9, Math.max(0.1, pct / 100));
    },
    () => {
      if (document.getElementById('page2')?.classList.contains('active')) {
        state.p2AutoDp = false;
      }
    }
  );
  bindInput('p1-invest', 'p1InvestToggle');
  bindInput('p1-invest-rate', 'p1InvestRate');
  bindInput('p1-new-comm', 'p1NewCommission', Boolean, () => {
    state.p2NewCommPct = state.p1NewCommission ? 1 : 0;
  });
  bindInput('p1-old-comm', 'p1OldCommission', Boolean, () => {
    state.p2OldCommPct = state.p1OldCommission ? 1 : 0;
  });
  bindInput('p1-new-reno', 'p1NewRenovation', Boolean, () => {
    state.p1NewRenoCost = state.p1NewRenovation ? (state.p1NewRenoCost || 150_000) : 0;
  });
  bindInput('p1-old-reno', 'p1OldRenovation', Boolean, () => {
    state.p1OldRenoCost = state.p1OldRenovation ? (state.p1OldRenoCost || 300_000) : 0;
    state.p2OldRenoCost = state.p1OldRenoCost;
  });
  bindInput('p1-old-reno-cost', 'p1OldRenoCost', Number, () => {
    state.p2OldRenoCost = state.p1OldRenoCost;
  });
  bindInput('p1-new-reno-cost', 'p1NewRenoCost');
  bindInput('p1-prop-growth', 'p1PropGrowth');
  bindInput('p1-rent-growth', 'p1RentGrowth');
  bindInput('p1-maint', 'p1MonthlyMaint');
  bindInput('p1-buffer', 'p1Buffer');

  // Page 1 ladder mode buttons
  document.querySelectorAll('#p1-ladder-mode button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p1LadderMode = btn.dataset.dp;
      document.querySelectorAll('#p1-ladder-mode button').forEach((b) => b.classList.toggle('active', b === btn));
      saveState();
      renderPage1();
    });
  });

  bindInput('p2-auto-dp', 'p2AutoDp');
  bindInput('p2-offplan', 'p2OffPlanMonths');
  bindInput('p2-legal', 'p2LegalFee');
  bindInput('p2-user-gross', 'p2UserGross');
  bindInput('p2-partner-gross', 'p2PartnerGross');
  bindInput('p2-is-renting', 'p2IsRentingNow');
  bindInput('p2-living', 'p2MonthlyLiving');
  bindInput('p2-childcare', 'p2MonthlyChildcare');
  bindInput('p2-insurance', 'p2AnnualInsurance');
  bindInput('p2-rebate', 'p2NewRebatePct');
  bindInput('p2-fire', 'p2FireRate');
  bindInput('p2-mip-mode', 'p2MipMode', String);
  bindInput('p2-other-debt', 'p2OtherDebt');

  // Page 2 focus toggle
  document.querySelectorAll('#p2-focus-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p2Focus = btn.dataset.focus;
      document.querySelectorAll('#p2-focus-toggle button').forEach((b) => b.classList.toggle('active', b === btn));
      saveState();
      renderPage2();
      checkDownPaymentWarning();
    });
  });

  // Page 4: HSBC Mortgage Calculator bindings
  bindInput('hsbc-price', 'hsbcPrice');
  bindInput('hsbc-first-time', 'hsbcFirstTime');
  bindInput('hsbc-mip-option', 'hsbcMipOption', String);
  bindInput('hsbc-loan-pct', 'hsbcLoanPct');
  bindInput('hsbc-loan-amt', 'hsbcLoanAmt');
  bindInput('hsbc-rate', 'hsbcRate');
  bindInput('hsbc-years', 'hsbcYears');
  bindInput('hsbc-legal', 'hsbcLegalFee');
  bindInput('hsbc-comm-pct', 'hsbcCommPct');
  bindInput('hsbc-comm-amt', 'hsbcCommAmt');

  document.querySelectorAll('#hsbc-loan-mode button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === 'amount' && state.hsbcLoanMode === 'percent') {
        state.hsbcLoanAmt = Math.round(state.hsbcPrice * (state.hsbcLoanPct / 100));
      } else if (nextMode === 'percent' && state.hsbcLoanMode === 'amount' && state.hsbcPrice > 0) {
        state.hsbcLoanPct = Math.min(90, Math.max(10, Math.round((state.hsbcLoanAmt / state.hsbcPrice) * 100)));
      }
      state.hsbcLoanMode = nextMode;
      saveState();
      syncInputsFromState();
      renderPage4();
    });
  });

  document.querySelectorAll('#hsbc-comm-mode button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === 'amount' && state.hsbcCommMode === 'percent') {
        state.hsbcCommAmt = Math.round(state.hsbcPrice * (state.hsbcCommPct / 100));
      } else if (nextMode === 'percent' && state.hsbcCommMode === 'amount' && state.hsbcPrice > 0) {
        state.hsbcCommPct = Number(((state.hsbcCommAmt / state.hsbcPrice) * 100).toFixed(2));
      }
      state.hsbcCommMode = nextMode;
      saveState();
      syncInputsFromState();
      renderPage4();
    });
  });

  // Trigger downpayment warning popup on change (finished editing / select change)
  [
    'shared-savings',
    'p1-dp-ratio',
    'p2-new-price',
    'p2-old-price',
    'p2-auto-dp',
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => checkDownPaymentWarning());
    }
  });

  // Modal close handlers
  const modal = document.getElementById('dp-warning-modal');
  document.getElementById('dp-warning-close').addEventListener('click', closeWarningModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeWarningModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeWarningModal();
  });
}

let lastWarningSignature = '';

function closeWarningModal() {
  const modal = document.getElementById('dp-warning-modal');
  if (modal) modal.hidden = true;
}

function showDownPaymentWarning({ contextLabel, price, dpRatio, requiredDp, savings }) {
  const deficit = requiredDp - savings;
  const sig = `${contextLabel}|${price}|${dpRatio.toFixed(4)}|${savings}`;
  if (sig === lastWarningSignature) return;
  lastWarningSignature = sig;

  const body = document.getElementById('dp-warning-body');
  body.innerHTML = `
    <p style="margin:0;">您的現有儲蓄不足以支付<strong>${contextLabel}</strong>的預算首期（未計印花稅、律師費、佣金及裝修等雜費）：</p>
    <div class="modal-summary">
      <div class="modal-summary-row">
        <span>目標樓價（首期 ${Math.round(dpRatio * 100)}%）</span>
        <strong class="num">${formatHKD(price)}</strong>
      </div>
      <div class="modal-summary-row">
        <span>預算首期金額</span>
        <strong class="num">${formatHKD(requiredDp)}</strong>
      </div>
      <div class="modal-summary-row">
        <span>現有儲蓄</span>
        <strong class="num">${formatHKD(savings)}</strong>
      </div>
      <div class="modal-summary-row deficit">
        <span>首期尚欠金額</span>
        <span class="num">${formatHKD(deficit)}</span>
      </div>
    </div>
    <p style="margin:0;font-size:0.83rem;">建議考慮調低預算首期成數（如申請按揭保險）、調整目標樓價，或先繼續累積儲蓄。</p>
  `;

  const modal = document.getElementById('dp-warning-modal');
  modal.hidden = false;
  document.getElementById('dp-warning-close').focus();
}

function checkDownPaymentWarning() {
  const activeTab = document.querySelector('.page-section.active')?.id || 'page1';
  const savings = Number(state.familySavings) || 0;

  if (activeTab === 'page1') {
    const price = Number(state.p1TargetPrice) || 0;
    const dpRatio = Number(state.p1DownPaymentRatio) || 0;
    const requiredDp = price * dpRatio;
    if (requiredDp > 0 && savings < requiredDp) {
      showDownPaymentWarning({
        contextLabel: 'Page 1 目標物業',
        price,
        dpRatio,
        requiredDp,
        savings,
      });
    } else {
      lastWarningSignature = '';
    }
    return;
  }

  if (activeTab === 'page2') {
    const isNew = state.p2Focus === 'new';
    const base = getPage2BaseParams(state.p2Focus);
    const dpRatio = state.p2AutoDp
      ? findBestMortgagePlan(base).recommended.downPaymentRatio
      : state.p1DownPaymentRatio;
    const requiredDp = base.price * dpRatio;
    if (requiredDp > 0 && savings < requiredDp) {
      showDownPaymentWarning({
        contextLabel: `Page 2 目標${isNew ? '新樓' : '舊樓'}`,
        price: base.price,
        dpRatio,
        requiredDp,
        savings,
      });
    } else {
      lastWarningSignature = '';
    }
  }
}

function switchTab(tabId) {
  document.querySelectorAll('.nav-tab').forEach((b) => {
    const active = b.dataset.tab === tabId;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.page-section').forEach((s) => {
    s.classList.toggle('active', s.id === tabId);
  });
  const p12Wrap = document.getElementById('p12-workspace');
  if (p12Wrap) {
    p12Wrap.style.display = tabId === 'page1' || tabId === 'page2' ? '' : 'none';
  }
  if (window.location.hash !== `#${tabId}`) {
    history.replaceState(null, '', `#${tabId}`);
  }
  renderAll();
}

/* ==================== RENDER PAGE 1 ==================== */
function renderPage1() {
  const hh = getHouseholdNumbers();
  const simParams = {
    targetPrice: state.p1TargetPrice,
    downPaymentRatio: state.p1DownPaymentRatio,
    monthlyRent: state.monthlyRent,
    investSavings: state.p1InvestToggle,
    investReturnRate: state.p1InvestRate / 100,
    annualInterestRate: state.p1InterestRate / 100,
    loanYears: state.p1LoanYears,
    horizonYears: 20,
    propertyGrowthRate: state.p1PropGrowth / 100,
    rentGrowthRate: state.p1RentGrowth / 100,
    monthlyMaintenance: state.p1MonthlyMaint,
    legalFee: state.p2LegalFee,
    fireInsuranceRate: state.p2FireRate,
    newCommission: state.p1NewCommission,
    oldCommission: state.p1OldCommission,
    newRenovation: state.p1NewRenovation,
    oldRenovation: state.p1OldRenovation,
    newRenovationCost: state.p1NewRenoCost,
    oldRenovationCost: state.p1OldRenoCost,
    mipRate: null,
    newRebateRate: state.p2NewRebatePct / 100,
  };

  const sim = simulateRentVsBuy(simParams);
  const threshold = analyzeRentVsBuyThresholds(simParams);
  const savingsRec = recommendPriceBySavings({
    currentSavings: state.familySavings,
    householdIncome: hh.totalNet,
    otherMonthlyDebt: state.p2OtherDebt,
    monthlyRent: state.monthlyRent,
    monthlyLiving: state.p2MonthlyLiving,
    monthlyChildcare: state.p2MonthlyChildcare,
    annualInsurance: state.p2AnnualInsurance,
    monthlyMaintenance: state.p1MonthlyMaint,
    downPaymentRatio: state.p1DownPaymentRatio,
    safetyBuffer: state.p1Buffer,
    annualInterestRate: state.p1InterestRate / 100,
    loanYears: state.p1LoanYears,
    legalFee: state.p2LegalFee,
    fireInsuranceRate: state.p2FireRate,
    newCommission: state.p1NewCommission,
    oldCommission: state.p1OldCommission,
    newRenovation: state.p1NewRenovation,
    oldRenovation: state.p1OldRenovation,
    newRenovationCost: state.p1NewRenoCost,
    oldRenovationCost: state.p1OldRenoCost,
    mipRate: null,
  });

  const ladderDp =
    state.p1LadderMode === 'selected' ? state.p1DownPaymentRatio : Number(state.p1LadderMode);

  const ladder = buildSavingsLadder({
    currentSavings: state.familySavings,
    monthlySavingsCapacity: hh.monthlySavingsCapacity,
    downPaymentRatio: ladderDp,
    legalFee: state.p2LegalFee,
    fireInsuranceRate: state.p2FireRate,
    newCommission: state.p1NewCommission,
    oldCommission: state.p1OldCommission,
    newRenovation: state.p1NewRenovation,
    oldRenovation: state.p1OldRenovation,
    newRenovationCost: state.p1NewRenoCost,
    oldRenovationCost: state.p1OldRenoCost,
    safetyBuffer: state.p1Buffer,
  });

  // Highest price currently unlocked in ladder
  const maxNewUnlocked = [...ladder].reverse().find((r) => r.newReady)?.price || 0;
  const maxOldUnlocked = [...ladder].reverse().find((r) => r.oldReady)?.price || 0;

  const newBE = sim.newProp.breakevenYear;
  const oldBE = sim.oldProp.breakevenYear;
  const newUpfrontTotal = sim.newProp.upfront.total + state.p1Buffer;
  const oldUpfrontTotal = sim.oldProp.upfront.total + state.p1Buffer;
  const newReadyNow = state.familySavings >= newUpfrontTotal;
  const oldReadyNow = state.familySavings >= oldUpfrontTotal;
  const anyReadyNow = newReadyNow || oldReadyNow;

  // Verdict Banner: Strictly separate "儲蓄能力 (買唔買得起)" vs "財務明智度 (應租定應買)"
  const verdictEl = document.getElementById('p1-verdict');
  const wiseToBuy = threshold.isBuyingNewWise || threshold.isBuyingOldWise;
  const sunkParityPmt = threshold.sunkParity.monthlyPayment;
  const newY10 = threshold.zeroRent10Y.newProp;
  const oldY10 = threshold.zeroRent10Y.oldProp;

  const savingsPill = anyReadyNow
    ? `<span class="verdict-badge badge-info">儲蓄能力：已達入市門檻${newReadyNow && !oldReadyNow ? '（僅新樓）' : ''}</span>`
    : `<span class="verdict-badge badge-danger">儲蓄能力：尚欠 ${formatHKD(Math.min(newUpfrontTotal, oldUpfrontTotal) - state.familySavings)}</span>`;

  let statusClass = 'status-tight';
  let decisionPill = '';
  let headline = '';
  let detail = '';

  if (wiseToBuy && anyReadyNow) {
    statusClass = 'status-affordable';
    decisionPill = `<span class="verdict-badge badge-success">財務建議：轉租為買具優勢 ✓</span>`;
    headline = `儲蓄達標，且以月租 ${formatHKD(state.monthlyRent)} 計，長線持有目標物業比繼續租樓更划算`;
  } else if (wiseToBuy && !anyReadyNow) {
    statusClass = 'status-tight';
    decisionPill = `<span class="verdict-badge badge-warning">財務建議：買樓較划算 · 先累積儲蓄</span>`;
    headline = `財務模型偏向轉租為買，但現有儲蓄距離 ${formatWan(state.p1TargetPrice)} 前期開支仍欠 ${formatHKD(newUpfrontTotal - state.familySavings)}`;
  } else if (!wiseToBuy && anyReadyNow) {
    statusClass = 'status-tight';
    decisionPill = `<span class="verdict-badge badge-warning">財務建議：有能力買，但現時「繼續租樓」更明智</span>`;
    headline = `儲蓄雖足夠入市 ${formatWan(state.p1TargetPrice)}，但現時月供 ${formatHKD(newY10.monthlyPayment)} 相比月租 ${formatHKD(state.monthlyRent)} 仍偏貴`;
  } else {
    statusClass = 'status-unaffordable';
    decisionPill = `<span class="verdict-badge badge-danger">財務建議：繼續租樓更有利 · 同時儲蓄</span>`;
    headline = `現時繼續租樓（${formatHKD(state.monthlyRent)}/月）財務壓力更低，建議邊租邊儲蓄`;
  }

  const beTextNew = newBE ? `約第 ${newBE} 年` : '超過 20 年';
  const beTextOld = oldBE ? `約第 ${oldBE} 年` : '超過 20 年';
  const sunkDiff = newY10.sunkMonthlyCost - state.monthlyRent;
  detail = `目前目標新樓每月沉沒成本（首月利息 + 管理費）約 <strong>${formatHKD(newY10.sunkMonthlyCost)}</strong>（${
    sunkDiff > 0 ? `比月租貴 ${formatHKD(sunkDiff)}` : `比月租平 ${formatHKD(Math.abs(sunkDiff))}`
  }）；在<strong>租金不加（0% 升幅）的 10 年對比</strong>下，買新樓淨資產比繼續租樓${
    newY10.buyAdvantage >= 0
      ? `多 <strong>${formatHKD(newY10.buyAdvantage)}</strong>`
      : `少 <strong>${formatHKD(Math.abs(newY10.buyAdvantage))}</strong>`
  }。當月供回落至約 <strong>${formatHKD(sunkParityPmt)}</strong> 以下（息+管理費 ≤ 月租），轉租為買才具明顯防守力。`;

  verdictEl.className = `verdict-banner ${statusClass}`;
  verdictEl.innerHTML = `
    <div class="verdict-top">
      <div>
        <div class="badge-row">${savingsPill}${decisionPill}</div>
        <h2 class="verdict-headline">${headline}</h2>
        <p class="verdict-detail">${detail}</p>
      </div>
    </div>
  `;

  // KPIs
  const kpisEl = document.getElementById('p1-kpis');
  kpisEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">「息平過租」月供轉捩點</div>
      <div class="kpi-value num text-primary">${sunkParityPmt > 0 ? `${formatHKD(sunkParityPmt)} / 月` : '不適用'}</div>
      <div class="kpi-sub">對應樓價約 ${formatWan(threshold.sunkParity.price)}（利息+管理費 ≤ 月租）</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">新樓轉租為買平衡點</div>
      <div class="kpi-value num ${newBE && newBE <= 8 ? 'text-success' : 'text-primary'}">${beTextNew}</div>
      <div class="kpi-sub">首月利息 ${formatHKD(sim.newProp.firstMonthInterest)} + 管理費 ${formatHKD(state.p1MonthlyMaint)} vs 月租 ${formatHKD(state.monthlyRent)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">現有儲蓄可買最高新樓</div>
      <div class="kpi-value num text-success">${maxNewUnlocked ? formatWan(maxNewUnlocked) : '< $400萬'}</div>
      <div class="kpi-sub">按 ${Math.round(ladderDp * 100)}% 首期 + 雜費 + ${formatWan(state.p1Buffer)} 應急計</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">現有儲蓄可買最高舊樓</div>
      <div class="kpi-value num text-primary">${maxOldUnlocked ? formatWan(maxOldUnlocked) : '< $400萬'}</div>
      <div class="kpi-sub">${state.p1OldCommission ? '含1%佣金' : '免佣金'} · ${state.p1OldRenovation ? `舊樓裝修 ${formatWan(state.p1OldRenoCost)}` : '無額外裝修'}</div>
    </div>
  `;

  // Recommended Entry Price Based on Current Savings + Household Income + Sunk Cost < Rent
  const renderRecBox = (label, badgeClass, cardClass, rec, rec90) => {
    if (!rec.affordable) {
      return `
        <div class="compare-card ${cardClass}">
          <div class="card-header" style="margin-bottom:8px;">
            <span class="verdict-badge ${badgeClass}">${label}</span>
            <span class="verdict-badge badge-danger">暫未達標（${rec.bindingConstraint}）</span>
          </div>
          <p class="text-muted" style="font-size:0.86rem;margin:8px 0;">
            綜合現有儲蓄 ${formatHKD(state.familySavings)}、家庭總入息 ${formatHKD(hh.totalNet)} 及「消耗成本低於月租 ${formatHKD(state.monthlyRent)}」條件，暫未能找到合適的 $100萬 以上入市價位。
          </p>
        </div>
      `;
    }
    const buildSunkTooltip = (item) => `
      <span class="info-tooltip-wrap" tabindex="0" aria-label="查看消耗成本組成明細">
        <span class="info-tooltip-icon">?</span>
        <div class="info-tooltip-box" role="tooltip">
          <div class="info-tooltip-title">每月消耗成本組成</div>
          <div class="info-tooltip-row"><span>基本按揭首月利息</span><span class="num">${formatHKD(item.baseLoanInterest)}</span></div>
          ${item.needsMip ? `<div class="info-tooltip-row"><span>按揭保險費首月息 <small>(按保 ${formatHKD(item.mipPremium)})</small></span><span class="num">+ ${formatHKD(item.mipLoanInterest)}</span></div>` : ''}
          <div class="info-tooltip-row"><span>管理費及差餉</span><span class="num">+ ${formatHKD(item.monthlyMaintenance)}</span></div>
          <div class="info-tooltip-row info-tooltip-total"><span>合計</span><span class="num">${formatHKD(item.monthlySunkCost)}</span></div>
        </div>
      </span>
    `;

    const alt90Note =
      state.p1DownPaymentRatio > 0.1 && rec90.affordable
        ? `<li><span>參考：改做 9 成按揭（消耗成本亦 &lt; 月租）</span><span class="num">${formatWan(rec90.recommendedPrice)}（月供 ${formatHKD(rec90.monthlyPayment)} · 消耗 ${formatHKD(rec90.monthlySunkCost)}${buildSunkTooltip(rec90)}）</span></li>`
        : '';

    const sunkLabel = rec.needsMip
      ? '消耗成本（息+按揭保險費+管理費）'
      : '消耗成本（息+管理費）';
    const interestDetail = rec.needsMip
      ? `首月息(含按揭保險費) ${formatHKD(rec.firstMonthInterest)} + 管理費 ${formatHKD(state.p1MonthlyMaint)}`
      : `首月息 ${formatHKD(rec.firstMonthInterest)} + 管理費 ${formatHKD(state.p1MonthlyMaint)}`;

    return `
      <div class="compare-card ${cardClass}">
        <div class="card-header" style="margin-bottom:8px;">
          <span class="verdict-badge ${badgeClass}">${label}</span>
          <span class="verdict-badge badge-success">推薦按揭成數 ${rec.ltvPercent}%</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;align-items:end;margin:6px 0 12px;padding:10px 12px;background:var(--bg);border-radius:10px;">
          <div>
            <div style="font-size:0.75rem;color:var(--text-muted);">最高建議入市價位</div>
            <div class="num" style="font-size:1.35rem;font-weight:800;color:var(--primary);">${formatWan(rec.recommendedPrice)}</div>
          </div>
          <div>
            <div style="font-size:0.75rem;color:var(--text-muted);">該價位每月供款</div>
            <div class="num" style="font-size:1.1rem;font-weight:700;color:var(--text);">${formatHKD(rec.monthlyPayment)}</div>
          </div>
          <div>
            <div style="font-size:0.75rem;color:var(--text-muted);">${sunkLabel}</div>
            <div class="num sunk-cost-val" style="font-size:1.1rem;font-weight:700;color:var(--success);">${formatHKD(rec.monthlySunkCost)}${buildSunkTooltip(rec)}</div>
          </div>
        </div>
        <div style="font-size:0.78rem;color:var(--warning);font-weight:600;margin:-4px 0 10px;">
          ⚠️ 此為最高建議價位：一旦超出 ${formatWan(rec.recommendedPrice)}，每月消耗成本將高於租金 ${formatHKD(state.monthlyRent)}（或超出儲蓄／入息負荷）。
        </div>
        <ul class="breakdown-list">
          <li><span>推薦的按揭成數</span><strong class="num" style="color:var(--primary)">${rec.ltvPercent}% 按揭（首期 ${rec.downPaymentPercent}% · ${rec.needsMip ? '需按保' : '免按保'}）</strong></li>
          <li><span>消耗成本 vs 現時月租 (${formatHKD(state.monthlyRent)})</span><strong class="num" style="color:var(--success)">每月慳 ${formatHKD(rec.sunkSavingsVsRent)}（${interestDetail}）</strong></li>
          <li><span>家庭總入息 DSR / 入伙後月盈餘</span><strong class="num" style="color:var(--success)">${rec.dsrPercent}% ✓ · 盈餘 ${formatHKD(rec.postMoveInSurplus)}/月</strong></li>
          <li class="total-line"><span>前期總現金開支</span><strong class="num" style="color:var(--primary)">${formatHKD(rec.upfrontTotal)}</strong></li>
          <li><span style="padding-left:12px;color:var(--text-muted);">└ 首期 (${rec.downPaymentPercent}%)</span><span class="num">${formatHKD(rec.downPayment)}</span></li>
          <li><span style="padding-left:12px;color:var(--text-muted);">└ 從價印花稅 (AVD)</span><span class="num">${formatHKD(rec.stampDuty)}</span></li>
          <li><span style="padding-left:12px;color:var(--text-muted);">└ 律師費</span><span class="num">${formatHKD(rec.legalFee)}</span></li>
          <li><span style="padding-left:12px;color:var(--text-muted);">└ 火險</span><span class="num">${formatHKD(rec.fireInsurance)}</span></li>
          ${rec.commission > 0 ? `<li><span style="padding-left:12px;color:var(--text-muted);">└ 地產經紀佣金 (1%)</span><span class="num">${formatHKD(rec.commission)}</span></li>` : ''}
          ${rec.renovationCost > 0 ? `<li><span style="padding-left:12px;color:var(--text-muted);">└ 額外裝修預算</span><span class="num">${formatHKD(rec.renovationCost)}</span></li>` : ''}
          <li><span>買入後餘下儲蓄</span><strong class="num" style="color:var(--success)">${formatHKD(rec.remainingSavings)}</strong></li>
          <li><span>推薦依據 / 主要限制</span><span class="num" style="font-size:0.8rem;">${rec.recommendationReason}（限制：${rec.bindingConstraint}）</span></li>
          ${alt90Note}
        </ul>
      </div>
    `;
  };

  document.getElementById('p1-savings-rec-card').innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">基於用家現有儲蓄建議的入市價位</h2>
        <p class="card-subtitle">綜合現有儲蓄 ${formatHKD(state.familySavings)}、家庭總入息 ${formatHKD(hh.totalNet)}、月租 ${formatHKD(state.monthlyRent)}、生活費 ${formatHKD(state.p2MonthlyLiving)}、育兒 ${formatHKD(state.p2MonthlyChildcare)} 及全年保費 ${formatHKD(state.p2AnnualInsurance)}，自動評估並推薦最合適按揭成數與入市價位</p>
      </div>
    </div>
    <div class="compare-grid">
      ${renderRecBox('建議買新樓價位', 'badge-info', 'new-card', savingsRec.newProp, savingsRec.newProp90)}
      ${renderRecBox('建議買舊樓價位', 'badge-info', 'old-card', savingsRec.oldProp, savingsRec.oldProp90)}
    </div>
  `;

  // Rent vs Buy Monthly Payment Threshold Card
  const fmtBe10 = (b) => {
    if (!b.reachable) return '現時假設下（如高投資回報 / 低樓價升幅）10 年內租樓全面佔優';
    if (b.alwaysBetter) return '現時假設下（0% 投資回報 + 樓價升值）10 年買樓普遍佔優，惟仍宜參考「息平過租」月供門檻';
    if (b.isMinimumPrice) return `需樓價達 ${formatWan(b.price)} 以上（月供 ${formatHKD(b.monthlyPayment)}）才因槓桿升值打和，風險較高`;
    return `月供 ≤ <strong>${formatHKD(b.monthlyPayment)}</strong>（對應樓價約 <strong>${formatWan(b.price)}</strong>）`;
  };

  document.getElementById('p1-threshold-card').innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">幾時應該租 vs 幾時應該買？— 月供轉捩點分析</h2>
        <p class="card-subtitle">比較「現時月租 ${formatHKD(state.monthlyRent)}」與「目標樓價月供 ${formatHKD(newY10.monthlyPayment)}」，判斷轉租為買的合理月供水平</p>
      </div>
    </div>
    <div class="compare-grid">
      <div class="callout info">
        <div style="font-weight:700;margin-bottom:6px;">📌 關鍵月供門檻（去到月供幾錢應轉租為買？）</div>
        <ul class="breakdown-list" style="margin-top:4px;">
          <li>
            <span>目前目標新樓月供</span>
            <strong class="num">${formatHKD(newY10.monthlyPayment)} / 月（比月租多付 ${formatHKD(newY10.monthlyPayment - state.monthlyRent)}）</strong>
          </li>
          <li>
            <span>①「息+管理費 ≤ 月租」防守門檻</span>
            <strong class="num" style="color:var(--primary)">月供 ≤ ${formatHKD(sunkParityPmt)}（約 ${formatWan(threshold.sunkParity.price)} 樓）</strong>
          </li>
          <li>
            <span>② 10年 0% 加租打和（新樓）</span>
            <span class="num">${fmtBe10(threshold.breakeven10YNew)}</span>
          </li>
          <li>
            <span>③ 10年 0% 加租打和（舊樓）</span>
            <span class="num">${fmtBe10(threshold.breakeven10YOld)}</span>
          </li>
        </ul>
      </div>
      <div class="callout ${wiseToBuy ? 'info' : 'warn'}">
        <div style="font-weight:700;margin-bottom:6px;">⚖️ 租定買決策準則</div>
        <ul style="margin:6px 0 0;padding-left:18px;font-size:0.84rem;line-height:1.65;">
          <li><strong>應該繼續租樓：</strong>當「首月利息 + 管理費 (${formatHKD(newY10.sunkMonthlyCost)})」高於月租 (${formatHKD(state.monthlyRent)})、預期短期內（&lt;5–7年）換樓／搬遷，或你懂得將首期與每月省下的差額作穩健投資。</li>
          <li><strong>應該考慮轉租為買：</strong>當月供跌近 <strong>${formatHKD(sunkParityPmt)}</strong> 以下（供息平過租）、計劃自住長線持有 10 年以上，且不願承受業主加租或被迫搬遷風險。</li>
          <li><strong>切記：</strong>「有能力買（儲蓄夠）」只代表具備入場券，<strong>不等於現在買就是最明智的財務決定</strong>。</li>
        </ul>
      </div>
    </div>
  `;

  // 10-Year Asset Comparison strictly under 0% Rent Growth (Table)
  const isZeroRentNew = state.p1ZeroRentType !== 'old';
  const activeZeroRent = isZeroRentNew ? newY10 : oldY10;
  const zeroRentRowsHtml = activeZeroRent.yearly
    .map((r) => {
      const highlight = r.year === 10 ? ' class="row-highlight"' : '';
      return `
        <tr${highlight}>
          <td><strong>第 ${r.year} 年</strong></td>
          <td class="num">${formatHKD(r.cumulativeRentPaid)}</td>
          <td class="num">${formatHKD(r.cumulativeBuySunkCost)}</td>
          <td class="num" style="color:var(--success);font-weight:600">${formatHKD(r.renterNetWorth)}</td>
          <td class="num" style="color:var(--primary);font-weight:600">${formatHKD(r.equityAtCost)}</td>
        </tr>
      `;
    })
    .join('');

  const zeroRentCard = document.getElementById('p1-zero-rent-10y');
  zeroRentCard.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">租金不加（0% 升幅）下的 10 年資產對比</h2>
        <p class="card-subtitle">假設未來 10 年月租維持 ${formatHKD(state.monthlyRent)} 不變（0% 加租），比較「${isZeroRentNew ? '買新樓' : '買舊樓'}（${formatWan(state.p1TargetPrice)}，月供 ${formatHKD(activeZeroRent.monthlyPayment)}）」與繼續租樓；${
          state.p1InvestToggle ? `租樓資金按年化 ${state.p1InvestRate}% 複息滾存` : '租樓資金不作投資（純現金儲蓄）'
        }</p>
      </div>
      <div class="segmented" id="p1-zero-rent-toggle">
        <button type="button" data-type="new" class="${isZeroRentNew ? 'active' : ''}">買新樓</button>
        <button type="button" data-type="old" class="${!isZeroRentNew ? 'active' : ''}">買舊樓</button>
      </div>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>持有年期</th>
            <th class="num">租樓累積純支出（有去無回）</th>
            <th class="num">買樓累積消耗成本（印花稅+利息+管理費差餉）</th>
            <th class="num">租樓手頭累積現金（本金+差額儲蓄）</th>
            <th class="num">買樓累積物業淨值（首期+已還本金）</th>
          </tr>
        </thead>
        <tbody>
          ${zeroRentRowsHtml}
        </tbody>
      </table>
    </div>
    <p class="text-muted" style="margin:10px 0 0;font-size:0.8rem;">
      註：「買樓累積物業淨值（首期+已還本金）」以樓價不變計算（已扣除按保費）；若同時計入樓價每年升幅 ${state.p1PropGrowth}% 及賣樓 1% 佣金，第 10 年預計物業淨值為 <strong>${formatHKD(activeZeroRent.buyerNetWorth)}</strong>（相比租樓 ${activeZeroRent.buyAdvantage >= 0 ? `多 ${formatHKD(activeZeroRent.buyAdvantage)}` : `少 ${formatHKD(Math.abs(activeZeroRent.buyAdvantage))}`}）。
    </p>
  `;

  zeroRentCard.querySelectorAll('#p1-zero-rent-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p1ZeroRentType = btn.dataset.type;
      saveState();
      renderPage1();
    });
  });

  // Chart subtitles
  document.getElementById('p1-rvb-sub').textContent =
    `目標樓價 ${formatWan(state.p1TargetPrice)} · ${Math.round(state.p1DownPaymentRatio * 100)}% 首期 · ${
      state.p1InvestToggle ? `租樓投資年回報 ${state.p1InvestRate}%` : '租樓現金無投資'
    }`;

  // Charts
  renderRentVsBuyChart('chart-rent-vs-buy', sim);
  renderSavingsLadderChart('chart-savings-ladder', ladder, state.familySavings);

  // Ladder Table
  document.getElementById('p1-ladder-sub').textContent =
    `以 ${Math.round(ladderDp * 100)}% 首期（借 ${Math.round((1 - ladderDp) * 100)}%）計算；估算月儲蓄能力 ${formatHKD(hh.monthlySavingsCapacity)}（連動 Page 2）`;

  const tbody = document.getElementById('p1-ladder-body');
  tbody.innerHTML = ladder
    .map((r) => {
      const isTarget = r.price === state.p1TargetPrice;
      const newStatus = r.newReady
        ? `<span class="verdict-badge badge-success">已達標 (+${formatHKD(Math.abs(r.newGap))})</span>`
        : `<span class="verdict-badge badge-danger">欠 ${formatHKD(r.newGap)}${r.newMonths ? ` · 約${r.newMonths}個月` : ''}</span>`;
      const oldStatus = r.oldReady
        ? `<span class="verdict-badge badge-success">已達標 (+${formatHKD(Math.abs(r.oldGap))})</span>`
        : `<span class="verdict-badge badge-danger">欠 ${formatHKD(r.oldGap)}${r.oldMonths ? ` · 約${r.oldMonths}個月` : ''}</span>`;

      return `
        <tr class="${isTarget ? 'highlight-row' : ''}">
          <td class="num"><strong>${formatWan(r.price)}</strong></td>
          <td class="num">${formatHKD(r.stampDuty)} <span style="color:var(--text-light)">(${(r.stampDutyRate * 100).toFixed(2)}%)</span></td>
          <td class="num">${formatHKD(r.downPayment)}</td>
          <td class="num"><strong>${formatHKD(r.newRequired)}</strong></td>
          <td class="num">${newStatus}</td>
          <td class="num"><strong>${formatHKD(r.oldRequired)}</strong></td>
          <td class="num">${oldStatus}</td>
        </tr>
      `;
    })
    .join('');
}

/* ==================== RENDER PAGE 2 ==================== */
function getPage2BaseParams(type) {
  const hh = getHouseholdNumbers();
  const isNew = type === 'new';
  return {
    propertyType: type,
    price: isNew ? state.p2NewPrice : state.p2OldPrice,
    legalFee: state.p2LegalFee,
    fireInsuranceRate: state.p2FireRate,
    commissionRate: (isNew ? state.p1NewCommission : state.p1OldCommission) ? 0.01 : 0,
    rebateRate: isNew ? state.p2NewRebatePct / 100 : 0,
    renovationCost: isNew
      ? state.p1NewRenovation
        ? state.p1NewRenoCost
        : 0
      : state.p1OldRenovation
      ? state.p1OldRenoCost
      : 0,
    mipRate: null,
    mipPaymentMode: state.p2MipMode,
    annualInterestRate: state.p1InterestRate / 100,
    loanYears: state.p1LoanYears,
    isRentingNow: state.p2IsRentingNow,
    monthlyRent: state.monthlyRent,
    monthlyLiving: state.p2MonthlyLiving,
    monthlyChildcare: state.p2MonthlyChildcare,
    annualInsurance: state.p2AnnualInsurance,
    includeInsuranceInCashflow: true,
    familySavings: state.familySavings,
    householdNetIncome: hh.totalNet,
    otherMonthlyDebt: state.p2OtherDebt,
    offPlanMonths: isNew ? state.p2OffPlanMonths : 0,
    minSafetyBuffer: state.p1Buffer,
  };
}

function renderCompareCard(title, badgeClass, cardClass, ev, strategyNote) {
  const dpPct = Math.round(ev.downPaymentRatio * 100);
  const ltvPct = Math.round(ev.ltv * 100);
  const statusBadge =
    ev.status === 'affordable'
      ? 'badge-success'
      : ev.status === 'tight'
      ? 'badge-warning'
      : 'badge-danger';

  const offPlanRow =
    ev.propertyType === 'new' && state.p2OffPlanMonths > 0
      ? `
        <li>
          <span>樓花期 (${state.p2OffPlanMonths}個月) 邊租邊供月淨流</span>
          <strong class="num" style="color:${ev.monthlyCashflowOffPlan >= 0 ? 'var(--success)' : 'var(--danger)'}">
            ${formatHKD(ev.monthlyCashflowOffPlan)} / 月
          </strong>
        </li>
        <li>
          <span>交樓時預計戶口餘額 (計入回佣)</span>
          <strong class="num" style="color:${ev.cashAtHandover >= state.p1Buffer ? 'var(--success)' : 'var(--warning)'}">
            ${formatHKD(ev.cashAtHandover)}
          </strong>
        </li>
      `
      : '';

  return `
    <div class="compare-card ${cardClass}">
      <div class="card-header" style="margin-bottom:10px;">
        <div>
          <span class="verdict-badge ${badgeClass}">${title}</span>
          <h3 style="margin:6px 0 0;font-size:1.15rem;" class="num">${formatHKD(ev.price)}</h3>
        </div>
        <span class="verdict-badge ${statusBadge}">${ev.statusLabel}</span>
      </div>

      <div class="callout ${ev.status === 'unaffordable' ? 'warn' : 'info'}" style="margin-bottom:12px;">
        <strong>${state.p2AutoDp ? '系統建議方案' : '手動設定方案'}：</strong>${strategyNote}
      </div>

      <ul class="breakdown-list">
        <li>
          <span>按揭成數 / 首期比例</span>
          <strong class="num">借 ${ltvPct}%（首期 ${dpPct}% · ${ev.mip.needsMip ? '需按保' : '免按保'}）</strong>
        </li>
        <li>
          <span>首期金額</span>
          <span class="num">${formatHKD(ev.upfront.downPayment)}</span>
        </li>
        <li>
          <span>從價印花稅 (${(ev.upfront.stampDutyRate * 100).toFixed(2)}%)</span>
          <span class="num">${formatHKD(ev.upfront.stampDuty)}</span>
        </li>
        <li>
          <span>律師費 + 火險${ev.upfront.commission > 0 ? ' + 經紀佣金' : ''}${ev.upfront.renovationCost > 0 ? ' + 舊樓裝修' : ''}</span>
          <span class="num">${formatHKD(ev.upfront.legalFee + ev.upfront.fireInsurance + ev.upfront.commission + ev.upfront.renovationCost)}</span>
        </li>
        ${ev.mip.needsMip ? `
        <li>
          <span>按揭保險費 (${
            state.p2MipMode === 'annual'
              ? `首年 ${(ev.mip.annualFirstRate * 100).toFixed(2)}% / 續保 ${(ev.mip.annualRenewalRate * 100).toFixed(2)}% · 每年自付`
              : `${(ev.mip.rate * 100).toFixed(2)}% · ${state.p2MipMode === 'finance' ? '加借分期' : '一筆過自付'}`
          })</span>
          <span class="num">${formatHKD(state.p2MipMode === 'annual' ? ev.mipAnnual : ev.mip.netPremium)}${state.p2MipMode === 'finance' ? ` (月供約 +${formatHKD(ev.monthlyMipPortion)})` : state.p2MipMode === 'annual' ? '/首年' : ''}</span>
        </li>` : ''}
        <li class="total-line">
          <span>總前期現金開支</span>
          <span class="num">${formatHKD(ev.upfront.total)}</span>
        </li>
        <li>
          <span>買後即時戶口餘額${ev.cashRebate > 0 ? ` (另回佣 +${formatHKD(ev.cashRebate)})` : ''}</span>
          <strong class="num" style="color:${ev.cashAfterUpfront >= 0 ? 'var(--success)' : 'var(--danger)'}">
            ${formatHKD(ev.cashAfterUpfront)}
          </strong>
        </li>
        <li>
          <span>每月按揭供款 (${state.p1LoanYears}年 · ${state.p1InterestRate}%)</span>
          <strong class="num" style="color:var(--primary)">${formatHKD(ev.monthlyPayment)} / 月</strong>
        </li>
        <li>
          <span>供款入息比率 (DSR ≤ 50%)</span>
          <strong class="num" style="color:${ev.passDsr ? 'var(--success)' : 'var(--danger)'}">
            ${(ev.dsr * 100).toFixed(1)}% ${ev.passDsr ? '✓' : '❌'} (最低月入要求 ${formatHKD(ev.minIncomeRequired)})
          </strong>
        </li>
        ${offPlanRow}
        <li>
          <span>入伙自住後每月淨盈餘</span>
          <strong class="num" style="color:${ev.monthlyCashflowPostMoveIn >= 5000 ? 'var(--success)' : 'var(--warning)'}">
            ${formatHKD(ev.monthlyCashflowPostMoveIn)} / 月
          </strong>
        </li>
      </ul>
    </div>
  `;
}

function renderPage2() {
  const hh = getHouseholdNumbers();
  const newBase = getPage2BaseParams('new');
  const oldBase = getPage2BaseParams('old');

  const newPlan = findBestMortgagePlan(newBase);
  const oldPlan = findBestMortgagePlan(oldBase);

  const manualDpPct = Number((state.p1DownPaymentRatio * 100).toFixed(1));
  const newEval = state.p2AutoDp
    ? newPlan.recommended
    : evaluateScenario({ ...newBase, downPaymentRatio: state.p1DownPaymentRatio });
  const oldEval = state.p2AutoDp
    ? oldPlan.recommended
    : evaluateScenario({ ...oldBase, downPaymentRatio: state.p1DownPaymentRatio });

  const newNote = state.p2AutoDp
    ? newPlan.strategyNote
    : `${newEval.statusLabel}（手動指定 ${manualDpPct}% 首期${newEval.reasons.length ? '：' + newEval.reasons.join('；') : ''}）`;
  const oldNote = state.p2AutoDp
    ? oldPlan.strategyNote
    : `${oldEval.statusLabel}（手動指定 ${manualDpPct}% 首期${oldEval.reasons.length ? '：' + oldEval.reasons.join('；') : ''}）`;

  // Recommended Price Ceiling for New & Old
  const newCeiling = findRecommendedPriceCeiling(newBase);
  const oldCeiling = findRecommendedPriceCeiling(oldBase);

  const ceilingBanner = document.getElementById('p2-ceiling-banner');
  ceilingBanner.className = `verdict-banner ${
    newCeiling.maxSafe > 0 || oldCeiling.maxSafe > 0 ? 'status-affordable' : 'status-tight'
  }`;
  ceilingBanner.innerHTML = `
    <div class="verdict-top">
      <div>
        <span class="verdict-badge badge-info">🎯 個人化置業預算建議（家庭可用月入 ${formatHKD(hh.totalNet)} · 儲蓄 ${formatHKD(state.familySavings)}）</span>
        <h2 class="verdict-headline">
          建議安全入市上限：新樓 <strong>${newCeiling.maxSafe ? formatWan(newCeiling.maxSafe) : '建議先儲蓄'}</strong> ／ 舊樓 <strong>${oldCeiling.maxSafe ? formatWan(oldCeiling.maxSafe) : '建議先儲蓄'}</strong>
        </h2>
        <p class="verdict-detail">
          ${newCeiling.maxStretch > newCeiling.maxSafe ? `新樓極限可伸展至 ${formatWan(newCeiling.maxStretch)}；` : ''}
          ${oldCeiling.maxStretch > oldCeiling.maxSafe ? `舊樓極限可伸展至 ${formatWan(oldCeiling.maxStretch)}；` : ''}
          若堅持<strong>免按保 7 成按揭（首期 30%）</strong>，目前儲蓄可安全買入約 ${newCeiling.maxNoMipSafe ? formatWan(newCeiling.maxNoMipSafe) : '$400萬以下'} 新樓。
          ${state.p2OffPlanMonths > 12 ? '<br/><strong style="color:var(--danger)">⚠️ 注意：新樓樓花期超過 12 個月，HKMC 按揭保險一般不批高成數即供按揭，系統已自動以 7 成按揭上限評估新樓。</strong>' : ''}
        </p>
      </div>
    </div>
  `;

  // Side-by-side comparison cards
  document.getElementById('p2-compare-cards').innerHTML =
    renderCompareCard('新樓目標分析', 'badge-info', 'new-card', newEval, newNote) +
    renderCompareCard('舊樓目標分析', 'badge-info', 'old-card', oldEval, oldNote);

  // Focus analysis (charts + callout + matrix)
  const focusIsNew = state.p2Focus === 'new';
  const focusEval = focusIsNew ? newEval : oldEval;
  const focusPlan = focusIsNew ? newPlan : oldPlan;
  const focusBase = focusIsNew ? newBase : oldBase;

  // Update auto-calculated MIP rate display in sidebar based on active tab
  const isPage1Active = document.getElementById('page1')?.classList.contains('active');
  let activeMipRate = 0;
  let mipHintText = '';
  if (isPage1Active) {
    const dpPct = Math.round(state.p1DownPaymentRatio * 100);
    const ltvPct = 100 - dpPct;
    const p1Mip = getHkmcMipRates({
      ltv: Math.max(0, 1 - state.p1DownPaymentRatio),
      loanYears: state.p1LoanYears,
      isFirstTime: true,
    });
    activeMipRate = state.p2MipMode === 'annual' ? p1Mip.annualFirstRate : p1Mip.singleRate;
    mipHintText = `依 ${dpPct}% 首期（借 ${ltvPct}% · ${state.p1LoanYears}年）`;
  } else {
    const dpPct = Math.round(focusEval.downPaymentRatio * 100);
    const ltvPct = Math.round(focusEval.ltv * 100);
    activeMipRate =
      state.p2MipMode === 'annual' ? focusEval.mip.annualFirstRate || 0 : focusEval.mip.rate || 0;
    mipHintText = state.p2AutoDp
      ? `依自動推薦 ${dpPct}% 首期（借 ${ltvPct}% · ${state.p1LoanYears}年）`
      : `依手動 ${dpPct}% 首期（借 ${ltvPct}% · ${state.p1LoanYears}年）`;
  }
  const activeMipRatePct = Number((activeMipRate * 100).toFixed(2));
  state.p2MipRatePct = activeMipRatePct;
  setVal('p2-mip-rate', activeMipRatePct);
  const mipHintEl = document.getElementById('p2-mip-rate-hint');
  if (mipHintEl) mipHintEl.textContent = mipHintText;

  // Compare 70% LTV vs 90% LTV total outlay difference (directly answering Excel note!)
  const ev70 = focusPlan.allOptions.find((o) => Math.abs(o.ltv - 0.7) < 0.01);
  const ev90 = focusPlan.allOptions.find((o) => Math.abs(o.ltv - 0.9) < 0.01);
  const focusCallout = document.getElementById('p2-focus-callout');
  if (ev70 && ev90) {
    const extraTotalCost = ev90.totalPropertyOutlay - ev70.totalPropertyOutlay;
    const cashSavedUpfront = ev70.upfront.total - ev90.upfront.total;
    focusCallout.innerHTML = `
      <strong>7 成按揭 vs 9 成按揭關鍵對比（${focusIsNew ? '新樓' : '舊樓'} ${formatWan(focusEval.price)}）：</strong>
      做 9 成按揭前期可少付 <strong>${formatHKD(cashSavedUpfront)}</strong> 現金，但全期總利息及按保開支會比借 7 成多出約 <strong>${formatHKD(extraTotalCost)}</strong>（每月供款相差 ${formatHKD(ev90.monthlyPayment - ev70.monthlyPayment)}）。
    `;
  } else {
    focusCallout.innerHTML = `
      <strong>按揭規則提示：</strong>${focusEval.maxRule.note}。
    `;
  }

  // Render Page 2 Charts
  renderCashflowChart('chart-cashflow', {
    income: hh.totalNet,
    rent: state.monthlyRent,
    living: state.p2MonthlyLiving,
    childcare: state.p2MonthlyChildcare,
    insurance: hh.monthlyIns,
    mortgage: focusEval.monthlyPayment,
    isRentingNow: state.p2IsRentingNow,
    offPlanMonths: focusIsNew ? state.p2OffPlanMonths : 0,
  });

  renderLtvComparisonChart('chart-ltv-compare', focusPlan.allOptions);

  // Render Affordability Matrix Table across prices
  document.getElementById('p2-matrix-title').textContent = state.p2AutoDp
    ? `不同樓價負擔能力矩陣 — ${focusIsNew ? '新樓' : '舊樓'}（自動推薦最佳按揭成數）`
    : `不同樓價負擔能力矩陣 — ${focusIsNew ? '新樓' : '舊樓'}（手動指定 ${manualDpPct}% 首期）`;

  const matrixPrices = [
    4_000_000, 4_500_000, 5_000_000, 5_500_000, 6_000_000,
    6_500_000, 7_000_000, 7_500_000, 8_000_000, 8_500_000, 9_000_000, 10_000_000,
  ];
  if (!matrixPrices.includes(focusBase.price) && focusBase.price > 0) {
    matrixPrices.push(focusBase.price);
    matrixPrices.sort((a, b) => a - b);
  }

  document.getElementById('p2-matrix-body').innerHTML = matrixPrices
    .map((price, idx) => {
      const r = state.p2AutoDp
        ? findBestMortgagePlan({ ...focusBase, price }).recommended
        : evaluateScenario({
            ...focusBase,
            price,
            downPaymentRatio: state.p1DownPaymentRatio,
          });
      const isSelected = price === focusBase.price;
      const badgeCls =
        r.status === 'affordable'
          ? 'badge-success'
          : r.status === 'tight'
          ? 'badge-warning'
          : 'badge-danger';
      const tooltipDirCls = idx < 3 ? ' tooltip-down' : '';

      const upfrontTooltip = `
        <span class="info-tooltip-wrap${tooltipDirCls}" tabindex="0" aria-label="查看前期總開支明細">
          <span class="info-tooltip-icon">?</span>
          <div class="info-tooltip-box" role="tooltip">
            <div class="info-tooltip-title">${formatWan(price)} 前期總開支明細</div>
            <div class="info-tooltip-row"><span>首期 (${Math.round(r.downPaymentRatio * 100)}%)</span><span class="num">${formatHKD(r.upfront.downPayment)}</span></div>
            <div class="info-tooltip-row"><span>從價印花稅 (AVD)</span><span class="num">+ ${formatHKD(r.upfront.stampDuty)}</span></div>
            <div class="info-tooltip-row"><span>律師費</span><span class="num">+ ${formatHKD(r.upfront.legalFee)}</span></div>
            <div class="info-tooltip-row"><span>火險</span><span class="num">+ ${formatHKD(r.upfront.fireInsurance)}</span></div>
            ${r.upfront.commission > 0 ? `<div class="info-tooltip-row"><span>地產經紀佣金</span><span class="num">+ ${formatHKD(r.upfront.commission)}</span></div>` : ''}
            ${r.upfront.renovationCost > 0 ? `<div class="info-tooltip-row"><span>額外裝修預算</span><span class="num">+ ${formatHKD(r.upfront.renovationCost)}</span></div>` : ''}
            ${r.upfront.mipUpfront > 0 ? `<div class="info-tooltip-row"><span>${state.p2MipMode === 'annual' ? '按保費（首年年繳）' : '按保費（一筆過自付）'}</span><span class="num">+ ${formatHKD(r.upfront.mipUpfront)}</span></div>` : ''}
            <div class="info-tooltip-row info-tooltip-total"><span>前期總開支</span><span class="num">${formatHKD(r.upfront.total)}</span></div>
          </div>
        </span>
      `;

      const balanceTooltip = `
        <span class="info-tooltip-wrap${tooltipDirCls}" tabindex="0" aria-label="查看買後餘額明細">
          <span class="info-tooltip-icon">?</span>
          <div class="info-tooltip-box" role="tooltip">
            <div class="info-tooltip-title">${formatWan(price)} 買後餘額計算</div>
            <div class="info-tooltip-row"><span>家庭現有儲蓄</span><span class="num">${formatHKD(focusBase.familySavings)}</span></div>
            <div class="info-tooltip-row"><span>前期總開支</span><span class="num">− ${formatHKD(r.upfront.total)}</span></div>
            <div class="info-tooltip-row info-tooltip-total" style="color:${r.cashAfterUpfront >= 0 ? '#4ade80' : '#f87171'}"><span>買後即時餘額</span><span class="num">${formatHKD(r.cashAfterUpfront)}</span></div>
            ${r.cashRebate > 0 || (focusIsNew && focusBase.offPlanMonths > 0) ? `<div class="info-tooltip-row" style="margin-top:4px;color:#94a3b8;font-size:0.72rem;"><span>交樓時預計結餘${r.cashRebate > 0 ? ` (含回贈 ${formatHKD(r.cashRebate)})` : ''}</span><span class="num">${formatHKD(r.cashAtHandover)}</span></div>` : ''}
          </div>
        </span>
      `;

      const paymentTooltip = `
        <span class="info-tooltip-wrap${tooltipDirCls}" tabindex="0" aria-label="查看每月供款明細">
          <span class="info-tooltip-icon">?</span>
          <div class="info-tooltip-box" role="tooltip">
            <div class="info-tooltip-title">${formatWan(price)} 每月供款明細</div>
            <div class="info-tooltip-row"><span>基本貸款 (${Math.round(r.ltv * 100)}%)</span><span class="num">${formatHKD(r.baseLoan)}</span></div>
            ${r.mipFinanced > 0 ? `<div class="info-tooltip-row"><span>加借按保費</span><span class="num">+ ${formatHKD(r.mipFinanced)}</span></div>` : ''}
            <div class="info-tooltip-row"><span>總貸款額</span><span class="num">${formatHKD(r.totalLoan)}</span></div>
            <div class="info-tooltip-row"><span>利率 / 年期</span><span class="num">${(focusBase.annualInterestRate * 100).toFixed(2)}% / ${focusBase.loanYears}年</span></div>
            <div class="info-tooltip-row"><span>首月本金 / 利息</span><span class="num">${formatHKD(r.firstMonthPrincipal)} / ${formatHKD(r.firstMonthInterest)}</span></div>
            ${r.monthlyMipPortion > 0 ? `<div class="info-tooltip-row"><span>其中按保分期</span><span class="num">${formatHKD(r.monthlyMipPortion)}/月</span></div>` : ''}
            <div class="info-tooltip-row info-tooltip-total"><span>每月總供款</span><span class="num">${formatHKD(r.monthlyPayment)}</span></div>
          </div>
        </span>
      `;

      const dsrTooltip = `
        <span class="info-tooltip-wrap${tooltipDirCls}" tabindex="0" aria-label="查看 DSR 計算明細">
          <span class="info-tooltip-icon">?</span>
          <div class="info-tooltip-box" role="tooltip">
            <div class="info-tooltip-title">${formatWan(price)} DSR 計算明細</div>
            <div class="info-tooltip-row"><span>每月按揭供款</span><span class="num">${formatHKD(r.monthlyPayment)}</span></div>
            ${focusBase.otherMonthlyDebt > 0 ? `<div class="info-tooltip-row"><span>其他每月債務</span><span class="num">+ ${formatHKD(focusBase.otherMonthlyDebt)}</span></div>` : ''}
            <div class="info-tooltip-row"><span>家庭可用總月入</span><span class="num">÷ ${formatHKD(focusBase.householdNetIncome)}</span></div>
            <div class="info-tooltip-row info-tooltip-total" style="color:${r.passDsr ? '#4ade80' : '#f87171'}"><span>DSR (${r.passDsr ? '≤ 50% 達標' : '> 50% 超標'})</span><span class="num">${(r.dsr * 100).toFixed(1)}%</span></div>
            <div class="info-tooltip-row" style="margin-top:4px;color:#94a3b8;font-size:0.72rem;"><span>50% 上限所需最低月入</span><span class="num">${formatHKD(r.minIncomeRequired)}</span></div>
          </div>
        </span>
      `;

      const savingsTooltip = `
        <span class="info-tooltip-wrap${tooltipDirCls}" tabindex="0" aria-label="查看入伙後月儲蓄計算明細">
          <span class="info-tooltip-icon">?</span>
          <div class="info-tooltip-box" role="tooltip">
            <div class="info-tooltip-title">${formatWan(price)} 入伙後月儲蓄明細</div>
            <div class="info-tooltip-row"><span>家庭可用總月入</span><span class="num">${formatHKD(focusBase.householdNetIncome)}</span></div>
            <div class="info-tooltip-row"><span>每月按揭供款</span><span class="num">− ${formatHKD(r.monthlyPayment)}</span></div>
            <div class="info-tooltip-row"><span>每月生活費</span><span class="num">− ${formatHKD(focusBase.monthlyLiving)}</span></div>
            <div class="info-tooltip-row"><span>每月育兒開支</span><span class="num">− ${formatHKD(focusBase.monthlyChildcare)}</span></div>
            <div class="info-tooltip-row"><span>每月攤分保費 <small>(年費÷12)</small></span><span class="num">− ${formatHKD(r.monthlyInsurance)}</span></div>
            ${r.monthlyAnnualMip > 0 ? `<div class="info-tooltip-row"><span>每年繳交按保費 <small>(÷12)</small></span><span class="num">− ${formatHKD(r.monthlyAnnualMip)}</span></div>` : ''}
            ${focusBase.otherMonthlyDebt > 0 ? `<div class="info-tooltip-row"><span>其他每月債務</span><span class="num">− ${formatHKD(focusBase.otherMonthlyDebt)}</span></div>` : ''}
            <div class="info-tooltip-row info-tooltip-total" style="color:${r.monthlyCashflowPostMoveIn >= 0 ? '#4ade80' : '#f87171'}"><span>入伙後月儲蓄（免交租）</span><span class="num">${formatHKD(r.monthlyCashflowPostMoveIn)}</span></div>
          </div>
        </span>
      `;

      const statusTooltipBody =
        r.reasons.length > 0
          ? r.reasons.map((msg) => `<div style="padding:2px 0;color:#fca5a5;">• ${msg}</div>`).join('')
          : `
              <div style="padding:2px 0;color:#86efac;">✓ 按揭成數符合上限 (${Math.round(r.maxRule.maxLtv * 100)}%)</div>
              <div style="padding:2px 0;color:#86efac;">✓ DSR ${(r.dsr * 100).toFixed(1)}% ≤ 45% 具緩衝</div>
              <div style="padding:2px 0;color:#86efac;">✓ 買後及交樓結餘 ≥ 應急儲備 (${formatHKD(focusBase.minSafetyBuffer)})</div>
              <div style="padding:2px 0;color:#86efac;">✓ 入伙後月儲蓄 ≥ $5,000</div>
            `;

      const statusTooltip = `
        <span class="info-tooltip-wrap${tooltipDirCls}" tabindex="0" aria-label="查看負擔評估依據">
          <span class="info-tooltip-icon">?</span>
          <div class="info-tooltip-box" role="tooltip">
            <div class="info-tooltip-title">${formatWan(price)} 評估依據：${r.statusLabel}</div>
            ${statusTooltipBody}
          </div>
        </span>
      `;

      return `
        <tr class="${isSelected ? 'highlight-row' : ''}">
          <td class="num"><strong>${formatWan(price)}</strong>${isSelected ? ' ★' : ''}</td>
          <td class="num">借 ${Math.round(r.ltv * 100)}% / 首期 ${Math.round(r.downPaymentRatio * 100)}% ${r.mip.needsMip ? '(按保)' : '(免按保)'}</td>
          <td class="num">${formatHKD(r.upfront.stampDuty)}</td>
          <td class="num">${formatHKD(r.upfront.total)}${upfrontTooltip}</td>
          <td class="num" style="color:${r.cashAfterUpfront >= 0 ? 'var(--success)' : 'var(--danger)'}">${formatHKD(r.cashAfterUpfront)}${balanceTooltip}</td>
          <td class="num"><strong>${formatHKD(r.monthlyPayment)}</strong>${paymentTooltip}</td>
          <td class="num" style="color:${r.passDsr ? 'var(--success)' : 'var(--danger)'}">${(r.dsr * 100).toFixed(1)}%${dsrTooltip}</td>
          <td class="num" style="color:${r.monthlyCashflowPostMoveIn >= 0 ? 'var(--success)' : 'var(--danger)'}">${formatHKD(r.monthlyCashflowPostMoveIn)}${savingsTooltip}</td>
          <td><span class="verdict-badge ${badgeCls}">${r.statusLabel}</span>${statusTooltip}</td>
        </tr>
      `;
    })
    .join('');
}

function renderPage4() {
  const res = calculateHsbcMortgage({
    propertyPrice: state.hsbcPrice,
    isFirstTimeHkpr: state.hsbcFirstTime,
    loanMode: state.hsbcLoanMode,
    loanPercent: state.hsbcLoanPct,
    loanAmountInput: state.hsbcLoanAmt,
    annualInterestRate: state.hsbcRate / 100,
    loanYears: state.hsbcYears,
    mipPaymentOption: state.hsbcMipOption,
    mipRate: null,
    legalFee: state.hsbcLegalFee,
    commissionMode: state.hsbcCommMode,
    commissionPercent: state.hsbcCommPct,
    commissionAmountInput: state.hsbcCommAmt,
  });

  // Update dynamic sidebar hints
  document.getElementById('hsbc-loan-pct-hint').textContent =
    `首期：${res.downPaymentPercent.toFixed(1)}%（${formatHKD(res.downPayment)}）· 基本貸款 ${formatHKD(res.baseLoan)}`;
  document.getElementById('hsbc-loan-amt-hint').textContent =
    `借貸成數：${res.ltvPercent.toFixed(1)}% · 首期 ${formatHKD(res.downPayment)}`;

  // Top Alert Banner
  const alertEl = document.getElementById('hsbc-alert');
  const statusClass = res.exceedsMaxLtv ? 'status-unaffordable' : 'status-affordable';
  const badgeHtml = res.exceedsMaxLtv
    ? `<span class="verdict-badge badge-danger">⚠️ 超出 HKMC 按揭成數上限（最高 ${(res.maxAllowedLtv * 100).toFixed(0)}%）</span>`
    : `<span class="verdict-badge badge-success">✓ 符合香港按揭成數規定（${res.needsMip ? '需申請按揭保險 MIP' : '免按保'}）</span>`;

  alertEl.className = `verdict-banner ${statusClass}`;
  alertEl.innerHTML = `
    <div class="verdict-top">
      <div>
        ${badgeHtml}
        <h2 class="verdict-headline">每月總還款額：<strong>${formatHKD(res.monthlyPayment)}</strong>（首月本金 ${formatHKD(res.firstMonthPrincipal)} + 首月利息 ${formatHKD(res.firstMonthInterest)}）</h2>
        <p class="verdict-detail">
          物業價格 ${formatHKD(res.propertyPrice)} · 借貸成數 ${res.ltvPercent.toFixed(1)}% · 年利率 ${state.hsbcRate}% · 年期 ${res.loanYears} 年。${
            res.exceedsMaxLtv ? ` <strong>注意：${res.maxLtvReason}</strong>` : ''
          }
        </p>
      </div>
    </div>
  `;

  // Core 5 Requested Outputs KPIs
  document.getElementById('hsbc-kpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">貸款金額</div>
      <div class="kpi-value num text-primary">${formatHKD(res.totalLoan)}</div>
      <div class="kpi-sub">${res.mipFinanced > 0 ? `基本貸款 ${formatHKD(res.baseLoan)} + 按保加借 ${formatHKD(res.mipFinanced)}` : `借貸成數 ${res.ltvPercent.toFixed(1)}%（無按保加借）`}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">總利息</div>
      <div class="kpi-value num text-danger">${formatHKD(res.totalInterest)}</div>
      <div class="kpi-sub">${res.loanYears} 年全期總還款 ${formatHKD(res.totalRepayment)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">首期</div>
      <div class="kpi-value num text-success">${formatHKD(res.downPayment)}</div>
      <div class="kpi-sub">佔樓價 ${res.downPaymentPercent.toFixed(1)}% · 總前期開支 ${formatHKD(res.upfrontTotal)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">每月還款額（本金開支）</div>
      <div class="kpi-value num text-primary">${formatHKD(res.firstMonthPrincipal)}</div>
      <div class="kpi-sub">首月本金（佔供款 ${res.monthlyPayment > 0 ? ((res.firstMonthPrincipal / res.monthlyPayment) * 100).toFixed(1) : 0}%）· 全期月均 ${formatHKD(res.avgMonthlyPrincipal)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">每月還款額（利息開支）</div>
      <div class="kpi-value num text-warning">${formatHKD(res.firstMonthInterest)}</div>
      <div class="kpi-sub">首月利息（佔供款 ${res.monthlyPayment > 0 ? ((res.firstMonthInterest / res.monthlyPayment) * 100).toFixed(1) : 0}%）· 全期月均 ${formatHKD(res.avgMonthlyInterest)}</div>
    </div>
  `;

  // HSBC Budget Planner Summary Cards
  document.getElementById('hsbc-summary-cards').innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">前期開支明細</h2>
          <p class="card-subtitle">置業時須準備的即時現金</p>
        </div>
      </div>
      <ul class="breakdown-list">
        <li><span>首期 (${res.downPaymentPercent.toFixed(1)}%)</span><strong class="num">${formatHKD(res.downPayment)}</strong></li>
        <li><span>從價印花稅（2026 最新稅階）</span><span class="num">${formatHKD(res.stampDuty)}</span></li>
        <li><span>律師費</span><span class="num">${formatHKD(res.legalFee)}</span></li>
        <li><span>地產經紀佣金</span><span class="num">${formatHKD(res.commission)}</span></li>
        ${res.mipUpfront > 0 ? `<li><span>按揭保險費（自付${state.hsbcMipOption === 'annual' ? '首年' : '一次'}）</span><span class="num">${formatHKD(res.mipUpfront)}</span></li>` : ''}
        <li class="total-line"><span>前期總開支</span><span class="num" style="color:var(--primary)">${formatHKD(res.upfrontTotal)}</span></li>
      </ul>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">物業總開支與每月本息拆解</h2>
          <p class="card-subtitle">對標 HSBC 置業預算評估總覽</p>
        </div>
      </div>
      <ul class="breakdown-list">
        <li><span>每月總還款額</span><strong class="num" style="color:var(--primary)">${formatHKD(res.monthlyPayment)} / 月</strong></li>
        <li><span>└ 首月本金開支 / 首月利息開支</span><span class="num">${formatHKD(res.firstMonthPrincipal)} / ${formatHKD(res.firstMonthInterest)}</span></li>
        <li><span>└ 全期平均本金開支 / 平均利息開支</span><span class="num">${formatHKD(res.avgMonthlyPrincipal)} / ${formatHKD(res.avgMonthlyInterest)}</span></li>
        <li><span>全期總貸款本金（含按保加借）</span><span class="num">${formatHKD(res.totalLoan)}</span></li>
        <li><span>全期總利息支出</span><span class="num">${formatHKD(res.totalInterest)}</span></li>
        <li class="total-line"><span>物業總開支（前期 + 總本息）</span><span class="num" style="color:var(--primary)">${formatHKD(res.grandTotalCost)}</span></li>
      </ul>
    </div>
  `;

  // Amortization Table (Key Milestone Years + Final Year)
  const milestones = new Set([1, 2, 3, 5, 10, 15, 20, 25, 30, res.loanYears]);
  const rows = res.yearlySchedule
    .filter((r) => milestones.has(r.year))
    .map(
      (r) => `
      <tr${r.year === res.loanYears ? ' class="row-highlight"' : ''}>
        <td><strong>第 ${r.year} 年</strong></td>
        <td class="num" style="color:var(--primary);font-weight:600">${formatHKD(r.monthlyPrincipal)}</td>
        <td class="num" style="color:var(--warning);font-weight:600">${formatHKD(r.monthlyInterest)}</td>
        <td class="num">${formatHKD(r.yearPrincipal)}</td>
        <td class="num">${formatHKD(r.yearInterest)}</td>
        <td class="num">${formatHKD(r.remainingLoan)}</td>
      </tr>
    `
    )
    .join('');

  document.getElementById('hsbc-schedule-body').innerHTML = rows;
}

function renderAll() {
  for (const fn of [renderPage1, renderPage2, renderPage4]) {
    try {
      fn();
    } catch (err) {
      console.error(err);
    }
  }
}

/* ==================== INIT ==================== */
function init() {
  syncInputsFromState();
  setupEventListeners();

  // Sync segmented buttons initial state
  document.querySelectorAll('#p1-ladder-mode button').forEach((b) => {
    b.classList.toggle('active', b.dataset.dp === state.p1LadderMode);
  });
  document.querySelectorAll('#p2-focus-toggle button').forEach((b) => {
    b.classList.toggle('active', b.dataset.focus === state.p2Focus);
  });

  // URL hash routing
  const hash = window.location.hash.replace('#', '');
  if (['page1', 'page2', 'page3', 'page4'].includes(hash)) {
    switchTab(hash);
  } else {
    renderAll();
  }
  checkDownPaymentWarning();
}

document.addEventListener('DOMContentLoaded', init);
