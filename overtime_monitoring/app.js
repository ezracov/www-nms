// app.js - Logika NOWI Overtime Monitoring

let supabaseClient = null;
let trendChartInstance = null;

let currentDetailRows = [];
let filteredSearchRows = [];
let currentPage = 1;
let sortConfig = { key: 'tanggal_ot', direction: 'desc' };

// Helper: Format angka Indonesia
function formatNumber(num, decimals = 2) {
    return Number(num || 0).toLocaleString('id-ID', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    });
}

// Helper: Format tanggal DD/MM/YYYY
function formatDateID(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// Helper: Format jam HH:mm
function formatTimeShort(timeStr) {
    if (!timeStr) return '-';
    return timeStr.slice(0, 5);
}

// Helper: Status UI Header
function setStatus(state, text) {
    const dot = document.getElementById('statusDot');
    const label = document.getElementById('statusText');
    dot.className = 'status-dot';
    if (state === 'loading') dot.classList.add('loading');
    if (state === 'error') dot.classList.add('error');
    label.textContent = text;
}

function showError(msg) {
    const el = document.getElementById('errorBanner');
    el.textContent = msg;
    el.style.display = 'block';
}

function hideError() {
    document.getElementById('errorBanner').style.display = 'none';
}

// Helper: Dapatkan rentang 12 bulan terakhir (YYYY-MM-DD)
function getLast12MonthsList() {
    const list = [];
    const now = new Date();
    // Mulai dari 11 bulan lalu sampai bulan ini
    for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const label = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
        list.push({
            key: `${year}-${month}`,
            label: label
        });
    }
    const startDate = `${list[0].key}-01`;
    const lastMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const endDate = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}-${String(lastMonth.getDate()).padStart(2, '0')}`;
    return { list, startDate, endDate };
}

// Helper: Set default filter tanggal (awal bulan ini s/d hari ini)
function setDefaultDateInputs() {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    document.getElementById('filterDateFrom').value = toISO(firstDay);
    document.getElementById('filterDateTo').value = toISO(now);
}

// Inisialisasi Logo & Brand
function initBrand() {
    const wrap = document.getElementById('brandLogoWrap');
    if (APP_CONFIG.logoUrl) {
        wrap.innerHTML = `<img src="${APP_CONFIG.logoUrl}" alt="NOWI Logo" class="brand-logo-img">`;
    } else {
        wrap.innerHTML = `<span class="brand-logo-text">PT NOWI</span>`;
    }
}

// Ambil daftar unik ot_bagian untuk dropdown filter
async function loadBagianOptions() {
    const select = document.getElementById('filterBagian');

    try {
        const rows = await fetchAllRows(() =>
            supabaseClient
                .from(APP_CONFIG.tableName)
                .select('ot_bagian')
                .not('ot_bagian', 'is', null)
        );

        const uniqueBagian = [
            ...new Set(
                rows
                    .map(item => (item.ot_bagian || '').trim())
                    .filter(Boolean)
            )
        ].sort((a, b) => a.localeCompare(b, 'id'));

        select.innerHTML = `<option value="">Semua Bagian</option>`;
        uniqueBagian.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b;
            opt.textContent = b;
            select.appendChild(opt);
        });
    } catch (error) {
        console.error('Gagal mengambil daftar bagian:', error);
    }
}


// Ambil data dari Supabase dengan pagination internal agar tidak terpotong limit 1000 baris
async function fetchAllRows(buildQueryFn) {
    const allData = [];
    const step = 1000;
    let from = 0;
    while (true) {
        const { data, error } = await buildQueryFn().range(from, from + step - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        allData.push(...data);
        if (data.length < step) break;
        from += step;
    }
    return allData;
}

// Muat Trendline 12 Bulan Terakhir (mengikuti filter ot_bagian & shift jika dipilih)
async function loadTrendlineData(bagianFilter, shiftFilter) {
    const { list, startDate, endDate } = getLast12MonthsList();

    const rows = await fetchAllRows(() => {
        let q = supabaseClient
            .from(APP_CONFIG.tableName)
            .select('tanggal_ot, token, emp_id, actual_hour, index_hour')
            .gte('tanggal_ot', startDate)
            .lte('tanggal_ot', endDate);

        if (bagianFilter) q = q.eq('ot_bagian', bagianFilter);
        if (shiftFilter) q = q.eq('shift', shiftFilter);
        return q;
    });

    // Agregasi per bulan
    const bucket = {};
    list.forEach(m => {
        bucket[m.key] = { actual: 0, index: 0, people: new Set() };
    });

    rows.forEach(r => {
        if (!r.tanggal_ot) return;
        const ym = r.tanggal_ot.slice(0, 7);
        if (bucket[ym]) {
            bucket[ym].actual += Number(r.actual_hour || 0);
            bucket[ym].index += Number(r.index_hour || 0);
            bucket[ym].people.add(r.emp_id || r.token);
        }
    });

    const labels = list.map(m => m.label);
    const actualData = list.map(m => Number(bucket[m.key].actual.toFixed(2)));
    const indexData = list.map(m => Number(bucket[m.key].index.toFixed(2)));
    const peopleCounts = list.map(m => bucket[m.key].people.size);

    renderTrendlineChart(labels, actualData, indexData, peopleCounts);

    const ctxLabel = bagianFilter ? `Bagian: ${bagianFilter}` : 'Semua Bagian';
    const shiftLabel = shiftFilter ? ` | ${shiftFilter}` : '';
    document.getElementById('trendContextText').textContent = `12 Bulan Terakhir (${ctxLabel}${shiftLabel})`;
}

// Render Chart.js Line Chart
function renderTrendlineChart(labels, actualData, indexData, peopleCounts) {
    const ctx = document.getElementById('trendlineChart').getContext('2d');
    if (trendChartInstance) {
        trendChartInstance.destroy();
    }

    trendChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Total Actual Hour',
                    data: actualData,
                    borderColor: '#0f2942',
                    backgroundColor: 'rgba(15, 41, 66, 0.08)',
                    borderWidth: 2.5,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    fill: true,
                    tension: 0.35
                },
                {
                    label: 'Total Index Hour',
                    data: indexData,
                    borderColor: '#0d9488',
                    backgroundColor: 'rgba(13, 148, 136, 0.06)',
                    borderWidth: 2.5,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    fill: false,
                    tension: 0.35
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    position: 'top',
                    align: 'end',
                    labels: {
                        boxWidth: 12,
                        usePointStyle: true,
                        font: { size: 12, weight: '600' }
                    }
                },
                tooltip: {
                    backgroundColor: '#0f2942',
                    padding: 12,
                    callbacks: {
                        afterBody: (items) => {
                            const idx = items[0].dataIndex;
                            return `Personel Lembur: ${peopleCounts[idx]} Orang`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: '#f1f5f9' },
                    ticks: { font: { size: 11 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { font: { size: 11 } }
                }
            }
        }
    });
}

// Muat Summary & Detail sesuai semua filter aktif
async function loadFilteredData(dateFrom, dateTo, bagianFilter, shiftFilter) {
    const rows = await fetchAllRows(() => {
        let q = supabaseClient
            .from(APP_CONFIG.tableName)
            .select('id, tanggal_ot, token, emp_id, emp_name, shift, ot_from, ot_to, actual_hour, index_hour, correctable, remarks, ot_bagian')
            .order('tanggal_ot', { ascending: false })
            .order('emp_name', { ascending: true });

        if (dateFrom) q = q.gte('tanggal_ot', dateFrom);
        if (dateTo) q = q.lte('tanggal_ot', dateTo);
        if (bagianFilter) q = q.eq('ot_bagian', bagianFilter);
        if (shiftFilter) q = q.eq('shift', shiftFilter);
        return q;
    });

    currentDetailRows = rows;

    // Update Banner Konteks ot_bagian di Summary
    const bagianBanner = document.getElementById('summaryBagianBanner');
    bagianBanner.textContent = bagianFilter
        ? `Ringkasan Lembur — Bagian: ${bagianFilter}`
        : `Ringkasan Lembur — Semua Bagian`;

    // Hitung KPI Summary
    const uniquePeople = new Set();
    let totalActual = 0;
    let totalIndex = 0;

    rows.forEach(r => {
        uniquePeople.add(r.emp_id || r.token);
        totalActual += Number(r.actual_hour || 0);
        totalIndex += Number(r.index_hour || 0);
    });

    document.getElementById('kpiPeople').textContent = formatNumber(uniquePeople.size, 0);
    document.getElementById('kpiActual').textContent = formatNumber(totalActual, 2);
    document.getElementById('kpiIndex').textContent = formatNumber(totalIndex, 2);

    const periodText = `${dateFrom ? formatDateID(dateFrom) : '...'} s/d ${dateTo ? formatDateID(dateTo) : '...'}`;
    document.getElementById('kpiPeopleMeta').textContent = `${rows.length} transaksi tercatat`;
    document.getElementById('kpiActualMeta').textContent = `Periode: ${periodText}`;
    document.getElementById('kpiIndexMeta').textContent = shiftFilter ? `Filter: ${shiftFilter}` : 'Semua Shift';

    // Reset quick search & render tabel
    currentPage = 1;
    applyQuickSearchAndSort();
}

// Quick search & sorting sisi klien
function applyQuickSearchAndSort() {
    const query = (document.getElementById('tableSearch').value || '').trim().toLowerCase();

    filteredSearchRows = currentDetailRows.filter(r => {
        if (!query) return true;
        return (
            (r.emp_name || '').toLowerCase().includes(query) ||
            (r.emp_id || '').toLowerCase().includes(query) ||
            (r.ot_bagian || '').toLowerCase().includes(query) ||
            (r.remarks || '').toLowerCase().includes(query)
        );
    });

    filteredSearchRows.sort((a, b) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];

        if (sortConfig.key === 'actual_hour' || sortConfig.key === 'index_hour') {
            valA = Number(valA || 0);
            valB = Number(valB || 0);
        } else {
            valA = String(valA || '').toLowerCase();
            valB = String(valB || '').toLowerCase();
        }

        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
    });

    renderTablePage();
}

function getShiftBadge(shift) {
    switch (shift) {
        case 'SHIFT 1': return `<span class="badge badge-shift-1">SHIFT 1</span>`;
        case 'SHIFT 2': return `<span class="badge badge-shift-2">SHIFT 2</span>`;
        case 'SHIFT 3': return `<span class="badge badge-shift-3">SHIFT 3</span>`;
        default: return `<span class="badge badge-non-shift">${shift || 'NON SHIFT'}</span>`;
    }
}

function renderTablePage() {
    const tbody = document.getElementById('detailTableBody');
    const info = document.getElementById('tableCountInfo');
    const total = filteredSearchRows.length;
    const pageSize = APP_CONFIG.pageSize;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    if (currentPage > totalPages) currentPage = totalPages;

    const start = (currentPage - 1) * pageSize;
    const end = Math.min(start + pageSize, total);
    const pageRows = filteredSearchRows.slice(start, end);

    if (total === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="empty-state">Tidak ada data lembur pada filter yang dipilih.</td></tr>`;
        info.textContent = 'Menampilkan 0 transaksi';
        renderPagination(0, 1);
        return;
    }

    info.textContent = `Menampilkan ${start + 1}–${end} dari ${total} transaksi`;

    tbody.innerHTML = pageRows.map(r => `
        <tr>
            <td class="font-mono">${formatDateID(r.tanggal_ot)}</td>
            <td class="font-mono font-semibold">${r.emp_id || '-'}</td>
            <td class="font-semibold">${r.emp_name || '-'}</td>
            <td>${r.ot_bagian || '-'}</td>
            <td>${getShiftBadge(r.shift)}</td>
            <td class="font-mono">${formatTimeShort(r.ot_from)} – ${formatTimeShort(r.ot_to)}</td>
            <td class="text-right font-mono">${formatNumber(r.actual_hour, 2)}</td>
            <td class="text-right font-mono font-semibold">${formatNumber(r.index_hour, 2)}</td>
            <td class="text-center">
                <span class="badge ${r.correctable === 'yes' ? 'badge-yes' : 'badge-no'}">
                    ${r.correctable === 'yes' ? 'Yes' : 'No'}
                </span>
            </td>
            <td>${r.remarks || '-'}</td>
        </tr>
    `).join('');

    renderPagination(total, totalPages);
}

