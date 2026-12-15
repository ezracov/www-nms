// ==========================================
// 1. UTILITAS WAKTU WIB & FORMATTER
// ==========================================
function startWibClock() {
  const clockEl = document.getElementById('wibClock');
  if (!clockEl) return;

  const update = () => {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(now);
    clockEl.textContent = `${formatted.replace(/\./g, ':')} WIB`;
  };

  update();
  setInterval(update, 1000);
}

function formatWibTimestamp(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
  return `${formatted.replace(/\./g, ':')} WIB`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getKategoriBadge(kat) {
  const map = {
    houkoku: { label: 'houkoku (報告)', cls: 'kat-houkoku' },
    renraku: { label: 'renraku (連絡)', cls: 'kat-renraku' },
    soudan: { label: 'soudan (相談)', cls: 'kat-soudan' }
  };
  const item = map[kat] || { label: kat, cls: 'kat-renraku' };
  return `<span class="badge ${item.cls}">${escapeHtml(item.label)}</span>`;
}

function getStatusBadge(status) {
  let cls = 'stat-proses';
  if (status.includes('Selesai')) cls = 'stat-selesai';
  else if (status.includes('Perlu aksi')) cls = 'stat-perlu-aksi';
  else if (status.includes('Ada masalah')) cls = 'stat-masalah';
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

function renderTimeCell(row) {
  const created = formatWibTimestamp(row.timestamp_create);
  const updated = formatWibTimestamp(row.timestamp_lastupdate);
  const isEdited = row.timestamp_lastupdate && row.timestamp_create &&
    Math.abs(new Date(row.timestamp_lastupdate) - new Date(row.timestamp_create)) > 5000;

  return `
    <div class="time-cell">
      <div>${created}</div>
      ${isEdited ? `<span class="time-updated">Update: ${updated}</span>` : ''}
    </div>
  `;
}

function renderContentWithResponse(row) {
  let html = `<div class="isi-cell">${escapeHtml(row.isi_laporan)}</div>`;
  const list = responsesByTrx[row.id_transaksi] || [];

  if (list.length > 0) {
    html += `<div style="margin-top: 6px; display: flex; flex-direction: column; gap: 5px;">`;
    html += list.map(resp => {
      const waktuWib = formatWibTimestamp(resp.created_at);
      return `
        <div class="response-box" style="margin-top: 0;">
          <span class="response-author">${escapeHtml(resp.responder_name)} • <span style="font-weight: 500; color: var(--text-secondary);">${waktuWib}</span></span>
          ${escapeHtml(resp.isi_tanggapan)}
        </div>
      `;
    }).join('');
    html += `</div>`;
  }

  return html;
}

// ==========================================
// SORTING: BELUM SELESAI DI ATAS, SELESAI DI BAWAH
// KEDUANYA DIURUTKAN BERDASARKAN WAKTU UPDATE TERBARU
// ==========================================
function sortHorensoReports(list) {
  return [...list].sort((a, b) => {
    const aDone = a.status_laporan === '完了 Selesai' ? 1 : 0;
    const bDone = b.status_laporan === '完了 Selesai' ? 1 : 0;

    if (aDone !== bDone) {
      return aDone - bDone;
    }

    const timeA = new Date(a.timestamp_lastupdate || a.timestamp_create || 0).getTime();
    const timeB = new Date(b.timestamp_lastupdate || b.timestamp_create || 0).getTime();
    return timeB - timeA;
  });
}

// ==========================================
// 2. STATE GLOBAL
// ==========================================
let currentUser = null;
let allEmployeesMap = {};
let activeEmployeesList = [];
let ownReportsData = [];
let subordinateReportsData = [];
let allSuperReportsData = [];
let renrakuInboxData = [];
let responsesByTrx = {};
let allEmployeesList = [];
let allHierarchyList = [];
let activeResponseMode = 'subordinate';

// ==========================================
// 3. HELPER FETCH MULTI-TANGGAPAN (horenso_response)
// ==========================================
async function loadResponsesForTransactions(trxIds) {
  if (!trxIds || trxIds.length === 0) return;

  const { data, error } = await db
    .from('horenso_response')
    .select('*')
    .in('id_transaksi', trxIds)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Gagal memuat tanggapan:', error);
    return;
  }

  trxIds.forEach(id => {
    responsesByTrx[id] = [];
  });

  (data || []).forEach(resp => {
    if (!responsesByTrx[resp.id_transaksi]) {
      responsesByTrx[resp.id_transaksi] = [];
    }
    responsesByTrx[resp.id_transaksi].push(resp);
  });
}

// ==========================================
// 4. SEKSI RENRAKU (renraku_transaction)
// ==========================================
function renderRenrakuTargetCheckboxes() {
  const listEl = document.getElementById('renrakuTargetCheckboxList');
  if (!listEl) return;

  if (activeEmployeesList.length === 0) {
    listEl.innerHTML = `<span style="font-size:12px; color:var(--text-secondary);">Tidak ada karyawan aktif.</span>`;
    return;
  }

  const myToken = currentUser?.emp_token || '';

  listEl.innerHTML = activeEmployeesList.map(emp => {
    const isSelf = emp.emp_token === myToken;
    return `
      <label style="display: inline-flex; align-items: center; gap: 6px; margin: 0; font-size: 12px; font-weight: 500; cursor: pointer; background: #FFFFFF; border: 1px solid var(--border-color); padding: 5px 8px; border-radius: 5px;">
        <input type="checkbox" class="renraku-target-cb" value="${escapeHtml(emp.emp_token)}" ${isSelf ? 'checked' : ''} onchange="syncSelectAllCheckbox()">
        <span><strong>${escapeHtml(emp.emp_name)}</strong> <span style="color:var(--text-secondary);">(${escapeHtml(emp.emp_section)})</span>${isSelf ? ' <em style="color:#0369A1;">(Anda)</em>' : ''}</span>
      </label>
    `;
  }).join('');

  syncSelectAllCheckbox();
}

function toggleRenrakuTargetBox() {
  const kat = document.getElementById('inputKategori')?.value;
  const box = document.getElementById('renrakuTargetBox');
  if (!box) return;

  if (kat === 'renraku') {
    box.style.display = 'flex';
    renderRenrakuTargetCheckboxes();
  } else {
    box.style.display = 'none';
    const checkAll = document.getElementById('checkAllRenrakuTargets');
    if (checkAll) checkAll.checked = false;
    document.querySelectorAll('.renraku-target-cb').forEach(cb => {
      cb.checked = false;
    });
  }
}

function toggleAllRenrakuTargets(checked) {
  document.querySelectorAll('.renraku-target-cb').forEach(cb => {
    cb.checked = checked;
  });
}

function syncSelectAllCheckbox() {
  const allCb = [...document.querySelectorAll('.renraku-target-cb')];
  const checkAll = document.getElementById('checkAllRenrakuTargets');
  if (!checkAll || allCb.length === 0) return;
  checkAll.checked = allCb.every(cb => cb.checked);
}

function getSelectedRenrakuTokens() {
  return [...document.querySelectorAll('.renraku-target-cb:checked')].map(cb => cb.value);
}

function formatRenrakuTargetsDisplay(tokenTujuan) {
  const targets = Array.isArray(tokenTujuan) ? tokenTujuan : [];
  const activeTokens = activeEmployeesList.map(e => e.emp_token).filter(Boolean);

  const isAllEmployee =
    activeTokens.length > 0 &&
    activeTokens.every(tok => targets.includes(tok));

  if (isAllEmployee) {
    return 'All Employee';
  }

  return targets
    .map(tok => allEmployeesMap[tok]?.emp_name || tok)
    .join(', ');
}

async function loadRenrakuForCurrentUser() {
  if (!currentUser || !currentUser.emp_token) return;

  const { data, error } = await db
    .from('renraku_transaction')
    .select('*')
    .eq('status_renraku', 'active')
    .contains('token_tujuan', [currentUser.emp_token])
    .order('timestamp', { ascending: false });

  if (error) {
    console.error('Gagal memuat renraku_transaction:', error);
    return;
  }

  renrakuInboxData = data || [];
  renderRenrakuInbox();
}

function renderRenrakuInbox() {
  const boxEl = document.getElementById('renrakuInboxBox');
  const countEl = document.getElementById('renrakuCountInfo');
  if (!boxEl) return;

  if (countEl) {
    countEl.textContent = `${renrakuInboxData.length} informasi aktif`;
  }

  if (renrakuInboxData.length === 0) {
    boxEl.innerHTML = `<div class="empty-state">Belum ada informasi Renraku aktif yang ditujukan kepada Anda.</div>`;
    return;
  }

  boxEl.innerHTML = `<div style="padding: 10px; display: flex; flex-direction: column; gap: 8px;">` +
    renrakuInboxData.map(item => {
      const sender = allEmployeesMap[item.emp_token];
      const senderLabel = sender
        ? `${sender.emp_name} (${sender.emp_section})`
        : item.emp_token;
      const isCreator = currentUser && item.emp_token === currentUser.emp_token;
      const targetDisplay = formatRenrakuTargetsDisplay(item.token_tujuan);

      return `
        <div class="renraku-item-card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; flex-wrap: wrap;">
            <div>
              <strong style="font-size: 13px;">Dari: ${escapeHtml(senderLabel)}</strong>
              <span style="font-size: 11.5px; color: var(--text-secondary); margin-left: 6px;">• ${formatWibTimestamp(item.timestamp)}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="badge stat-selesai">active</span>
              ${isCreator ? `
                <button type="button" class="btn btn-secondary" style="padding: 2px 8px; min-height: 24px; font-size: 11px;" onclick="toggleRenrakuStatus('${item.id}', 'inactive')">
                  Set Inactive
                </button>
              ` : ''}
            </div>
          </div>
          <div style="font-size: 13px; color: var(--text-primary); white-space: pre-wrap;">${escapeHtml(item.isi_laporan)}</div>
          <div style="font-size: 11px; color: #854D0E; font-weight: 600;">Tujuan: ${escapeHtml(targetDisplay)}</div>
        </div>
      `;
    }).join('') +
    `</div>`;
}

async function toggleRenrakuStatus(renrakuId, nextStatus) {
  const { error } = await db
    .from('renraku_transaction')
    .update({ status_renraku: nextStatus })
    .eq('id', renrakuId)
    .eq('emp_token', currentUser.emp_token);

  if (error) {
    alert('Gagal mengubah status renraku: ' + error.message);
    return;
  }

  await loadRenrakuForCurrentUser();
}

// ==========================================
// 5. MODAL INPUT LAPORAN BARU
// ==========================================
function openCreateModal() {
  if (currentUser && !document.getElementById('inputBagian').value) {
    document.getElementById('inputBagian').value = currentUser.emp_section || '';
  }
  toggleRenrakuTargetBox();
  document.getElementById('createModal').classList.add('active');
}

function closeCreateModal() {
  document.getElementById('createModal').classList.remove('active');
}

// ==========================================
// 6. HALAMAN KARYAWAN (/report?token=...)
// ==========================================
async function initReportPage() {
  startWibClock();

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token')?.trim();

  if (!token) {
    showAccessDenied('Parameter ?token= tidak ditemukan pada URL.');
    return;
  }

  const { data: employees, error: empErr } = await db
    .from('employee_master')
    .select('*');

  if (empErr || !employees) {
    showAccessDenied('Gagal terhubung ke database Supabase.');
    return;
  }

  employees.forEach(emp => {
    if (emp.emp_token) allEmployeesMap[emp.emp_token] = emp;
  });

  activeEmployeesList = employees.filter(
    e => e.emp_token && e.emp_status && e.emp_status.toLowerCase() === 'active'
  );

  const user = employees.find(e => e.emp_token === token);
  if (!user || user.emp_status.toLowerCase() !== 'active') {
    showAccessDenied('Token karyawan tidak terdaftar atau berstatus Inactive.');
    return;
  }

  currentUser = user;
  document.getElementById('headerUserBadge').textContent = `${user.emp_name} (${user.emp_section})`;
  document.getElementById('mainContent').style.display = 'flex';
  document.getElementById('inputBagian').value = user.emp_section || '';

  renderEmployeeProfile(user);
  renderRenrakuTargetCheckboxes();
  document.getElementById('newReportForm').addEventListener('submit', handleCreateReport);

  await Promise.all([
    loadRenrakuForCurrentUser(),
    loadOwnReports(),
    loadSubordinateReports()
  ]);
}

function showAccessDenied(reason) {
  document.getElementById('headerUserBadge').textContent = 'Akses Ditolak';
  document.getElementById('deniedReason').textContent = reason;
  document.getElementById('accessDenied').style.display = 'flex';
}

function renderEmployeeProfile(user) {
  const grid = document.getElementById('employeeProfileGrid');
  grid.innerHTML = `
    <div class="emp-item"><div class="emp-label">EMP ID</div><div class="emp-value">${escapeHtml(user.emp_id)}</div></div>
    <div class="emp-item"><div class="emp-label">Nama Lengkap</div><div class="emp-value">${escapeHtml(user.emp_name)}</div></div>
    <div class="emp-item"><div class="emp-label">Jabatan (Position)</div><div class="emp-value">${escapeHtml(user.emp_position || '-')}</div></div>
    <div class="emp-item"><div class="emp-label">Section / Departemen</div><div class="emp-value">${escapeHtml(user.emp_section)}</div></div>
    <div class="emp-item"><div class="emp-label">Status</div><div class="emp-value" style="color:#15803D;">${escapeHtml(user.emp_status)}</div></div>
  `;
}

// --- CRUD Laporan Diri Sendiri ---
async function loadOwnReports() {
  const { data, error } = await db
    .from('horenso_transaction')
    .select('*')
    .eq('emp_token', currentUser.emp_token);

  if (error) {
    console.error(error);
    return;
  }
  ownReportsData = data || [];
  await loadResponsesForTransactions(ownReportsData.map(r => r.id_transaksi));
  renderOwnReports();
}

async function handleCreateReport(e) {
  e.preventDefault();

  const bagianVal = document.getElementById('inputBagian').value.trim();
  const kategoriVal = document.getElementById('inputKategori').value;
  const statusVal = document.getElementById('inputStatus').value;
  const isiVal = document.getElementById('inputIsi').value.trim();
  const catatanVal = document.getElementById('inputCatatan').value.trim() || null;

  let selectedTargets = [];
  if (kategoriVal === 'renraku') {
    selectedTargets = getSelectedRenrakuTokens();
    if (selectedTargets.length === 0) {
      alert('Pilih minimal satu penerima untuk kategori renraku.');
      return;
    }
    if (currentUser?.emp_token && !selectedTargets.includes(currentUser.emp_token)) {
      selectedTargets.push(currentUser.emp_token);
    }
    selectedTargets = [...new Set(selectedTargets)];
  }

  const btn = document.getElementById('btnSubmitReport');
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  const nowIso = new Date().toISOString();
  const payload = {
    emp_token: currentUser.emp_token,
    bagian_proses: bagianVal,
    kategori: kategoriVal,
    status_laporan: statusVal,
    isi_laporan: isiVal,
    catatan: catatanVal
  };

  const { data: insertedTrx, error } = await db
    .from('horenso_transaction')
    .insert([payload])
    .select('id_transaksi, timestamp_create')
    .single();

  if (error) {
    btn.disabled = false;
    btn.textContent = '+ Simpan Laporan';
    alert('Gagal menyimpan laporan: ' + error.message);
    return;
  }

  if (kategoriVal === 'renraku') {
    const { error: renrakuErr } = await db
      .from('renraku_transaction')
      .insert([{
        id_transaksi: insertedTrx?.id_transaksi || null,
        timestamp: insertedTrx?.timestamp_create || nowIso,
        emp_token: currentUser.emp_token,
        isi_laporan: isiVal,
        status_renraku: 'active',
        token_tujuan: selectedTargets
      }]);

    if (renrakuErr) {
      console.error('Gagal simpan renraku_transaction:', renrakuErr);
      alert('Laporan tersimpan, tetapi gagal menyimpan data tujuan Renraku: ' + renrakuErr.message);
    }
  }

  btn.disabled = false;
  btn.textContent = '+ Simpan Laporan';

  document.getElementById('inputIsi').value = '';
  document.getElementById('inputCatatan').value = '';
  document.getElementById('inputKategori').value = 'houkoku';
  toggleRenrakuTargetBox();
  closeCreateModal();

  await Promise.all([
    loadOwnReports(),
    loadRenrakuForCurrentUser()
  ]);
}

function renderOwnReports() {
  const katFilter = document.getElementById('ownFilterKategori').value;
  const statFilter = document.getElementById('ownFilterStatus').value;

  const filtered = sortHorensoReports(
    ownReportsData.filter(row => {
      const matchKat = katFilter === 'ALL' || row.kategori === katFilter;
      const matchStat = statFilter === 'ALL' || row.status_laporan === statFilter;
      return matchKat && matchStat;
    })
  );

  document.getElementById('ownCountInfo').textContent =
    `Menampilkan ${filtered.length} dari ${ownReportsData.length} laporan Anda`;

  const tbody = document.getElementById('ownTableBody');
  const cards = document.getElementById('ownMobileCards');

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Tidak ada laporan yang sesuai dengan filter.</td></tr>`;
    cards.innerHTML = `<div class="empty-state">Tidak ada laporan yang sesuai dengan filter.</div>`;
    return;
  }

  tbody.innerHTML = filtered.map(row => `
    <tr>
      <td>${renderTimeCell(row)}</td>
      <td><strong>${escapeHtml(row.bagian_proses)}</strong></td>
      <td>${getKategoriBadge(row.kategori)}</td>
      <td>${renderContentWithResponse(row)}</td>
      <td>${getStatusBadge(row.status_laporan)}</td>
      <td>${escapeHtml(row.catatan || '-')}</td>
      <td>
        <button type="button" class="btn btn-edit" onclick="openEditModal('${row.id_transaksi}', false)">Edit</button>
      </td>
    </tr>
  `).join('');

  cards.innerHTML = filtered.map(row => {
    const respList = responsesByTrx[row.id_transaksi] || [];
    const respHtml = respList.map(r => `
      <div class="response-box" style="margin-top: 0;">
        <span class="response-author">${escapeHtml(r.responder_name)} • <span style="font-weight:500;color:var(--text-secondary);">${formatWibTimestamp(r.created_at)}</span></span>
        ${escapeHtml(r.isi_tanggapan)}
      </div>
    `).join('');

    return `
      <div class="report-card">
        <div class="report-card-top">
          <div>
            <strong>${escapeHtml(row.bagian_proses)}</strong>
            ${renderTimeCell(row)}
          </div>
          <div class="report-card-badges">
            ${getKategoriBadge(row.kategori)}
            ${getStatusBadge(row.status_laporan)}
          </div>
        </div>
        <div class="report-card-body">${escapeHtml(row.isi_laporan)}</div>
        ${respHtml ? `<div style="display:flex;flex-direction:column;gap:5px;">${respHtml}</div>` : ''}
        ${row.catatan ? `<div class="report-card-note"><strong>Catatan:</strong> ${escapeHtml(row.catatan)}</div>` : ''}
        <div class="report-card-footer">
          <span style="font-size:11px; color:var(--text-secondary);">Milik Sendiri</span>
          <button type="button" class="btn btn-edit" onclick="openEditModal('${row.id_transaksi}', false)">Edit Laporan</button>
        </div>
      </div>
    `;
  }).join('');
}

function resetOwnFilters() {
  document.getElementById('ownFilterKategori').value = 'ALL';
  document.getElementById('ownFilterStatus').value = 'ALL';
  renderOwnReports();
}

// --- Laporan Bawahan (Read-Only + 3 Filter Bersamaan + Multi-Tanggapan) ---
async function loadSubordinateReports() {
  const { data: hierData, error: hierErr } = await db
    .from('hierarchy_horenso')
    .select('emp_tokeninferior')
    .eq('emp_tokensuperior', currentUser.emp_token);

  if (hierErr || !hierData || hierData.length === 0) {
    subordinateReportsData = [];
    populateSubordinateDropdown([]);
    renderSubordinateReports();
    return;
  }

  const inferiorTokens = [...new Set(hierData.map(h => h.emp_tokeninferior))];
  populateSubordinateDropdown(inferiorTokens);

  const { data: txData, error: txErr } = await db
    .from('horenso_transaction')
    .select('*')
    .in('emp_token', inferiorTokens);

  if (txErr) {
    console.error(txErr);
    return;
  }

  subordinateReportsData = txData || [];
  await loadResponsesForTransactions(subordinateReportsData.map(r => r.id_transaksi));
  renderSubordinateReports();
}

function populateSubordinateDropdown(inferiorTokens) {
  const selectEl = document.getElementById('subFilterName');
  const options = inferiorTokens
    .map(tok => {
      const emp = allEmployeesMap[tok];
      return {
        token: tok,
        name: emp ? `${emp.emp_name} (${emp.emp_section})` : tok
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  selectEl.innerHTML = `<option value="ALL">Semua Bawahan (${options.length})</option>` +
    options.map(o => `<option value="${escapeHtml(o.token)}">${escapeHtml(o.name)}</option>`).join('');
}

function renderSubordinateReports() {
  const nameFilter = document.getElementById('subFilterName').value;
  const katFilter = document.getElementById('subFilterKategori').value;
  const statFilter = document.getElementById('subFilterStatus').value;

  const filtered = sortHorensoReports(
    subordinateReportsData.filter(row => {
      const matchName = nameFilter === 'ALL' || row.emp_token === nameFilter;
      const matchKat = katFilter === 'ALL' || row.kategori === katFilter;
      const matchStat = statFilter === 'ALL' || row.status_laporan === statFilter;
      return matchName && matchKat && matchStat;
    })
  );

  document.getElementById('subCountInfo').textContent =
    `Menampilkan ${filtered.length} dari ${subordinateReportsData.length} laporan bawahan`;

  const tbody = document.getElementById('subTableBody');
  const cards = document.getElementById('subMobileCards');

  if (filtered.length === 0) {
    const emptyMsg = subordinateReportsData.length === 0
      ? 'Belum ada data bawahan terdaftar atau bawahan belum membuat laporan.'
      : 'Tidak ada laporan bawahan yang cocok dengan kombinasi 3 filter tersebut.';
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">${emptyMsg}</td></tr>`;
    cards.innerHTML = `<div class="empty-state">${emptyMsg}</div>`;
    return;
  }

  tbody.innerHTML = filtered.map(row => {
    const emp = allEmployeesMap[row.emp_token];
    const empDisplay = emp
      ? `<strong>${escapeHtml(emp.emp_name)}</strong><br><span style="font-size:11px;color:var(--text-secondary);">${escapeHtml(emp.emp_position || '')}</span>`
      : escapeHtml(row.emp_token);
    const respCount = (responsesByTrx[row.id_transaksi] || []).length;
    const btnLabel = respCount > 0 ? `Tanggapi (${respCount})` : 'Beri Tanggapan';

    return `
      <tr>
        <td>${renderTimeCell(row)}</td>
        <td>${empDisplay}</td>
        <td>${escapeHtml(row.bagian_proses)}</td>
        <td>${getKategoriBadge(row.kategori)}</td>
        <td>${renderContentWithResponse(row)}</td>
        <td>${getStatusBadge(row.status_laporan)}</td>
        <td>${escapeHtml(row.catatan || '-')}</td>
        <td>
          <button type="button" class="btn btn-respond" onclick="openResponseModal('${row.id_transaksi}', 'subordinate')">${btnLabel}</button>
        </td>
      </tr>
    `;
  }).join('');

  cards.innerHTML = filtered.map(row => {
    const emp = allEmployeesMap[row.emp_token];
    const empName = emp ? emp.emp_name : row.emp_token;
    const respList = responsesByTrx[row.id_transaksi] || [];
    const btnLabel = respList.length > 0 ? `Tanggapi (${respList.length})` : 'Beri Tanggapan';
    const respHtml = respList.map(r => `
      <div class="response-box" style="margin-top: 0;">
        <span class="response-author">${escapeHtml(r.responder_name)} • <span style="font-weight:500;color:var(--text-secondary);">${formatWibTimestamp(r.created_at)}</span></span>
        ${escapeHtml(r.isi_tanggapan)}
      </div>
    `).join('');

    return `
      <div class="report-card">
        <div class="report-card-top">
          <div>
            <strong>${escapeHtml(empName)}</strong> • <span style="font-size:12px;">${escapeHtml(row.bagian_proses)}</span>
            ${renderTimeCell(row)}
          </div>
          <div class="report-card-badges">
            ${getKategoriBadge(row.kategori)}
            ${getStatusBadge(row.status_laporan)}
          </div>
        </div>
        <div class="report-card-body">${escapeHtml(row.isi_laporan)}</div>
        ${respHtml ? `<div style="display:flex;flex-direction:column;gap:5px;">${respHtml}</div>` : ''}
        ${row.catatan ? `<div class="report-card-note"><strong>Catatan:</strong> ${escapeHtml(row.catatan)}</div>` : ''}
        <div class="report-card-footer">
          <span style="font-size:11px; color:var(--text-secondary);">Read-Only</span>
          <button type="button" class="btn btn-respond" onclick="openResponseModal('${row.id_transaksi}', 'subordinate')">${btnLabel}</button>
        </div>
      </div>
    `;
  }).join('');
}

