// Projektkonfiguration fuer das Supabase-Projekt "vos".
// Der Publishable Key ist kein Secret: Der Zugriff wird serverseitig per
// Row Level Security erzwungen. Service-Role-Keys gehoeren nie in dieses Repo.
//
// Supabase = Ops-/Klientenebene (frueher Laptop-Zwischenstueck), getrennt von
// Firebase/Google User-Daten. CRM_PUBLIC_* = erste UI-Flaeche (Akten) auf
// Hosting `vos-coach` (`app/` = frueher src). Auth-Redirects zielen hierher,
// nie auf 127.0.0.1.
export const CRM_PUBLIC_ORIGIN = "https://vos-coach.web.app";
export const CRM_PUBLIC_PATH = "/crm.html";
export const CRM_PUBLIC_URL = `${CRM_PUBLIC_ORIGIN}${CRM_PUBLIC_PATH}`;

export const supabaseConfig = {
  url: "https://flujtgatnpqhfgxfdzxx.supabase.co",
  publishableKey: "sb_publishable_SF1nvfQ0BUHeEQURw3Fb8Q_6Y78lNVr",
};
