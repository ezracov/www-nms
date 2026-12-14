const NMSAuth = (() => {
  function getTokenFromURL() {
    const params = new URLSearchParams(window.location.search);
    return (params.get("token") || "").trim();
  }

  function getHeaders() {
    return {
      "Content-Type": "application/json",
      apikey: NMS_CONFIG.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${NMS_CONFIG.SUPABASE_ANON_KEY}`,
    };
  }

  async function validateToken(token, moduleId = "portal") {
    if (!token) {
      return {
        valid: false,
        message: "Token akses tidak ditemukan pada URL. Gunakan tautan dengan format ?token=XXXXXXX.",
      };
    }

    try {
      const url = `${NMS_CONFIG.SUPABASE_URL}/rest/v1/rpc/nms_verify_token`;
      const res = await fetch(url, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          p_token: token,
          p_module_id: moduleId,
          p_user_agent: navigator.userAgent,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`HTTP ${res.status}: ${errText}`);
      }

      const data = await res.json();
      const row = Array.isArray(data) ? data[0] : data;

      if (!row || !row.is_valid) {
        return {
          valid: false,
          message: (row && row.message) || "Token tidak valid.",
        };
      }

      return {
        valid: true,
        token,
        user: {
          name: row.user_name,
          department: row.department,
          role: row.role,
          allowed_modules: row.allowed_modules || [],
        },
      };
    } catch (err) {
      console.error("Supabase auth error:", err);
      return {
        valid: false,
        message: "Gagal memverifikasi token ke Supabase. Periksa URL/Anon Key atau koneksi internet.",
      };
    }
  }

  async function fetchModules() {
    try {
      const url = `${NMS_CONFIG.SUPABASE_URL}/rest/v1/nms_modules?status=neq.inactive&order=sort_order.asc`;
      const res = await fetch(url, {
        method: "GET",
        headers: getHeaders(),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn("Gagal memuat nms_modules dari Supabase, memakai fallback lokal:", err);
      return typeof NMS_MODULES !== "undefined" ? NMS_MODULES : [];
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
    fetchModules,
    canAccessModule,
  };
})();