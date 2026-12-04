let currentDeleteRecord = {
  id: null,
  itemName: '',
  issueWeight: 0,
  securityCode: ''
};

window.openDeleteModal = function(recordId, itemName, issueWeight) {
  currentDeleteRecord = {
    id: recordId,
    itemName: itemName || 'Production Item',
    issueWeight: issueWeight || 0,
    securityCode: ''
  };

  const modal = document.getElementById('deleteRecordModal');
  const summary = document.getElementById('delRecordSummary');
  const codeInput = document.getElementById('deleteSecurityCodeInput');
  const step1 = document.getElementById('deleteStep1');
  const step2 = document.getElementById('deleteStep2');

  if (summary) {
    summary.textContent = `${recordId} — ${itemName} (${parseFloat(issueWeight || 0).toFixed(3)}g)`;
  }

  if (codeInput) {
    codeInput.value = '';
  }

  if (step1 && step2) {
    step1.style.display = 'flex';
    step2.style.display = 'none';
  }

  if (modal) {
    modal.classList.add('active');
    setTimeout(() => codeInput?.focus(), 100);
  }
};

window.closeDeleteModal = function() {
  const modal = document.getElementById('deleteRecordModal');
  if (modal) {
    modal.classList.remove('active');
  }
  currentDeleteRecord = { id: null, itemName: '', issueWeight: 0, securityCode: '' };
};

// STEP 1: Verify Code entered -> Transition to STEP 2 Confirmation
document.getElementById('verifyDeleteCodeBtn')?.addEventListener('click', () => {
  const codeInput = document.getElementById('deleteSecurityCodeInput');
  const code = codeInput?.value?.trim();

  if (!code) {
    showToast('Please enter the branch secret security code.', 'warning');
    codeInput?.focus();
    return;
  }

  currentDeleteRecord.securityCode = code;

  const step1 = document.getElementById('deleteStep1');
  const step2 = document.getElementById('deleteStep2');
  const confirmId = document.getElementById('delConfirmRecordId');

  if (confirmId) {
    confirmId.textContent = `${currentDeleteRecord.id} (${currentDeleteRecord.itemName})`;
  }

  if (step1 && step2) {
    step1.style.display = 'none';
    step2.style.display = 'flex';
  }
});

// Allow Enter key on secret code input to proceed to Step 2
document.getElementById('deleteSecurityCodeInput')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    document.getElementById('verifyDeleteCodeBtn')?.click();
  }
});

// STEP 2: Final Confirmation -> Execute API Delete Request
document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
  if (!currentDeleteRecord.id || !currentDeleteRecord.securityCode) {
    showToast('Invalid delete request parameters.', 'error');
    return;
  }

  const confirmBtn = document.getElementById('confirmDeleteBtn');
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<span>⏳</span> Deleting...';
  }

  try {
    let apiDeleted = false;
    let apiError = null;

    try {
      const res = await api.delete(`/records/${currentDeleteRecord.id}`, {
        security_code: currentDeleteRecord.securityCode
      });
      if (res && res.success) {
        apiDeleted = true;
      }
    } catch (apiErr) {
      apiError = apiErr;
      console.warn('Backend API delete response:', apiErr.message);
      if (apiErr.code === 'INVALID_SECURITY_CODE' || (apiErr.message && apiErr.message.toLowerCase().includes('security code'))) {
        throw apiErr;
      }
    }

    // Permanently delete from Cloud Firestore if available
    let fbDeleted = false;
    if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
      try {
        await window.FirebaseCloud.deleteProductionRecord(currentDeleteRecord.id);
        fbDeleted = true;
      } catch (fbErr) {
        console.error('Firebase permanent delete error:', fbErr);
      }
    }

    // If neither backend nor Firebase deleted it, and it was a real failure (not just already deleted)
    if (!apiDeleted && !fbDeleted) {
      if (apiError && !apiError.message.includes('Record not found')) {
        throw apiError;
      }
    }

    showToast(`Record ${currentDeleteRecord.id} deleted successfully.`, 'success');
    closeDeleteModal();

    // Immediately reload dashboard data, live records, and history data so UI, charts, and caches are clean
    await loadDashboardData();
    if (typeof loadLiveRecords === 'function') {
      loadLiveRecords();
    }
    if (typeof loadHistoryData === 'function') {
      loadHistoryData();
    }
  } catch (err) {
    console.error('Delete error:', err);
    showToast(err.message || 'Failed to delete record.', 'error');

    // Return to step 1 so user can re-enter security code if invalid
    const step1 = document.getElementById('deleteStep1');
    const step2 = document.getElementById('deleteStep2');
    if (step1 && step2) {
      step1.style.display = 'flex';
      step2.style.display = 'none';
      const codeInput = document.getElementById('deleteSecurityCodeInput');
      codeInput?.focus();
      codeInput?.select();
    }
  } finally {
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = '<span>🗑️</span> Yes, Permanently Delete';
    }
  }
});
