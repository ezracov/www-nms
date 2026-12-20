import {
  NMS_CONFIG, getTokenFromUrl, buildPeriodOptions,
  isCorrectionMatched, sbFetch
} from "./config.js";

const state = { employee: null, txList: [], corrMap: new Map(), missingList: [] };

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2800);
}

function showError(msg) {
  const el = document.getElementById("errorBanner");
  if (!msg) {
    el.textContent = "";
    el.classList.remove("show");
    return;
  }
  el.textContent = msg;
  el.classList.add("show");
}

function showDenied(msg) {
  document.getElementById("appRoot").innerHTML = `
    <div class="alert-box">
      <h3 style="margin:0 0 6px;">Akses Ditolak</h3>
      <p style="margin:0;">${msg}</p>
    </div>`;
}

function initPeriods() {
  const select = document.getElementById("periodSelect");
  const opts = buildPeriodOptions(14);
  select.innerHTML = opts.map(o => `<option value="${o.value}" data-start="${o.start}" data-end="${o.end}">${o.text}</option>`).join("");
  select.selectedIndex = opts.length > 1 ? 1 : 0;
}

function getSelectedPeriod() {
  const sel = document.getElementById("periodSelect");
  const opt = sel?.options?.[sel.selectedIndex];
  if (!opt || !opt.dataset.start || !opt.dataset.end) return null;
  return { value: opt.value, start: opt.dataset.start, end: opt.dataset.end };
}

function isPeriodOpenForCorrection() {
  if (!state.txList.length) return true;
  return state.txList.some(tx => String(tx.correctable || "no").toLowerCase() === "yes");
}

async function verifyEmployee() {
  const token = getTokenFromUrl();
  if (!token) {
    showDenied("Token tidak ditemukan pada URL. Gunakan format ?token=EMP_TOKEN.");
    return false;
  }
  const rows = await sbFetch(
    `${NMS_CONFIG.tables.employeeMaster}?emp_token=eq.${encodeURIComponent(token)}&select=emp_token,emp_id,emp_name&limit=1`
  );
  if (!rows || !rows.length) {
    showDenied("Token tidak valid atau tidak terdaftar pada employee_master.");
    return false;
  }
  state.employee = rows[0];
  document.getElementById("empMeta").innerHTML = `<strong>${state.employee.emp_name}</strong><br/>NIK: ${state.employee.emp_id}`;
  return true;
}

async function loadData() {
  showError("");
  const period = getSelectedPeriod();
  if (!period) return;

  try {
    const txRows = await sbFetch(
      `${NMS_CONFIG.tables.overtimeTransaction}?token=eq.${encodeURIComponent(state.employee.emp_token)}&tanggal_ot=gte.${period.start}&tanggal_ot=lte.${period.end}&order=tanggal_ot.asc`
    );
    state.txList = txRows || [];
    state.corrMap.clear();

    if (state.txList.length) {
      const ids = state.txList.map(r => r.id).join(",");
      const corrRows = await sbFetch(`${NMS_CONFIG.tables.overtimeCorrection}?id=in.(${ids})&select=*`);
      (corrRows || []).forEach(c => state.corrMap.set(c.id, c));
    }

    const missRows = await sbFetch(
      `${NMS_CONFIG.tables.overtimeMissingRequest}?token=eq.${encodeURIComponent(state.employee.emp_token)}&tanggal_ot=gte.${period.start}&tanggal_ot=lte.${period.end}&order=tanggal_ot.asc`
    );
    state.missingList = missRows || [];

    const addBtn = document.getElementById("btnAddMissing");
    const open = isPeriodOpenForCorrection();
    addBtn.disabled = !open;
    addBtn.title = open ? "Ajukan tanggal lembur yang belum diinput admin" : "Periode ini sedang ditutup";

    render();
  } catch (err) {
    showError(`Gagal memuat data: ${err.message}`);
  }
}

