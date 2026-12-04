let currentGoldPrice = 7450.00;
let previousGoldPrice = 7450.00;
let multiKaratRates = { '24K': 7450.00, '22K': 6824.20, '20K': 6258.00, '18K': 5587.50 };
let todayRecordsCache = [];
let liveRecordsCache = [];

// Fetch and render live multi-karat gold prices (Real-time 1s stream)
async function fetchLiveGoldPrice() {
  try {
    const res = await api.get('/gold-price');
    if (res.success && res.price) {
      const p = res.price;
      previousGoldPrice = currentGoldPrice;
      currentGoldPrice = p.price_per_gram_24k || p.gold_price_24k;

      const rate24k = p.gold_price_24k || currentGoldPrice;
      const rate22k = p.gold_price_22k || (rate24k * 0.916);
      const rate20k = p.gold_price_20k || (rate24k * 0.840);
      const rate18k = p.gold_price_18k || (rate24k * 0.750);

      multiKaratRates = { '24K': rate24k, '22K': rate22k, '20K': rate20k, '18K': rate18k };

      // 1. Update Header Ticker
      const formatted24k = `₹${rate24k.toLocaleString('en-IN', { minimumFractionDigits: 2 })}/g`;
      const headerEl = document.getElementById('headerGoldPrice');
      if (headerEl) headerEl.textContent = formatted24k;

      // 2. Update Live Bullion Karat Grid Elements (24KT, 22KT, 20KT, 18KT)
      updateKaratElement('tickerRate24K', rate24k, previousGoldPrice);
      updateKaratElement('tickerRate22K', rate22k, previousGoldPrice * 0.916);
      updateKaratElement('tickerRate20K', rate20k, previousGoldPrice * 0.840);
      updateKaratElement('tickerRate18K', rate18k, previousGoldPrice * 0.750);

      // 3. Update Clock & Source
      const clockEl = document.getElementById('tickerClock');
      if (clockEl) {
        const now = new Date();
        clockEl.textContent = now.toTimeString().split(' ')[0];
      }

      const sourceEl = document.getElementById('bullionSourceTag');
      if (sourceEl && p.source) {
        sourceEl.textContent = p.source;
      }

      // 4. If receive weight modal is currently open, dynamically update the rate preview!
      const receiveGoldEl = document.getElementById('receiveGoldRate');
      if (receiveGoldEl && document.getElementById('receiveWeightModal')?.classList.contains('active')) {
        receiveGoldEl.textContent = formatted24k;
        const inputVal = parseFloat(document.getElementById('receivedWeightInput')?.value) || 0;
        if (typeof updateReceivePreview === 'function') {
          updateReceivePreview(inputVal);
        }
      }
    }
  } catch (err) {
    // Non-intrusive logging for 1-second continuous stream
    console.debug('Live ticker tick:', err.message);
  }
}