function resetSubFilters() {
  document.getElementById('subFilterName').value = 'ALL';
  document.getElementById('subFilterKategori').value = 'ALL';
  document.getElementById('subFilterStatus').value = 'ALL';
  renderSubordinateReports();
}

// ==========================================
// 7. MODAL EDIT TRANSAKSI (KARYAWAN & SUPERUSER)
// ==========================================
function openEditModal(idTransaksi, isSuperuser) {
  const sourceList = isSuperuser ? allSuperReportsData : ownReportsData;
  const item = sourceList.find(r => r.id_transaksi === idTransaksi);
  if (!item) return;

  document.getElementById('editIdTransaksi').value = item.id_transaksi;
  document.getElementById('editBagian').value = item.bagian_proses;
  document.getElementById('editKategori').value = item.kategori;
  document.getElementById('editStatus').value = item.status_laporan;
  document.getElementById('editIsi').value = item.isi_laporan;
  document.getElementById('editCatatan').value = item.catatan || '';

  document.getElementById('editModal').classList.add('active');
}

function closeEditModal() {
  document.getElementById('editModal').classList.remove('active');
}

async function saveReportEdit(isSuperuser = false) {
  const id = document.getElementById('editIdTransaksi').value;
  const btn = document.getElementById('btnSaveEdit');
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  const isiBaru = document.getElementById('editIsi').value.trim();
  const updates = {
    bagian_proses: document.getElementById('editBagian').value.trim(),
    kategori: document.getElementById('editKategori').value,
    status_laporan: document.getElementById('editStatus').value,
    isi_laporan: isiBaru,
    catatan: document.getElementById('editCatatan').value.trim() || null
  };

  const { error } = await db
    .from('horenso_transaction')
    .update(updates)
    .eq('id_transaksi', id);

  btn.disabled = false;
  btn.textContent = 'Simpan Perubahan';

  if (error) {
    alert('Gagal memperbarui laporan: ' + error.message);
    return;
  }

  await db
    .from('renraku_transaction')
    .update({ isi_laporan: isiBaru })
    .eq('id_transaksi', id);

  closeEditModal();
  if (isSuperuser) {
    await loadAllSuperReports();
  } else {
    await Promise.all([loadOwnReports(), loadRenrakuForCurrentUser()]);
  }
}

