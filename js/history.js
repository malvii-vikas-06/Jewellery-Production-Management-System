let historyRecordsCache = [];
let chartInstances = {
  weightChart: null,
  purityChart: null,
  financialChart: null
};

// Preset ranges
window.applyHistoryPreset = function(preset) {
  document.querySelectorAll('.preset-btn').forEach(btn => btn.classList.remove('active'));
  event.target.classList.add('active');

  const today = new Date();
  const formatDate = d => d.toISOString().split('T')[0];

  const fromInput = document.getElementById('historyFromDate');
  const toInput = document.getElementById('historyToDate');

  if (preset === 'today') {
    fromInput.value = formatDate(today);
    toInput.value = formatDate(today);
  } else if (preset === '7days') {
    const start = new Date();
    start.setDate(today.getDate() - 6);
    fromInput.value = formatDate(start);
    toInput.value = formatDate(today);
  } else if (preset === '30days') {
    const start = new Date();
    start.setDate(today.getDate() - 29);
    fromInput.value = formatDate(start);
    toInput.value = formatDate(today);
  } else if (preset === 'thismonth') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    fromInput.value = formatDate(start);
    toInput.value = formatDate(today);
  } else if (preset === 'all') {
    fromInput.value = '';
    toInput.value = '';
  }

  loadHistoryData();
};

// Toggle Charts visibility
document.getElementById('toggleChartsBtn')?.addEventListener('click', () => {
  const module = document.getElementById('historyAnalyticsModule');
  if (module) {
    if (module.style.display === 'none') {
      module.style.display = 'block';
    } else {
      module.style.display = 'none';
    }
  }
});

async function loadHistoryData() {
  const fromDate = document.getElementById('historyFromDate')?.value;
  const toDate = document.getElementById('historyToDate')?.value;
  const purity = document.getElementById('historyPurityFilter')?.value;
  const search = document.getElementById('historySearchInput')?.value?.trim().toLowerCase();

  try {
    const params = {};
    if (fromDate && toDate) {
      params.from_date = fromDate;
      params.to_date = toDate;
    }

    let records = null;
    if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
      const u = typeof currentUser !== 'undefined' ? currentUser : null;
      const branchId = u && u.role !== 'ADMIN' ? u.branch_id : null;
      records = await window.FirebaseCloud.getProductionRecords({ ...params, branch_id: branchId });
    }

    if (!records) {
      const res = await api.get('/records', params);
      if (res.success) {
        records = res.records || [];
      }
    }

    records = records || [];

    // Filter by purity if selected
    if (purity && purity !== 'ALL') {
      const purityNum = parseFloat(purity);
      records = records.filter(r => Math.abs(parseFloat(r.purity) - purityNum) < 0.5);
    }

    // Filter by search query
    if (search) {
      records = records.filter(r => 
        (r.record_id && r.record_id.toLowerCase().includes(search)) ||
        (r.item_name && r.item_name.toLowerCase().includes(search)) ||
        (r.employee_name && r.employee_name.toLowerCase().includes(search))
      );
    }

    historyRecordsCache = records;
    renderHistoryTable(records);
    renderHistoryMetrics(records);
    renderHistoryCharts(records);
  } catch (err) {
    showToast(err.message || 'Failed to load production history.', 'error');
  }
}