function updateKaratElement(elementId, currentRate, prevRate) {
  const el = document.getElementById(elementId);
  if (!el) return;

  const formatted = `₹${currentRate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  el.textContent = formatted;

  // Flash subtle green or red on price change
  if (currentRate > prevRate) {
    el.classList.remove('price-flash-down');
    el.classList.add('price-flash-up');
    setTimeout(() => el.classList.remove('price-flash-up'), 600);
  } else if (currentRate < prevRate) {
    el.classList.remove('price-flash-up');
    el.classList.add('price-flash-down');
    setTimeout(() => el.classList.remove('price-flash-down'), 600);
  }
}

let realtimeUnsubscribe = null;

function setupRealtimeFirestoreSync(user) {
  if (realtimeUnsubscribe) {
    try { realtimeUnsubscribe(); } catch (e) {}
    realtimeUnsubscribe = null;
  }

  if (!window.FirebaseCloud || !window.FirebaseCloud.isAvailable()) {
    return;
  }

  const branchId = user && user.role !== 'ADMIN' ? user.branch_id : null;
  console.log('🔗 Establishing real-time Firebase Firestore synchronization for branch:', branchId || 'HQ/ALL');
  
  realtimeUnsubscribe = window.FirebaseCloud.subscribeToBranchRecords(branchId, (records) => {
    console.log('🔄 Real-time Firestore update received:', records.length, 'records');

    // 1. Update today's records and live KPIs
    const todayStr = new Date().toISOString().split('T')[0];
    const todayRecs = records.filter(r => r.date === todayStr);
    todayRecordsCache = todayRecs;

    const summary = {
      total_entries: todayRecs.length,
      total_issue_weight: parseFloat(todayRecs.reduce((sum, r) => sum + (parseFloat(r.issue_weight) || 0), 0).toFixed(3)),
      total_received_weight: parseFloat(todayRecs.reduce((sum, r) => sum + (parseFloat(r.received_weight) || 0), 0).toFixed(3)),
      total_loss_weight: parseFloat(todayRecs.reduce((sum, r) => sum + (r.status === 'COMPLETED' ? (parseFloat(r.loss_weight) || 0) : 0), 0).toFixed(3)),
      total_loss_amount: parseFloat(todayRecs.reduce((sum, r) => sum + (r.status === 'COMPLETED' ? (parseFloat(r.loss_amount) || 0) : 0), 0).toFixed(2)),
      pending_count: todayRecs.filter(r => r.status === 'PENDING').length,
      completed_count: todayRecs.filter(r => r.status === 'COMPLETED').length
    };
    renderKPICards(summary);
    renderTodayTable(todayRecordsCache);

    // 2. Update Live tab cache and render if visible
    liveRecordsCache = records;
    if (document.getElementById('tab-live-records')?.classList.contains('active')) {
      renderLiveTableDirect(liveRecordsCache);
    }

    // 3. Update History tab if active
    if (document.getElementById('tab-history')?.classList.contains('active')) {
      if (typeof loadHistoryData === 'function') {
        loadHistoryData();
      }
    }
  });
}

function stopRealtimeFirestoreSync() {
  if (realtimeUnsubscribe) {
    try { realtimeUnsubscribe(); } catch (e) {}
    realtimeUnsubscribe = null;
  }
}

// Load Dashboard Data
async function loadDashboardData() {
  const todayStr = new Date().toISOString().split('T')[0];
  
  // Set default date input and min/max bounds
  if (typeof initEntryDateField === 'function') {
    initEntryDateField();
  } else {
    const entryDateInput = document.getElementById('entryDate');
    if (entryDateInput && !entryDateInput.value) {
      entryDateInput.value = todayStr;
    }
  }

  try {
    let records = null;
    let summary = null;

    // 1. Try Firebase Firestore as Authoritative Single Source of Truth
    if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
      const u = typeof currentUser !== 'undefined' ? currentUser : null;
      const branchId = u && u.role !== 'ADMIN' ? u.branch_id : null;
      records = await window.FirebaseCloud.getProductionRecords({ date: todayStr, branch_id: branchId });
    }

    // 2. Fallback to API if Firebase not configured or offline
    if (!records) {
      const res = await api.get('/records', { date: todayStr });
      if (res.success) {
        records = res.records || [];
        summary = res.summary;
      }
    }

    if (records) {
      todayRecordsCache = records;
      if (!summary) {
        summary = {
          total_entries: records.length,
          total_issue_weight: parseFloat(records.reduce((sum, r) => sum + (parseFloat(r.issue_weight) || 0), 0).toFixed(3)),
          total_received_weight: parseFloat(records.reduce((sum, r) => sum + (parseFloat(r.received_weight) || 0), 0).toFixed(3)),
          total_loss_weight: parseFloat(records.reduce((sum, r) => sum + (r.status === 'COMPLETED' ? (parseFloat(r.loss_weight) || 0) : 0), 0).toFixed(3)),
          total_loss_amount: parseFloat(records.reduce((sum, r) => sum + (r.status === 'COMPLETED' ? (parseFloat(r.loss_amount) || 0) : 0), 0).toFixed(2)),
          pending_count: records.filter(r => r.status === 'PENDING').length,
          completed_count: records.filter(r => r.status === 'COMPLETED').length
        };
      }
      renderKPICards(summary);
      renderTodayTable(todayRecordsCache);
    }
  } catch (err) {
    showToast(err.message || 'Error loading dashboard data.', 'error');
  }
}

// Render KPI Cards
function renderKPICards(summary) {
  if (!summary) return;
  document.getElementById('kpiTotalEntries').textContent = summary.total_entries || 0;
  document.getElementById('kpiIssueWeight').textContent = (summary.total_issue_weight || 0).toFixed(3);
  document.getElementById('kpiReceivedWeight').textContent = (summary.total_received_weight || 0).toFixed(3);
  document.getElementById('kpiTotalLoss').textContent = (summary.total_loss_weight || 0).toFixed(3);
  document.getElementById('kpiPendingCount').textContent = summary.pending_count || 0;
}

// Render Today's Entries Table
function renderTodayTable(records) {
  const tbody = document.getElementById('todayEntriesTbody');
  if (!tbody) return;

  const searchQuery = (document.getElementById('todaySearchInput')?.value || '').toLowerCase().trim();
  const filtered = records.filter(r => 
    !searchQuery ||
    (r.item_name && r.item_name.toLowerCase().includes(searchQuery)) ||
    (r.record_id && r.record_id.toLowerCase().includes(searchQuery))
  );

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-row-msg">No entries found for this date.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const isCompleted = r.status === 'COMPLETED';
    const statusBadge = isCompleted
      ? `<span class="badge-status completed">● COMPLETED</span>`
      : `<span class="badge-status pending">● PENDING</span>`;

    const formattedDate = formatDateDisplay(r.date);
    const issueWt = parseFloat(r.issue_weight || 0).toFixed(3);
    const receivedWt = isCompleted ? parseFloat(r.received_weight || 0).toFixed(3) : '-';
    const lossWt = isCompleted ? `${parseFloat(r.loss_weight || 0).toFixed(3)} (${r.loss_percentage}%)` : '-';
    const purity = `${r.purity}%`;

    const safeItemName = escapeHtml(r.item_name);
    const safeRecordId = escapeHtml(r.record_id);
    const actions = isCompleted
      ? `<button class="btn-action-sm" onclick="viewRecordDetails('${safeRecordId}')">Details</button>
         <button class="btn-action-sm btn-action-delete" onclick="deleteRecord('${safeRecordId}', '${safeItemName.replace(/'/g, "\\'")}', ${parseFloat(r.issue_weight || 0)})" title="Delete Record">🗑️</button>`
      : `<button class="btn-action-sm" onclick="viewRecordDetails('${safeRecordId}')">Details</button>
         <button class="btn-action-sm btn-action-receive" onclick="openReceiveModal('${safeRecordId}')">Receive Wt</button>
         <button class="btn-action-sm btn-action-delete" onclick="deleteRecord('${safeRecordId}', '${safeItemName.replace(/'/g, "\\'")}', ${parseFloat(r.issue_weight || 0)})" title="Delete Record">🗑️</button>`;

    return `
      <tr>
        <td><strong>${formattedDate}</strong></td>
        <td>${safeItemName}</td>
        <td style="color: var(--accent-blue); font-weight: 600;">${issueWt}</td>
        <td style="color: var(--accent-green); font-weight: 600;">${receivedWt}</td>
        <td><span style="color: var(--accent-primary); font-weight: 600;">${purity}</span></td>
        <td style="color: var(--accent-red); font-weight: 600;">${lossWt}</td>
        <td>${statusBadge}</td>
        <td><div style="display: flex; gap: 6px;">${actions}</div></td>
      </tr>
    `;
  }).join('');
}

