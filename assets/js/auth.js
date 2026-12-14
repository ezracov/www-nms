const NMSAuth = (() => {
  // Data simulasi sementara sebelum dihubungkan ke tabel `nms_tokens` di Supabase
  const MOCK_TOKENS = {
    "SUPER2026": { name: "Mochamad Ezra R.", department: "Accounting & System Admin", role: "superuser", allowed_modules: ["*"], is_active: true,},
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
"JST4312": { name: "KAZUHIRO SHIMAZU", department: "PD", role: "report", allowed_modules: ["*"], is_active: true,},
"AAE2965": { name: "KENJI SHIMAZU", department: "ENGINEERING", role: "report", allowed_modules: ["*"], is_active: true,},
"CFT9096": { name: "KEISUKE KAWASAKI", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"PLO5789": { name: "REYNALDI PUTRA UTAMA", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"CKY5684": { name: "ARIEF MULYANA", department: "QA", role: "report", allowed_modules: ["*"], is_active: true,},
"IXZ6735": { name: "JOKO WIYANTO", department: "HRGA", role: "report", allowed_modules: ["*"], is_active: true,},
"DGV4155": { name: "SUTRISNO", department: "FAD-EXIM", role: "report", allowed_modules: ["*"], is_active: true,},
"EDK1342": { name: "ISMET RAHADIAN", department: "FAD-EXIM", role: "report", allowed_modules: ["*"], is_active: true,},
"GSQ6725": { name: "YULI ROSMANIAR", department: "PPIC", role: "report", allowed_modules: ["*"], is_active: true,},
"HDD1234": { name: "KAMALLUDIN", department: "HRGA", role: "report", allowed_modules: ["*"], is_active: true,},
"RZC8247": { name: "MOCH EZRA REYHANSYAH", department: "FAD-EXIM", role: "report", allowed_modules: ["*"], is_active: true,},
"PVF9925": { name: "ZUHDI SYAKURI", department: "PRODUCTION", role: "report", allowed_modules: ["*"], is_active: true,},
"VEI6174": { name: "SUSANDI", department: "ENGINEERING", role: "report", allowed_modules: ["*"], is_active: true,},
"KVE7845": { name: "INDRA HERMAWAN", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"SQM3780": { name: "JOKO SURYANTO", department: "HRGA", role: "report", allowed_modules: ["*"], is_active: true,},
"VMP5704": { name: "ASIH SUNARSIH", department: "QA", role: "report", allowed_modules: ["*"], is_active: true,},
"QQO3817": { name: "HERU ANDI MULYANTO", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"EMV1908": { name: "MANSYURAH HAMIDA KARSA", department: "HRGA", role: "report", allowed_modules: ["*"], is_active: true,},
"OTC8718": { name: "ETI HENRAWATI", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"SDF6608": { name: "ELIN DESRIYATI PRIYATNA", department: "QA", role: "report", allowed_modules: ["*"], is_active: true,},
"IWQ6151": { name: "KIKI SEPTIADI", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"UAA9265": { name: "SITI NURJANAH", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"QKN1285": { name: "VINA ERMANIA", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"MKB6092": { name: "WIDIA NINGSIH", department: "QA", role: "report", allowed_modules: ["*"], is_active: true,},
"WXP5911": { name: "RIZAL ZULFIKAR", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"TCB8495": { name: "ARIO MAULANA NUGROHO", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"CRF7098": { name: "M IRZI FAHROZI", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"PPW1429": { name: "RISKA", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"JOQ9412": { name: "SARINAH", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"WHG6291": { name: "SHELLY APRILLIANTI", department: "QA", role: "report", allowed_modules: ["*"], is_active: true,},
"LNE2413": { name: "LIA HASANAH", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"ZWI4004": { name: "WAHYU DARMAWAN", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"FEA2698": { name: "BAGAS FITRIANTO", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"MPR9149": { name: "ALVIN SOPYAN", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},
"AWP1397": { name: "FAJAR ADITYA PRATAMA", department: "PROD", role: "report", allowed_modules: ["*"], is_active: true,},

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