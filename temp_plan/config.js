// Konfigurasi Supabase untuk NMS Temporary Plan
const SUPABASE_CONFIG = {
  URL: "https://ndfeuudfiuqhasxjszfs.supabase.co",
  PUBLISHABLE_KEY: "sb_publishable_Yl8OT1nfLTYqnErcBQrH_A_Tb97jmj_",
  TABLES: {
    TEMP: "temporary_plan",
    REAL: "plan_data",
    MASTER_EMPLOYEE: "employee_master",
    MASTER_BAGIAN: "master_bagian",
    MASTER_LENSCODE: "wip_lenscode"
  },
  COLUMNS: {
    EMPLOYEE_NAME: "emp_name",
    BAGIAN_NAME: "bagian",
    LENSCODE_NAME: "item_code"
  }
};
