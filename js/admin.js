async function loadAdminData() {
  await loadAdminBranches();
  await loadAdminGoldItems();
}

async function loadAdminBranches() {
  const container = document.getElementById('adminBranchesList');
  if (!container) return;

  try {
    const res = await api.get('/branches');
    if (res.success && res.branches) {
      container.innerHTML = res.branches.map(b => `
        <div style="background: #FFFFFF; padding: 12px 14px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; border: 1px solid var(--border-color); box-shadow: var(--shadow-xs);">
          <div>
            <strong style="color: var(--text-main); font-size: 0.92rem;">${b.branch_name}</strong> 
            <span style="font-family: var(--font-mono); color: var(--accent-primary); margin-left: 6px; font-weight: 700;">[${b.branch_code}]</span>
          </div>
          <span style="font-size: 0.72rem; background: var(--accent-green-light); color: var(--accent-green); border: 1px solid var(--accent-green-border); padding: 3px 8px; border-radius: 10px; font-weight: 700;">${b.status}</span>
        </div>
      `).join('');
    }
  } catch (err) {
    console.error('Failed to load branches for admin:', err);
  }
}

async function loadAdminGoldItems() {
  const container = document.getElementById('adminGoldItemsList');
  if (!container) return;

  try {
    const res = await api.get('/gold-items?all=true');
    if (res.success && res.items) {
      if (res.items.length === 0) {
        container.innerHTML = `<div style="color: var(--text-dim); font-size: 0.82rem;">No gold items registered.</div>`;
        return;
      }

      container.innerHTML = res.items.map(item => {
        const isActive = item.status === 'ACTIVE';
        const badgeStyle = isActive 
          ? 'background: var(--accent-green-light); color: var(--accent-green); border: 1px solid var(--accent-green-border);'
          : 'background: var(--accent-red-light); color: var(--accent-red); border: 1px solid var(--accent-red-border);';

        return `
          <div style="background: #FFFFFF; padding: 10px 12px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; border: 1px solid var(--border-color); box-shadow: var(--shadow-xs);">
            <div>
              <span style="font-family: var(--font-mono); background: var(--bg-card-alt); border: 1px solid var(--border-color); padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.78rem; color: var(--accent-primary);">${item.item_code}</span>
              <strong style="color: var(--text-main); font-size: 0.88rem; margin-left: 6px;">${item.item_name}</strong>
            </div>
            <div style="display: flex; gap: 6px; align-items: center;">
              <span style="font-size: 0.68rem; padding: 2px 7px; border-radius: 8px; font-weight: 700; ${badgeStyle}">${item.status}</span>
              <button type="button" class="btn-action-sm" onclick="toggleGoldItemStatus('${item.item_id}', '${item.status}')" title="${isActive ? 'Deactivate' : 'Activate'}" style="padding: 3px 8px; font-size: 0.72rem;">
                ${isActive ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  } catch (err) {
    console.error('Failed to load gold items for admin:', err);
  }
}

// Toggle Gold Item Status (Active <-> Inactive)
window.toggleGoldItemStatus = async function(itemId, currentStatus) {
  const newStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  try {
    const res = await api.put(`/gold-items/${itemId}`, { status: newStatus });
    if (res.success) {
      showToast(`Gold item status updated to ${newStatus}.`, 'success');
      await loadAdminGoldItems();
      if (typeof loadGoldItemsDropdown === 'function') {
        await loadGoldItemsDropdown();
      }
    }
  } catch (err) {
    showToast(err.message || 'Failed to update gold item status.', 'error');
  }
};

// Create new user submit handler
document.getElementById('adminCreateUserForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = document.getElementById('newUsername').value.trim();
  const name = document.getElementById('newName').value.trim();
  const password = document.getElementById('newPassword').value;
  const role = document.getElementById('newRole').value;
  const branch_id = document.getElementById('newUserBranch').value;

  try {
    const res = await api.post('/admin/users', {
      username,
      name,
      password,
      role,
      branch_id: branch_id || undefined
    });

    if (res.success) {
      showToast(`User account for ${name} created successfully!`, 'success');

      // Sync user to Firebase Firestore
      if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
        window.FirebaseCloud.createUser({
          user_id: res.user?.user_id || `USR${Date.now().toString().slice(-4)}`,
          username: username.toUpperCase(),
          password: password,
          name: name,
          role: role,
          branch_id: branch_id || null,
          status: 'ACTIVE',
          created_at: new Date().toISOString()
        });
      }

      document.getElementById('adminCreateUserForm').reset();
    }
  } catch (err) {
    showToast(err.message || 'Failed to create user account.', 'error');
  }
});

// Create new gold item submit handler
document.getElementById('adminCreateGoldItemForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const item_code = document.getElementById('newGoldItemCode').value.trim();
  const item_name = document.getElementById('newGoldItemName').value.trim();
  const status = document.getElementById('newGoldItemStatus').value;
  const submitBtn = document.getElementById('adminCreateGoldItemBtn');

  if (!item_code || !item_name) {
    showToast('Item code and item name are required.', 'warning');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Saving Gold Item...';

  try {
    const res = await api.post('/gold-items', {
      item_code,
      item_name,
      status
    });

    if (res.success) {
      showToast(`Gold item "${res.item.display_name}" created successfully!`, 'success');

      // Sync gold item to Firebase Firestore
      if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
        window.FirebaseCloud.saveGoldItem(res.item);
      }

      document.getElementById('adminCreateGoldItemForm').reset();
      await loadAdminGoldItems();
      if (typeof loadGoldItemsDropdown === 'function') {
        await loadGoldItemsDropdown();
      }
    }
  } catch (err) {
    showToast(err.message || 'Failed to create gold item.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = `<span>⊕</span> Add Gold Item`;
  }
});

// Seed all data to Firebase Firestore (Admin 1-Click Action)
window.seedDataToFirebaseNow = async function() {
  if (!window.FirebaseCloud || !window.FirebaseCloud.isAvailable()) {
    showToast('Firebase is not initialized. Please configure your Firebase keys first.', 'error');
    return;
  }

  try {
    showToast('Syncing all branches, users (with usernames/passwords) and gold items to Firebase...', 'info');
    const result = await window.FirebaseCloud.seedAllDataToFirebase();
    showToast(`Successfully seeded ${result.users} users, ${result.branches} branches, and ${result.gold_items} gold items to Cloud Firestore!`, 'success');
  } catch (err) {
    showToast(err.message || 'Failed to seed data to Firebase.', 'error');
  }
};