// ==========================================
// 8. MODAL MULTI-TANGGAPAN ATASAN (horenso_response)
// ==========================================
function getCurrentResponderToken(isSuperuser) {
  if (isSuperuser) return 'SUPERUSER';
  return currentUser ? currentUser.emp_token : 'SUPERIOR';
}

function openResponseModal(idTransaksi, mode) {
  activeResponseMode = mode;
  const isSuperuser = mode === 'superuser';
  const sourceList = isSuperuser ? allSuperReportsData : subordinateReportsData;
  const item = sourceList.find(r => r.id_transaksi === idTransaksi);
  if (!item) return;

  const emp = allEmployeesMap[item.emp_token];
  const empName = emp ? `${emp.emp_name} (${emp.emp_section})` : item.emp_token;

  document.getElementById('respIdTransaksi').value = item.id_transaksi;
  document.getElementById('respReportMeta').textContent = `${empName} • ${item.bagian_proses} • ${item.kategori}`;
  document.getElementById('respReportContent').textContent = item.isi_laporan;
  document.getElementById('respStatusSelect').value = item.status_laporan;

  cancelEditOwnResponse();
  renderResponseHistoryInModal(idTransaksi, isSuperuser);

  document.getElementById('responseModal').classList.add('active');
}

function renderResponseHistoryInModal(idTransaksi, isSuperuser) {
  const listEl = document.getElementById('respHistoryList');
  const list = responsesByTrx[idTransaksi] || [];
  const myToken = getCurrentResponderToken(isSuperuser);

  if (list.length === 0) {
    listEl.innerHTML = `<span style="font-size: 12px; color: var(--text-secondary);">Belum ada tanggapan pada laporan ini.</span>`;
    return;
  }

  listEl.innerHTML = list.map(resp => {
    const canEdit = resp.responder_token === myToken;
    return `
      <div style="background: #FFFFFF; border: 1px solid var(--border-color); border-radius: 6px; padding: 8px 10px; font-size: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 3px;">
          <strong style="color: #0369A1;">${escapeHtml(resp.responder_name)}</strong>
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="font-size: 11px; color: var(--text-secondary);">${formatWibTimestamp(resp.created_at)}</span>
            ${canEdit ? `<button type="button" onclick="startEditOwnResponse('${resp.id}')" style="border:none; background:#FFFBEB; color:#B45309; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:700; cursor:pointer;">Edit</button>` : ''}
          </div>
        </div>
        <div style="white-space: pre-wrap; color: var(--text-primary);">${escapeHtml(resp.isi_tanggapan)}</div>
      </div>
    `;
  }).join('');
}