// Render Live Table Direct
function renderLiveTableDirect(records) {
  const tbody = document.getElementById('liveRecordsTbody');
  if (!tbody) return;

  const statusFilter = document.getElementById('liveStatusFilter')?.value || 'ALL';
  const filtered = statusFilter === 'ALL' 
    ? records 
    : records.filter(r => r.status === statusFilter.toUpperCase());

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty-row-msg">No live records found.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const isCompleted = r.status === 'COMPLETED';
    const statusBadge = isCompleted
      ? `<span class="badge-status completed">COMPLETED</span>`
      : `<span class="badge-status pending">PENDING</span>`;

    const lossAmt = isCompleted ? `₹${parseFloat(r.loss_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-';

    return `
      <tr>
        <td style="font-family: var(--font-mono); font-size: 0.82rem;">${r.record_id}</td>
        <td>${formatDateDisplay(r.date)}</td>
        <td><strong>${r.item_name}</strong></td>
        <td>${parseFloat(r.issue_weight || 0).toFixed(3)}g</td>
        <td>${isCompleted ? `${parseFloat(r.received_weight || 0).toFixed(3)}g` : '-'}</td>
        <td>${r.purity}%</td>
        <td style="color: var(--accent-red); font-weight: 600;">${isCompleted ? `${parseFloat(r.loss_weight || 0).toFixed(3)}g` : '-'}</td>
        <td style="color: var(--accent-primary); font-weight: 700;">${lossAmt}</td>
        <td>${statusBadge}</td>
        <td>
          ${isCompleted 
            ? `<button class="btn-action-sm" onclick="viewRecordDetails('${r.record_id}')">Details</button>` 
            : `<button class="btn-action-sm btn-action-receive" onclick="openReceiveModal('${r.record_id}')">Receive</button>`}
        </td>
      </tr>
    `;
  }).join('');
}

// Load Live Records Tab
async function loadLiveRecords() {
  const status = document.getElementById('liveStatusFilter')?.value || 'ALL';

  try {
    let records = null;
    if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
      const u = typeof currentUser !== 'undefined' ? currentUser : null;
      const branchId = u && u.role !== 'ADMIN' ? u.branch_id : null;
      records = await window.FirebaseCloud.getProductionRecords({ status, branch_id: branchId });
    }

    if (!records) {
      const res = await api.get('/records', { status });
      if (res.success) {
        records = res.records || [];
      }
    }

    liveRecordsCache = records || [];
    renderLiveTableDirect(liveRecordsCache);
  } catch (err) {
    showToast(err.message || 'Failed to load live records.', 'error');
  }
}

// Delete Record - Opens Protected Delete Modal
window.deleteRecord = function(recordId, itemName, issueWeight) {
  if (typeof openDeleteModal === 'function') {
    openDeleteModal(recordId, itemName, issueWeight);
  } else {
    showToast('Delete modal not initialized.', 'error');
  }
};

// Details Modal - Robust Multi-source Fetch (Cache -> Firebase -> Backend API)
window.viewRecordDetails = async function(recordId) {
  const modal = document.getElementById('recordDetailsModal');
  const container = document.getElementById('recordDetailsContent');
  if (!modal || !container) return;

  let r = null;

  // 1. Check in-memory caches first (instant response, no network latency)
  if (Array.isArray(todayRecordsCache)) {
    r = todayRecordsCache.find(item => item.record_id === recordId || item.id === recordId);
  }
  if (!r && Array.isArray(liveRecordsCache)) {
    r = liveRecordsCache.find(item => item.record_id === recordId || item.id === recordId);
  }
  if (!r && typeof historyRecordsCache !== 'undefined' && Array.isArray(historyRecordsCache)) {
    r = historyRecordsCache.find(item => item.record_id === recordId || item.id === recordId);
  }

  // 2. Try Firebase Cloud Firestore if not found in cache
  if (!r && window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
    try {
      r = await window.FirebaseCloud.getProductionRecordById(recordId);
    } catch (fbErr) {
      console.warn('Firestore fetch record details error:', fbErr.message);
    }
  }

  // 3. Fallback to Backend REST API
  if (!r) {
    try {
      const res = await api.get(`/records/${recordId}`);
      if (res && res.success && res.record) {
        r = res.record;
      }
    } catch (apiErr) {
      console.warn('Backend API fetch record details error:', apiErr.message);
    }
  }

  if (r) {
    const statusClass = (r.status || 'pending').toLowerCase();
    const branchText = r.branch_name ? `${r.branch_name} (${r.branch_code || ''})` : (r.branch_id || 'Main Branch');
    const employeeText = r.employee_name || r.issued_to || r.created_by || 'Staff';
    const lossWt = r.loss_weight != null ? parseFloat(r.loss_weight).toFixed(3) : '0.000';
    const lossPct = r.loss_percentage != null ? r.loss_percentage : '0.00';
    const lossAmt = r.loss_amount != null ? Number(r.loss_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00';
    const appliedRate = r.gold_price ? `₹${Number(r.gold_price).toLocaleString('en-IN')}/g` : 'Pending Market Lock';
    const rateSource = r.gold_price_source || 'MCX Standard Benchmark';
    const lockedTime = r.gold_price_timestamp ? new Date(r.gold_price_timestamp).toLocaleString('en-IN') : (r.completed_at ? new Date(r.completed_at).toLocaleString('en-IN') : 'Pending Completion');

    container.innerHTML = `
      <div style="background: var(--bg-card-alt); padding: 14px; border-radius: 8px; border: 1px solid var(--border-color);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="font-family: var(--font-mono); color: var(--accent-blue); font-weight: 700; font-size: 1rem;">${r.record_id || recordId}</span>
          <span class="badge-status ${statusClass}">${r.status || 'PENDING'}</span>
        </div>
        <div style="font-size: 0.85rem; color: var(--text-muted);">
          Branch: <strong style="color: var(--text-main);">${branchText}</strong> | Operator: <strong style="color: var(--text-main);">${employeeText}</strong>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 0.88rem;">
        <div><span style="color: var(--text-dim);">Item:</span> <strong>${r.item_name || 'Ornament'}</strong></div>
        <div><span style="color: var(--text-dim);">Purity:</span> <strong>${r.purity || r.karat || '22K'}%</strong></div>
        <div><span style="color: var(--text-dim);">Issue Weight:</span> <strong>${parseFloat(r.issue_weight || 0).toFixed(3)} g</strong></div>
        <div><span style="color: var(--text-dim);">Received Weight:</span> <strong>${r.received_weight != null ? parseFloat(r.received_weight).toFixed(3) + ' g' : 'Pending'}</strong></div>
        <div><span style="color: var(--text-dim);">Material Loss:</span> <strong style="color: var(--accent-red);">${lossWt} g (${lossPct}%)</strong></div>
        <div><span style="color: var(--text-dim);">Valuation of Loss:</span> <strong style="color: var(--accent-primary);">₹${lossAmt}</strong></div>
      </div>

      <div style="background: var(--bg-card-alt); padding: 12px; border-radius: 8px; font-size: 0.8rem; color: var(--text-muted); border: 1px solid var(--border-color);">
        <div style="font-weight: 700; color: var(--text-heading); margin-bottom: 4px;">🔒 Gold Rate & Valuation Details</div>
        <div>Applied Rate: <strong style="color: var(--accent-primary);">${appliedRate}</strong></div>
        <div>Source: ${rateSource}</div>
        <div>Timestamp: ${lockedTime}</div>
      </div>
    `;

    modal.classList.add('active');
  } else {
    showToast('Record details could not be found.', 'error');
  }
};

window.closeDetailsModal = function() {
  document.getElementById('recordDetailsModal').classList.remove('active');
};

// Helper: format YYYY-MM-DD to DD-MM-YYYY
function formatDateDisplay(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
}

// Search input listener
document.getElementById('todaySearchInput')?.addEventListener('input', () => {
  renderTodayTable(todayRecordsCache);
});

document.getElementById('liveStatusFilter')?.addEventListener('change', loadLiveRecords);
document.getElementById('liveRefreshBtn')?.addEventListener('click', loadLiveRecords);

// ===== DELETE ALL RECORDS MODAL =====
let deleteAllSecurityCode = null;

window.openDeleteAllModal = function() {
  const modal = document.getElementById('deleteAllRecordsModal');
  if (!modal) return;
  deleteAllSecurityCode = null;
  document.getElementById('deleteAllSecurityCodeInput').value = '';
  document.getElementById('deleteAllStep1').style.display = 'flex';
  document.getElementById('deleteAllStep2').style.display = 'none';
  modal.style.display = 'flex';
  setTimeout(() => document.getElementById('deleteAllSecurityCodeInput')?.focus(), 100);
};

window.closeDeleteAllModal = function() {
  const modal = document.getElementById('deleteAllRecordsModal');
  if (modal) modal.style.display = 'none';
  deleteAllSecurityCode = null;
};

window.verifyDeleteAllCode = function() {
  const codeInput = document.getElementById('deleteAllSecurityCodeInput');
  const code = codeInput?.value?.trim();
  if (!code) {
    showToast('Please enter the branch secret security code.', 'warning');
    codeInput?.focus();
    return;
  }
  deleteAllSecurityCode = code;
  document.getElementById('deleteAllStep1').style.display = 'none';
  document.getElementById('deleteAllStep2').style.display = 'flex';
};

window.confirmDeleteAll = async function() {
  if (!deleteAllSecurityCode) {
    showToast('Security code not verified. Please try again.', 'error');
    return;
  }

  const confirmBtn = document.getElementById('confirmDeleteAllBtn');
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Deleting...';
  }

  try {
    // 1. Delete from backend
    let apiSuccess = false;
    let deleteCount = 0;
    try {
      const res = await api.delete('/records/all', { security_code: deleteAllSecurityCode });
      if (res.success) {
        apiSuccess = true;
        deleteCount = res.deleted_count || 0;
      }
    } catch (apiErr) {
      // If security code is invalid, show error and go back to step 1
      if (apiErr.status === 403 || apiErr.status === 400) {
        showToast(apiErr.message || 'Invalid security code.', 'error');
        document.getElementById('deleteAllStep2').style.display = 'none';
        document.getElementById('deleteAllStep1').style.display = 'flex';
        document.getElementById('deleteAllSecurityCodeInput').value = '';
        document.getElementById('deleteAllSecurityCodeInput')?.focus();
        deleteAllSecurityCode = null;
        return;
      }
      console.warn('Backend bulk delete error:', apiErr.message);
    }

    // 2. Delete from Firebase Firestore
    let fbDeleted = false;
    if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
      try {
        const u = typeof currentUser !== 'undefined' ? currentUser : null;
        const branchId = u && u.role !== 'ADMIN' ? u.branch_id : null;
        const records = await window.FirebaseCloud.getProductionRecords({ branch_id: branchId });
        if (records && records.length > 0) {
          for (const record of records) {
            try {
              await window.FirebaseCloud.deleteProductionRecord(record.record_id);
            } catch (e) {}
          }
          fbDeleted = true;
        }
      } catch (fbErr) {
        console.warn('Firebase bulk delete notice:', fbErr.message);
      }
    }

    if (apiSuccess || fbDeleted) {
      showToast(`Successfully deleted ${deleteCount || 'all'} production record(s).`, 'success');
      closeDeleteAllModal();
      // Refresh all data views
      if (typeof loadLiveRecords === 'function') loadLiveRecords();
      if (typeof loadDashboardData === 'function') loadDashboardData();
      if (typeof loadHistoryData === 'function') loadHistoryData();
    } else {
      showToast('Failed to delete records. Please try again.', 'error');
    }
  } catch (err) {
    showToast(err.message || 'An error occurred while deleting records.', 'error');
  } finally {
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = '<span>🗑️</span> Yes, Delete All Records';
    }
  }
};

// Allow Enter key to verify delete-all code
document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('deleteAllSecurityCodeInput');
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        verifyDeleteAllCode();
      }
    });
  }
});
