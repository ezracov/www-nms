const { createClient } = supabase;
const db = createClient(SUPABASE_CONFIG.URL, SUPABASE_CONFIG.PUBLISHABLE_KEY);

const TBL_TEMP = SUPABASE_CONFIG.TABLES.TEMP;
const TBL_REAL = SUPABASE_CONFIG.TABLES.REAL;
const TBL_EMP = SUPABASE_CONFIG.TABLES.MASTER_EMPLOYEE;
const TBL_BAGIAN = SUPABASE_CONFIG.TABLES.MASTER_BAGIAN;
const TBL_LENSCODE = SUPABASE_CONFIG.TABLES.MASTER_LENSCODE;

const COL_EMP = SUPABASE_CONFIG.COLUMNS.EMPLOYEE_NAME;
const COL_BAGIAN = SUPABASE_CONFIG.COLUMNS.BAGIAN_NAME;
const COL_LENSCODE = SUPABASE_CONFIG.COLUMNS.LENSCODE_NAME;

let tempRows = [];
let masterOptions = {
  operators: [],
  bagians: [],
  lensCodes: []
};

// DOM Elements - Create Form
const form = document.getElementById("planForm");
const tglInput = document.getElementById("tanggal_produksi");
const operatorInput = document.getElementById("nama_operator");
const bagianInput = document.getElementById("bagian");
const mesinInput = document.getElementById("nomor_mesin");
const lensaInput = document.getElementById("tipe_lensa");
const qtyInput = document.getElementById("plan_qty");
const btnSubmit = document.getElementById("btnSubmit");
const btnSendAll = document.getElementById("btnSendAll");
const btnRefresh = document.getElementById("btnRefresh");
const sectionsContainer = document.getElementById("sectionsContainer");
const totalSectionsEl = document.getElementById("totalSections");
const totalRowsEl = document.getElementById("totalRows");
const totalQtyEl = document.getElementById("totalQty");
const toastEl = document.getElementById("toast");

// DOM Elements - Edit Modal
const editModal = document.getElementById("editModal");
const editForm = document.getElementById("editForm");
const editModalTitle = document.getElementById("editModalTitle");
const editIdInput = document.getElementById("editId");
const editTglInput = document.getElementById("edit_tanggal_produksi");
const editOperatorInput = document.getElementById("edit_nama_operator");
const editBagianInput = document.getElementById("edit_bagian");
const editMesinInput = document.getElementById("edit_nomor_mesin");
const editLensaInput = document.getElementById("edit_tipe_lensa");
const editQtyInput = document.getElementById("edit_plan_qty");
const btnSaveEdit = document.getElementById("btnSaveEdit");
const btnCancelModal = document.getElementById("btnCancelModal");
const btnCloseModal = document.getElementById("btnCloseModal");

function setDefaultDate() {
  const today = new Date().toISOString().split("T")[0];
  if (!tglInput.value) tglInput.value = today;
}