function startEditOwnResponse(respId) {
  const trxId = document.getElementById('respIdTransaksi').value;
  const list = responsesByTrx[trxId] || [];
  const target = list.find(r => r.id === respId);
  if (!target) return;

  document.getElementById('respEditingId').value = target.id;
  document.getElementById('respFormLabel').textContent = 'Edit Tanggapan Anda *';
  document.getElementById('respTextInput').value = target.isi_tanggapan;
  document.getElementById('btnCancelEditResp').style.display = 'inline';
}

function cancelEditOwnResponse() {
  document.getElementById('respEditingId').value = '';
  document.getElementById('respFormLabel').textContent = 'Tambah Tanggapan Baru *';
  document.getElementById('respTextInput').value = '';
  document.getElementById('btnCancelEditResp').style.display = 'none';
}

function closeResponseModal() {
  cancelEditOwnResponse();
  document.getElementById('responseModal').classList.remove('active');
}

async function saveSuperiorResponse(isSuperuser = false) {
  const idTransaksi = document.getElementById('respIdTransaksi').value;
  const editingRespId = document.getElementById('respEditingId').value;
  const respText = document.getElementById('respTextInput').value.trim();
  const nextStatus = document.getElementById('respStatusSelect').value;

  if (!respText) {
    alert('Silakan isi tanggapan terlebih dahulu.');
    return;
  }

  const btn = document.getElementById('btnSaveResponse');
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  const responderToken = getCurrentResponderToken(isSuperuser);
  const responderName = isSuperuser
    ? 'Superuser'
    : (currentUser ? currentUser.emp_name : 'Atasan');

  let respError = null;
  if (editingRespId) {
    const res = await db
      .from('horenso_response')
      .update({ isi_tanggapan: respText })
      .eq('id', editingRespId);
    respError = res.error;
  } else {
    const res = await db
      .from('horenso_response')
      .insert([{
        id_transaksi: idTransaksi,
        responder_token: responderToken,
        responder_name: responderName,
        isi_tanggapan: respText
      }]);
    respError = res.error;
  }

  if (respError) {
    btn.disabled = false;
    btn.textContent = 'Simpan Tanggapan';
    alert('Gagal menyimpan tanggapan: ' + respError.message);
    return;
  }

  const { error: trxError } = await db
    .from('horenso_transaction')
    .update({
      status_laporan: nextStatus,
      timestamp_lastupdate: new Date().toISOString()
    })
    .eq('id_transaksi', idTransaksi);

  btn.disabled = false;
  btn.textContent = 'Simpan Tanggapan';

  if (trxError) {
    alert('Tanggapan tersimpan, namun gagal update status laporan: ' + trxError.message);
    return;
  }

  if (isSuperuser) {
    await loadAllSuperReports();
  } else {
    await loadSubordinateReports();
  }

  cancelEditOwnResponse();
  renderResponseHistoryInModal(idTransaksi, isSuperuser);
}

