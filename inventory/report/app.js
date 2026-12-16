// Inisialisasi Supabase Client
const supabaseClient = window.supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY
);

// State Global Aplikasi
const state = {
  masterBarang: [],
  allTransactions: [],
  filteredLedger: [],
  filter: {
    startDate: "",
    endDate: "",
    jenisBarang: "ALL",
    search: ""
  }
};

// Elemen DOM
const dom = {
  statusBadge: document.getElementById("connectionStatus"),
  statusText: document.getElementById("statusText"),
  startDate: document.getElementById("filterStartDate"),
  endDate: document.getElementById("filterEndDate"),
  jenisBarang: document.getElementById("filterJenisBarang"),
  search: document.getElementById("filterSearch"),
  btnApply: document.getElementById("btnApplyFilter"),
  btnReset: document.getElementById("btnResetFilter"),
  btnRefresh: document.getElementById("btnRefreshData"),
  btnDownload: document.getElementById("btnDownload"),
  activePeriodInfo: document.getElementById("activePeriodInfo"),
  sumTotalItems: document.getElementById("sumTotalItems"),
  sumTotalIn: document.getElementById("sumTotalIn"),
  sumTotalOut: document.getElementById("sumTotalOut"),
  sumActiveItems: document.getElementById("sumActiveItems"),
  tableBody: document.getElementById("ledgerTableBody"),
  // Modal
  modal: document.getElementById("detailModal"),
  modalBadge: document.getElementById("modalBadge"),
  modalTitle: document.getElementById("modalTitle"),
  modalSubtitle: document.getElementById("modalSubtitle"),
  modalTableBody: document.getElementById("modalTableBody"),
  modalTotalQty: document.getElementById("modalTotalQty"),
  modalUnitLabel: document.getElementById("modalUnitLabel"),
  btnCloseModalTop: document.getElementById("btnCloseModalTop"),
  btnCloseModalBottom: document.getElementById("btnCloseModalBottom")
};

// ==========================================
// 1. UTILITAS TANGGAL & FORMAT ANGKA
// ==========================================

/**
 * Mengembalikan tanggal hari ini sesuai zona waktu lokal browser (WIB)
 * dalam format YYYY-MM-DD serta tanggal 1 & EOM bulan berjalan.
 */
function getDefaultMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0); // Hari ke-0 bulan depan = EOM bulan ini

  const toYMD = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  return {
    start: toYMD(firstDay),
    end: toYMD(lastDay)
  };
}

/**
 * Konversi string YYYY-MM-DD ke batas awal & akhir hari dalam WIB (+07:00)
 */
function getWIBTimestampBounds(startDateStr, endDateStr) {
  const startMs = new Date(`${startDateStr}T00:00:00+07:00`).getTime();
  const endMs = new Date(`${endDateStr}T23:59:59.999+07:00`).getTime();
  return { startMs, endMs };
}

/**
 * Format angka numeric(15,4): menghilangkan desimal .0000 jika bilangan bulat,
 * namun tetap menampilkan hingga 4 desimal jika ada pecahan.
 */
function formatQty(value) {
  const num = Math.round((Number(value) || 0) * 10000) / 10000;
  return num.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4
  });
}

function formatTanggalIndo(ymdStr) {
  if (!ymdStr) return "-";
  const [y, m, d] = ymdStr.split("-");
  const bulan = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
  ];
  return `${d} ${bulan[parseInt(m, 10) - 1]} ${y}`;
}

