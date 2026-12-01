// Projektkonfiguration fuer das Supabase-Projekt "vos".
// Der Publishable Key ist kein Secret: Der Zugriff wird serverseitig per
// Row Level Security erzwungen. Service-Role-Keys gehoeren nie in dieses Repo.
//
// Cloud-SOT fuer CRM-UI: Firebase Hosting `vos-coach` — nicht Laptop/coach-api.
// Auth-Redirects und email_redirect_to zielen immer hierher.
export const CRM_PUBLIC_ORIGIN = "https://vos-coach.web.app";
export const CRM_PUBLIC_PATH = "/crm.html";
export const CRM_PUBLIC_URL = `${CRM_PUBLIC_ORIGIN}${CRM_PUBLIC_PATH}`;

export const supabaseConfig = {
  url: "https://flujtgatnpqhfgxfdzxx.supabase.co",
  publishableKey: "sb_publishable_SF1nvfQ0BUHeEQURw3Fb8Q_6Y78lNVr",
};
