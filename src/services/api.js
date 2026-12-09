// API Client for Surat Ajuan Online connected via proxy /api to Node.js / Express Backend (MySQL 'portal')
const API_BASE = "/api";
export const AUTH_TOKEN_KEY = "suratajuan_auth_token_v2";

export const getAuthToken = () => {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || null;
  } catch {
    return null;
  }
};

export const setAuthToken = (token) => {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {}
};

export const clearAuthToken = () => {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {}
};

export const getAuthHeaders = (extraHeaders = {}) => {
  const token = getAuthToken();
  return token
    ? { ...extraHeaders, Authorization: `Bearer ${token}` }
    : { ...extraHeaders };
};

export const apiFetch = async (url, options = {}) => {
  const headers = getAuthHeaders(options.headers || {});
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && typeof window !== "undefined") {
    clearAuthToken();
    try {
      localStorage.removeItem("suratajuan_current_user_v2");
    } catch {}
    window.dispatchEvent(new Event("auth_change"));
  }
  return res;
};

export const api = {
  // 0. Authentication
  async login(username, password) {
    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  async ssoLogin(sso) {
    try {
      const res = await fetch(`${API_BASE}/sso-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sso }),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  // 1. Cabang (17 Cabang Resmi)
  async getCabang() {
    try {
      const res = await apiFetch(`${API_BASE}/cabang`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      console.warn("API getCabang fallback:", e.message);
      return null;
    }
  },

  async saveCabang(branch) {
    try {
      const isEdit = Boolean(branch.id && branch.id === branch.code);
      const url = isEdit
        ? `${API_BASE}/cabang/${branch.id}`
        : `${API_BASE}/cabang`;
      const method = isEdit ? "PUT" : "POST";
      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(branch),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  // 2. HRD Jabatan (J01 s.d J32)
  async getJabatan() {
    try {
      const res = await apiFetch(`${API_BASE}/jabatan`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      console.warn("API getJabatan fallback:", e.message);
      return null;
    }
  },

  // 2b. Master Produk
  async getProduk() {
    try {
      const res = await apiFetch(`${API_BASE}/produk`);
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : null;
    } catch (e) {
      console.warn("API getProduk fallback:", e.message);
      return null;
    }
  },

  // 2c. Internal Memo (Mobile Only)
  async getInternalMemo(userId = null) {
    try {
      const url = userId
        ? `${API_BASE}/internal_memo?userId=${userId}`
        : `${API_BASE}/internal_memo`;
      const res = await apiFetch(url);
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : [];
    } catch (e) {
      console.warn("API getInternalMemo error:", e.message);
      return [];
    }
  },

  async markInternalMemoRead(memoId, userId) {
    try {
      const res = await apiFetch(`${API_BASE}/internal_memo/${memoId}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  async acknowledgeInternalMemo(memoId, userId, status = "paham") {
    try {
      const res = await apiFetch(`${API_BASE}/internal_memo/${memoId}/ack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, status }),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  // 3. Pengguna / Users
  async getUsers() {
    try {
      const res = await apiFetch(`${API_BASE}/users`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      console.warn("API getUsers fallback:", e.message);
      return null;
    }
  },

  // 4. Templates
  async getTemplates() {
    try {
      const res = await apiFetch(`${API_BASE}/templates`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      console.warn("API getTemplates fallback:", e.message);
      return null;
    }
  },

  async saveTemplate(tpl) {
    try {
      const res = await apiFetch(`${API_BASE}/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tpl),
      });
      return await res.json();
    } catch (e) {
      console.warn("API saveTemplate error:", e.message);
      return { success: false, message: e.message };
    }
  },

  async toggleTemplate(id) {
    try {
      const res = await apiFetch(`${API_BASE}/templates/${id}/toggle`, {
        method: "PATCH",
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  async deleteTemplate(id) {
    try {
      const res = await apiFetch(`${API_BASE}/templates/${id}`, {
        method: "DELETE",
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  // 4b. Categories (Template Categories in MySQL)
  async getCategories() {
    try {
      const res = await apiFetch(`${API_BASE}/categories`);
      const json = await res.json();
      return json.success && Array.isArray(json.data) ? json.data : null;
    } catch (e) {
      console.warn("API getCategories fallback:", e.message);
      return null;
    }
  },

  async addCategory(name) {
    try {
      const res = await apiFetch(`${API_BASE}/categories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      return await res.json();
    } catch (e) {
      console.warn("API addCategory error:", e.message);
      return { success: false, message: e.message };
    }
  },

  async updateCategory(oldName, newName) {
    try {
      const res = await apiFetch(`${API_BASE}/categories`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldName, newName }),
      });
      return await res.json();
    } catch (e) {
      console.warn("API updateCategory error:", e.message);
      return { success: false, message: e.message };
    }
  },

  async deleteCategory(name) {
    try {
      const res = await apiFetch(
        `${API_BASE}/categories/${encodeURIComponent(name)}`,
        {
          method: "DELETE",
        },
      );
      return await res.json();
    } catch (e) {
      console.warn("API deleteCategory error:", e.message);
      return { success: false, message: e.message };
    }
  },

  // Settings (Global Settings & WhatsApp Settings in MySQL)
  async getSetting(key) {
    try {
      const res = await apiFetch(`${API_BASE}/settings/${key}`);
      const json = await res.json();
      return json.success ? json.data : null;
    } catch (e) {
      console.warn(`API getSetting(${key}) fallback:`, e.message);
      return null;
    }
  },

  async saveSetting(key, value) {
    try {
      const res = await apiFetch(`${API_BASE}/settings/${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value }),
      });
      return await res.json();
    } catch (e) {
      console.warn(`API saveSetting(${key}) error:`, e.message);
      return { success: false, message: e.message };
    }
  },

  async getWhatsAppSettings() {
    try {
      const res = await apiFetch(`${API_BASE}/settings/whatsapp`);
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  async saveWhatsAppSettings(settings) {
    try {
      const res = await apiFetch(`${API_BASE}/settings/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  async testWhatsApp(phone) {
    try {
      const res = await apiFetch(`${API_BASE}/whatsapp/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  // 5. Letters (Surat Ajuan)
  async getLetters(user = null) {
    try {
      let u = user;
      if (!u && typeof window !== "undefined") {
        try {
          const raw =
            localStorage.getItem("suratajuan_current_user_v2") ||
            localStorage.getItem("suratajuan_current_user");
          if (raw) u = JSON.parse(raw);
        } catch {}
      }
      const params = new URLSearchParams();
      if (u) {
        if (u.id) params.set("userId", String(u.id));
        if (u.name) params.set("userName", String(u.name));
        if (u.username) params.set("username", String(u.username));
        if (u.kodeJabatan) params.set("kodeJabatan", String(u.kodeJabatan));
      }
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await apiFetch(`${API_BASE}/letters${qs}`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      console.warn("API getLetters fallback:", e.message);
      return null;
    }
  },

  async saveLetter(letter) {
    try {
      const res = await apiFetch(`${API_BASE}/letters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(letter),
      });
      return await res.json();
    } catch (e) {
      console.warn("API saveLetter error:", e.message);
      return { success: false, message: e.message };
    }
  },

  async submitDecision(
    letterId,
    action,
    notes,
    userName,
    kodeJabatan,
    isKnownBy = false,
    signature = null,
  ) {
    try {
      const res = await apiFetch(`${API_BASE}/letters/${letterId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          notes,
          userName,
          kodeJabatan,
          isKnownBy,
          signature,
        }),
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  async deleteLetter(letterId) {
    try {
      const res = await apiFetch(`${API_BASE}/letters/${letterId}`, {
        method: "DELETE",
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  // Upload Lampiran ke public/lampiran di server
  async uploadLampiran(fileData) {
    try {
      const res = await apiFetch(`${API_BASE}/upload-lampiran`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fileData),
      });
      return await res.json();
    } catch (e) {
      console.warn("API uploadLampiran error:", e.message);
      return { success: false, message: e.message };
    }
  },

  // 6. Comments / Chat Surat
  async getComments(letterId) {
    try {
      const res = await apiFetch(`${API_BASE}/letters/${letterId}/comments`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      console.warn("API getComments error:", e.message);
      return [];
    }
  },

  async addComment(letterId, comment) {
    try {
      const res = await apiFetch(`${API_BASE}/letters/${letterId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(comment),
      });
      return await res.json();
    } catch (e) {
      console.warn("API addComment error:", e.message);
      return { success: false, message: e.message };
    }
  },

  // 7. Audit Logs
  async getAuditLogs(letterId) {
    try {
      const res = await apiFetch(`${API_BASE}/audit_logs/${letterId}`);
      const json = await res.json();
      return json.success ? json.data : [];
    } catch (e) {
      return [];
    }
  },

  // 8. Share Letter (Bagikan Akses Surat ke User Lain)
  async shareLetter(letterId, sharedWith) {
    try {
      const res = await apiFetch(`${API_BASE}/letters/${letterId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sharedWith }),
      });
      return await res.json();
    } catch (e) {
      console.warn("API shareLetter error:", e.message);
      return { success: false, message: e.message };
    }
  },
};
