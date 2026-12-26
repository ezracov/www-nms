(() => {
  const state = {
    token: "",
    employee: null,
    superior: null,
    subordinates: [],
    myTransaksi: [],
    pendingApprovals: [],
    mutasi: []
  };

  const $ = (id) => document.getElementById(id);

  function headers() {
    return {
      apikey: NMS_CONFIG.supabasePublishableKey,
      Authorization: `Bearer ${NMS_CONFIG.supabasePublishableKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    };
  }

  async function sbGet(table, query) {
    const res = await fetch(`${NMS_CONFIG.supabaseUrl}/rest/v1/${table}?${query}`, {
      headers: headers()
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }

  async function sbInsert(table, payload) {
    const res = await fetch(`${NMS_CONFIG.supabaseUrl}/rest/v1/${table}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }

  async function sbPatch(table, query, payload) {
    const res = await fetch(`${NMS_CONFIG.supabaseUrl}/rest/v1/${table}?${query}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }

  function showError(msg) {
    const box = $("alertBox");
    box.textContent = msg;
    box.classList.remove("hidden");
  }

  function toggleModal(id, show) {
    const el = $(id);
    el.classList.toggle("hidden", !show);
    el.setAttribute("aria-hidden", String(!show));
  }

  function enumerateDates(startStr, endStr) {
    const start = new Date(`${startStr}T00:00:00`);
    const end = endStr ? new Date(`${endStr}T00:00:00`) : start;
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return [startStr];
    }
    const list = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      list.push(d.toISOString().slice(0, 10));
    }
    return list;
  }

  function renderApproverInfo() {
    const banner = $("approverBanner");
    const textEl = $("approverInstruction");
    const badgeEl = $("approverBadge");
    const modalInfo = $("modalApproverInfo");

    if (state.superior) {
      const label = `${state.superior.emp_name || state.superior.emp_token} (${state.superior.emp_position || "Atasan"} · ${state.superior.emp_section})`;
      banner.classList.remove("is-missing");
      badgeEl.textContent = "Approver Terdaftar";
      textEl.innerHTML = `Setelah mengajukan cuti, minta persetujuan (<em>approve</em>) kepada <strong>${label}</strong>.`;
      modalInfo.innerHTML = `Pengajuan akan dikirim untuk di-approve oleh: <strong>${label}</strong>.`;
    } else if (state.employee?.superior_token) {
      const fallback = state.employee.superior_token;
      banner.classList.remove("is-missing");
      badgeEl.textContent = "Token Atasan";
      textEl.innerHTML = `Setelah mengajukan cuti, minta persetujuan kepada atasan dengan token <strong>${fallback}</strong>.`;
      modalInfo.innerHTML = `Pengajuan akan dikirim untuk di-approve oleh token: <strong>${fallback}</strong>.`;
    } else {
      banner.classList.add("is-missing");
      badgeEl.textContent = "Belum Di-set";
      textEl.innerHTML = `Atasan Anda belum terdaftar di <code>employee_master.superior_token</code>. Silakan konfirmasi ke HRD/Admin setelah mengajukan cuti.`;
      modalInfo.innerHTML = `Atasan belum terdaftar; pengajuan tetap tersimpan dengan status <strong>pending</strong>.`;
    }
  }

  function computeQuota() {
    const muncul = state.mutasi
      .filter((m) => m.kategori === "muncul")
      .reduce((acc, m) => acc + Number(m.jumlah || 0), 0);
    const hangus = state.mutasi
      .filter((m) => m.kategori === "hangus")
      .reduce((acc, m) => acc + Number(m.jumlah || 0), 0);
    const ctApproved = state.myTransaksi
      .filter((t) => t.kategori === "CT" && t.status === "approved")
      .length;
    const pendingCount = state.myTransaksi.filter((t) => t.status === "pending").length;
    const totalPengambilan = state.myTransaksi.length;
    const sisa = muncul - hangus - ctApproved;

    $("kpiSisa").textContent = sisa;
    $("kpiMutasiNote").textContent = `Muncul: ${muncul} · Hangus: ${hangus} · CT Approved: ${ctApproved}`;
    $("kpiTerpakai").textContent = totalPengambilan;
    $("kpiPending").textContent = pendingCount;
  }

  function renderYearFilter() {
    const years = [...new Set(state.myTransaksi.map((t) => t.tanggal.slice(0, 4)))].sort().reverse();
    const sel = $("filterTahun");
    const current = sel.value;
    sel.innerHTML = `<option value="all">Semua Tahun</option>` +
      years.map((y) => `<option value="${y}">${y}</option>`).join("");
    if (years.includes(current)) sel.value = current;
  }

  function renderMyRequests() {
    const yr = $("filterTahun").value;
    const rows = state.myTransaksi.filter((t) => yr === "all" || t.tanggal.startsWith(`${yr}-`));
    const wrap = $("myRequestsList");

    if (!rows.length) {
      wrap.innerHTML = `<p class="muted">Belum ada data pengambilan cuti.</p>`;
      return;
    }

    wrap.innerHTML = rows.slice(0, 10).map((r) => {
      const st = NMS_CONFIG.statuses[r.status] || { label: r.status, cls: "badge-pending" };
      const cat = NMS_CONFIG.categories[r.kategori]?.label || r.kategori;
      return `
        <div class="row-item">
          <div class="row-main">
            <strong>${r.tanggal}</strong> · ${r.kategori} (${cat})
            <div class="row-sub">${r.remarks || "-"}${r.catatan_status ? ` · Catatan: ${r.catatan_status}` : ""}</div>
          </div>
          <span class="badge ${st.cls}">${st.label}</span>
        </div>
      `;
    }).join("");
  }

  function renderApprovals() {
    const sec = $("approvalSection");
    if (!state.subordinates.length) {
      sec.classList.add("hidden");
      return;
    }
    sec.classList.remove("hidden");
    $("approvalCount").textContent = `${state.pendingApprovals.length} pending`;

    const mapEmp = Object.fromEntries(state.subordinates.map((s) => [s.emp_token, s]));
    const wrap = $("approvalList");

    if (!state.pendingApprovals.length) {
      wrap.innerHTML = `<p class="muted">Tidak ada pengajuan bawahan yang menunggu approval.</p>`;
      return;
    }

    wrap.innerHTML = state.pendingApprovals.map((p) => {
      const emp = mapEmp[p.emp_token];
      const nama = emp ? `${emp.emp_name} (${emp.emp_section})` : p.emp_token;
      return `
        <div class="row-item">
          <div class="row-main">
            <strong>${nama}</strong> · ${p.tanggal} · ${p.kategori}
            <div class="row-sub">${p.remarks || "-"}</div>
          </div>
          <div class="row-actions">
            <button class="btn btn-approve" data-act="approved" data-id="${p.id}">Approve</button>
            <button class="btn btn-reject" data-act="rejected" data-id="${p.id}">Reject</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderHistoryModals() {
    const pengWrap = $("tabPengambilan");
    pengWrap.innerHTML = state.myTransaksi.length
      ? state.myTransaksi.map((r) => {
          const st = NMS_CONFIG.statuses[r.status] || { label: r.status, cls: "badge-pending" };
          return `
            <div class="row-item">
              <div class="row-main">
                <strong>${r.tanggal}</strong> · ${r.kategori}
                <div class="row-sub">${r.remarks || "-"}${r.catatan_status ? ` · Catatan: ${r.catatan_status}` : ""}</div>
              </div>
              <span class="badge ${st.cls}">${st.label}</span>
            </div>
          `;
        }).join("")
      : `<p class="muted">Belum ada histori pengambilan.</p>`;

    const mutWrap = $("tabMutasi");
    mutWrap.innerHTML = state.mutasi.length
      ? state.mutasi.map((m) => {
          const sign = m.kategori === "muncul" ? "+" : "-";
          const cls = m.kategori === "muncul" ? "badge-approved" : "badge-rejected";
          return `
            <div class="row-item">
              <div class="row-main">
                <strong>${m.tanggal}</strong> · ${sign}${m.jumlah} hari
                <div class="row-sub">${m.keterangan || "-"}</div>
              </div>
              <span class="badge ${cls}">${m.kategori.toUpperCase()}</span>
            </div>
          `;
        }).join("")
      : `<p class="muted">Belum ada mutasi kuota.</p>`;
  }

  async function loadAll() {
    const { employeeMaster, transaksiAbsen, mutasiCuti } = NMS_CONFIG.tables;
    const empRows = await sbGet(
      employeeMaster,
      `emp_token=eq.${encodeURIComponent(state.token)}&select=emp_id,emp_name,emp_position,emp_section,emp_status,emp_token,superior_token`
    );
    if (!empRows.length) {
      showError("Token tidak valid atau karyawan tidak terdaftar di employee_master.");
      return;
    }

    state.employee = empRows[0];
    $("userMeta").textContent = `${state.employee.emp_name} · ${state.employee.emp_section} · ${state.employee.emp_position || ""}`;
    $("btnOpenRequest").disabled = false;

    const queries = [
      sbGet(transaksiAbsen, `emp_token=eq.${encodeURIComponent(state.token)}&order=tanggal.desc`),
      sbGet(employeeMaster, `superior_token=eq.${encodeURIComponent(state.token)}&select=emp_token,emp_name,emp_section`),
      sbGet(mutasiCuti, `emp_token=eq.${encodeURIComponent(state.token)}&order=tanggal.desc`)
    ];

    if (state.employee.superior_token) {
      queries.push(
        sbGet(
          employeeMaster,
          `emp_token=eq.${encodeURIComponent(state.employee.superior_token)}&select=emp_token,emp_name,emp_position,emp_section`
        )
      );
    } else {
      queries.push(Promise.resolve([]));
    }

    const [myTrx, subs, mutRows, supRows] = await Promise.all(queries);

    state.myTransaksi = myTrx;
    state.subordinates = subs;
    state.mutasi = mutRows;
    state.superior = supRows[0] || null;

    if (subs.length) {
      const tokens = subs.map((s) => s.emp_token).join(",");
      state.pendingApprovals = await sbGet(
        transaksiAbsen,
        `emp_token=in.(${tokens})&status=eq.pending&order=tanggal.asc`
      );
    } else {
      state.pendingApprovals = [];
    }

    $("appContent").classList.remove("hidden");
    renderApproverInfo();
    computeQuota();
    renderYearFilter();
    renderMyRequests();
    renderApprovals();
    renderHistoryModals();
  }

  function bindEvents() {
    $("btnOpenRequest").addEventListener("click", () => toggleModal("requestModal", true));
    $("btnOpenHistory").addEventListener("click", () => toggleModal("historyModal", true));

    document.querySelectorAll("[data-close]").forEach((el) => {
      el.addEventListener("click", () => toggleModal(el.dataset.close, false));
    });

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const isMut = tab.dataset.tab === "mutasi";
        $("tabPengambilan").classList.toggle("hidden", isMut);
        $("tabMutasi").classList.toggle("hidden", !isMut);
      });
    });

    $("filterTahun").addEventListener("change", renderMyRequests);

    $("requestForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const tanggalMulai = $("reqTanggalMulai").value;
      const tanggalSelesai = $("reqTanggalSelesai").value;
      const kategori = $("reqKategori").value;
      const remarks = $("reqRemarks").value.trim() || null;

      const dates = enumerateDates(tanggalMulai, tanggalSelesai);
      const payload = dates.map((tanggal) => ({
        tanggal,
        emp_token: state.token,
        kategori,
        status: "pending",
        remarks,
        superior_token: state.employee.superior_token || null
      }));

      try {
        $("btnSubmitRequest").disabled = true;
        await sbInsert(NMS_CONFIG.tables.transaksiAbsen, payload);
        toggleModal("requestModal", false);
        $("requestForm").reset();
        await loadAll();
      } catch (err) {
        alert(`Gagal mengajukan cuti: ${err.message}`);
      } finally {
        $("btnSubmitRequest").disabled = false;
      }
    });

    $("approvalList").addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn) return;
      const id = btn.dataset.id;
      const status = btn.dataset.act;
      const catatan = prompt(
        status === "approved" ? "Catatan approval (opsional):" : "Alasan reject (disarankan diisi):"
      );
      if (catatan === null) return;

      try {
        await sbPatch(
          NMS_CONFIG.tables.transaksiAbsen,
          `id=eq.${encodeURIComponent(id)}`,
          {
            status,
            superior_token: state.token,
            catatan_status: catatan.trim() || null
          }
        );
        await loadAll();
      } catch (err) {
        alert(`Gagal memproses approval: ${err.message}`);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    bindEvents();
    const params = new URLSearchParams(window.location.search);
    state.token = (params.get("token") || "").trim();
    if (!state.token) {
      showError("Parameter ?token=xxxxxx wajib disertakan pada URL.");
      return;
    }
    try {
      await loadAll();
    } catch (err) {
      showError(`Gagal memuat data: ${err.message}`);
    }
  });
})();