function formatDateTimeWIB(isoString) {
  const dt = new Date(isoString);
  return dt.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function escapeHTML(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ==========================================
// 2. PENGAMBILAN DATA DARI SUPABASE (PAGINATED)
// ==========================================

async function fetchAllRows(tableName, selectColumns, orderCol, ascending = true) {
  const pageSize = 1000;
  let from = 0;
  let allData = [];
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await supabaseClient
      .from(tableName)
      .select(selectColumns)
      .order(orderCol, { ascending })
      .range(from, from + pageSize - 1);

    if (error) throw error;

    if (data && data.length > 0) {
      allData = allData.concat(data);
      from += pageSize;
      if (data.length < pageSize) hasMore = false;
    } else {
      hasMore = false;
    }
  }

  return allData;
}

function setConnectionStatus(status, text) {
  dom.statusBadge.className = `status-badge status-${status}`;
  dom.statusText.textContent = text;
}

async function loadDatabaseData() {
  try {
    setConnectionStatus("loading", "Sinkronisasi...");
    dom.tableBody.innerHTML = `<tr><td colspan="9" class="table-empty-state">Mengambil data master barang &amp; riwayat mutasi dari Supabase...</td></tr>`;

    const [masters, transactions] = await Promise.all([
      fetchAllRows(
        "master_barang",
        "id_barang, item_code, nama_barang, satuan, jenis_barang",
        "item_code",
        true
      ),
      fetchAllRows(
        "transaksi_stockcard",
        "id_transaksi, timestamp, id_barang, jenis_mutasi, qty, remarks",
        "timestamp",
        true
      )
    ]);

    state.masterBarang = masters;
    state.allTransactions = transactions.map((tx) => ({
      ...tx,
      _tsMs: new Date(tx.timestamp).getTime(),
      _qtyNum: Number(tx.qty) || 0
    }));

    setConnectionStatus("online", `Connected (${masters.length} Item)`);
    recalculateAndRender();
  } catch (err) {
    console.error("Supabase Error:", err);
    setConnectionStatus("error", "Gagal Terhubung");
    dom.tableBody.innerHTML = `
      <tr>
        <td colspan="9" class="table-empty-state" style="color: #be123c;">
          Gagal memuat data dari Supabase: <strong>${escapeHTML(err.message)}</strong><br/>
          <small>Pastikan URL &amp; Anon Key pada config.js sudah benar serta RLS policy SELECT aktif.</small>
        </td>
      </tr>`;
  }
}

// ==========================================
// 3. KALKULASI MUTASI & RENDER TABEL
// ==========================================

function recalculateAndRender() {
  const { startDate, endDate, jenisBarang, search } = state.filter;
  const { startMs, endMs } = getWIBTimestampBounds(startDate, endDate);
  const keyword = search.trim().toLowerCase();

  // Kelompokkan transaksi per id_barang dalam satu kali iterasi O(N)
  const txByBarang = new Map();
  for (const tx of state.allTransactions) {
    if (!txByBarang.has(tx.id_barang)) {
      txByBarang.set(tx.id_barang, []);
    }
    txByBarang.get(tx.id_barang).push(tx);
  }

  let sumInAll = 0;
  let sumOutAll = 0;
  let activeMutasiCount = 0;

  // Filter master_barang dan hitung mutasi tiap item
  const computedRows = state.masterBarang
    .filter((item) => {
      const itemJenis = (item.jenis_barang || "").trim().toUpperCase();
      if (jenisBarang !== "ALL" && itemJenis !== jenisBarang) {
        return false;
      }
      if (keyword) {
        const codeMatch = (item.item_code || "").toLowerCase().includes(keyword);
        const nameMatch = (item.nama_barang || "").toLowerCase().includes(keyword);
        if (!codeMatch && !nameMatch) return false;
      }
      return true;
    })
    .map((item) => {
      const itemTxs = txByBarang.get(item.id_barang) || [];

      let saldoAwal = 0;
      let pemasukan = 0;
      let pengeluaran = 0;
      const listIn = [];
      const listOut = [];

      for (const tx of itemTxs) {
        if (tx._tsMs < startMs) {
          // Transaksi sebelum periode filter -> masuk ke Saldo Awal
          if (tx.jenis_mutasi === "pemasukan") {
            saldoAwal += tx._qtyNum;
          } else if (tx.jenis_mutasi === "pengeluaran") {
            saldoAwal -= tx._qtyNum;
          }
        } else if (tx._tsMs >= startMs && tx._tsMs <= endMs) {
          // Transaksi dalam periode filter
          if (tx.jenis_mutasi === "pemasukan") {
            pemasukan += tx._qtyNum;
            listIn.push(tx);
          } else if (tx.jenis_mutasi === "pengeluaran") {
            pengeluaran += tx._qtyNum;
            listOut.push(tx);
          }
        }
      }

      // Pembulatan presisi 4 desimal
      saldoAwal = Math.round(saldoAwal * 10000) / 10000;
      pemasukan = Math.round(pemasukan * 10000) / 10000;
      pengeluaran = Math.round(pengeluaran * 10000) / 10000;
      const saldoAkhir = Math.round((saldoAwal + pemasukan - pengeluaran) * 10000) / 10000;

      sumInAll += pemasukan;
      sumOutAll += pengeluaran;
      if (pemasukan > 0 || pengeluaran > 0) {
        activeMutasiCount++;
      }

      return {
        ...item,
        saldoAwal,
        pemasukan,
        pengeluaran,
        saldoAkhir,
        listIn,
        listOut
      };
    });

  state.filteredLedger = computedRows;

  // Update Info Periode & Summary KPI
  const jenisLabel = jenisBarang === "ALL" ? "Semua Jenis Barang" : jenisBarang;
  dom.activePeriodInfo.innerHTML = `Periode Aktif: <strong>${formatTanggalIndo(startDate)} s/d ${formatTanggalIndo(endDate)}</strong> &bull; Kategori: <strong>${escapeHTML(jenisLabel)}</strong>`;

  dom.sumTotalItems.textContent = computedRows.length.toLocaleString("id-ID");
  dom.sumTotalIn.textContent = formatQty(sumInAll);
  dom.sumTotalOut.textContent = formatQty(sumOutAll);
  dom.sumActiveItems.textContent = activeMutasiCount.toLocaleString("id-ID");

  renderTableRows(computedRows);
}

function getCategoryBadgeHTML(jenis) {
  const val = (jenis || "-").toUpperCase();
  let cls = "cat-other";
  if (val === "BAHAN BAKU") cls = "cat-baku";
  else if (val === "BAHAN PENOLONG") cls = "cat-penolong";
  else if (val === "BARANG SPAREPART") cls = "cat-sparepart";
  else if (val === "ASSET") cls = "cat-asset";
  return `<span class="cat-badge ${cls}">${escapeHTML(val)}</span>`;
}

function renderTableRows(rows) {
  if (rows.length === 0) {
    dom.tableBody.innerHTML = `
      <tr>
        <td colspan="9" class="table-empty-state">
          Tidak ada data barang yang sesuai dengan filter saat ini.
        </td>
      </tr>`;
    return;
  }

  const html = rows
    .map((row, index) => {
      const inCell =
        row.pemasukan > 0
          ? `<button type="button" class="mutasi-btn mutasi-in" data-action="drill" data-type="pemasukan" data-id="${escapeHTML(row.id_barang)}" title="Klik untuk melihat detail pemasukan">${formatQty(row.pemasukan)}</button>`
          : `<span class="mutasi-zero">0</span>`;

      const outCell =
        row.pengeluaran > 0
          ? `<button type="button" class="mutasi-btn mutasi-out" data-action="drill" data-type="pengeluaran" data-id="${escapeHTML(row.id_barang)}" title="Klik untuk melihat detail pengeluaran">${formatQty(row.pengeluaran)}</button>`
          : `<span class="mutasi-zero">0</span>`;

      const saldoAkhirClass = row.saldoAkhir < 0 ? "col-num saldo-akhir-cell saldo-minus" : "col-num saldo-akhir-cell";

      return `
        <tr>
          <td class="col-no">${index + 1}</td>
          <td class="col-code">${escapeHTML(row.item_code)}</td>
          <td class="col-name">${escapeHTML(row.nama_barang)}</td>
          <td class="col-type">${getCategoryBadgeHTML(row.jenis_barang)}</td>
          <td class="col-unit">${escapeHTML(row.satuan)}</td>
          <td class="col-num">${formatQty(row.saldoAwal)}</td>
          <td class="col-num">${inCell}</td>
          <td class="col-num">${outCell}</td>
          <td class="${saldoAkhirClass}">${formatQty(row.saldoAkhir)}</td>
        </tr>
      `;
    })
    .join("");

  dom.tableBody.innerHTML = html;
}

// ==========================================
// 4. MODAL DRILL-DOWN DETAIL TRANSAKSI
// ==========================================

function openDetailModal(idBarang, jenisMutasi) {
  const item = state.filteredLedger.find((r) => r.id_barang === idBarang);
  if (!item) return;

  const isPemasukan = jenisMutasi === "pemasukan";
  const txList = isPemasukan ? item.listIn : item.listOut;
  const totalQty = isPemasukan ? item.pemasukan : item.pengeluaran;

  // Urutkan transaksi dari terlama ke terbaru di dalam modal
  const sortedTx = [...txList].sort((a, b) => a._tsMs - b._tsMs);

  dom.modalBadge.textContent = isPemasukan ? "DETAIL PEMASUKAN" : "DETAIL PENGELUARAN";
  dom.modalBadge.className = `modal-type-badge ${isPemasukan ? "badge-in" : "badge-out"}`;
  dom.modalTitle.textContent = item.nama_barang;
  dom.modalSubtitle.textContent = `${item.item_code} • Periode ${formatTanggalIndo(state.filter.startDate)} s/d ${formatTanggalIndo(state.filter.endDate)}`;
  dom.modalTotalQty.textContent = formatQty(totalQty);
  dom.modalUnitLabel.textContent = item.satuan;

  if (sortedTx.length === 0) {
    dom.modalTableBody.innerHTML = `<tr><td colspan="4" class="table-empty-state">Tidak ada rincian transaksi.</td></tr>`;
  } else {
    dom.modalTableBody.innerHTML = sortedTx
      .map(
        (tx, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td style="white-space: nowrap;">${formatDateTimeWIB(tx.timestamp)}</td>
          <td class="text-right" style="font-weight: 700; color: ${isPemasukan ? "#047857" : "#be123c"};">
            ${formatQty(tx._qtyNum)}
          </td>
          <td>${tx.remarks ? escapeHTML(tx.remarks) : '<span style="color:#94a3b8;font-style:italic;">- Tidak ada keterangan -</span>'}</td>
        </tr>
      `
      )
      .join("");
  }

  dom.modal.classList.remove("hidden");
}

function closeDetailModal() {
  dom.modal.classList.add("hidden");
}

// ==========================================
// 5. EXPORT LAPORAN EXCEL (.XLSX)
// ==========================================

function downloadFilteredExcel() {
  if (state.filteredLedger.length === 0) {
    alert("Tidak ada data untuk diunduh pada filter saat ini.");
    return;
  }

  const { startDate, endDate, jenisBarang } = state.filter;
  const jenisLabel = jenisBarang === "ALL" ? "SEMUA_JENIS" : jenisBarang.replace(/\s+/g, "_");
  const fileName = `NOWI_Inventory_Ledger_${jenisLabel}_${startDate}_sd_${endDate}.xlsx`;

  // Header metadata laporan
  const sheetRows = [
    ["PT. NAGATA OPTO WORKS INDONESIA"],
    ["LAPORAN MUTASI PERSEDIAAN (NOWI INVENTORY LEDGER)"],
    [`Periode Mutasi: ${formatTanggalIndo(startDate)} s/d ${formatTanggalIndo(endDate)}`],
    [`Filter Jenis Barang: ${jenisBarang === "ALL" ? "SEMUA JENIS BARANG" : jenisBarang}`],
    [`Waktu Unduh: ${formatDateTimeWIB(new Date().toISOString())} WIB`],
    [],
    [
      "No.",
      "Item Code",
      "Nama Barang",
      "Jenis Barang",
      "Satuan",
      "Saldo Awal",
      "Pemasukan",
      "Pengeluaran",
      "Saldo Akhir"
    ]
  ];

  // Baris data sesuai filter aktif
  state.filteredLedger.forEach((item, idx) => {
    sheetRows.push([
      idx + 1,
      item.item_code,
      item.nama_barang,
      item.jenis_barang || "-",
      item.satuan,
      item.saldoAwal,
      item.pemasukan,
      item.pengeluaran,
      item.saldoAkhir
    ]);
  });

  const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);

  // Atur lebar kolom agar rapi saat dibuka di Excel
  worksheet["!cols"] = [
    { wch: 6 },  // No
    { wch: 18 }, // Item Code
    { wch: 36 }, // Nama Barang
    { wch: 20 }, // Jenis Barang
    { wch: 10 }, // Satuan
    { wch: 15 }, // Saldo Awal
    { wch: 15 }, // Pemasukan
    { wch: 15 }, // Pengeluaran
    { wch: 15 }  // Saldo Akhir
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Inventory Ledger");
  XLSX.writeFile(workbook, fileName);
}

// ==========================================
// 6. EVENT LISTENERS & INISIALISASI AWAL
// ==========================================

function applyFilterFromInputs() {
  const startVal = dom.startDate.value;
  const endVal = dom.endDate.value;

  if (!startVal || !endVal) {
    alert("Harap pilih tanggal mulai dan tanggal akhir.");
    return;
  }
  if (startVal > endVal) {
    alert("Tanggal mulai tidak boleh lebih besar dari tanggal akhir.");
    return;
  }

  state.filter.startDate = startVal;
  state.filter.endDate = endVal;
  state.filter.jenisBarang = dom.jenisBarang.value;
  state.filter.search = dom.search.value;

  recalculateAndRender();
}

function resetToDefaultFilter() {
  const def = getDefaultMonthRange();
  dom.startDate.value = def.start;
  dom.endDate.value = def.end;
  dom.jenisBarang.value = "ALL";
  dom.search.value = "";

  state.filter = {
    startDate: def.start,
    endDate: def.end,
    jenisBarang: "ALL",
    search: ""
  };

  recalculateAndRender();
}

function initApp() {
  // Set default tanggal 1 s/d EOM bulan berjalan
  const def = getDefaultMonthRange();
  dom.startDate.value = def.start;
  dom.endDate.value = def.end;
  state.filter.startDate = def.start;
  state.filter.endDate = def.end;

  // Event Filter
  dom.btnApply.addEventListener("click", applyFilterFromInputs);
  dom.btnReset.addEventListener("click", resetToDefaultFilter);
  dom.jenisBarang.addEventListener("change", applyFilterFromInputs);
  dom.search.addEventListener("input", () => {
    state.filter.search = dom.search.value;
    recalculateAndRender();
  });

  // Event Refresh & Download
  dom.btnRefresh.addEventListener("click", loadDatabaseData);
  dom.btnDownload.addEventListener("click", downloadFilteredExcel);

  // Event Delegasi Klik Angka Pemasukan/Pengeluaran di Tabel
  dom.tableBody.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action='drill']");
    if (!btn) return;
    const idBarang = btn.getAttribute("data-id");
    const jenisMutasi = btn.getAttribute("data-type");
    openDetailModal(idBarang, jenisMutasi);
  });

  // Event Tutup Modal
  dom.btnCloseModalTop.addEventListener("click", closeDetailModal);
  dom.btnCloseModalBottom.addEventListener("click", closeDetailModal);
  dom.modal.addEventListener("click", (e) => {
    if (e.target === dom.modal) closeDetailModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !dom.modal.classList.contains("hidden")) {
      closeDetailModal();
    }
  });

  // Muat data pertama kali
  loadDatabaseData();
}

document.addEventListener("DOMContentLoaded", initApp);
