/**
 * Chart.js 4 rendering helpers for HK Home Buying Planner
 */

const chartInstances = {};

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

function isChartJsAvailable() {
  return typeof window !== 'undefined' && typeof window.Chart === 'function';
}

function formatAxisWan(value) {
  const wan = value / 10_000;
  if (Math.abs(wan) >= 100) return `$${Math.round(wan)}萬`;
  return `$${wan.toFixed(0)}萬`;
}

/**
 * Page 1 Chart A: Rent vs Buy 20-Year Net Worth Comparison
 */
export function renderRentVsBuyChart(canvasId, simResult) {
  if (!isChartJsAvailable()) return;
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;

  destroyChart(canvasId);

  const labels = simResult.newProp.yearly.map((d) => `第${d.year}年`);
  const newNetWorth = simResult.newProp.yearly.map((d) => d.buyerNetWorth);
  const oldNetWorth = simResult.oldProp.yearly.map((d) => d.buyerNetWorth);
  const renterNewRef = simResult.newProp.yearly.map((d) => d.renterNetWorth);

  chartInstances[canvasId] = new window.Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: '買新樓淨資產',
          data: newNetWorth,
          borderColor: '#1d4ed8',
          backgroundColor: 'rgba(29, 78, 216, 0.08)',
          borderWidth: 2.5,
          tension: 0.25,
          pointRadius: 2,
        },
        {
          label: '買舊樓淨資產',
          data: oldNetWorth,
          borderColor: '#7c3aed',
          backgroundColor: 'rgba(124, 58, 237, 0.08)',
          borderWidth: 2.5,
          tension: 0.25,
          pointRadius: 2,
        },
        {
          label: '繼續租樓淨資產',
          data: renterNewRef,
          borderColor: '#059669',
          backgroundColor: 'rgba(5, 150, 105, 0.06)',
          borderWidth: 2.5,
          borderDash: [6, 4],
          tension: 0.25,
          pointRadius: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: HK$${Math.round(c.parsed.y).toLocaleString()}`,
          },
        },
      },
      scales: {
        y: {
          ticks: { callback: formatAxisWan },
          grid: { color: '#f1f5f9' },
        },
        x: { grid: { display: false } },
      },
    },
  });
}

/**
 * Page 1 Chart B: Required Savings by Property Price vs Current Savings
 */
export function renderSavingsLadderChart(canvasId, ladder, currentSavings) {
  if (!isChartJsAvailable()) return;
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;

  destroyChart(canvasId);

  const labels = ladder.map((r) => `${r.price / 10_000}萬`);
  const newReq = ladder.map((r) => Math.round(r.newRequired));
  const oldReq = ladder.map((r) => Math.round(r.oldRequired));
  const savingsLine = ladder.map(() => Math.round(currentSavings));

  chartInstances[canvasId] = new window.Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: '新樓所需儲蓄',
          data: newReq,
          backgroundColor: 'rgba(29, 78, 216, 0.75)',
          borderRadius: 5,
        },
        {
          label: '舊樓所需儲蓄',
          data: oldReq,
          backgroundColor: 'rgba(124, 58, 237, 0.7)',
          borderRadius: 5,
        },
        {
          type: 'line',
          label: '現有儲蓄水平',
          data: savingsLine,
          borderColor: '#059669',
          borderWidth: 2.5,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: HK$${Math.round(c.parsed.y).toLocaleString()}`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: formatAxisWan },
          grid: { color: '#f1f5f9' },
        },
        x: { grid: { display: false } },
      },
    },
  });
}

/**
 * Page 2 Chart A: Monthly Cashflow Breakdown (Renting vs Off-Plan vs Post-Move-In)
 */
export function renderCashflowChart(canvasId, { income, rent, living, childcare, insurance, tax = 0, maintenance = 0, ratesAndRent = 0, mortgage, offPlanMortgage = mortgage, isRentingNow, offPlanMonths }) {
  if (!isChartJsAvailable()) return;
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;

  destroyChart(canvasId);

  const baseOther = living + childcare + insurance + tax;
  const labels = ['現時狀況'];
  const mortgageData = [0];
  const rentData = [isRentingNow ? rent : 0];
  const livingData = [Math.round(baseOther)];
  const surplusData = [Math.max(0, Math.round(income - (isRentingNow ? rent : 0) - baseOther))];

  if (offPlanMonths > 0) {
    labels.push(`樓花期 (${offPlanMonths}個月)`);
    mortgageData.push(Math.round(offPlanMortgage));
    rentData.push(isRentingNow ? rent : 0);
    livingData.push(Math.round(baseOther));
    surplusData.push(Math.max(0, Math.round(income - offPlanMortgage - (isRentingNow ? rent : 0) - baseOther)));
  }

  labels.push('入伙自住後');
  mortgageData.push(Math.round(mortgage));
  rentData.push(0);
  livingData.push(Math.round(baseOther + maintenance + ratesAndRent));
  surplusData.push(Math.max(0, Math.round(income - mortgage - baseOther - maintenance - ratesAndRent)));

  chartInstances[canvasId] = new window.Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: '按揭供款', data: mortgageData, backgroundColor: '#1d4ed8', borderRadius: 4 },
        { label: '租金', data: rentData, backgroundColor: '#f59e0b', borderRadius: 4 },
        { label: '生活+育兒+保費+稅+管理/差餉', data: livingData, backgroundColor: '#94a3b8', borderRadius: 4 },
        { label: '每月淨儲蓄', data: surplusData, backgroundColor: '#10b981', borderRadius: 4 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: HK$${Math.round(c.parsed.y).toLocaleString()}`,
          },
        },
      },
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: {
          stacked: true,
          ticks: { callback: (v) => `$${(v / 1000).toFixed(0)}k` },
          grid: { color: '#f1f5f9' },
        },
      },
    },
  });
}

/**
 * Page 2 Chart B: LTV Options Total Cost Comparison (70% vs 80% vs 85% vs 90%)
 */
export function renderLtvComparisonChart(canvasId, options) {
  if (!isChartJsAvailable()) return;
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;

  destroyChart(canvasId);

  const valid = options.filter((o) => !o.exceedsMaxLtv);
  const labels = valid.map((o) => `${Math.round(o.ltv * 100)}%按揭 (首期${Math.round(o.downPaymentRatio * 100)}%)`);
  const upfrontData = valid.map((o) => Math.round(o.upfront.total));
  const interestAndMip = valid.map((o) => Math.round(o.totalInterest + o.mip.netPremium));

  chartInstances[canvasId] = new window.Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: '前期現金開支',
          data: upfrontData,
          backgroundColor: 'rgba(29, 78, 216, 0.8)',
          borderRadius: 5,
        },
        {
          label: '全期利息 + 按保費',
          data: interestAndMip,
          backgroundColor: 'rgba(245, 158, 11, 0.8)',
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: HK$${Math.round(c.parsed.y).toLocaleString()}`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: formatAxisWan },
          grid: { color: '#f1f5f9' },
        },
        x: { grid: { display: false } },
      },
    },
  });
}
