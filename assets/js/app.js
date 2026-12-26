document.addEventListener("DOMContentLoaded", async () => {
  const clockEl = document.getElementById("wibClock");
  const alertBox = document.getElementById("alertBox");
  const userBadge = document.getElementById("userBadge");
  const userNameEl = document.getElementById("userName");
  const userRoleEl = document.getElementById("userRole");
  const superuserBtn = document.getElementById("superuserBtn");
  const categoryTabsEl = document.getElementById("categoryTabs");
  const moduleGridEl = document.getElementById("moduleGrid");
  const searchInput = document.getElementById("searchInput");

  let activeCategory = "Semua";
  let currentUser = null;
  let currentToken = "";

  // 1. Jam WIB 24-Jam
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

  // 2. Validasi Token
  const rawToken = NMSAuth.getTokenFromURL();
  const authResult = await NMSAuth.validateToken(rawToken);

  if (!authResult.valid) {
    alertBox.textContent = authResult.message;
    alertBox.classList.remove("hidden");
    moduleGridEl.innerHTML = "";
    return;
  }

  currentUser = authResult.user;
  currentToken = authResult.token;

  // Tampilkan info user di topbar
  userNameEl.textContent = `${currentUser.name} (${currentUser.department})`;
  userRoleEl.textContent = currentUser.role;
  userBadge.classList.remove("hidden");

  // Tampilkan tombol Superuser jika role === superuser
  if (currentUser.role === "superuser") {
    superuserBtn.href = `./superuser/?token=${encodeURIComponent(currentToken)}`;
    superuserBtn.classList.remove("hidden");
  }

  // Filter modul sesuai hak akses user
// Ganti bagian lama yang memakai NMS_MODULES.filter(...) menjadi:
  const allModules = await NMSAuth.fetchModules();
  const accessibleModules = allModules.filter((mod) =>
    NMSAuth.canAccessModule(currentUser, mod.id)
  );

  // 3. Render Tab Kategori
  const categories = ["Semua", ...new Set(accessibleModules.map((m) => m.category))];

  function renderTabs() {
    categoryTabsEl.innerHTML = categories
      .map(
        (cat) => `
        <button
          type="button"
          class="tab-btn ${cat === activeCategory ? "active" : ""}"
          data-category="${cat}"
        >
          ${cat}
        </button>
      `
      )
      .join("");

    categoryTabsEl.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.category;
        renderTabs();
        renderModules();
      });
    });
  }

  // 4. Render Grid Kartu Modul
  function renderModules() {
    const keyword = searchInput.value.trim().toLowerCase();

    const filtered = accessibleModules.filter((mod) => {
      const matchCat = activeCategory === "Semua" || mod.category === activeCategory;
      const matchSearch =
        mod.name.toLowerCase().includes(keyword) ||
        mod.description.toLowerCase().includes(keyword) ||
        mod.category.toLowerCase().includes(keyword);
      return matchCat && matchSearch;
    });

    if (filtered.length === 0) {
      moduleGridEl.innerHTML = `<p style="color:#64748b;">Tidak ada modul yang sesuai dengan pencarian.</p>`;
      return;
    }

    moduleGridEl.innerHTML = filtered
      .map((mod) => {
        const isMaint = mod.status === "maintenance";
        const targetUrl = isMaint
          ? "#"
          : `${mod.path}?token=${encodeURIComponent(currentToken)}`;

        return `
          <a href="${targetUrl}" class="module-card ${isMaint ? "disabled" : ""}">
            <div>
              <div class="card-top">
                <div class="module-icon">${mod.icon}</div>
                <span class="module-tag ${isMaint ? "maintenance" : ""}">${isMaint ? "Maintenance" : mod.category}</span>
              </div>
              <h3 class="module-title" style="margin-top:12px;">${mod.name}</h3>
              <p class="module-desc">${mod.description}</p>
            </div>
            <div class="card-footer">
              <span>${isMaint ? "Segera Hadir" : "Buka Aplikasi"}</span>
              <span>&rarr;</span>
            </div>
          </a>
        `;
      })
      .join("");
  }

  searchInput.addEventListener("input", renderModules);

  renderTabs();
  renderModules();
});
