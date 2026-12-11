// Minimaler Supabase-Client fuer die Coach-Shell.
// Bewusst ohne @supabase/supabase-js als Dependency:
// Auth (E-Mail-OTP, Code-basiert) und PostgREST laufen ueber fetch.
// Session liegt in localStorage, der Publishable Key ist kein Secret —
// alle Datenrechte erzwingt die Datenbank per RLS.
import { CRM_PUBLIC_URL, supabaseConfig } from "./config.js";

const STORAGE_KEY = "vos.supabase.session";
const storage = typeof localStorage === "undefined" ? null : localStorage;

let session = loadSession();
const listeners = new Set();

function loadSession() {
  try {
    return storage ? JSON.parse(storage.getItem(STORAGE_KEY) || "null") : null;
  } catch {
    return null;
  }
}

function persist(next) {
  session = next;
  if (storage) {
    if (next) storage.setItem(STORAGE_KEY, JSON.stringify(next));
    else storage.removeItem(STORAGE_KEY);
  }
  for (const fn of listeners) fn(next);
}

function readAuthParams() {
  if (typeof location === "undefined") return null;
  const fromHash = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  const fromQuery = new URLSearchParams(location.search || "");
  const get = (key) => fromHash.get(key) || fromQuery.get(key);
  const access_token = get("access_token");
  const refresh_token = get("refresh_token");
  if (!access_token) return null;
  return {
    access_token,
    refresh_token: refresh_token || undefined,
    expires_in: Number(get("expires_in") || 0) || undefined,
    token_type: get("token_type") || "bearer",
    type: get("type") || undefined,
  };
}

function clearAuthParamsFromUrl() {
  if (typeof history === "undefined" || typeof location === "undefined") return;
  const url = new URL(location.href);
  url.hash = "";
  for (const key of [
    "access_token",
    "refresh_token",
    "expires_in",
    "token_type",
    "type",
    "error",
    "error_code",
    "error_description",
  ]) {
    url.searchParams.delete(key);
  }
  history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

// Magic-Link-/Confirm-Redirect: Tokens landen in Hash oder Query (Site URL).
// Holt /auth/v1/user und speichert die Session lokal.
export async function consumeAuthRedirect() {
  const params = readAuthParams();
  if (!params?.access_token) return getCurrentUser();
  const res = await fetch(`${supabaseConfig.url}/auth/v1/user`, {
    headers: {
      apikey: supabaseConfig.publishableKey,
      Authorization: `Bearer ${params.access_token}`,
    },
  });
  const user = await res.json().catch(() => null);
  if (!res.ok || !user?.id) {
    clearAuthParamsFromUrl();
    const message = user?.msg || user?.message || `auth redirect -> ${res.status}`;
    throw new Error(message);
  }
  persist({ ...params, user });
  clearAuthParamsFromUrl();
  return user;
}

export function getSession() {
  return session;
}

export function getCurrentUser() {
  return session?.user ?? null;
}

export function onAuthChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function request(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(`${supabaseConfig.url}${path}`, {
    method,
    headers: {
      apikey: supabaseConfig.publishableKey,
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.msg || data?.message || data?.error_description || `${method} ${path} -> ${res.status}`;
    throw new Error(message);
  }
  return data;
}

// Schritt 1: OTP an die E-Mail schicken.
// Erste Registrierung mit "Confirm email" kann als Confirm-Link kommen;
// danach liefert GoTrue i.d.R. Magic-Link-Mail inkl. 6-stelligem {{ .Token }}.
// shouldCreateUser: Profil legt der DB-Trigger handle_new_user an.
export async function signInWithEmail(email) {
  await request("/auth/v1/otp", {
    method: "POST",
    body: {
      email,
      should_create_user: true,
      // Redirect immer auf Cloud-CRM (vos-coach), nie auf Laptop/127.0.0.1.
      options: {
        data: {},
        email_redirect_to: CRM_PUBLIC_URL,
      },
    },
  });
}

// Schritt 2: 6-stelligen Code bestaetigen; Antwort enthaelt access_token + user.
export async function verifyEmailCode(email, token) {
  const data = await request("/auth/v1/verify", {
    method: "POST",
    body: { email, token, type: "email" },
  });
  if (!data?.access_token) throw new Error("verifyEmailCode: kein access_token erhalten");
  persist(data);
  return data.user;
}

export async function signOut() {
  try {
    await request("/auth/v1/logout", { method: "POST" });
  } finally {
    persist(null);
  }
}

// PostgREST-Helfer. RLS filtert serverseitig — der Client sieht
// nur Zeilen, fuer die Policies greifen.
export const db = {
  // query z.B. "?select=*&id=eq.123" oder "?select=*,client:profiles!coach_clients_client_id_fkey(*)"
  select: (table, query = "?select=*") =>
    request(`/rest/v1/${table}${query}`),
  insert: (table, rows) =>
    request(`/rest/v1/${table}`, {
      method: "POST",
      body: rows,
      headers: { Prefer: "return=representation" },
    }),
  update: (table, query, patch) =>
    request(`/rest/v1/${table}${query}`, {
      method: "PATCH",
      body: patch,
      headers: { Prefer: "return=representation" },
    }),
  remove: (table, query) =>
    request(`/rest/v1/${table}${query}`, { method: "DELETE" }),
};
