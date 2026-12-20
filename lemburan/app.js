import {
  NMS_CONFIG, getTokenFromUrl, buildPeriodOptions,
  isCorrectionMatched, sbFetch
} from "./config.js";

const state = { employee: null, txList: [], corrMap: new Map() };

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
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
  select.selectedIndex = 1; // Default: periode sebelumnya (index 0 is current/next if >=21)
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
  const sel = document.getElementById("periodSelect");
  const opt = sel.options[sel.selectedIndex];
  const start = opt.dataset.start;
  const end = opt.dataset.end;

  const txRows = await sbFetch(
    `${NMS_CONFIG.tables.overtimeTransaction}?token=eq.${encodeURIComponent(state.employee.emp_token)}&tanggal_ot=gte.${start}&tanggal_ot=lte.${end}&order=tanggal_ot.asc`
  );
  state.txList = txRows || [];
  state.corrMap.clear();

  if (state.txList.length) {
    const ids = state.txList.map(r => r.id).join(",");
    const corrRows = await sbFetch(
      `${NMS_CONFIG.tables.overtimeCorrection}?id=in.(${ids})&select=*`
    );
    (corrRows || []).forEach(c => state.corrMap.set(c.id, c));
  }
  render();
}

function render() {
  const listEl = document.getElementById("otList");
  let sumActual = 0, sumIndex = 0, pendingCount = 0;

  if (!state.txList.length) {
    listEl.innerHTML = `<div class="card" style="text-align:center;color:#64748b;">Tidak ada catatan lembur pada periode ini.</div>`;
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
    toast(err.message);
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
