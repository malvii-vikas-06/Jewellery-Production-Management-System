// Main Application Controller
document.addEventListener('DOMContentLoaded', async () => {
  // 1. Initialize Network Listeners
  window.addEventListener('online', () => {
    api.updateOfflineStatus(false);
    showToast('Network restored. Cloud connection active.', 'success');
  });

  window.addEventListener('offline', () => {
    api.updateOfflineStatus(true);
    showToast('Network lost. Working in read-only mode.', 'error');
  });

  // 2. Tab Navigation Switching
  const navTabs = document.querySelectorAll('.nav-tab-btn');
  navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetId = tab.dataset.tab;
      
      navTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      document.querySelectorAll('.view-section').forEach(sec => {
        sec.classList.remove('active');
      });

      const targetSection = document.getElementById(targetId);
      if (targetSection) {
        targetSection.classList.add('active');
      }

      // Tab specific triggers
      if (targetId === 'tab-new-entry') {
        loadDashboardData();
      } else if (targetId === 'tab-live-records') {
        loadLiveRecords();
      } else if (targetId === 'tab-history') {
        loadHistoryData();
      } else if (targetId === 'tab-admin') {
        loadAdminData();
      }
    });
  });

  // 3. Real-Time Live Bullion Ticker Stream (Mobile & Battery Optimized)
  setInterval(() => {
    if (document.visibilityState !== 'hidden') {
      fetchLiveGoldPrice();
    }
  }, 3000); // 3-second live update

  // Periodic dashboard records sync (active tab only)
  setInterval(() => {
    if (currentUser && document.visibilityState !== 'hidden') {
      const newEntryTab = document.getElementById('tab-new-entry');
      if (newEntryTab && newEntryTab.classList.contains('active')) {
        loadDashboardData();
      }
    }
  }, 15000);

  // 4. Initialize Auth & Launch
  await initAuth();
});

// Global HTML entity sanitizer to protect against Stored / DOM XSS in tables and modals
window.escapeHtml = function(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