function render() {
  const listEl = document.getElementById("otList");
  const missSection = document.getElementById("missingSection");
  const missEl = document.getElementById("missingList");
  let sumActual = 0, sumIndex = 0, pendingCount = 0;

  if (state.missingList.length) {
    missSection.style.display = "block";
    missEl.innerHTML = state.missingList.map(m => {
      const st = String(m.status || "PENDING").toUpperCase();
      const cls = st === "APPROVED" ? "status-green" : st === "REJECTED" ? "status-red" : "status-amber";
      const pill = st === "APPROVED" ? "pill-green" : st === "REJECTED" ? "pill-red" : "pill-amber";
      return `
        <article class="ot-item ${cls}">
          <div class="ot-head">
            <div class="ot-date">${m.tanggal_ot} • ${m.shift || "-"}</div>
            <span class="pill ${pill}">${st}</span>
          </div>
          <div class="ot-grid">
            <div><span>OT From</span>${String(m.ot_from || "").slice(0,5)}</div>
            <div><span>OT To</span>${String(m.ot_to || "").slice(0,5)}</div>
            <div><span>Actual Hour</span>${m.actual_hour}</div>
            <div><span>Index Hour</span>${m.index_hour}</div>
            <div><span>Remarks</span>${m.remarks || "-"}</div>
          </div>
        </article>`;
    }).join("");
  } else {
    missSection.style.display = "none";
    missEl.innerHTML = "";
  }

  if (!state.txList.length) {
    listEl.innerHTML = `<div class="card" style="text-align:center;color:#64748b;">Tidak ada catatan lembur utama pada periode ini.</div>`;
  } else {
    listEl.innerHTML = state.txList.map(tx => {
      const corr = state.corrMap.get(tx.id);
      const matched = isCorrectionMatched(tx, corr);
      let cardClass = "ot-item";
      let pill = `<span class="pill pill-normal">NORMAL</span>`;
      if (matched === false) {
        cardClass += " status-red";
        pill = `<span class="pill pill-red">BELUM TERKOREKSI</span>`;
        pendingCount++;
      } else if (matched === true) {
        cardClass += " status-green";
        pill = `<span class="pill pill-green">OK</span>`;
      }

      sumActual += Number(tx.actual_hour || 0);
      sumIndex += Number(tx.index_hour || 0);

      const canCorrect = String(tx.correctable || "no").toLowerCase() === "yes";
      const corrHtml = corr ? `
        <div class="correction-box">
          <strong>Usulan Koreksi:</strong>
          Jam ${String(corr.corrected_ot_from || "").slice(0,5)} - ${String(corr.corrected_ot_to || "").slice(0,5)} |
          Actual: <b>${corr.corrected_actual_hour}</b> | Index: <b>${corr.corrected_index_hour}</b>
        </div>` : "";

      return `
        <article class="${cardClass}">
          <div class="ot-head">
            <div class="ot-date">${tx.tanggal_ot} • ${tx.shift || "-"}</div>
            <div style="display:flex;gap:8px;align-items:center;">
              ${pill}
              <button class="btn btn-outline" style="height:30px;padding:0 10px;font-size:12px;"
                data-edit-id="${tx.id}" ${canCorrect ? "" : "disabled title='Koreksi periode ditutup'"}>
                ${canCorrect ? "Koreksi" : "Ditutup"}
              </button>
            </div>
          </div>
          <div class="ot-grid">
            <div><span>OT From</span>${String(tx.ot_from || "").slice(0,5)}</div>
            <div><span>OT To</span>${String(tx.ot_to || "").slice(0,5)}</div>
            <div><span>Actual Hour</span>${tx.actual_hour}</div>
            <div><span>Index Hour</span>${tx.index_hour}</div>
            <div><span>Remarks</span>${tx.remarks || "-"}</div>
          </div>
          ${corrHtml}
        </article>`;
    }).join("");
  }

  document.getElementById("kpiDays").textContent = state.txList.length;
  document.getElementById("kpiActual").textContent = sumActual.toFixed(2);
  document.getElementById("kpiIndex").textContent = sumIndex.toFixed(2);
  document.getElementById("kpiPending").textContent = pendingCount;
  document.getElementById("kpiMissing").textContent = state.missingList.filter(m => m.status === "PENDING").length;

  listEl.querySelectorAll("[data-edit-id]").forEach(btn => {
    btn.addEventListener("click", () => openModal(Number(btn.dataset.editId)));
  });
}

