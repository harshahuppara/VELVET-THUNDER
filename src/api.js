const SESSION_KEY = 'chronic_tracker_session';

function resolveApiBase() {
  const configured = import.meta?.env?.VITE_API_BASE_URL;
  if (!configured) return '/api';
  const trimmed = String(configured).trim().replace(/\/$/, '');
  const isLocal = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(trimmed);
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && /^http:\/\//i.test(trimmed) && !isLocal) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  if (import.meta?.env?.PROD && /^http:\/\//i.test(trimmed) && !isLocal) {
    throw new Error('Blocked insecure HTTP API base URL in production build.');
  }
  return trimmed;
}

export const API_BASE = resolveApiBase();

export function getAuthToken() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.token || null;
  } catch {
    return null;
  }
}

export async function fetchProtectedFileBlobUrl(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') {
    throw new Error('Missing file URL.');
  }
  // Allow only relative same-origin document paths; never send Bearer tokens to arbitrary external URLs
  if (/^https?:\/\//i.test(fileUrl) || fileUrl.startsWith('//')) {
    throw new Error('External file URLs are not permitted.');
  }
  const normalizedUrl = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
  const token = getAuthToken();
  if (!token) {
    throw new Error('Authentication required to view clinical documents.');
  }
  const res = await fetch(normalizedUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Document access denied (${res.status})`);
  }
  const blob = await res.blob();
  return {
    objectUrl: URL.createObjectURL(blob),
    mimeType: blob.type || '',
  };
}

export async function apiRequest(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const token = getAuthToken();
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: isFormData
      ? { ...authHeaders, ...(options.headers || {}) }
      : { 'Content-Type': 'application/json', ...authHeaders, ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
