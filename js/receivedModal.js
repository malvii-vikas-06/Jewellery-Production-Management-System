let activeReceiveRecord = null;

window.openReceiveModal = async function(recordId) {
  const modal = document.getElementById('receiveWeightModal');
  const form = document.getElementById('receiveWeightForm');
  const input = document.getElementById('receivedWeightInput');

  try {
    const res = await api.get(`/records/${recordId}`);
    if (res.success && res.record) {
      activeReceiveRecord = res.record;

      const purity = parseFloat(activeReceiveRecord.purity) || 100;
      const applicableRate = parseFloat(((currentGoldPrice * purity) / 100).toFixed(2));

      document.getElementById('receiveRecordId').value = recordId;
      document.getElementById('receiveItemName').textContent = activeReceiveRecord.item_name;
      document.getElementById('receivePurity').textContent = `${purity}% (${getPurityKaratLabel(purity)})`;
      document.getElementById('receiveIssueWeight').textContent = `${parseFloat(activeReceiveRecord.issue_weight).toFixed(3)} g`;
      
      const receiveGoldEl = document.getElementById('receiveGoldRate');
      if (receiveGoldEl) {
        receiveGoldEl.innerHTML = `<span style="color: var(--accent-primary); font-weight: 800;">₹${applicableRate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}/g</span> <span style="font-size: 0.72rem; color: var(--text-dim); font-weight: normal;">(24K: ₹${currentGoldPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}/g)</span>`;
      }

      input.value = '';
      input.max = (parseFloat(activeReceiveRecord.issue_weight) * 1.5).toFixed(3);

      updateReceivePreview(0);
      modal.classList.add('active');
      setTimeout(() => input.focus(), 150);
    }
  } catch (err) {
    showToast(err.message || 'Failed to load record for completion.', 'error');
  }
};

function getPurityKaratLabel(purity) {
  if (purity >= 99.0) return '24KT Fine Gold';
  if (purity >= 91.0 && purity <= 92.5) return '22KT / 916 Hallmark';
  if (purity >= 84.0 && purity <= 85.0) return '20KT Hallmark';
  if (purity >= 74.0 && purity <= 76.0) return '18KT / 750 Hallmark';
  if (purity >= 58.0 && purity <= 59.0) return '14KT / 585 Hallmark';
  return `${purity}% Gold`;
}

window.closeReceiveModal = function() {
  document.getElementById('receiveWeightModal').classList.remove('active');
  activeReceiveRecord = null;
};

// Real-time preview calculation
document.getElementById('receivedWeightInput').addEventListener('input', (e) => {
  const receivedVal = parseFloat(e.target.value) || 0;
  updateReceivePreview(receivedVal);
});

function updateReceivePreview(receivedWeight) {
  if (!activeReceiveRecord) return;

  const issueWeight = parseFloat(activeReceiveRecord.issue_weight) || 0;
  const purity = parseFloat(activeReceiveRecord.purity) || 100;
  
  // Hallmark Gold Rate for this specific Purity
  const applicableRate = (currentGoldPrice * purity) / 100;
  
  const lossWeight = Math.max(0, issueWeight - receivedWeight);
  const lossPercent = issueWeight > 0 ? (lossWeight / issueWeight) * 100 : 0;
  const pureLossWeight = lossWeight * (purity / 100);
  
  // Financial loss based on this item's specific purity rate
  const lossAmount = lossWeight * applicableRate;

  document.getElementById('previewLossWeight').textContent = `${lossWeight.toFixed(3)} g`;
  document.getElementById('previewLossPercent').textContent = `${lossPercent.toFixed(2)} %`;
  document.getElementById('previewPureLoss').textContent = `${pureLossWeight.toFixed(3)} g`;
  document.getElementById('previewLossAmount').textContent = `₹${lossAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}


// Receive form submit handler
document.getElementById('receiveWeightForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!activeReceiveRecord) return;

  const recordId = document.getElementById('receiveRecordId').value;
  const receivedWeight = parseFloat(document.getElementById('receivedWeightInput').value);
  const saveBtn = document.getElementById('saveReceiveBtn');

  if (isNaN(receivedWeight) || receivedWeight < 0) {
    showToast('Please enter a valid received weight.', 'warning');
    return;
  }

  saveBtn.disabled = true;
  saveBtn.innerHTML = `<span>⏳</span> Calculating & Verifying...`;

  try {
    const res = await api.put(`/records/${recordId}/receive`, {
      received_weight: receivedWeight
    });

    if (res.success && res.record) {
      showToast(`Record ${recordId} completed! Loss: ₹${res.record.loss_amount.toFixed(2)}`, 'success');

      // Sync to Cloud Firestore if available and await confirmation
      if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
        try {
          await window.FirebaseCloud.updateProductionRecord(recordId, res.record);
        } catch (fbErr) {
          console.warn('Firestore receive sync note:', fbErr.message);
        }
      }

      closeReceiveModal();
      await loadDashboardData();
      if (document.getElementById('tab-live-records')?.classList.contains('active')) {
        loadLiveRecords();
      }
      if (document.getElementById('tab-history')?.classList.contains('active')) {
        loadHistoryData();
      }
    }
  } catch (err) {
    showToast(err.message || 'Failed to complete record.', 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerHTML = `<span>💾</span> Confirm & Save to Cloud`;
  }
});