// ==========================================
// 9. HALAMAN SUPERUSER (/superuser)
// ==========================================
async function initSuperuserPage() {
  startWibClock();

  const isAuth = sessionStorage.getItem('nowi_superadmin_auth') === 'true';
  if (isAuth) {
    unlockSuperuserDashboard();
  }

  document.getElementById('superLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inputPwd = document.getElementById('superPasswordInput').value.trim();
    const btn = document.getElementById('btnLoginSuper');
    btn.disabled = true;
    btn.textContent = 'Memverifikasi...';

    const { data, error } = await db
      .from('app_config')
      .select('value')
      .eq('key', 'horenso_superadmin')
      .single();

    btn.disabled = false;
    btn.textContent = 'Masuk Superuser';

    if (error || !data) {
      alert('Gagal membaca konfigurasi app_config di Supabase.');
      return;
    }

    if (inputPwd === data.value) {
      sessionStorage.setItem('nowi_superadmin_auth', 'true');
      unlockSuperuserDashboard();
    } else {
      alert('Password Superadmin salah!');
    }
  });
}

async function unlockSuperuserDashboard() {
  document.getElementById('superLoginGate').style.display = 'none';
  document.getElementById('superDashboard').style.display = 'flex';
  document.getElementById('btnLogoutSuper').style.display = 'inline-flex';

  document.getElementById('addEmployeeForm').addEventListener('submit', handleAddEmployee);
  document.getElementById('addHierarchyForm').addEventListener('submit', handleAddHierarchy);

  await loadSuperMasterData();
  await loadAllSuperReports();
}

