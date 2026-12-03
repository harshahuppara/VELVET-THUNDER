import crypto from 'node:crypto';

const RAW_SECRET =
  process.env.SESSION_SECRET ||
  process.env.SUPABASE_SECRET_KEY ||
  'chronic-tracker-local-session-key-2026';

const SIGNING_KEY = crypto.createHash('sha256').update(RAW_SECRET).digest();
const ENC_KEY = crypto.createHash('sha256').update(`${RAW_SECRET}:aes-256-gcm`).digest();

/**
 * Signs a compact HMAC-SHA256 session token (header.payload.signature).
 */
export function signSessionToken(payload, ttlSeconds = 43200) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'CT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', SIGNING_KEY).update(`${header}.${body}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Express middleware enforcing valid Bearer token & allowed role(s).
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const claims = verifySessionToken(rawToken);
    if (!claims) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (allowedRoles.length > 0 && !allowedRoles.includes(claims.role)) {
      return res.status(403).json({
        error: `Access denied for role "${claims.role}". This resource is restricted by clinical privacy policy.`,
      });
    }
    req.auth = claims;
    next();
  };
}

/**
 * AES-256-GCM field-level encryption for sensitive medical payloads at rest.
 */
export function encryptField(plainText) {
  if (plainText == null) return plainText;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptField(storedText) {
  if (typeof storedText !== 'string' || !storedText.startsWith('enc:v1:')) {
    return storedText;
  }
  const parts = storedText.split(':');
  if (parts.length !== 5) return storedText;
  const [, , ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * PII masking helpers for Admin & Audit trails.
 */
export function maskPatientCode(code) {
  if (!code) return 'P••••';
  return `${code.slice(0, 1)}•••${code.slice(-2)}`;
}

export function sanitizePatient(patient, { includeOwnerTokens = false } = {}) {
  if (!patient) return null;
  const { password_hash, caregiver_token, invite_code, ...safe } = patient;
  if (includeOwnerTokens) {
    return { ...safe, caregiver_token, invite_code };
  }
  return safe;
}

export function sanitizeDoctor(doctor) {
  if (!doctor) return null;
  const { password_hash, ...safe } = doctor;
  return safe;
}
