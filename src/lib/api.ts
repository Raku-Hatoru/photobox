import type { AdminSession, PublicSessionActive, Tag, Template, TemplateSlot } from '../types';

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
        ? data.message
        : '') || `Permintaan gagal (${res.status}).`;
    throw new ApiError(message, res.status, data);
  }

  return data as T;
}

// ---- Public API ----

export async function fetchPublicTags(): Promise<Tag[]> {
  const data = await requestJson<{ tags: Tag[] }>('/api/tags');
  return data.tags;
}

export async function fetchPublicTemplates(params?: {
  tag?: string;
  q?: string;
}): Promise<Template[]> {
  const query = new URLSearchParams();
  if (params?.tag && params.tag !== 'semua') query.set('tag', params.tag);
  if (params?.q?.trim()) query.set('q', params.q.trim());
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const data = await requestJson<{ templates: Template[] }>(`/api/templates${suffix}`);
  return data.templates;
}

export async function fetchPublicTemplate(id: number): Promise<Template> {
  const data = await requestJson<{ template: Template }>(`/api/templates/${id}`);
  return data.template;
}

export async function createPhotoSession(payload: {
  templateId: number;
  composite: Blob;
  photos: Blob[];
  slotMeta: Array<{ label: string }>;
}): Promise<PublicSessionActive> {
  const formData = new FormData();
  formData.append('templateId', String(payload.templateId));
  formData.append('composite', payload.composite, 'composite.png');
  payload.photos.forEach((blob, idx) => {
    formData.append('photos', blob, `foto-${idx + 1}.png`);
  });
  formData.append('slotMeta', JSON.stringify(payload.slotMeta));

  return requestJson<PublicSessionActive>('/api/sessions', {
    method: 'POST',
    body: formData,
  });
}

export async function fetchPublicSession(
  code: string,
): Promise<
  | PublicSessionActive
  | { status: 'inactive'; code: string }
  | { status: 'not_found' }
> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(code)}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (res.status === 410) {
    return { status: 'inactive', code };
  }
  if (res.status === 404) {
    return { status: 'not_found' };
  }
  if (!res.ok) {
    throw new ApiError('Gagal memuat data sesi foto.', res.status);
  }
  return (await res.json()) as PublicSessionActive;
}

// ---- Admin API ----

export async function checkAdminGate(
  slug: string,
): Promise<{ ok: boolean; basePath: string; authenticated: boolean } | null> {
  const res = await fetch(`/api/admin/gate/${encodeURIComponent(slug)}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  return (await res.json()) as { ok: boolean; basePath: string; authenticated: boolean };
}

export async function fetchAdminMe(): Promise<{ authenticated: boolean }> {
  return requestJson<{ authenticated: boolean }>('/api/admin/me');
}

export async function loginAdmin(password: string): Promise<{ ok: boolean; authenticated: boolean }> {
  return requestJson('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function logoutAdmin(): Promise<void> {
  await requestJson('/api/admin/logout', { method: 'POST' });
}

export async function fetchAdminSessions(params?: {
  from?: string;
  to?: string;
}): Promise<AdminSession[]> {
  const query = new URLSearchParams();
  if (params?.from) query.set('from', params.from);
  if (params?.to) query.set('to', params.to);
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const data = await requestJson<{ sessions: AdminSession[] }>(`/api/admin/sessions${suffix}`);
  return data.sessions;
}

export async function extendAdminSession(
  code: string,
  days = 14,
): Promise<{ session: AdminSession; extendedDays: number }> {
  return requestJson(`/api/admin/sessions/${encodeURIComponent(code)}/extend`, {
    method: 'POST',
    body: JSON.stringify({ days }),
  });
}

export async function deleteAdminSession(code: string): Promise<void> {
  await requestJson(`/api/admin/sessions/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminTemplates(): Promise<Template[]> {
  const data = await requestJson<{ templates: Template[] }>('/api/admin/templates');
  return data.templates;
}

export async function fetchAdminTemplate(id: number): Promise<Template> {
  const data = await requestJson<{ template: Template }>(`/api/admin/templates/${id}`);
  return data.template;
}

export async function uploadTemplateBackground(file: File): Promise<{
  filename: string;
  url: string;
  width: number;
  height: number;
}> {
  const formData = new FormData();
  formData.append('background', file);
  return requestJson('/api/admin/templates/upload-background', {
    method: 'POST',
    body: formData,
  });
}

export async function createAdminTemplate(payload: {
  name: string;
  backgroundFilename: string;
  slots: TemplateSlot[];
  tagIds: number[];
  status: 'draft' | 'active';
}): Promise<Template> {
  const data = await requestJson<{ template: Template }>('/api/admin/templates', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.template;
}

export async function updateAdminTemplate(
  id: number,
  payload: {
    name: string;
    backgroundFilename: string;
    slots: TemplateSlot[];
    tagIds: number[];
    status: 'draft' | 'active';
  },
): Promise<Template> {
  const data = await requestJson<{ template: Template }>(`/api/admin/templates/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.template;
}

export async function deleteAdminTemplate(id: number): Promise<void> {
  await requestJson(`/api/admin/templates/${id}`, { method: 'DELETE' });
}

export async function fetchAdminTags(): Promise<Tag[]> {
  const data = await requestJson<{ tags: Tag[] }>('/api/admin/tags');
  return data.tags;
}

export async function createAdminTag(name: string): Promise<Tag> {
  const data = await requestJson<{ tag: Tag }>('/api/admin/tags', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return data.tag;
}

export async function deleteAdminTag(id: number): Promise<void> {
  await requestJson(`/api/admin/tags/${id}`, { method: 'DELETE' });
}
