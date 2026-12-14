const NMSAuth = (() => {
  // Data simulasi sementara sebelum dihubungkan ke tabel `nms_tokens` di Supabase
  const MOCK_TOKENS = {
    "SUPER2026": {
      name: "Mochamad Ezra R.",
      department: "Accounting & System Admin",
      role: "superuser",
      allowed_modules: ["*"], // "*" = akses semua modul
      is_active: true,
    },
    "PROD001": {
      name: "Leader Produksi",
      department: "Production",
      role: "report",
      allowed_modules: ["horenso", "assignment", "quality"],
      is_active: true,
    },
    "GA002": {
      name: "Admin Purchasing & HR",
      department: "GA / HR",
      role: "report",
      allowed_modules: ["purchase", "attendance", "horenso"],
      is_active: true,
    },
  };

  function getTokenFromURL() {
    const params = new URLSearchParams(window.location.search);
    return (params.get("token") || "").trim();
  }

  async function validateToken(token) {
    if (!token) {
      return { valid: false, message: "Token akses tidak ditemukan pada URL. Gunakan tautan dengan format ?token=XXXXXXX." };
    }

    // Mode Mock (lokal / testing awal)
    if (NMS_CONFIG.USE_MOCK_AUTH || !NMS_CONFIG.SUPABASE_URL) {
      const record = MOCK_TOKENS[token];
      if (!record) {
        return { valid: false, message: "Token tidak valid atau tidak terdaftar di sistem." };
      }
      if (!record.is_active) {
        return { valid: false, message: "Token ini sudah dinonaktifkan. Hubungi Superuser." };
      }
      return { valid: true, token, user: record };
    }

    // Mode Live Supabase REST API (tanpa perlu library tambahan)
    try {
      const url = `${NMS_CONFIG.SUPABASE_URL}/rest/v1/nms_tokens?token=eq.${encodeURIComponent(token)}&select=*`;
      const res = await fetch(url, {
        headers: {
          apikey: NMS_CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${NMS_CONFIG.SUPABASE_ANON_KEY}`,
        },
      });
      const rows = await res.json();
      if (!rows || rows.length === 0) {
        return { valid: false, message: "Token tidak ditemukan di database." };
      }
      const record = rows[0];
      if (!record.is_active) {
        return { valid: false, message: "Status token nonaktif." };
      }
      return { valid: true, token, user: record };
    } catch (err) {
      return { valid: false, message: "Gagal memverifikasi token ke server. Periksa koneksi internet." };
    }
  }

  function canAccessModule(user, moduleId) {
    if (!user || !Array.isArray(user.allowed_modules)) return false;
    if (user.role === "superuser" || user.allowed_modules.includes("*")) return true;
    return user.allowed_modules.includes(moduleId);
  }

  return {
    getTokenFromURL,
    validateToken,
    canAccessModule,
  };
})();