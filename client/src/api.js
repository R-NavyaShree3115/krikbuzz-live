const KEY = 'krik.token';
export const getToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* private mode */ } };

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.error?.code || 'error';
    this.body = body;
  }
}

export async function api(path, { method = 'GET', body, token = getToken(), signal } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method, signal,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: { code: 'network', message: 'Network error. Check your connection.' } });
  }
  let json = null;
  try { json = await res.json(); } catch { /* no body */ }
  if (!res.ok) throw new ApiError(res.status, json);
  return json;
}
