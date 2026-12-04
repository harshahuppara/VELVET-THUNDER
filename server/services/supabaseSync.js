import db from '../db.js';

const TABLES = [
  'clinics',
  'admins',
  'doctors',
  'patients',
  'lab_reports',
  'vitals_logs',
  'doctor_instructions',
  'tier1_rules',
  'tier2_overrides',
  'doctor_transfers',
  'audit_logs',
  'contact_inquiries',
  'prescriptions',
  'lab_verification_events',
  'consultations',
  'doctor_patient_access',
];

let supabaseTablesReady = false;
let syncTimer = null;

function getConfig() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || '';
  return { url, key, enabled: Boolean(url && key) };
}

async function sbFetch(path, options = {}) {
  const { url, key } = getConfig();
  return fetch(`${url}/rest/v1${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
}

export async function checkSupabaseTablesReady() {
  const { enabled } = getConfig();
  if (!enabled) {
    supabaseTablesReady = false;
    return false;
  }
  try {
    const res = await sbFetch('/clinics?select=id&limit=1');
    supabaseTablesReady = res.ok;
    return res.ok;
  } catch {
    supabaseTablesReady = false;
    return false;
  }
}

export async function pushAllTablesToSupabase() {
  if (!(await checkSupabaseTablesReady())) return false;
  for (const table of TABLES) {
    const rows = db.prepare(`SELECT * FROM ${table} ORDER BY id ASC`).all();
    if (rows.length === 0) continue;
    const res = await sbFetch(`/${table}?on_conflict=id`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`Supabase upsert warning on ${table}:`, res.status, errText.slice(0, 180));
    }
  }
  return true;
}

export async function hydrateFromSupabaseOnBoot() {
  const ready = await checkSupabaseTablesReady();
  if (!ready) return { ready: false, action: 'schema-pending' };

  const remotePatients = await sbFetch('/patients?select=id&limit=1').then((r) => r.json()).catch(() => []);
  if (Array.isArray(remotePatients) && remotePatients.length > 0) {
    // Hydrate local SQLite from Supabase so cloud data persists across redeploys
    for (const table of TABLES) {
      const res = await sbFetch(`/${table}?select=*&order=id.asc`);
      if (!res.ok) continue;
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const cols = Object.keys(rows[0]);
      const placeholders = cols.map(() => '?').join(', ');
      const stmt = db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`);
      for (const row of rows) {
        stmt.run(...cols.map((c) => row[c] ?? null));
      }
    }
    return { ready: true, action: 'hydrated-from-supabase' };
  }

  // Supabase tables exist but are empty: seed Supabase from initial local DB
  await pushAllTablesToSupabase();
  return { ready: true, action: 'seeded-supabase' };
}

export function startSupabaseBackgroundSync() {
  if (syncTimer) return;
  hydrateFromSupabaseOnBoot()
    .then((res) => {
      console.log('Supabase sync status:', res);
    })
    .catch((err) => {
      console.warn('Supabase init warning:', err.message);
    });

  // Periodically replicate changes every 15 seconds when Supabase tables are ready
  syncTimer = setInterval(() => {
    if (supabaseTablesReady) {
      pushAllTablesToSupabase().catch(() => {});
    } else {
      checkSupabaseTablesReady()
        .then((ready) => {
          if (ready) return pushAllTablesToSupabase();
        })
        .catch(() => {});
    }
  }, 15000);
}

export function getSupabaseStatus() {
  const { enabled, url } = getConfig();
  return {
    configured: enabled,
    url: enabled ? url : null,
    tablesReady: supabaseTablesReady,
  };
}
