const SUPABASE_CONFIG = {
  URL: 'https://ndfeuudfiuqhasxjszfs.supabase.co',
  ANON_KEY: 'sb_publishable_Yl8OT1nfLTYqnErcBQrH_A_Tb97jmj_'
};

// Inisialisasi Supabase Client global
const db = window.supabase.createClient(SUPABASE_CONFIG.URL, SUPABASE_CONFIG.ANON_KEY);