class ApiClient {
  constructor() {
    this.token = this.getStoredToken();
    this.isHandlingUnauthorized = false;
  }

  getStoredToken() {
    try {
      return localStorage.getItem('ssj_auth_token') || sessionStorage.getItem('ssj_auth_token') || null;
    } catch (e) {
      return null;
    }
  }

  setToken(token) {
    this.token = token;
    try {
      if (token) {
        localStorage.setItem('ssj_auth_token', token);
        sessionStorage.setItem('ssj_auth_token', token);
      } else {
        localStorage.removeItem('ssj_auth_token');
        sessionStorage.removeItem('ssj_auth_token');
        localStorage.removeItem('ssj_user');
        sessionStorage.removeItem('ssj_user');
      }
    } catch (e) {}
  }

  getToken() {
    if (!this.token) {
      this.token = this.getStoredToken();
    }
    return this.token;
  }

  async request(endpoint, options = {}) {
    const url = `${CONFIG.API_BASE_URL}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    // Check offline state
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.updateOfflineStatus(true);
      throw new Error('Network Unavailable. Your device appears to be offline.');
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers
      });

      this.updateOfflineStatus(false);

      const data = await response.json().catch(() => ({}));

      // Handle 401 Unauthorized
      if (response.status === 401) {
        // Only trigger session expiration for protected endpoints when an authenticated token exists
        const isPublicEndpoint = endpoint.includes('/auth/login') || 
                                 endpoint.includes('/branches') || 
                                 endpoint.includes('/gold-price') ||
                                 endpoint.includes('/auth/me');

        if (!isPublicEndpoint && token && (data.code === 'TOKEN_EXPIRED' || data.code === 'INVALID_TOKEN' || response.status === 401)) {
          this.handleUnauthorized();
        }
      }

      if (!response.ok) {
        const errorMsg = data.message || `Server error (Status ${response.status})`;
        const error = new Error(errorMsg);
        error.status = response.status;
        error.code = data.code;
        throw error;
      }

      return data;
    } catch (err) {
      if (err.name === 'TypeError' && err.message.includes('fetch')) {
        this.updateOfflineStatus(true);
        throw new Error('Unable to connect to the cloud server. Working in offline mode.');
      }
      throw err;
    }
  }

  updateOfflineStatus(isOffline) {
    const banner = document.getElementById('offlineBanner');
    if (banner) {
      if (isOffline) {
        banner.classList.add('active');
      } else {
        banner.classList.remove('active');
      }
    }
  }

  handleUnauthorized() {
    if (this.isHandlingUnauthorized) return;
    this.isHandlingUnauthorized = true;

    console.warn('Session expired or unauthorized token detected. Clearing session.');
    this.setToken(null);
    currentUser = null;

    showToast('Your session has expired. Please login again.', 'warning');

    // Switch to login screen cleanly without triggering window.location.reload() loops
    if (typeof showLoginScreen === 'function') {
      showLoginScreen();
    }

    setTimeout(() => {
      this.isHandlingUnauthorized = false;
    }, 5000);
  }

  get(endpoint, params = {}) {
    const queryString = new URLSearchParams(params).toString();
    const url = queryString ? `${endpoint}?${queryString}` : endpoint;
    return this.request(url, { method: 'GET' });
  }

  post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  }

  put(endpoint, body) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  }

  delete(endpoint, body) {
    return this.request(endpoint, {
      method: 'DELETE',
      body: body ? JSON.stringify(body) : undefined
    });
  }
}

const api = new ApiClient();

// Toast helper
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'error') icon = '❌';
  if (type === 'warning') icon = '⚠️';

  toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}
