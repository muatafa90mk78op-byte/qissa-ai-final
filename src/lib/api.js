export class ApiError extends Error {
  constructor(status, code, payload) {
    super(code || `HTTP_${status}`)
    this.status = status
    this.code = code
    this.payload = payload
  }
}

async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      // Required by the API's CSRF guard: a cross-site form or plain fetch cannot
      // set a custom header, so every state-changing request must carry this one.
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })

  const isJson = (res.headers.get('content-type') || '').includes('application/json')
  const payload = isJson ? await res.json().catch(() => null) : null

  if (!res.ok) {
    throw new ApiError(res.status, payload?.error || `HTTP_${res.status}`, payload)
  }
  return payload
}

export const api = {
  providers: () => request('/api/auth/providers'),
  me: () => request('/api/auth/me'),
  register: (body) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  updateSettings: (body) => request('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),
  deleteAccount: (body) =>
    request('/api/auth/account', { method: 'DELETE', body: JSON.stringify(body) }),

  validateSource: (url) =>
    request('/api/sources/validate', { method: 'POST', body: JSON.stringify({ url }) }),

  listProjects: (q = '', sort = 'newest') =>
    request(`/api/projects?q=${encodeURIComponent(q)}&sort=${sort}`),
  getProject: (id) => request(`/api/projects/${id}`),
  deleteProject: (id) => request(`/api/projects/${id}`, { method: 'DELETE' }),
  usage: () => request('/api/projects/usage'),

  createFromLink: (body) =>
    request('/api/projects/link', { method: 'POST', body: JSON.stringify(body) }),
  createFromUpload: (formData) =>
    request('/api/projects/upload', { method: 'POST', body: formData }),
}
