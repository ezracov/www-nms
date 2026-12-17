document.addEventListener("DOMContentLoaded", async () => {
  const clockEl = document.getElementById("wibClock");
  const alertBox = document.getElementById("alertBox");
  const toastBox = document.getElementById("toastBox");
  const workspace = document.getElementById("superuserWorkspace");
  const userBadge = document.getElementById("userBadge");
  const userNameEl = document.getElementById("userName");
  const userRoleEl = document.getElementById("userRole");
  const backPortalBtn = document.getElementById("backPortalBtn");

  // Stats
  const statTotalTokens = document.getElementById("statTotalTokens");
  const statActiveTokens = document.getElementById("statActiveTokens");
  const statTotalModules = document.getElementById("statTotalModules");
  const statActiveModules = document.getElementById("statActiveModules");

  // Tabs
  const tabButtons = document.querySelectorAll(".su-tab-btn");
  const tabUsers = document.getElementById("tabUsers");
  const tabModules = document.getElementById("tabModules");

  // Token Form & Table
  const tokenForm = document.getElementById("tokenForm");
  const tokenFormTitle = document.getElementById("tokenFormTitle");
  const resetTokenFormBtn = document.getElementById("resetTokenFormBtn");
  const tokenIdInput = document.getElementById("tokenId");
  const tokenCodeInput = document.getElementById("tokenCode");
  const genTokenBtn = document.getElementById("genTokenBtn");
  const unlockTokenBtn = document.getElementById("unlockTokenBtn");
  const tokenHint = document.getElementById("tokenHint");
  const tokenRoleSelect = document.getElementById("tokenRole");
  const tokenUserNameInput = document.getElementById("tokenUserName");
  const tokenDeptInput = document.getElementById("tokenDept");
  const allModulesCheckbox = document.getElementById("allModulesCheckbox");
  const tokenModuleChecks = document.getElementById("tokenModuleChecks");
  const tokenExpiresInput = document.getElementById("tokenExpires");
  const tokenIsActiveInput = document.getElementById("tokenIsActive");
  const tokenNotesInput = document.getElementById("tokenNotes");
  const tokenTableBody = document.getElementById("tokenTableBody");
  const searchTokenInput = document.getElementById("searchTokenInput");

  // Module Form & Table
  const moduleForm = document.getElementById("moduleForm");
  const moduleFormTitle = document.getElementById("moduleFormTitle");
  const resetModuleFormBtn = document.getElementById("resetModuleFormBtn");
  const refreshModulesBtn = document.getElementById("refreshModulesBtn");
  const modIdInput = document.getElementById("modId");
  const modIconInput = document.getElementById("modIcon");
  const modNameInput = document.getElementById("modName");
  const modCategoryInput = document.getElementById("modCategory");
  const modOrderInput = document.getElementById("modOrder");
  const modPathInput = document.getElementById("modPath");
  const modStatusSelect = document.getElementById("modStatus");
  const modDescInput = document.getElementById("modDesc");
  const moduleTableBody = document.getElementById("moduleTableBody");

  let currentToken = "";
  let tokensCache = [];
  let modulesCache = [];
  let isTokenLocked = false;

  // Jam WIB 24-Jam
  function updateWIBClock() {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(now);
    clockEl.textContent = `${formatted} WIB`;
  }
  updateWIBClock();
  setInterval(updateWIBClock, 1000);

  function showToast(msg, isError = false) {
    toastBox.textContent = msg;
    toastBox.classList.toggle("error", isError);
    toastBox.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastBox.classList.add("hidden");
    }, 3500);
  }

  function setTokenLockState(locked, isEditMode = false) {
    isTokenLocked = locked;
    tokenCodeInput.readOnly = locked;
    genTokenBtn.classList.toggle("hidden", locked);
    unlockTokenBtn.classList.toggle("hidden", !(locked && isEditMode));

    if (locked && isEditMode) {
      tokenHint.textContent = "Token dikunci agar tidak berubah. Klik 'Ganti Token' hanya jika token bocor.";
    } else if (!locked && isEditMode) {
      tokenHint.textContent = "Mode ganti token aktif. Link lama user tidak akan berlaku setelah disimpan.";
    } else {
      tokenHint.textContent = "Token dibuat sekali dan akan dikunci saat mode edit.";
    }
  }

  async function callRPC(fnName, payload = {}) {
    const url = `${NMS_CONFIG.SUPABASE_URL}/rest/v1/rpc/${fnName}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: NMS_CONFIG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${NMS_CONFIG.SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        p_admin_token: currentToken,
        ...payload,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(errBody || `HTTP ${res.status}`);
    }
    return await res.json();
  }

  // Validasi Token & Role Superuser
  const rawToken = NMSAuth.getTokenFromURL();
  const auth = await NMSAuth.validateToken(rawToken, "superuser");

  if (!auth.valid || auth.user.role !== "superuser") {
    alertBox.textContent = !auth.valid
      ? auth.message
      : "Akses ditolak: halaman ini khusus untuk role SUPERUSER.";
    alertBox.classList.remove("hidden");
    return;
  }

  currentToken = auth.token;
  backPortalBtn.href = `../?token=${encodeURIComponent(currentToken)}`;
  userNameEl.textContent = `${auth.user.name} (${auth.user.department})`;
  userRoleEl.textContent = auth.user.role;
  userBadge.classList.remove("hidden");
  workspace.classList.remove("hidden");

  // Tab Switching
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.tab;
      tabUsers.classList.toggle("hidden", target !== "users");
      tabModules.classList.toggle("hidden", target !== "modules");
    });
  });

  function updateStats() {
    statTotalTokens.textContent = tokensCache.length;
    statActiveTokens.textContent = tokensCache.filter((t) => t.is_active).length;
    statTotalModules.textContent = modulesCache.length;
    statActiveModules.textContent = modulesCache.filter((m) => m.status === "active").length;
  }

  // =========================================================================
  // MANAJEMEN MODUL
  // =========================================================================
  function renderModuleCheckboxes(selectedList = []) {
    const isWildcard = selectedList.includes("*");
    allModulesCheckbox.checked = isWildcard;

    tokenModuleChecks.innerHTML = modulesCache
      .map((mod) => {
        const checked = isWildcard || selectedList.includes(mod.id);
        return `
          <label class="checkbox-inline">
            <input
              type="checkbox"
              class="mod-access-cb"
              value="${mod.id}"
              ${checked ? "checked" : ""}
              ${isWildcard ? "disabled" : ""}
            />
            <span>${mod.name} (${mod.id})</span>
          </label>
        `;
      })
      .join("");
  }

  allModulesCheckbox.addEventListener("change", () => {
    const disabled = allModulesCheckbox.checked;
    tokenModuleChecks.querySelectorAll(".mod-access-cb").forEach((cb) => {
      cb.disabled = disabled;
      if (disabled) cb.checked = true;
    });
  });

  async function loadModules() {
    moduleTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Memuat modul...</td></tr>`;
    try {
      const rows = await callRPC("nms_admin_list_modules");
      modulesCache = Array.isArray(rows) ? rows : [];
      renderModuleTable();
      renderModuleCheckboxes(getSelectedModulesFromForm());
      updateStats();
    } catch (err) {
      moduleTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Gagal memuat modul: ${err.message}</td></tr>`;
    }
  }

  function renderModuleTable() {
    if (modulesCache.length === 0) {
      moduleTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Belum ada modul terdaftar.</td></tr>`;
      return;
    }

    moduleTableBody.innerHTML = modulesCache
      .map((mod) => {
        const statusClass = mod.status === "active" ? "status-active" : "status-inactive";
        return `
          <tr>
            <td>${mod.sort_order}</td>
            <td>
              <strong>${mod.name}</strong><br />
              <small style="color:#64748b;">id: ${mod.id}</small>
            </td>
            <td>${mod.category}</td>
            <td><code>${mod.path}</code></td>
            <td><span class="status-badge ${statusClass}">${mod.status}</span></td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn-mini" data-edit-mod="${mod.id}">Edit</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    moduleTableBody.querySelectorAll("[data-edit-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mod = modulesCache.find((m) => m.id === btn.dataset.editMod);
        if (!mod) return;
        moduleFormTitle.textContent = `Edit Modul: ${mod.id}`;
        modIdInput.value = mod.id;
        modIdInput.readOnly = true;
        modNameInput.value = mod.name;
        modCategoryInput.value = mod.category;
        modIconInput.value = mod.icon || "MD";
        modOrderInput.value = mod.sort_order || 1;
        modPathInput.value = mod.path;
        modStatusSelect.value = mod.status || "active";
        modDescInput.value = mod.description || "";
      });
    });
  }

  function resetModuleForm() {
    moduleForm.reset();
    moduleFormTitle.textContent = "Tambah / Edit Modul";
    modIdInput.readOnly = false;
    modOrderInput.value = modulesCache.length + 1;
  }

  resetModuleFormBtn.addEventListener("click", resetModuleForm);
  refreshModulesBtn.addEventListener("click", loadModules);

  moduleForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await callRPC("nms_admin_upsert_module", {
        p_id: modIdInput.value.trim().toLowerCase(),
        p_name: modNameInput.value.trim(),
        p_category: modCategoryInput.value.trim(),
        p_icon: (modIconInput.value.trim() || "MD").toUpperCase(),
        p_description: modDescInput.value.trim(),
        p_path: modPathInput.value.trim(),
        p_status: modStatusSelect.value,
        p_sort_order: Number(modOrderInput.value) || 1,
      });
      showToast("Data modul berhasil disimpan.");
      resetModuleForm();
      await loadModules();
    } catch (err) {
      showToast(`Gagal menyimpan modul: ${err.message}`, true);
    }
  });

  // =========================================================================
  // MANAJEMEN USER & TOKEN (LOCK + ROTASI JIKA BOCOR)
  // =========================================================================
  function getSelectedModulesFromForm() {
    if (allModulesCheckbox.checked) return ["*"];
    return Array.from(tokenModuleChecks.querySelectorAll(".mod-access-cb:checked")).map(
      (cb) => cb.value
    );
  }

  function generateRandomToken() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let rand = "";
    for (let i = 0; i < 8; i++) {
      rand += chars[Math.floor(Math.random() * chars.length)];
    }
    return `NOWI-${rand}`;
  }

  genTokenBtn.addEventListener("click", () => {
    tokenCodeInput.value = generateRandomToken();
  });

  unlockTokenBtn.addEventListener("click", () => {
    const confirmed = window.confirm(
      "Yakin ingin membuka kunci & mengganti token user ini?\n\nLink lama milik user tersebut tidak akan bisa digunakan lagi setelah disimpan."
    );
    if (!confirmed) return;
    setTokenLockState(false, true);
    tokenCodeInput.focus();
  });

  function resetTokenForm() {
    tokenForm.reset();
    tokenIdInput.value = "";
    tokenFormTitle.textContent = "Buat Token User Baru";
    tokenIsActiveInput.checked = true;
    setTokenLockState(false, false);
    renderModuleCheckboxes([]);
  }

  resetTokenFormBtn.addEventListener("click", resetTokenForm);

  async function loadTokens() {
    tokenTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Memuat data token...</td></tr>`;
    try {
      const rows = await callRPC("nms_admin_list_tokens");
      tokensCache = Array.isArray(rows) ? rows : [];
      renderTokenTable();
      updateStats();
    } catch (err) {
      tokenTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Gagal memuat token: ${err.message}</td></tr>`;
    }
  }

  function renderTokenTable() {
    const q = searchTokenInput.value.trim().toLowerCase();
    const filtered = tokensCache.filter(
      (t) =>
        (t.user_name || "").toLowerCase().includes(q) ||
        (t.department || "").toLowerCase().includes(q) ||
        (t.token || "").toLowerCase().includes(q)
    );

    if (filtered.length === 0) {
      tokenTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Tidak ada data token yang cocok.</td></tr>`;
      return;
    }

    const portalBase = `${window.location.origin}/report?token=`;

    tokenTableBody.innerHTML = filtered
      .map((item) => {
        const modsText =
          Array.isArray(item.allowed_modules) && item.allowed_modules.includes("*")
            ? "Semua Modul (*)"
            : (item.allowed_modules || []).join(", ") || "-";
        const statusClass = item.is_active ? "status-active" : "status-inactive";
        const fullUrl = `${portalBase}${encodeURIComponent(item.token)}`;

        return `
          <tr>
            <td>
              <strong>${item.user_name}</strong><br />
              <small style="color:#64748b;">${item.department}</small>
            </td>
            <td>
              <span class="token-pill">${item.token}</span><br />
              <button type="button" class="btn-link" data-copy-url="${fullUrl}">Salin Link</button>
            </td>
            <td>${item.role}</td>
            <td><small>${modsText}</small></td>
            <td><span class="status-badge ${statusClass}">${item.is_active ? "Aktif" : "Nonaktif"}</span></td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn-mini" data-edit-tok="${item.id}">Edit</button>
                <button type="button" class="btn-mini" data-toggle-tok="${item.id}" data-next="${!item.is_active}">
                  ${item.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tokenTableBody.querySelectorAll("[data-copy-url]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copyUrl);
          showToast("Link akses user berhasil disalin ke clipboard.");
        } catch {
          showToast("Gagal menyalin otomatis. Salin manual: " + btn.dataset.copyUrl, true);
        }
      });
    });

    tokenTableBody.querySelectorAll("[data-edit-tok]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = tokensCache.find((x) => String(x.id) === String(btn.dataset.editTok));
        if (!t) return;
        tokenFormTitle.textContent = `Edit User: ${t.user_name}`;
        tokenIdInput.value = t.id;
        tokenCodeInput.value = t.token;
        tokenUserNameInput.value = t.user_name;
        tokenDeptInput.value = t.department;
        tokenRoleSelect.value = t.role;
        tokenIsActiveInput.checked = Boolean(t.is_active);
        tokenNotesInput.value = t.notes || "";
        tokenExpiresInput.value = t.expires_at ? t.expires_at.slice(0, 16) : "";
        setTokenLockState(true, true);
        renderModuleCheckboxes(t.allowed_modules || []);
      });
    });

    tokenTableBody.querySelectorAll("[data-toggle-tok]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await callRPC("nms_admin_toggle_token", {
            p_id: btn.dataset.toggleTok,
            p_is_active: btn.dataset.next === "true",
          });
          showToast("Status token diperbarui.");
          await loadTokens();
        } catch (err) {
          showToast(`Gagal mengubah status token: ${err.message}`, true);
        }
      });
    });
  }

  searchTokenInput.addEventListener("input", renderTokenTable);

  tokenForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const expiresVal = tokenExpiresInput.value
        ? new Date(tokenExpiresInput.value).toISOString()
        : null;

      await callRPC("nms_admin_upsert_token", {
        p_id: tokenIdInput.value || null,
        p_token: tokenCodeInput.value.trim(),
        p_user_name: tokenUserNameInput.value.trim(),
        p_department: tokenDeptInput.value.trim(),
        p_role: tokenRoleSelect.value,
        p_allowed_modules: getSelectedModulesFromForm(),
        p_is_active: tokenIsActiveInput.checked,
        p_expires_at: expiresVal,
        p_notes: tokenNotesInput.value.trim() || null,
      });

      showToast("Token user berhasil disimpan.");
      resetTokenForm();
      await loadTokens();
    } catch (err) {
      showToast(`Gagal menyimpan token: ${err.message}`, true);
    }
  });

  // Muat awal data
  setTokenLockState(false, false);
  await Promise.all([loadModules(), loadTokens()]);
});
