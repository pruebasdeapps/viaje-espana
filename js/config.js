export const CONFIG = {
  appName: 'Brújula',
  shortName: 'Brújula',
  supabaseUrl: 'https://rcpdyrhskvtliiuobvar.supabase.co',
  supabaseAnonKey: 'sb_publishable_hP1gdco6hn71ls75a6aG6Q_soW2VyJi',
  baseCurrency: 'EUR',
  rates: { EUR: 1, PEN: 4.05 },
  mapsScheme: 'https://www.google.com/maps/search/?api=1&query=',
};

export const SYNC_ENABLED = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

