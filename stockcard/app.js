// =========================================================================
// KONFIGURASI SUPABASE (Ganti dengan kredensial proyek Supabase Anda)
// =========================================================================
const SUPABASE_URL = 'https://ndfeuudfiuqhasxjszfs.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Yl8OT1nfLTYqnErcBQrH_A_Tb97jmj_';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// =========================================================================
// STATE APLIKASI
// =========================================================================
let currentMaster = null;
let currentSaldo = 0;

// =========================================================================
// REFERENSI ELEMEN DOM
// =========================================================================
const stickyHeader = document.getElementById('stickyHeader');
const searchForm = document.getElementById('searchForm');
const inputIdBarang = document.getElementById('inputIdBarang');
const btnSearch = document.getElementById('btnSearch');
const btnReset = document.getElementById('btnReset');
const alertBox = document.getElementById('alertBox');

const masterPanel = document.getElementById('masterPanel');
const dispIdBarang = document.getElementById('dispIdBarang');
const dispItemCode = document.getElementById('dispItemCode');
const dispNamaBarang = document.getElementById('dispNamaBarang');
const dispSaldo = document.getElementById('dispSaldo');
const dispSatuan = document.getElementById('dispSatuan');
const dispLastOutTime = document.getElementById('dispLastOutTime');
const dispLastOutQty = document.getElementById('dispLastOutQty');

const initialState = document.getElementById('initialState');
const historySection = document.getElementById('historySection');
const recordCount = document.getElementById('recordCount');
const noHistoryState = document.getElementById('noHistoryState');
const tableWrapper = document.getElementById('tableWrapper');
const historyBody = document.getElementById('historyBody');

// Modal Elements
const btnOpenModal = document.getElementById('btnOpenModal');
const txModal = document.getElementById('txModal');
const btnCloseModal = document.getElementById('btnCloseModal');
const btnCancelModal = document.getElementById('btnCancelModal');
const txForm = document.getElementById('txForm');
const modalIdBarang = document.getElementById('modalIdBarang');
const modalQty = document.getElementById('modalQty');
const modalSatuan = document.getElementById('modalSatuan');
const modalRemarks = document.getElementById('modalRemarks');
const modalWarning = document.getElementById('modalWarning');
const btnSubmitTx = document.getElementById('btnSubmitTx');

// =========================================================================
// HELPER FUNCTIONS
// =========================================================================

/**
 * Format timestamp ISO menjadi DD/MM/YYYY HH:mm WIB (Asia/Jakarta)
 */
function formatWIB(isoTimestamp) {
  if (!isoTimestamp) return '-';
  const date = new Date(isoTimestamp);
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);

  return `${formatted.replace(/\./g, ':')} WIB`;
}

/**
 * Format angka agar rapi (hilangkan desimal berlebih jika bilangan bulat)
 */
function formatNumber(num) {
  return Number(num).toLocaleString('id-ID', { maximumFractionDigits: 4 });
}

function showAlert(message, type = 'error') {
  alertBox.textContent = message;
  alertBox.className = `alert ${type}`;
}

function hideAlert() {
  alertBox.className = 'alert hidden';
  alertBox.textContent = '';
}

function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

// =========================================================================
// LOGIKA UTAMA: FETCH & RENDER DATA
// =========================================================================

