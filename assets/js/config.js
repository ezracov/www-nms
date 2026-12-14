const NMS_CONFIG = {
  APP_NAME: "NOWI Manufacturing System",
  // Isi URL & Anon Key Supabase Anda saat siap dihubungkan ke tabel user_tokens
  SUPABASE_URL: "https://ndfeuudfiuqhasxjszfs.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_Yl8OT1nfLTYqnErcBQrH_A_Tb97jmj_",
  // Set false jika sudah terhubung ke Supabase secara live
  USE_MOCK_AUTH: false,
};

/**
 * Daftar seluruh aplikasi di dalam NOWI Manufacturing System.
 * Parameter `path` relatif terhadap root portal (https://nowi-nms.netlify.app/).
 */
const NMS_MODULES = [
  {
    id: "horenso",
    name: "HORENSO Report",
    category: "Produksi & Laporan",
    icon: "HR",
    description: "Pelaporan harian Hokoku, Renraku, dan Sodan antar bagian.",
    path: "./horenso/report/",
    status: "active", // active | maintenance
  },
  {
    id: "purchase",
    name: "Purchase Request",
    category: "GA & Procurement",
    icon: "PR",
    description: "Pengajuan pembelian barang, persetujuan, dan tracking PR.",
    path: "./purchase/report/",
    status: "active",
  },
  {
    id: "attendance",
    name: "Attendance & Leave",
    category: "HR & Operasional",
    icon: "AT",
    description: "Monitoring kehadiran operator, cuti, dan izin kerja.",
    path: "./attendance/report/",
    status: "active",
  },
  {
    id: "assignment",
    name: "Work Order Assignment",
    category: "Produksi & Laporan",
    icon: "WO",
    description: "Pembagian tugas operator dan pencapaian target Work Order.",
    path: "./assignment/report/",
    status: "active",
  },
  {
    id: "stockcard",
    name: "Warehouse Stock Card",
    category: "Warehouse & BC",
    icon: "SC",
    description: "Kartu stok material, mutasi barang, dan kontrol IT Inventory.",
    path: "./stockcard/report/",
    status: "active",
  },
  {
    id: "quality",
    name: "Daily Quality Bulletin",
    category: "Quality Control",
    icon: "QC",
    description: "Buletin kualitas harian, Pareto NG, dan achievement produksi.",
    path: "./quality/report/",
    status: "maintenance",
  },
];