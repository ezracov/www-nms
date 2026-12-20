// NOWI Overtime Recap - Shared Supabase Config
export const NMS_CONFIG = {
  supabaseUrl: "https://ndfeuudfiuqhasxjszfs.supabase.co",
  supabaseKey: "sb_publishable_Yl8OT1nfLTYqnErcBQrH_A_Tb97jmj_",
  tables: {
    employeeMaster: "employee_master",
    overtimeTransaction: "overtime_transaction",
    overtimeCorrection: "overtime_correction"
  }
};

export function getTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return (params.get("token") || "").trim();
}

export function formatDateISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Period rule: 21st of previous month .. 20th of target month.
// Default on load: previous period relative to today (on 21st+, target is current month; before 21st, target is previous month).
export function getPeriodRange(year, month1to12) {
  const endDate = new Date(year, month1to12 - 1, 20);
  const startDate = new Date(year, month1to12 - 2, 21);
  return {
    start: formatDateISO(startDate),
    end: formatDateISO(endDate),
    label: `${new Date(year, month1to12 - 1, 1).toLocaleString("id-ID", { month: "long" })} ${year}`
  };
}

export function getDefaultPeriod(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const day = now.getDate();
  if (day >= 21) {
    return { year: y, month: m };
  }
  const prev = new Date(y, m - 2, 1);
  return { year: prev.getFullYear(), month: prev.getMonth() + 1 };
}

export function buildPeriodOptions(count = 14) {
  const def = getDefaultPeriod(new Date());
  const opts = [];
  for (let i = -1; i < count; i++) {
    const d = new Date(def.year, def.month - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const range = getPeriodRange(y, m);
    opts.push({
      value: `${y}-${String(m).padStart(2, "0")}`,
      year: y,
      month: m,
      start: range.start,
      end: range.end,
      text: `${range.label} (${range.start} s/d ${range.end})`
    });
  }
  return opts;
}

export function isCorrectionMatched(tx, corr) {
  if (!corr) return null;
  const n = (v) => Number(v ?? 0);
  const t = (v) => String(v ?? "").slice(0, 5);
  return (
    t(tx.ot_from) === t(corr.corrected_ot_from) &&
    t(tx.ot_to) === t(corr.corrected_ot_to) &&
    n(tx.actual_hour) === n(corr.corrected_actual_hour) &&
    n(tx.index_hour) === n(corr.corrected_index_hour)
  );
}

export async function sbFetch(path, options = {}) {
  const url = `${NMS_CONFIG.supabaseUrl}/rest/v1/${path}`;
  const headers = {
    apikey: NMS_CONFIG.supabaseKey,
    Authorization: `Bearer ${NMS_CONFIG.supabaseKey}`,
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase Error (${res.status}): ${txt}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