async function loadStockCard(idBarang) {
  const cleanId = idBarang.trim();
  if (!cleanId) return;

  hideAlert();
  btnSearch.disabled = true;
  btnSearch.textContent = 'Memuat...';

  try {
    // 1. Ambil data dari master_barang
    const { data: masterData, error: masterError } = await supabaseClient
      .from('master_barang')
      .select('id_barang, item_code, nama_barang, satuan')
      .eq('id_barang', cleanId)
      .maybeSingle();

    if (masterError) throw masterError;

    if (!masterData) {
      resetView(false);
      showAlert(`ID Barang "${cleanId}" tidak ditemukan di Master Barang.`, 'error');
      return;
    }

    // 2. Ambil data histori transaksi dari transaksi_stockcard (Terbaru di atas)
    const { data: txData, error: txError } = await supabaseClient
      .from('transaksi_stockcard')
      .select('id_transaksi, timestamp, id_barang, jenis_mutasi, qty, remarks')
      .eq('id_barang', cleanId)
      .order('timestamp', { ascending: false });

    if (txError) throw txError;

    currentMaster = masterData;
    renderStockCard(masterData, txData || []);
    btnReset.classList.remove('hidden');

  } catch (err) {
    console.error('Error memuat data:', err);
    showAlert(`Terjadi kesalahan koneksi database: ${err.message}`, 'error');
  } finally {
    btnSearch.disabled = false;
    btnSearch.textContent = 'Cari';
  }
}

function renderStockCard(master, transactions) {
  let totalMasuk = 0;
  let totalKeluar = 0;
  let lastPengeluaran = null;

  // Hitung saldo & cari pengeluaran terakhir
  // Array sudah urut DESC (terbaru ke terlama), sehingga pengeluaran pertama yang ditemui adalah yang terakhir
  transactions.forEach((tx) => {
    const qty = Number(tx.qty) || 0;
    const jenis = (tx.jenis_mutasi || '').toLowerCase();

    if (jenis === 'pemasukan') {
      totalMasuk += qty;
    } else if (jenis === 'pengeluaran') {
      totalKeluar += qty;
      if (!lastPengeluaran) {
        lastPengeluaran = tx;
      }
    }
  });

  currentSaldo = totalMasuk - totalKeluar;

  // Render Sticky Header Info
  dispIdBarang.textContent = master.id_barang;
  dispItemCode.textContent = master.item_code || 'Tanpa Item Code';
  dispNamaBarang.textContent = master.nama_barang;
  dispSaldo.textContent = formatNumber(currentSaldo);
  dispSatuan.textContent = master.satuan || '';

  if (lastPengeluaran) {
    dispLastOutTime.textContent = formatWIB(lastPengeluaran.timestamp);
    dispLastOutQty.textContent = `Qty: ${formatNumber(lastPengeluaran.qty)} ${master.satuan || ''}`;
  } else {
    dispLastOutTime.textContent = 'Belum ada pengambilan';
    dispLastOutQty.textContent = '-';
  }

  // Tampilkan panel master & sembunyikan empty state awal
  masterPanel.classList.remove('hidden');
  initialState.classList.add('hidden');
  historySection.classList.remove('hidden');

  // Render Histori Transaksi
  recordCount.textContent = `${transactions.length} transaksi`;
  historyBody.innerHTML = '';

  if (transactions.length === 0) {
    noHistoryState.classList.remove('hidden');
    tableWrapper.classList.add('hidden');
    return;
  }

  noHistoryState.classList.add('hidden');
  tableWrapper.classList.remove('hidden');

  const fragment = document.createDocumentFragment();

  transactions.forEach((tx) => {
    const isMasuk = (tx.jenis_mutasi || '').toLowerCase() === 'pemasukan';
    const tr = document.createElement('tr');

    tr.innerHTML = `
      <td class="time-cell col-time">${formatWIB(tx.timestamp)}</td>
      <td class="col-mutasi">
        <span class="badge-mutasi ${isMasuk ? 'badge-in' : 'badge-out'}">
          ${isMasuk ? 'Pemasukan' : 'Pengeluaran'}
        </span>
      </td>
      <td class="text-right col-qty ${isMasuk ? 'qty-in' : 'qty-out'}">
        ${isMasuk ? '+' : '-'}${formatNumber(tx.qty)} ${escapeHTML(master.satuan || '')}
      </td>
      <td class="col-remarks">${escapeHTML(tx.remarks || '-')}</td>
    `;

    fragment.appendChild(tr);
  });

  historyBody.appendChild(fragment);
}