function showToast(message, type = "info") {
  toastEl.textContent = message;
  toastEl.className = `toast ${type} show`;
  setTimeout(() => {
    toastEl.classList.remove("show");
  }, 3200);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeJsArg(str) {
  return String(str ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("'", "\\'");
}

function populateSelect(selectEl, values, placeholder, selectedValue = "") {
  const normalized = Array.from(new Set(
    (values || [])
      .map((v) => String(v ?? "").trim())
      .filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));

  const currentVal = String(selectedValue ?? "").trim();
  const options = [`<option value="">${escapeHtml(placeholder)}</option>`];

  if (currentVal && !normalized.includes(currentVal)) {
    options.push(
      `<option value="${escapeHtml(currentVal)}" selected>${escapeHtml(currentVal)} (arsip)</option>`
    );
  }

  normalized.forEach((val) => {
    const selectedAttr = val === currentVal ? " selected" : "";
    options.push(`<option value="${escapeHtml(val)}"${selectedAttr}>${escapeHtml(val)}</option>`);
  });

  selectEl.innerHTML = options.join("");
}

function syncMasterDropdowns(selected = {}) {
  populateSelect(
    operatorInput,
    masterOptions.operators,
    "-- Pilih Operator --",
    selected.operator ?? operatorInput.value
  );
  populateSelect(
    bagianInput,
    masterOptions.bagians,
    "-- Pilih Bagian --",
    selected.bagian ?? bagianInput.value
  );
  populateSelect(
    lensaInput,
    masterOptions.lensCodes,
    "-- Pilih Tipe Lensa --",
    selected.lensa ?? lensaInput.value
  );
}

async function loadMasterOptions() {
  const [empRes, bagRes, lensRes] = await Promise.all([
    db.from(TBL_EMP).select(COL_EMP).order(COL_EMP, { ascending: true }),
    db.from(TBL_BAGIAN).select(COL_BAGIAN).order(COL_BAGIAN, { ascending: true }),
    db.from(TBL_LENSCODE).select(COL_LENSCODE).order(COL_LENSCODE, { ascending: true })
  ]);

  const errors = [];
  if (empRes.error) errors.push(`employee_master: ${empRes.error.message}`);
  if (bagRes.error) errors.push(`master_bagian: ${bagRes.error.message}`);
  if (lensRes.error) errors.push(`wip_lenscode: ${lensRes.error.message}`);

  masterOptions = {
    operators: (empRes.data || []).map((r) => r[COL_EMP]),
    bagians: (bagRes.data || []).map((r) => r[COL_BAGIAN]),
    lensCodes: (lensRes.data || []).map((r) => r[COL_LENSCODE])
  };

  syncMasterDropdowns();

  if (errors.length > 0) {
    console.warn("Master load warning:", errors);
    showToast(`Sebagian master gagal dimuat (${errors.join("; ")})`, "error");
  }
}

// Fetch data dari temporary_plan
async function loadTempPlans() {
  sectionsContainer.innerHTML = `
    <div class="card">
      <div class="empty-state">Memuat data temporary plan...</div>
    </div>
  `;

  const { data, error } = await db
    .from(TBL_TEMP)
    .select("*")
    .order("bagian", { ascending: true })
    .order("tanggal_produksi", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    console.error("Load error:", error);
    sectionsContainer.innerHTML = `
      <div class="card">
        <div class="empty-state" style="color:#b91c1c;">Gagal memuat data: ${escapeHtml(error.message)}</div>
      </div>
    `;
    showToast("Gagal memuat temporary_plan", "error");
    return;
  }

  tempRows = data || [];
  renderSections();
}

// Render Card terpisah per Bagian (Section)
function renderSections() {
  const totalQtyAll = tempRows.reduce((acc, row) => acc + (Number(row.plan_qty) || 0), 0);
  totalRowsEl.textContent = `${tempRows.length} Draft`;
  totalQtyEl.textContent = `Total Qty: ${totalQtyAll.toLocaleString("id-ID")}`;
  btnSendAll.disabled = tempRows.length === 0;

  if (tempRows.length === 0) {
    totalSectionsEl.textContent = "0 Section";
    sectionsContainer.innerHTML = `
      <div class="card">
        <div class="empty-state">Belum ada draft planning sementara. Silakan input melalui form di atas.</div>
      </div>
    `;
    return;
  }

  const grouped = {};
  tempRows.forEach((row) => {
    const key = (row.bagian || "Tanpa Bagian").trim();
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(row);
  });

  const sectionNames = Object.keys(grouped).sort((a, b) => a.localeCompare(b));
  totalSectionsEl.textContent = `${sectionNames.length} Section`;

  sectionsContainer.innerHTML = sectionNames.map((sectionName) => {
    const rows = grouped[sectionName];
    const sectionQty = rows.reduce((acc, r) => acc + (Number(r.plan_qty) || 0), 0);

    const rowsHtml = rows.map((row) => `
      <tr>
        <td><strong>${escapeHtml(row.tanggal_produksi)}</strong></td>
        <td>${escapeHtml(row.nama_operator)}</td>
        <td>${escapeHtml(row.nomor_mesin)}</td>
        <td>${escapeHtml(row.tipe_lensa)}</td>
        <td class="qty-cell">${Number(row.plan_qty || 0).toLocaleString("id-ID")}</td>
        <td>
          <div class="actions-group">
            <button class="btn btn-sm btn-edit" onclick="openEditModal(${row.id})">Edit</button>
            <button class="btn btn-sm btn-delete" onclick="deleteTemp(${row.id})">Hapus</button>
            <button class="btn btn-sm btn-send-row" onclick="sendSingle(${row.id})">Send →</button>
          </div>
        </td>
      </tr>
    `).join("");

    return `
      <article class="section-card">
        <div class="section-card-header">
          <div class="section-title-wrap">
            <span class="section-badge">Section</span>
            <h3 class="section-name">${escapeHtml(sectionName)}</h3>
          </div>
          <div class="section-meta">
            <span class="stat-pill-white">${rows.length} Draft</span>
            <span class="stat-pill-white">Qty: ${sectionQty.toLocaleString("id-ID")}</span>
            <button class="btn btn-success btn-sm" onclick="sendByBagian('${escapeJsArg(sectionName)}')">
              Send ${escapeHtml(sectionName)} →
            </button>
          </div>
        </div>
        <div class="section-card-body">
          <div class="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Tanggal Produksi</th>
                  <th>Nama Operator</th>
                  <th>Nomor Mesin</th>
                  <th>Tipe Lensa</th>
                  <th>Plan Qty</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

// Create temporary_plan
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const payload = {
    tanggal_produksi: tglInput.value,
    nama_operator: operatorInput.value.trim(),
    bagian: bagianInput.value.trim(),
    nomor_mesin: mesinInput.value.trim(),
    tipe_lensa: lensaInput.value.trim(),
    plan_qty: parseInt(qtyInput.value, 10) || 0
  };

  btnSubmit.disabled = true;

  const { error } = await db.from(TBL_TEMP).insert([payload]);
  if (error) {
    showToast(`Gagal simpan: ${error.message}`, "error");
  } else {
    showToast("Draft berhasil ditambahkan", "success");
    form.reset();
    setDefaultDate();
    syncMasterDropdowns({ operator: "", bagian: "", lensa: "" });
    await loadTempPlans();
  }

  btnSubmit.disabled = false;
});

// Open / Close Edit Modal
function openEditModal(id) {
  const row = tempRows.find((r) => r.id === id);
  if (!row) return;

  editIdInput.value = row.id;
  editTglInput.value = row.tanggal_produksi;
  populateSelect(editOperatorInput, masterOptions.operators, "-- Pilih Operator --", row.nama_operator);
  populateSelect(editBagianInput, masterOptions.bagians, "-- Pilih Bagian --", row.bagian);
  editMesinInput.value = row.nomor_mesin;
  populateSelect(editLensaInput, masterOptions.lensCodes, "-- Pilih Tipe Lensa --", row.tipe_lensa);
  editQtyInput.value = row.plan_qty ?? 0;

  editModalTitle.textContent = `Edit Draft #${row.id} — ${row.bagian}`;
  editModal.classList.add("open");
  editModal.setAttribute("aria-hidden", "false");
  editOperatorInput.focus();
}

function closeEditModal() {
  editModal.classList.remove("open");
  editModal.setAttribute("aria-hidden", "true");
  editForm.reset();
  editIdInput.value = "";
}

btnCloseModal.addEventListener("click", closeEditModal);
btnCancelModal.addEventListener("click", closeEditModal);

editModal.addEventListener("click", (e) => {
  if (e.target === editModal) closeEditModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && editModal.classList.contains("open")) {
    closeEditModal();
  }
});

// Update temporary_plan dari Modal
editForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = editIdInput.value;
  if (!id) return;

  const payload = {
    tanggal_produksi: editTglInput.value,
    nama_operator: editOperatorInput.value.trim(),
    bagian: editBagianInput.value.trim(),
    nomor_mesin: editMesinInput.value.trim(),
    tipe_lensa: editLensaInput.value.trim(),
    plan_qty: parseInt(editQtyInput.value, 10) || 0
  };

  btnSaveEdit.disabled = true;

  const { error } = await db
    .from(TBL_TEMP)
    .update(payload)
    .eq("id", id);

  if (error) {
    showToast(`Gagal update: ${error.message}`, "error");
  } else {
    showToast("Draft berhasil diperbarui", "success");
    closeEditModal();
    await loadTempPlans();
  }

  btnSaveEdit.disabled = false;
});

btnRefresh.addEventListener("click", async () => {
  await Promise.all([loadMasterOptions(), loadTempPlans()]);
});

async function deleteTemp(id) {
  if (!confirm("Hapus draft planning ini?")) return;

  const { error } = await db.from(TBL_TEMP).delete().eq("id", id);
  if (error) {
    showToast(`Gagal menghapus: ${error.message}`, "error");
  } else {
    showToast("Draft berhasil dihapus", "success");
    if (String(editIdInput.value) === String(id)) closeEditModal();
    await loadTempPlans();
  }
}

// Ambil nomor urut terakhir WO-YYYYMMDD-XXX di plan_data
async function getNextSequenceForDate(dateStr) {
  const compactDate = dateStr.replaceAll("-", "");
  const prefix = `WO-${compactDate}-`;

  const { data, error } = await db
    .from(TBL_REAL)
    .select("work_order")
    .ilike("work_order", `${prefix}%`);

  if (error) throw new Error(`Gagal cek nomor WO: ${error.message}`);

  let maxSeq = 0;
  (data || []).forEach((item) => {
    const parts = (item.work_order || "").split("-");
    const lastNum = parseInt(parts[2], 10);
    if (!Number.isNaN(lastNum) && lastNum > maxSeq) {
      maxSeq = lastNum;
    }
  });

  return maxSeq + 1;
}

function formatWO(dateStr, seqNum) {
  const compactDate = dateStr.replaceAll("-", "");
  const padded = String(seqNum).padStart(3, "0");
  return `WO-${compactDate}-${padded}`;
}

async function commitRowsToReal(rows, successLabel) {
  const seqCache = {};
  const nowIso = new Date().toISOString();
  const realPayloads = [];
  const tempIds = [];

  for (const row of rows) {
    if (!seqCache[row.tanggal_produksi]) {
      seqCache[row.tanggal_produksi] = await getNextSequenceForDate(row.tanggal_produksi);
    }
    const woNumber = formatWO(row.tanggal_produksi, seqCache[row.tanggal_produksi]);
    seqCache[row.tanggal_produksi] += 1;

    realPayloads.push({
      created_at: nowIso,
      tanggal_produksi: row.tanggal_produksi,
      work_order: woNumber,
      nama_operator: row.nama_operator,
      bagian: row.bagian,
      nomor_mesin: row.nomor_mesin,
      tipe_lensa: row.tipe_lensa,
      plan_qty: Number(row.plan_qty) || 0,
      catatan_target: "active"
    });
    tempIds.push(row.id);
  }

  const { error: insertErr } = await db.from(TBL_REAL).insert(realPayloads);
  if (insertErr) throw insertErr;

  const { error: deleteErr } = await db.from(TBL_TEMP).delete().in("id", tempIds);
  if (deleteErr) throw deleteErr;

  showToast(successLabel, "success");
  await loadTempPlans();
}

async function sendSingle(id) {
  const row = tempRows.find((r) => r.id === id);
  if (!row) return;

  if (!confirm(`Kirim draft (${row.bagian} - ${row.nama_operator} - ${row.tipe_lensa}) ke tabel utama plan_data?`)) {
    return;
  }

  try {
    await commitRowsToReal([row], "1 draft berhasil masuk ke plan_data!");
  } catch (err) {
    console.error(err);
    showToast(`Gagal mengirim data: ${err.message}`, "error");
  }
}

async function sendByBagian(bagianTarget) {
  const rowsBagian = tempRows.filter((r) => (r.bagian || "Tanpa Bagian").trim() === bagianTarget);
  if (rowsBagian.length === 0) return;

  if (!confirm(`Kirim seluruh ${rowsBagian.length} draft section "${bagianTarget}" ke plan_data?`)) {
    return;
  }

  try {
    await commitRowsToReal(rowsBagian, `Section ${bagianTarget}: ${rowsBagian.length} data terkirim!`);
  } catch (err) {
    console.error(err);
    showToast(`Gagal mengirim section ${bagianTarget}: ${err.message}`, "error");
  }
}

btnSendAll.addEventListener("click", async () => {
  if (tempRows.length === 0) return;

  if (!confirm(`Kirim seluruh ${tempRows.length} data dari semua section ke tabel utama plan_data?`)) {
    return;
  }

  btnSendAll.disabled = true;
  try {
    await commitRowsToReal(tempRows, `${tempRows.length} data berhasil masuk ke plan_data!`);
  } catch (err) {
    console.error(err);
    showToast(`Gagal mengirim semua data: ${err.message}`, "error");
    btnSendAll.disabled = false;
  }
});

// Init
setDefaultDate();
Promise.all([loadMasterOptions(), loadTempPlans()]);