// Render Summary Metrics Ribbon
function renderHistoryMetrics(records) {
  const count = records.length;
  const totalIssue = records.reduce((sum, r) => sum + (parseFloat(r.issue_weight) || 0), 0);
  const totalReceived = records.reduce((sum, r) => sum + (parseFloat(r.received_weight) || 0), 0);
  
  const completedRecords = records.filter(r => r.status === 'COMPLETED');
  const totalLoss = completedRecords.reduce((sum, r) => sum + (parseFloat(r.loss_weight) || 0), 0);
  const totalPureLoss = completedRecords.reduce((sum, r) => sum + ((parseFloat(r.loss_weight) || 0) * (parseFloat(r.purity) / 100)), 0);
  const totalAmount = completedRecords.reduce((sum, r) => sum + (parseFloat(r.loss_amount) || 0), 0);
  
  const recoveryRate = totalIssue > 0 ? ((totalReceived / totalIssue) * 100).toFixed(1) : '100.0';

  document.getElementById('histMetricCount').textContent = count;
  document.getElementById('histMetricIssued').textContent = `${totalIssue.toFixed(3)} g`;
  document.getElementById('histMetricReceived').textContent = `${totalReceived.toFixed(3)} g`;
  document.getElementById('histMetricLoss').textContent = `${totalLoss.toFixed(3)} g`;
  document.getElementById('histMetricPureLoss').textContent = `${totalPureLoss.toFixed(3)} g`;
  document.getElementById('histMetricAmount').textContent = `₹${totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  document.getElementById('histMetricRecovery').textContent = `${recoveryRate}%`;
}

// Render Interactive Charts
function renderHistoryCharts(records) {
  if (typeof Chart === 'undefined') {
    console.warn('Chart.js not loaded');
    return;
  }

  // Set Light Theme defaults for Chart.js
  Chart.defaults.color = '#475569';
  Chart.defaults.borderColor = 'rgba(0, 0, 0, 0.06)';
  Chart.defaults.font.family = "'Inter', sans-serif";

  // 1. Prepare Daily Timeline Aggregates
  const dailyData = {};
  records.forEach(r => {
    const d = r.date || 'Unknown';
    if (!dailyData[d]) {
      dailyData[d] = { issued: 0, received: 0, loss: 0, lossAmount: 0 };
    }
    dailyData[d].issued += parseFloat(r.issue_weight) || 0;
    if (r.status === 'COMPLETED') {
      dailyData[d].received += parseFloat(r.received_weight) || 0;
      dailyData[d].loss += parseFloat(r.loss_weight) || 0;
      dailyData[d].lossAmount += parseFloat(r.loss_amount) || 0;
    }
  });

  const sortedDates = Object.keys(dailyData).sort();
  const labels = sortedDates.map(formatDateDisplay);
  const issuedValues = sortedDates.map(d => dailyData[d].issued.toFixed(3));
  const receivedValues = sortedDates.map(d => dailyData[d].received.toFixed(3));
  const lossValues = sortedDates.map(d => dailyData[d].loss.toFixed(3));
  const amountValues = sortedDates.map(d => dailyData[d].lossAmount.toFixed(2));

  // Destroy previous charts before redrawing
  if (chartInstances.weightChart) chartInstances.weightChart.destroy();
  if (chartInstances.purityChart) chartInstances.purityChart.destroy();
  if (chartInstances.financialChart) chartInstances.financialChart.destroy();

  // --- CHART 1: Weight Flow & Material Loss Trend (Dual Bar + Line) ---
  const ctxWeight = document.getElementById('historyWeightChart')?.getContext('2d');
  if (ctxWeight) {
    chartInstances.weightChart = new Chart(ctxWeight, {
      type: 'bar',
      data: {
        labels: labels.length > 0 ? labels : ['No Data'],
        datasets: [
          {
            type: 'bar',
            label: 'Issued Wt (g)',
            data: issuedValues,
            backgroundColor: 'rgba(37, 99, 235, 0.8)',
            borderColor: '#2563EB',
            borderWidth: 1,
            borderRadius: 4,
            barPercentage: 0.6
          },
          {
            type: 'bar',
            label: 'Received Wt (g)',
            data: receivedValues,
            backgroundColor: 'rgba(22, 163, 74, 0.8)',
            borderColor: '#16A34A',
            borderWidth: 1,
            borderRadius: 4,
            barPercentage: 0.6
          },
          {
            type: 'line',
            label: 'Loss Wt (g)',
            data: lossValues,
            borderColor: '#DC2626',
            backgroundColor: 'rgba(220, 38, 38, 0.1)',
            borderWidth: 2.5,
            pointBackgroundColor: '#DC2626',
            pointRadius: 4,
            tension: 0.3
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11, weight: 'bold' }, color: '#334155' } },
          tooltip: {
            backgroundColor: '#1E293B',
            titleColor: '#FFFFFF',
            bodyColor: '#F8FAFC',
            borderColor: '#E2E8F0',
            borderWidth: 1,
            padding: 10
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#64748B' } },
          y: { beginAtZero: true, title: { display: true, text: 'Grams (g)', color: '#475569' }, ticks: { color: '#64748B' } }
        }
      }
    });
  }

  // --- CHART 2: Purity-Wise Loss Breakdown (Doughnut Chart) ---
  const purityTotals = {};
  records.filter(r => r.status === 'COMPLETED').forEach(r => {
    const p = parseFloat(r.purity) || 100;
    let label = `${p}% Purity`;
    if (p >= 91.6 && p <= 92.5) label = '22KT / 916 Hallmark';
    else if (p >= 75.0 && p <= 75.5) label = '18KT / 750 Hallmark';
    else if (p >= 84.0 && p <= 84.5) label = '20KT Hallmark';
    else if (p >= 99.0) label = '24KT Pure Gold';

    purityTotals[label] = (purityTotals[label] || 0) + (parseFloat(r.loss_weight) || 0);
  });

  const purityLabels = Object.keys(purityTotals);
  const purityDataValues = purityLabels.map(k => purityTotals[k].toFixed(3));

  const ctxPurity = document.getElementById('historyPurityChart')?.getContext('2d');
  if (ctxPurity) {
    chartInstances.purityChart = new Chart(ctxPurity, {
      type: 'doughnut',
      data: {
        labels: purityLabels.length > 0 ? purityLabels : ['No Completed Records'],
        datasets: [{
          data: purityDataValues.length > 0 ? purityDataValues : [1],
          backgroundColor: [
            '#D97706', // Amber/Gold (22K)
            '#0284C7', // Sky Blue (18K)
            '#7C3AED', // Purple (20K)
            '#16A34A', // Emerald (24K)
            '#EA580C'
          ],
          borderColor: '#FFFFFF',
          borderWidth: 2,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 }, color: '#334155' } },
          tooltip: {
            backgroundColor: '#1E293B',
            titleColor: '#FFFFFF',
            bodyColor: '#F8FAFC',
            callbacks: {
              label: (context) => ` ${context.label}: ${context.raw} g Loss`
            }
          }
        }
      }
    });
  }

  // --- CHART 3: Financial Loss Valuation Trend (INR ₹ Line Chart) ---
  const ctxFinancial = document.getElementById('historyFinancialChart')?.getContext('2d');
  if (ctxFinancial) {
    chartInstances.financialChart = new Chart(ctxFinancial, {
      type: 'line',
      data: {
        labels: labels.length > 0 ? labels : ['No Data'],
        datasets: [{
          label: 'Financial Loss (₹)',
          data: amountValues,
          borderColor: '#B45309',
          backgroundColor: 'rgba(180, 83, 9, 0.08)',
          fill: true,
          borderWidth: 2.5,
          pointBackgroundColor: '#B45309',
          pointRadius: 4,
          tension: 0.35
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1E293B',
            titleColor: '#FFFFFF',
            bodyColor: '#F8FAFC',
            callbacks: {
              label: (context) => ` Loss: ₹${parseFloat(context.raw).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#64748B' } },
          y: {
            beginAtZero: true,
            ticks: {
              color: '#64748B',
              callback: (value) => '₹' + Number(value).toLocaleString('en-IN')
            }
          }
        }
      }
    });
  }
}