function renderPagination(total, totalPages) {
    const container = document.getElementById('paginationControls');
    if (total === 0 || totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = `
        <span style="color: var(--text-muted);">Halaman ${currentPage} dari ${totalPages}</span>
        <div class="page-buttons">
            <button class="page-btn" ${currentPage === 1 ? 'disabled' : ''} onclick="changePage(${currentPage - 1})">Sebelumnya</button>
            <button class="page-btn" ${currentPage === totalPages ? 'disabled' : ''} onclick="changePage(${currentPage + 1})">Berikutnya</button>
        </div>
    `;
}

window.changePage = function(page) {
    currentPage = page;
    renderTablePage();
};

// Jalankan filter & reload dashboard
async function applyDashboardFilters() {
    hideError();
    setStatus('loading', 'Memuat data...');

    const dateFrom = document.getElementById('filterDateFrom').value;
    const dateTo = document.getElementById('filterDateTo').value;
    const bagian = document.getElementById('filterBagian').value;
    const shift = document.getElementById('filterShift').value;

    try {
        await Promise.all([
            loadTrendlineData(bagian, shift),
            loadFilteredData(dateFrom, dateTo, bagian, shift)
        ]);
        setStatus('ready', 'Terhubung');
    } catch (err) {
        console.error('Supabase Error:', err);
        setStatus('error', 'Gagal memuat');
        showError(`Gagal mengambil data dari Supabase: ${err.message || err}`);
    }
}

// Event Listeners
document.addEventListener('DOMContentLoaded', async () => {
    initBrand();
    setDefaultDateInputs();

    if (!window.supabase) {
        setStatus('error', 'SDK Gagal');
        showError('Supabase JS SDK gagal dimuat. Periksa koneksi internet Anda.');
        return;
    }

    supabaseClient = window.supabase.createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseKey);

    try {
        setStatus('loading', 'Menghubungkan...');
        await loadBagianOptions();
        await applyDashboardFilters();
    } catch (err) {
        setStatus('error', 'Error');
        showError(`Inisialisasi gagal: ${err.message || err}`);
    }

    document.getElementById('btnApplyFilter').addEventListener('click', applyDashboardFilters);

    document.getElementById('btnResetFilter').addEventListener('click', () => {
        setDefaultDateInputs();
        document.getElementById('filterBagian').value = '';
        document.getElementById('filterShift').value = '';
        document.getElementById('tableSearch').value = '';
        applyDashboardFilters();
    });

    document.getElementById('tableSearch').addEventListener('input', () => {
        currentPage = 1;
        applyQuickSearchAndSort();
    });

    document.querySelectorAll('.data-table thead th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const key = th.getAttribute('data-sort');
            if (sortConfig.key === key) {
                sortConfig.direction = sortConfig.direction === 'asc' ? 'desc' : 'asc';
            } else {
                sortConfig.key = key;
                sortConfig.direction = key === 'tanggal_ot' ? 'desc' : 'asc';
            }
            applyQuickSearchAndSort();
        });
    });
});
