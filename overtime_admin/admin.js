import {
  NMS_CONFIG, buildPeriodOptions, isCorrectionMatched, sbFetch
} from "./config.js";

let rowsMerged = [];
let missingRows = [];

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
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

function initPeriods() {
  const select = document.getElementById("adminPeriod");
  const opts = buildPeriodOptions(14);
  if (!opts.length) {
    select.innerHTML = `<option value="">Tidak ada periode</option>`;
    return;
  }
  select.innerHTML = opts
    .map(o => `<option value="${o.value}" data-start="${o.start}" data-end="${o.end}">${o.text}</option>`)
    .join("");
  select.selectedIndex = opts.length > 1 ? 1 : 0;
}

function getSelectedPeriod() {
  const sel = document.getElementById("adminPeriod");
  const opt = sel?.options?.[sel.selectedIndex];
  if (!opt || !opt.dataset.start || !opt.dataset.end) return null;
  return { value: opt.value, start: opt.dataset.start, end: opt.dataset.end };
}

async function loadAdminData() {
  showError("");
  const period = getSelectedPeriod();
  if (!period) return;

  try {
    const [txRows, missRows] = await Promise.all([
      sbFetch(`${NMS_CONFIG.tables.overtimeTransaction}?tanggal_ot=gte.${period.start}&tanggal_ot=lte.${period.end}&order=tanggal_ot.asc,emp_name.asc`),
      sbFetch(`${NMS_CONFIG.tables.overtimeMissingRequest}?tanggal_ot=gte.${period.start}&tanggal_ot=lte.${period.end}&order=created_at.desc`)
    ]);

    const corrMap = new Map();
    if (Array.isArray(txRows) && txRows.length > 0) {
      const ids = txRows.map(r => r.id).filter(Boolean).join(",");
      if (ids) {
        const corrRows = await sbFetch(`${NMS_CONFIG.tables.overtimeCorrection}?id=in.(${ids})&select=*`);
        (corrRows || []).forEach(c => corrMap.set(c.id, c));
      }
    }

    rowsMerged = (txRows || []).map(tx => {
      const corr = corrMap.get(tx.id) || null;
      const matched = isCorrectionMatched(tx, corr);
      const status = matched === false ? "red" : matched === true ? "green" : "normal";
      return { tx, corr, status };
    });

    missingRows = missRows || [];
    renderMissing();
    renderAdmin();
  } catch (err) {
    showError(`Gagal memuat data Supabase: ${err.message}`);
  }
}

function renderMissing() {
  const tbody = document.getElementById("missingAdminTbody");
  const pendingCount = missingRows.filter(m => m.status === "PENDING").length;
  document.getElementById("missingCountBadge").textContent = `${pendingCount} PENDING`;

  if (!missingRows.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#64748b;">Tidak ada pengajuan lembur terlewat pada periode ini.</td></tr>`;
    return;
  }

  tbody.innerHTML = missingRows.map(m => {
    const cls = m.status === "APPROVED" ? "row-green" : m.status === "REJECTED" ? "row-red" : "row-amber";
    const isPending = m.status === "PENDING";
    return `
      <tr class="${cls}">
        <td>${m.tanggal_ot}</td>
        <td>${m.emp_id}</td>
        <td>${m.emp_name}</td>
        <td>${m.shift}</td>
        <td>${String(m.ot_from || "").slice(0,5)} - ${String(m.ot_to || "").slice(0,5)}</td>
        <td>${m.actual_hour} / ${m.index_hour}</td>
        <td>${m.remarks || "-"}</td>
        <td><strong>${m.status}</strong></td>
        <td style="display:flex;gap:6px;">
          <button class="btn btn-green" style="height:28px;padding:0 10px;font-size:11px;"
            data-miss-approve="${m.id}" ${isPending ? "" : "disabled"}>Approve</button>
          <button class="btn btn-red" style="height:28px;padding:0 10px;font-size:11px;"
            data-miss-reject="${m.id}" ${isPending ? "" : "disabled"}>Reject</button>
        </td>
      </tr>`;
  }).join("");

  tbody.querySelectorAll("[data-miss-approve]").forEach(btn => {
    btn.addEventListener("click", () => approveMissing(Number(btn.dataset.missApprove)));
  });
  tbody.querySelectorAll("[data-miss-reject]").forEach(btn => {
    btn.addEventListener("click", () => rejectMissing(Number(btn.dataset.missReject)));
  });
}

async function approveMissing(reqId) {
  const req = missingRows.find(m => m.id === reqId);
  if (!req || req.status !== "PENDING") return;
  try {
    // 1. Insert ke overtime_transaction
    await sbFetch(NMS_CONFIG.tables.overtimeTransaction, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        tanggal_ot: req.tanggal_ot,
        token: req.token,
        emp_id: req.emp_id,
        emp_name: req.emp_name,
        shift: req.shift,
        ot_from: req.ot_from,
        ot_to: req.ot_to,
        actual_hour: req.actual_hour,
        index_hour: req.index_hour,
        correctable: "yes",
        remarks: req.remarks || "Approved from missing request"
      })
    });
    // 2. Tandai status APPROVED
    await sbFetch(`${NMS_CONFIG.tables.overtimeMissingRequest}?id=eq.${reqId}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "APPROVED" })
    });
    toast(`Pengajuan #${reqId} berhasil di-approve & masuk ke data utama.`);
    await loadAdminData();
  } catch (err) {
    showError(`Gagal approve pengajuan #${reqId}: ${err.message}`);
  }
}