// Render History Records Table
function renderHistoryTable(records) {
  const tbody = document.getElementById('historyTbody');
  if (!tbody) return;

  if (records.length === 0) {
    tbody.innerHTML = `<tr><td colspan="13" class="empty-row-msg">No historical records found for selected criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = records.map(r => {
    const isCompleted = r.status === 'COMPLETED';
    const statusBadge = isCompleted
      ? `<span class="badge-status completed">COMPLETED</span>`
      : `<span class="badge-status pending">PENDING</span>`;

    const lossAmt = isCompleted 
      ? `₹${parseFloat(r.loss_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` 
      : '-';

    const lockedPrice = r.gold_price 
      ? `₹${parseFloat(r.gold_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}/g` 
      : 'Pending';

    const pureLoss = isCompleted
      ? `${(parseFloat(r.loss_weight || 0) * (parseFloat(r.purity || 100) / 100)).toFixed(3)}g`
      : '-';

    return `
      <tr>
        <td style="font-family: var(--font-mono); font-size: 0.82rem;">${r.record_id}</td>
        <td>${formatDateDisplay(r.date)}</td>
        <td>${r.employee_name || 'N/A'}</td>
        <td><strong>${r.item_name}</strong></td>
        <td>${parseFloat(r.issue_weight || 0).toFixed(3)}g</td>
        <td>${isCompleted ? `${parseFloat(r.received_weight || 0).toFixed(3)}g` : '-'}</td>
        <td><span style="color: var(--accent-primary); font-weight: 600;">${r.purity}%</span></td>
        <td style="color: var(--accent-red); font-weight: 600;">${isCompleted ? `${parseFloat(r.loss_weight || 0).toFixed(3)}g (${r.loss_percentage}%)` : '-'}</td>
        <td style="color: var(--text-muted);">${pureLoss}</td>
        <td style="font-size: 0.82rem; color: var(--text-dim);">${lockedPrice}</td>
        <td style="font-weight: 700; color: var(--accent-primary);">${lossAmt}</td>
        <td>${statusBadge}</td>
        <td>
          <div style="display: flex; gap: 6px;">
            <button class="btn-action-sm" onclick="viewRecordDetails('${r.record_id}')">Details</button>
            <button class="btn-action-sm btn-action-delete" onclick="openDeleteModal('${r.record_id}', '${r.item_name.replace(/'/g, "\\'")}', ${parseFloat(r.issue_weight || 0)})" title="Delete Record">
              🗑️
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

document.getElementById('historyFilterBtn')?.addEventListener('click', loadHistoryData);
document.getElementById('historyPurityFilter')?.addEventListener('change', loadHistoryData);
