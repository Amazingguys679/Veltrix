// ==========================================================
// Veltrix website settings
// ==========================================================
window.VELTRIX_CONFIG = {
  // The game download (the newest GitHub Release with this file name).
  downloadUrl: "https://github.com/Amazingguys679/Veltrix/releases/latest/download/Veltrix_Engine_Realese.zip",
  downloadSize: "189 MB",
  version: "v1.0",

  // ---- Accounts (Supabase) ----
  // Paste the two values from Supabase > Project Settings > API.
  // While these are empty, accounts are switched off and anyone can download.
  supabaseUrl: "https://lreqrcrigbqybnjljerk.supabase.co",
  supabaseAnonKey: "sb_publishable_7dx2OLAxsnhqc-TSKzxLAA_YjpTnzzY",

  // Extra sign-in buttons. Only list providers you have switched on in
  // Supabase > Authentication > Providers, e.g. ["discord", "google"].
  oauthProviders: [],

  // true = visitors must have an account to download.
  requireAccountToDownload: true,
};