async function rejectMissing(reqId) {
  try {
    await sbFetch(`${NMS_CONFIG.tables.overtimeMissingRequest}?id=eq.${reqId}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "REJECTED" })
    });
    toast(`Pengajuan #${reqId} ditolak.`);
    await loadAdminData();
  } catch (err) {
    showError(`Gagal reject pengajuan #${reqId}: ${err.message}`);
  }
}

function renderAdmin(emptyMessage = "Tidak ada data pada periode/filter ini.") {
  const statusFilter = document.getElementById("statusFilter").value;
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const tbody = document.getElementById("adminTbody");

  const filtered = rowsMerged.filter(r => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (!q) return true;
    return (
      String(r.tx.emp_name || "").toLowerCase().includes(q) ||
      String(r.tx.emp_id || "").toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#64748b;">${emptyMessage}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(({ tx, corr, status }) => {
    const trClass = status === "red" ? "row-red" : status === "green" ? "row-green" : "";
    const asli = `${String(tx.ot_from || "").slice(0,5)}-${String(tx.ot_to || "").slice(0,5)} / ${tx.actual_hour} / ${tx.index_hour}`;
    const koreksi = corr
      ? `${String(corr.corrected_ot_from || "").slice(0,5)}-${String(corr.corrected_ot_to || "").slice(0,5)} / ${corr.corrected_actual_hour} / ${corr.corrected_index_hour}`
      : "-";
    const label = status === "red" ? "BELUM TERKOREKSI" : status === "green" ? "OK" : "NORMAL";
    return `
      <tr class="${trClass}">
        <td>${tx.tanggal_ot}</td>
        <td>${tx.emp_id}</td>
        <td>${tx.emp_name}</td>
        <td>${tx.shift}</td>
        <td>${asli}</td>
        <td>${koreksi}</td>
        <td><strong>${label}</strong></td>
        <td>${tx.correctable}</td>
        <td>
          <button class="btn btn-green" style="height:28px;padding:0 10px;font-size:11px;"
            data-approve="${tx.id}" ${corr && status === "red" ? "" : "disabled"}>Approve</button>
        </td>
      </tr>`;
  }).join("");

  tbody.querySelectorAll("[data-approve]").forEach(btn => {
    btn.addEventListener("click", () => approveCorrection(Number(btn.dataset.approve)));
  });
}

async function approveCorrection(txId) {
  const item = rowsMerged.find(r => r.tx.id === txId);
  if (!item || !item.corr) return;
  try {
    await sbFetch(`${NMS_CONFIG.tables.overtimeTransaction}?id=eq.${txId}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        ot_from: item.corr.corrected_ot_from,
        ot_to: item.corr.corrected_ot_to,
        actual_hour: item.corr.corrected_actual_hour,
        index_hour: item.corr.corrected_index_hour
      })
    });
    toast(`Approved TX #${txId}`);
    await loadAdminData();
  } catch (err) {
    showError(`Gagal approve TX #${txId}: ${err.message}`);
  }
}

async function setPeriodCorrectable(val) {
  const period = getSelectedPeriod();
  if (!period) return;
  try {
    await sbFetch(
      `${NMS_CONFIG.tables.overtimeTransaction}?tanggal_ot=gte.${period.start}&tanggal_ot=lte.${period.end}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ correctable: val })
      }
    );
    toast(`Periode di-set correctable = ${val}`);
    await loadAdminData();
  } catch (err) {
    showError(`Gagal mengubah status periode: ${err.message}`);
  }
}

function downloadCsv() {
  const period = getSelectedPeriod();
  const headers = [
    "tanggal_ot","emp_id","emp_name","shift","ot_from","ot_to","actual_hour","index_hour",
    "correctable","status","corrected_ot_from","corrected_ot_to","corrected_actual_hour","corrected_index_hour","remarks"
  ];
  const lines = [headers.join(",")];
  rowsMerged.forEach(({ tx, corr, status }) => {
    const vals = [
      tx.tanggal_ot, tx.emp_id, tx.emp_name, tx.shift, tx.ot_from, tx.ot_to, tx.actual_hour, tx.index_hour,
      tx.correctable, status,
      corr?.corrected_ot_from ?? "", corr?.corrected_ot_to ?? "",
      corr?.corrected_actual_hour ?? "", corr?.corrected_index_hour ?? "", tx.remarks ?? ""
    ].map(v => `"${String(v ?? "").replace(/"/g, '""')}"`);
    lines.push(vals.join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `nowi-overtime-recap-${period ? period.value : "export"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("adminPeriod").addEventListener("change", loadAdminData);
document.getElementById("statusFilter").addEventListener("change", () => renderAdmin());
document.getElementById("searchInput").addEventListener("input", () => renderAdmin());
document.getElementById("btnReload").addEventListener("click", loadAdminData);
document.getElementById("btnOpenCorr").addEventListener("click", () => setPeriodCorrectable("yes"));
document.getElementById("btnCloseCorr").addEventListener("click", () => setPeriodCorrectable("no"));
document.getElementById("btnDownloadCsv").addEventListener("click", downloadCsv);

initPeriods();
loadAdminData();
