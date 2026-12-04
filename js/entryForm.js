// State flag to prevent double submissions on Enter
let isSubmittingEntry = false;

// Purity pill buttons
document.querySelectorAll('.purity-pill-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.purity-pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('entryPurity').value = btn.dataset.purity;
  });
});

// Dynamic Date Window: Asia/Kolkata timezone (Today & Past Dates Only: Future Dates Strictly Disallowed)
function getEntryDateBounds() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const todayStr = formatter.format(new Date()); // YYYY-MM-DD
  return { todayStr };
}

function initEntryDateField() {
  const dateInput = document.getElementById('entryDate');
  if (dateInput) {
    const { todayStr } = getEntryDateBounds();
    dateInput.max = todayStr;
    dateInput.removeAttribute('min');
    if (!dateInput.value) {
      dateInput.value = todayStr;
    }

    // Attach change/input listeners to proactively block future dates on user selection
    if (!dateInput.dataset.futureGuardBound) {
      dateInput.dataset.futureGuardBound = 'true';
      const enforceDateLimit = () => {
        const { todayStr: currentMax } = getEntryDateBounds();
        dateInput.max = currentMax;
        if (dateInput.value && dateInput.value > currentMax) {
          showToast('Future dates are not allowed. Please select today or a previous date.', 'error');
          dateInput.value = currentMax;
        }
      };
      dateInput.addEventListener('change', enforceDateLimit);
      dateInput.addEventListener('input', enforceDateLimit);
    }
  }
}

// Load active Gold Items from Master Catalog
async function loadGoldItemsDropdown() {
  const itemSelect = document.getElementById('entryItemName');
  if (!itemSelect) return;

  try {
    const res = await api.get('/gold-items');
    if (res.success && res.items && res.items.length > 0) {
      const currentVal = itemSelect.value;
      itemSelect.innerHTML = res.items.map(item => {
        const val = item.display_name || `${item.item_code} — ${item.item_name}`;
        return `<option value="${val}">${val}</option>`;
      }).join('');

      // Preserve selection if valid
      if (currentVal && Array.from(itemSelect.options).some(o => o.value === currentVal)) {
        itemSelect.value = currentVal;
      }
    }
  } catch (err) {
    console.warn('Using default gold items list:', err.message);
  }
}

// Initialize date limits and item catalog on script load
document.addEventListener('DOMContentLoaded', () => {
  initEntryDateField();
  loadGoldItemsDropdown();
});
if (document.readyState === 'complete' || document.readyState === 'interactive') {
  initEntryDateField();
  loadGoldItemsDropdown();
}

// Canonical Form Submit Handler (Single entry point for both Button Click and Enter key)
document.getElementById('newEntryForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  e.stopPropagation();

  // Problem 1C: Check auth state before submission
  if (typeof currentUser === 'undefined' || !currentUser) {
    showToast('Authentication required. Please log in before creating records.', 'error');
    return;
  }

  // Problem 1A / 1I: Prevent duplicate submission on rapid Enter key presses
  if (isSubmittingEntry) return;

  const dateInput = document.getElementById('entryDate');
  const itemNameInput = document.getElementById('entryItemName');
  const weightInput = document.getElementById('entryIssueWeight');
  const purityInput = document.getElementById('entryPurity');
  const addBtn = document.getElementById('addEntryBtn');

  const date = dateInput?.value?.trim();
  const itemName = itemNameInput?.value?.trim();
  const issueWeight = parseFloat(weightInput?.value);
  const purity = parseFloat(purityInput?.value);

  if (!date) {
    showToast('Please select a production date.', 'warning');
    dateInput?.focus();
    return;
  }

  if (!itemName) {
    showToast('Please select an item.', 'warning');
    itemNameInput?.focus();
    return;
  }

  if (isNaN(issueWeight) || issueWeight <= 0) {
    showToast('Please enter a valid weight greater than 0.', 'warning');
    weightInput?.focus();
    return;
  }

  // Strict Pre-flight Date Validation: allow today and past dates only, reject future dates
  const { todayStr } = getEntryDateBounds();
  if (date > todayStr) {
    showToast('Future dates are not allowed. Please select today or a previous date.', 'error');
    dateInput.value = todayStr;
    dateInput?.focus();
    return;
  }

  // Lock submission state
  isSubmittingEntry = true;
  if (addBtn) {
    addBtn.disabled = true;
    addBtn.innerHTML = `<span>⏳</span> Saving...`;
  }

  try {
    // 1. Authoritative Backend Creation
    const res = await api.post('/records', {
      date,
      item_name: itemName,
      issue_weight: issueWeight,
      purity
    });

    if (res.success && res.record) {
      // 2. Direct Firebase Cloud Firestore Write (Problem 1F: Await confirmation)
      if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
        await window.FirebaseCloud.saveProductionRecord(res.record);
      }
      
      showToast(`Record ${res.record.record_id} saved to Cloud Database!`, 'success');

      // 3. Clear only weight input, keep date and item for high-speed workflow
      if (weightInput) {
        weightInput.value = '';
        weightInput.focus();
      }
      
      // 4. Update UI: If real-time listener is not active, reload dashboard
      if (!window.FirebaseCloud || !window.FirebaseCloud.isAvailable()) {
        await loadDashboardData();
      }
    } else {
      throw new Error(res.message || 'Server rejected record creation.');
    }
  } catch (err) {
    console.error('Record creation error:', err);
    showToast(err.message || 'Failed to save record to cloud. Your data has been preserved.', 'error');
    // Note: Do NOT clear weight input on failure so user does not lose their entered data
  } finally {
    isSubmittingEntry = false;
    if (addBtn) {
      addBtn.disabled = false;
      addBtn.innerHTML = `<span>⊕</span> Add Entry <kbd style="margin-left: 4px; font-size: 0.7rem; opacity: 0.8;">Enter</kbd>`;
    }
  }
});

// Reset button handler
document.getElementById('resetEntryBtn')?.addEventListener('click', resetEntryForm);

function resetEntryForm() {
  const weightInput = document.getElementById('entryIssueWeight');
  const itemSelect = document.getElementById('entryItemName');
  if (weightInput) weightInput.value = '';
  if (itemSelect) itemSelect.selectedIndex = 0;
  
  // Reset purity to default 92%
  document.querySelectorAll('.purity-pill-btn').forEach(b => {
    if (b.dataset.purity === '92.0') {
      b.classList.add('active');
    } else {
      b.classList.remove('active');
    }
  });
  const purityInput = document.getElementById('entryPurity');
  if (purityInput) purityInput.value = '92.0';
  weightInput?.focus();
}

// Global Keyboard shortcuts: Esc to cancel/reset form
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const activeModal = document.querySelector('.modal-overlay.active');
    if (activeModal) {
      activeModal.classList.remove('active');
    } else {
      resetEntryForm();
    }
  }
});