function resetView(clearInput = true) {
  currentMaster = null;
  currentSaldo = 0;
  hideAlert();

  if (clearInput) {
    inputIdBarang.value = '';
    btnReset.classList.add('hidden');
  }

  masterPanel.classList.add('hidden');
  historySection.classList.add('hidden');
  initialState.classList.remove('hidden');
  inputIdBarang.focus();
}

// =========================================================================
// LOGIKA MODAL & INSERT TRANSAKSI
// =========================================================================

function openModal() {
  if (!currentMaster) return;
  txForm.reset();
  modalIdBarang.value = currentMaster.id_barang;
  modalSatuan.textContent = currentMaster.satuan || 'UNIT';
  modalWarning.classList.add('hidden');
  txModal.classList.remove('hidden');
  txModal.setAttribute('aria-hidden', 'false');
  setTimeout(() => modalQty.focus(), 50);
}

function closeModal() {
  txModal.classList.add('hidden');
  txModal.setAttribute('aria-hidden', 'true');
}

function checkStockWarning() {
  const jenis = txForm.querySelector('input[name="jenis_mutasi"]:checked').value;
  const qty = parseFloat(modalQty.value) || 0;

  if (jenis === 'pengeluaran' && qty > currentSaldo) {
    modalWarning.textContent = `Perhatian: Jumlah pengeluaran (${formatNumber(qty)}) melebihi saldo akhir saat ini (${formatNumber(currentSaldo)}).`;
    modalWarning.classList.remove('hidden');
  } else {
    modalWarning.classList.add('hidden');
  }
}

async function handleTransactionSubmit(e) {
  e.preventDefault();
  if (!currentMaster) return;

  const jenis_mutasi = txForm.querySelector('input[name="jenis_mutasi"]:checked').value;
  const qty = parseFloat(modalQty.value);
  const remarks = modalRemarks.value.trim();

  if (isNaN(qty) || qty <= 0) {
    alert('Jumlah (Qty) harus lebih besar dari 0.');
    return;
  }

  btnSubmitTx.disabled = true;
  btnSubmitTx.textContent = 'Menyimpan...';

  try {
    // Timestamp tidak dikirim agar otomatis diisi now() oleh PostgreSQL Supabase
    const { error } = await supabaseClient
      .from('transaksi_stockcard')
      .insert([
        {
          id_barang: currentMaster.id_barang,
          jenis_mutasi,
          qty,
          remarks
        }
      ]);

    if (error) throw error;

    closeModal();
    await loadStockCard(currentMaster.id_barang);
    showAlert('Transaksi berhasil disimpan.', 'success');
    setTimeout(hideAlert, 3000);

  } catch (err) {
    console.error('Gagal menyimpan transaksi:', err);
    alert(`Gagal menyimpan transaksi: ${err.message}`);
  } finally {
    btnSubmitTx.disabled = false;
    btnSubmitTx.textContent = 'Simpan Transaksi';
  }
}

// =========================================================================
// EVENT LISTENERS
// =========================================================================

// Efek shadow saat halaman di-scroll
window.addEventListener('scroll', () => {
  if (window.scrollY > 8) {
    stickyHeader.classList.add('scrolled');
  } else {
    stickyHeader.classList.remove('scrolled');
  }
}, { passive: true });

searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  loadStockCard(inputIdBarang.value);
});

btnReset.addEventListener('click', () => resetView(true));

btnOpenModal.addEventListener('click', openModal);
btnCloseModal.addEventListener('click', closeModal);
btnCancelModal.addEventListener('click', closeModal);

// Tutup modal jika klik di area backdrop luar kartu
txModal.addEventListener('click', (e) => {
  if (e.target === txModal) closeModal();
});

// Cek peringatan stok minus secara real-time saat mengetik qty atau mengganti jenis mutasi
modalQty.addEventListener('input', checkStockWarning);
txForm.querySelectorAll('input[name="jenis_mutasi"]').forEach((radio) => {
  radio.addEventListener('change', checkStockWarning);
});

txForm.addEventListener('submit', handleTransactionSubmit);