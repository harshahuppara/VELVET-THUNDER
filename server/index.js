import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile?.();
} catch {
  // .env file is optional when environment variables are provided by host
}

import db, { uploadsDir } from './db.js';
import { requireRole } from './services/securityService.js';
import { securityHeadersMiddleware, createRateLimiter } from './services/securityGuard.js';
import { startSupabaseBackgroundSync, getSupabaseStatus } from './services/supabaseSync.js';
import patientRoutes from './routes/patientRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';
import caregiverRoutes from './routes/caregiverRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import publicRoutes from './routes/publicRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const app = express();
const PORT = process.env.PORT || 5000;

// Trust only Render's single reverse-proxy hop in production; disabled (0) in local dev unless explicitly configured
const isProdHttpsEnv = process.env.NODE_ENV === 'production' || process.env.FORCE_HTTPS === 'true';
const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? (isProdHttpsEnv ? '1' : '0'), 10);
app.set('trust proxy', Number.isFinite(trustProxyHops) && trustProxyHops >= 0 ? trustProxyHops : 1);

function buildAllowedCorsOrigins() {
  const origins = new Set([
    'http://localhost:5173',
    'http://localhost:5174',
    'https://localhost:5173',
    'https://localhost:5174',
  ]);
  if (process.env.RENDER_EXTERNAL_URL) {
    origins.add(process.env.RENDER_EXTERNAL_URL.replace(/^http:\/\//i, 'https://').replace(/\/$/, ''));
  }
  for (const entry of (process.env.ALLOWED_ORIGINS || '').split(',')) {
    const cleaned = entry.trim().replace(/\/$/, '');
    if (cleaned) origins.add(cleaned);
  }
  return origins;
}

const ALLOWED_CORS_ORIGINS = buildAllowedCorsOrigins();

function enforceHttpsInProduction(req, res, next) {
  if (!isProdHttpsEnv || req.secure) {
    return next();
  }
  // Allow internal platform loopback health-check probes that bypass the external TLS balancer
  const remoteIp = req.socket?.remoteAddress || '';
  const isLoopback = remoteIp === '127.0.0.1' || remoteIp === '::1' || remoteIp === '::ffff:127.0.0.1';
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (isLoopback && req.path === '/api/health' && fwdProto !== 'http') {
    return next();
  }

  // Reject cleartext API calls, uploads, downloads, mutating methods, or any request bearing Authorization headers
  const isSensitiveOrApi =
    Boolean(req.headers.authorization) ||
    req.path.startsWith('/api') ||
    req.path.startsWith('/uploads') ||
    (req.method !== 'GET' && req.method !== 'HEAD');

  if (isSensitiveOrApi) {
    return res.status(426).json({
      error: 'HTTPS is required in production. Insecure HTTP requests to authenticated or clinical endpoints are rejected.',
    });
  }

  // Redirect unauthenticated browser page navigations to HTTPS using validated/canonical host
  const rawHost = process.env.RENDER_EXTERNAL_HOSTNAME || String(req.headers.host || '').split(',')[0].trim();
  const safeHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost) ? rawHost : '';
  if (!safeHost) {
    return res.status(426).json({ error: 'HTTPS is required in production.' });
  }
  return res.redirect(301, `https://${safeHost}${req.originalUrl}`);
}

app.use(securityHeadersMiddleware);
app.use(enforceHttpsInProduction);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || ALLOWED_CORS_ORIGINS.has(origin.replace(/\/$/, ''))) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use('/api/public/auth', createRateLimiter({ windowMs: 60000, maxRequests: 40, keyPrefix: 'auth' }));

// Protected Lab Report Proof Serving (Admin and unauthenticated users are blocked)
app.get('/uploads/:filename', requireRole('patient', 'doctor', 'caregiver'), (req, res) => {
  const safeFile = path.basename(req.params.filename);
  if (safeFile.startsWith('.')) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const fileUrl = `/uploads/${safeFile}`;
  const fullPath = path.join(uploadsDir, safeFile);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  const reports = [
    ...db.prepare('SELECT patient_id FROM lab_reports WHERE file_url = ?').all(fileUrl),
    ...db.prepare('SELECT patient_id FROM prescriptions WHERE file_url = ?').all(fileUrl),
  ];
  if (reports.length > 0) {
    const allowed = reports.some((rep) => {
      const patient = db
        .prepare('SELECT id, assigned_doctor_id, caregiver_consent, doctor_consent FROM patients WHERE id = ?')
        .get(rep.patient_id);
      if (!patient) return false;
      if (req.auth.role === 'patient') return req.auth.id === patient.id;
      if (req.auth.role === 'caregiver') return req.auth.patientId === patient.id && Boolean(patient.caregiver_consent);
      if (req.auth.role === 'doctor') {
        if (patient.assigned_doctor_id === req.auth.id && Boolean(patient.doctor_consent)) return true;
        const grant = db
          .prepare(
            `SELECT id FROM doctor_patient_access
             WHERE patient_id = ? AND doctor_id = ? AND status = 'Approved' AND share_scope = 'full_history'`
          )
          .get(patient.id, req.auth.id);
        return Boolean(grant);
      }
      return false;
    });
    if (!allowed) {
      return res.status(403).json({ error: 'Access denied by patient consent policy' });
    }
  }

  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.sendFile(fullPath, { dotfiles: 'allow' });
});

app.get('/api/health', (_req, res) => {
  const sb = getSupabaseStatus();
  res.json({
    status: 'ok',
    platform: 'Chronic Tracker (CareSuite ICMR-Aligned Chronic Care)',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    databaseEngine: sb.tablesReady ? 'sqlite-wal+supabase-cloud' : 'sqlite-wal',
    supabaseConfigured: sb.configured,
    supabaseTablesReady: sb.tablesReady,
  });
});

app.use('/api/public', publicRoutes);
app.use('/api/patient', patientRoutes);
app.use('/api/doctor', doctorRoutes);
app.use('/api/caregiver', caregiverRoutes);
app.use('/api/admin', adminRoutes);

// Serve built React frontend in production
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { dotfiles: 'allow' }));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'), { dotfiles: 'allow' });
  });
}

app.listen(PORT, () => {
  console.log(`Chronic Tracker server running on http://localhost:${PORT}`);
  startSupabaseBackgroundSync();
});
