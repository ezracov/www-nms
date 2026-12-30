const { createClient } = supabase;
const db = createClient(SUPABASE_CONFIG.URL, SUPABASE_CONFIG.PUBLISHABLE_KEY);

const TBL_TEMP = SUPABASE_CONFIG.TABLES.TEMP;
const TBL_REAL = SUPABASE_CONFIG.TABLES.REAL;

let tempRows = [];

// DOM Elements
const form = document.getElementById("planForm");
const formTitle = document.getElementById("formTitle");
const editIdInput = document.getElementById("editId");
const tglInput = document.getElementById("tanggal_produksi");
const operatorInput = document.getElementById("nama_operator");
const bagianInput = document.getElementById("bagian");
const mesinInput = document.getElementById("nomor_mesin");
const lensaInput = document.getElementById("tipe_lensa");
const qtyInput = document.getElementById("plan_qty");
const btnSubmit = document.getElementById("btnSubmit");
const btnCancelEdit = document.getElementById("btnCancelEdit");
const btnSendAll = document.getElementById("btnSendAll");
const btnRefresh = document.getElementById("btnRefresh");
const sectionsContainer = document.getElementById("sectionsContainer");
const totalSectionsEl = document.getElementById("totalSections");
const totalRowsEl = document.getElementById("totalRows");
const totalQtyEl = document.getElementById("totalQty");
const toastEl = document.getElementById("toast");

// Set default tanggal produksi hari ini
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

  // Grouping berdasarkan kolom bagian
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
            <button class="btn btn-sm btn-edit" onclick="startEdit(${row.id})">Edit</button>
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

// Create / Update temporary_plan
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
  const editId = editIdInput.value;

  if (editId) {
    const { error } = await db
      .from(TBL_TEMP)
      .update(payload)
      .eq("id", editId);

    if (error) {
      showToast(`Gagal update: ${error.message}`, "error");
    } else {
      showToast("Draft berhasil diperbarui", "success");
      resetForm();
      await loadTempPlans();
    }
  } else {
    const { error } = await db
      .from(TBL_TEMP)
      .insert([payload]);

    if (error) {
      showToast(`Gagal simpan: ${error.message}`, "error");
    } else {
      showToast("Draft berhasil ditambahkan", "success");
      resetForm();
      await loadTempPlans();
    }
  }

  btnSubmit.disabled = false;
});

function startEdit(id) {
  const row = tempRows.find((r) => r.id === id);
  if (!row) return;

  editIdInput.value = row.id;
  tglInput.value = row.tanggal_produksi;
  operatorInput.value = row.nama_operator;
  bagianInput.value = row.bagian;
  mesinInput.value = row.nomor_mesin;
  lensaInput.value = row.tipe_lensa;
  qtyInput.value = row.plan_qty ?? 0;

  formTitle.textContent = `Edit Draft #${row.id} (${row.bagian})`;
  btnSubmit.textContent = "Simpan Perubahan";
  btnCancelEdit.style.display = "inline-flex";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetForm() {
  editIdInput.value = "";
  form.reset();
  setDefaultDate();
  formTitle.textContent = "Input Draft Planning Baru";
  btnSubmit.textContent = "+ Tambah ke Temporary Plan";
  btnCancelEdit.style.display = "none";
}

btnCancelEdit.addEventListener("click", resetForm);
btnRefresh.addEventListener("click", loadTempPlans);

async function deleteTemp(id) {
  if (!confirm("Hapus draft planning ini?")) return;

  const { error } = await db
    .from(TBL_TEMP)
    .delete()
    .eq("id", id);

  if (error) {
    showToast(`Gagal menghapus: ${error.message}`, "error");
  } else {
    showToast("Draft berhasil dihapus", "success");
    if (String(editIdInput.value) === String(id)) resetForm();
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

// Helper kirim array baris ke plan_data & hapus dari temporary_plan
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

// Send 1 baris ke plan_data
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

// Send per Bagian (Section)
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

// Send ALL semua section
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
loadTempPlans();