function openModal(txId) {
  const tx = state.txList.find(r => r.id === txId);
  if (!tx) return;
  const corr = state.corrMap.get(tx.id);
  document.getElementById("modalTxId").value = tx.id;
  document.getElementById("modalDate").textContent = tx.tanggal_ot;
  document.getElementById("corrFrom").value = String(corr?.corrected_ot_from ?? tx.ot_from ?? "").slice(0,5);
  document.getElementById("corrTo").value = String(corr?.corrected_ot_to ?? tx.ot_to ?? "").slice(0,5);
  document.getElementById("corrActual").value = corr?.corrected_actual_hour ?? tx.actual_hour ?? 0;
  document.getElementById("corrIndex").value = corr?.corrected_index_hour ?? tx.index_hour ?? 0;
  document.getElementById("corrModal").classList.add("open");
}

document.getElementById("btnCancelModal").addEventListener("click", () => {
  document.getElementById("corrModal").classList.remove("open");
});

document.getElementById("corrForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    id: Number(document.getElementById("modalTxId").value),
    corrected_ot_from: document.getElementById("corrFrom").value,
    corrected_ot_to: document.getElementById("corrTo").value,
    corrected_actual_hour: Number(document.getElementById("corrActual").value),
    corrected_index_hour: Number(document.getElementById("corrIndex").value)
  };
  try {
    await sbFetch(`${NMS_CONFIG.tables.overtimeCorrection}?on_conflict=id`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(payload)
    });
    document.getElementById("corrModal").classList.remove("open");
    toast("Koreksi berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError(err.message);
  }
});

// Buka Modal Lembur Terlewat dengan batas tanggal sesuai periode aktif
document.getElementById("btnAddMissing").addEventListener("click", () => {
  const period = getSelectedPeriod();
  if (!period) return;
  const dateInput = document.getElementById("missDate");
  dateInput.min = period.start;
  dateInput.max = period.end;
  dateInput.value = period.start;
  document.getElementById("missingModal").classList.add("open");
});

document.getElementById("btnCancelMissing").addEventListener("click", () => {
  document.getElementById("missingModal").classList.remove("open");
});

document.getElementById("missingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const period = getSelectedPeriod();
  const tanggal = document.getElementById("missDate").value;

  // Validasi 1: Harus masuk dalam rentang periode aktif (21 s/d 20)
  if (!period || tanggal < period.start || tanggal > period.end) {
    toast(`Tanggal harus di antara ${period.start} s/d ${period.end}.`);
    return;
  }

  // Validasi 2: Periode harus terbuka
  if (!isPeriodOpenForCorrection()) {
    toast("Periode ini sudah ditutup untuk pengajuan/koreksi.");
    return;
  }

  // Validasi 3: Cek duplikat tanggal di overtime_transaction
  const dupTx = state.txList.find(tx => tx.tanggal_ot === tanggal);
  if (dupTx) {
    toast("Tanggal sudah ada di data utama. Gunakan tombol Koreksi pada baris tersebut.");
    return;
  }

  // Validasi 4: Cek duplikat pengajuan PENDING di tanggal yang sama
  const dupMiss = state.missingList.find(m => m.tanggal_ot === tanggal && m.status === "PENDING");
  if (dupMiss) {
    toast("Pengajuan untuk tanggal ini sudah ada dan masih PENDING.");
    return;
  }

  const payload = {
    tanggal_ot: tanggal,
    token: state.employee.emp_token,
    emp_id: state.employee.emp_id,
    emp_name: state.employee.emp_name,
    shift: document.getElementById("missShift").value,
    ot_from: document.getElementById("missFrom").value,
    ot_to: document.getElementById("missTo").value,
    actual_hour: Number(document.getElementById("missActual").value),
    index_hour: Number(document.getElementById("missIndex").value),
    remarks: document.getElementById("missRemarks").value.trim(),
    status: "PENDING"
  };

  try {
    await sbFetch(NMS_CONFIG.tables.overtimeMissingRequest, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(payload)
    });
    document.getElementById("missingModal").classList.remove("open");
    document.getElementById("missingForm").reset();
    toast("Pengajuan lembur terlewat terkirim.");
    await loadData();
  } catch (err) {
    showError(err.message);
  }
});

document.getElementById("periodSelect").addEventListener("change", loadData);
document.getElementById("btnReload").addEventListener("click", loadData);

(async function boot() {
  initPeriods();
  if (await verifyEmployee()) {
    await loadData();
  }
})();