function logoutSuperuser() {
  sessionStorage.removeItem('nowi_superadmin_auth');
  window.location.reload();
}

function generateRandomToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const nums = Math.floor(1000 + Math.random() * 9000);
  const prefix = chars[Math.floor(Math.random() * chars.length)] +
                 chars[Math.floor(Math.random() * chars.length)] +
                 chars[Math.floor(Math.random() * chars.length)];
  document.getElementById('newEmpToken').value = `${prefix}${nums}`;
}

async function loadSuperMasterData() {
  const [empRes, hierRes] = await Promise.all([
    db.from('employee_master').select('*').order('emp_id', { ascending: true }),
    db.from('hierarchy_horenso').select('*')
  ]);

  allEmployeesList = empRes.data || [];
  allHierarchyList = hierRes.data || [];

  allEmployeesMap = {};
  allEmployeesList.forEach(e => {
    if (e.emp_token) allEmployeesMap[e.emp_token] = e;
  });

  renderSuperEmployeeTable();
  renderSuperHierarchyControls();
  populateSuperFilterName();
}

function renderSuperEmployeeTable() {
  const tbody = document.getElementById('superEmpTableBody');
  if (allEmployeesList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Belum ada data karyawan.</td></tr>`;
    return;
  }

  tbody.innerHTML = allEmployeesList.map(emp => {
    const reportUrl = `${window.location.origin}/report?token=${encodeURIComponent(emp.emp_token || '')}`;
    return `
      <tr>
        <td><strong>${escapeHtml(emp.emp_id)}</strong></td>
        <td>${escapeHtml(emp.emp_name)}</td>
        <td>${escapeHtml(emp.emp_position || '-')}</td>
        <td>${escapeHtml(emp.emp_section)}</td>
        <td>
          <code>${escapeHtml(emp.emp_token || '-')}</code><br>
          <a href="${reportUrl}" target="_blank" style="font-size:11px; color:var(--accent-blue);">Buka Link ↗</a>
        </td>
        <td><span class="badge ${emp.emp_status === 'Active' ? 'stat-selesai' : 'stat-masalah'}">${escapeHtml(emp.emp_status)}</span></td>
      </tr>
    `;
  }).join('');
}

function renderSuperHierarchyControls() {
  const supSelect = document.getElementById('hierSuperior');
  const infSelect = document.getElementById('hierInferior');

  const empOptions = allEmployeesList
    .filter(e => e.emp_token)
    .map(e => `<option value="${escapeHtml(e.emp_token)}">${escapeHtml(e.emp_name)} (${escapeHtml(e.emp_token)} - ${escapeHtml(e.emp_section)})</option>`)
    .join('');

  supSelect.innerHTML = empOptions;
  infSelect.innerHTML = empOptions;

  const chipsContainer = document.getElementById('hierarchyListChips');
  if (allHierarchyList.length === 0) {
    chipsContainer.innerHTML = `<span style="font-size:12px; color:var(--text-secondary);">Belum ada relasi hierarki yang diatur.</span>`;
    return;
  }

  chipsContainer.innerHTML = allHierarchyList.map(h => {
    const supName = allEmployeesMap[h.emp_tokensuperior]?.emp_name || h.emp_tokensuperior;
    const infName = allEmployeesMap[h.emp_tokeninferior]?.emp_name || h.emp_tokeninferior;
    return `
      <div style="display:inline-flex; align-items:center; gap:6px; background:var(--bg-subtle); border:1px solid var(--border-color); padding:4px 10px; border-radius:16px; font-size:12px;">
        <span><strong>${escapeHtml(supName)}</strong> → ${escapeHtml(infName)}</span>
        <button type="button" onclick="deleteHierarchy('${h.id}')" style="border:none; background:none; color:#B91C1C; cursor:pointer; font-weight:700;">✕</button>
      </div>
    `;
  }).join('');
}

async function handleAddEmployee(e) {
  e.preventDefault();
  const payload = {
    emp_id: document.getElementById('newEmpId').value.trim(),
    emp_name: document.getElementById('newEmpName').value.trim(),
    emp_position: document.getElementById('newEmpPosition').value.trim(),
    emp_section: document.getElementById('newEmpSection').value.trim(),
    emp_token: document.getElementById('newEmpToken').value.trim(),
    emp_status: document.getElementById('newEmpStatus').value
  };

  const { error } = await db.from('employee_master').insert([payload]);
  if (error) {
    alert('Gagal menambah karyawan: ' + error.message);
    return;
  }

  document.getElementById('addEmployeeForm').reset();
  await loadSuperMasterData();
}

async function handleAddHierarchy(e) {
  e.preventDefault();
  const sup = document.getElementById('hierSuperior').value;
  const inf = document.getElementById('hierInferior').value;

  if (sup === inf) {
    alert('Atasan dan bawahan tidak boleh orang yang sama.');
    return;
  }

  const { error } = await db.from('hierarchy_horenso').insert([{
    emp_tokensuperior: sup,
    emp_tokeninferior: inf
  }]);

  if (error) {
    alert('Gagal menambah hierarki (mungkin sudah terdaftar): ' + error.message);
    return;
  }

  await loadSuperMasterData();
}

async function deleteHierarchy(id) {
  const { error } = await db.from('hierarchy_horenso').delete().eq('id', id);
  if (error) {
    alert('Gagal menghapus relasi: ' + error.message);
    return;
  }
  await loadSuperMasterData();
}

function populateSuperFilterName() {
  const select = document.getElementById('superFilterName');
  const options = allEmployeesList
    .filter(e => e.emp_token)
    .map(e => `<option value="${escapeHtml(e.emp_token)}">${escapeHtml(e.emp_name)} (${escapeHtml(e.emp_section)})</option>`)
    .join('');
  select.innerHTML = `<option value="ALL">Semua Karyawan</option>` + options;
}

async function loadAllSuperReports() {
  const { data, error } = await db
    .from('horenso_transaction')
    .select('*');

  if (error) {
    console.error(error);
    return;
  }

  allSuperReportsData = data || [];
  await loadResponsesForTransactions(allSuperReportsData.map(r => r.id_transaksi));
  renderSuperReports();
}

function renderSuperReports() {
  const nameFilter = document.getElementById('superFilterName').value;
  const katFilter = document.getElementById('superFilterKategori').value;
  const statFilter = document.getElementById('superFilterStatus').value;

  const filtered = sortHorensoReports(
    allSuperReportsData.filter(row => {
      const matchName = nameFilter === 'ALL' || row.emp_token === nameFilter;
      const matchKat = katFilter === 'ALL' || row.kategori === katFilter;
      const matchStat = statFilter === 'ALL' || row.status_laporan === statFilter;
      return matchName && matchKat && matchStat;
    })
  );

  document.getElementById('superCountInfo').textContent =
    `Menampilkan ${filtered.length} dari ${allSuperReportsData.length} total laporan`;

  const tbody = document.getElementById('superReportTableBody');
  const cards = document.getElementById('superReportMobileCards');

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">Tidak ada laporan yang cocok dengan filter.</td></tr>`;
    cards.innerHTML = `<div class="empty-state">Tidak ada laporan yang cocok dengan filter.</div>`;
    return;
  }

  tbody.innerHTML = filtered.map(row => {
    const emp = allEmployeesMap[row.emp_token];
    const empName = emp
      ? `<strong>${escapeHtml(emp.emp_name)}</strong><br><span style="font-size:11px;color:var(--text-secondary);">${escapeHtml(emp.emp_section)}</span>`
      : escapeHtml(row.emp_token);
    const respCount = (responsesByTrx[row.id_transaksi] || []).length;
    const respBtnLabel = respCount > 0 ? `Tanggapi (${respCount})` : 'Beri Tanggapan';

    return `
      <tr>
        <td>${renderTimeCell(row)}</td>
        <td>${empName}</td>
        <td>${escapeHtml(row.bagian_proses)}</td>
        <td>${getKategoriBadge(row.kategori)}</td>
        <td>${renderContentWithResponse(row)}</td>
        <td>${getStatusBadge(row.status_laporan)}</td>
        <td>${escapeHtml(row.catatan || '-')}</td>
        <td>
          <div class="action-group">
            <button type="button" class="btn btn-edit" onclick="openEditModal('${row.id_transaksi}', true)">Edit</button>
            <button type="button" class="btn btn-respond" onclick="openResponseModal('${row.id_transaksi}', 'superuser')">${respBtnLabel}</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  cards.innerHTML = filtered.map(row => {
    const emp = allEmployeesMap[row.emp_token];
    const empName = emp ? emp.emp_name : row.emp_token;
    const respList = responsesByTrx[row.id_transaksi] || [];
    const respBtnLabel = respList.length > 0 ? `Tanggapi (${respList.length})` : 'Beri Tanggapan';
    const respHtml = respList.map(r => `
      <div class="response-box" style="margin-top: 0;">
        <span class="response-author">${escapeHtml(r.responder_name)} • <span style="font-weight:500;color:var(--text-secondary);">${formatWibTimestamp(r.created_at)}</span></span>
        ${escapeHtml(r.isi_tanggapan)}
      </div>
    `).join('');

    return `
      <div class="report-card">
        <div class="report-card-top">
          <div>
            <strong>${escapeHtml(empName)}</strong> • <span style="font-size:12px;">${escapeHtml(row.bagian_proses)}</span>
            ${renderTimeCell(row)}
          </div>
          <div class="report-card-badges">
            ${getKategoriBadge(row.kategori)}
            ${getStatusBadge(row.status_laporan)}
          </div>
        </div>
        <div class="report-card-body">${escapeHtml(row.isi_laporan)}</div>
        ${respHtml ? `<div style="display:flex;flex-direction:column;gap:5px;">${respHtml}</div>` : ''}
        ${row.catatan ? `<div class="report-card-note"><strong>Catatan:</strong> ${escapeHtml(row.catatan)}</div>` : ''}
        <div class="report-card-footer">
          <span style="font-size:11px; color:var(--text-secondary);">Token: ${escapeHtml(row.emp_token)}</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-edit" onclick="openEditModal('${row.id_transaksi}', true)">Edit</button>
            <button type="button" class="btn btn-respond" onclick="openResponseModal('${row.id_transaksi}', 'superuser')">${respBtnLabel}</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function resetSuperFilters() {
  document.getElementById('superFilterName').value = 'ALL';
  document.getElementById('superFilterKategori').value = 'ALL';
  document.getElementById('superFilterStatus').value = 'ALL';
  renderSuperReports();
}