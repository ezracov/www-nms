const NMS_CONFIG = {
  appName: "NOWI Pengambilan Cuti",
  brandSub: "NOWI Manufacturing System",
  logoPath: "./logo.png",
  supabaseUrl: "https://ndfeuudfiuqhasxjszfs.supabase.co",
  supabasePublishableKey: "sb_publishable_Yl8OT1nfLTYqnErcBQrH_A_Tb97jmj_",
  tables: {
    employeeMaster: "employee_master",
    transaksiAbsen: "transaksi_absen",
    mutasiCuti: "mutasi_cuti"
  },
  categories: {
    CT: { label: "Cuti Tahunan", deductsQuota: true },
    CK: { label: "Cuti Khusus", deductsQuota: false },
    S:  { label: "Sakit", deductsQuota: false },
    I:  { label: "Izin", deductsQuota: false },
    A:  { label: "Alpha", deductsQuota: false }
  },
  statuses: {
    pending:  { label: "Pending", cls: "badge-pending" },
    approved: { label: "Approved", cls: "badge-approved" },
    rejected: { label: "Rejected", cls: "badge-rejected" }
  }
};
