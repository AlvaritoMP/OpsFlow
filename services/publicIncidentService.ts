import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';
import { normalizeDocumentNumber } from '../utils/documentNumber';

export const PUBLIC_INCIDENT_PATH = '/reclamo';

export interface PublicIncidentPerson {
  id: string;
  dni: string;
  fullName: string;
}

export interface PublicIncidentDeskState {
  active: boolean;
  token: string | null;
  createdAt: string | null;
  people: PublicIncidentPerson[];
}

export interface PublicIncidentSession {
  sessionToken: string;
  expiresAt: string;
  holderName: string;
  unitName: string;
  clientName: string;
  zones: string[];
}

export interface PublicIncidentSubmission {
  caseKind: 'RECLAMO' | 'INCIDENCIA' | 'OTRO';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  zoneName: string;
  description: string;
  reporterName: string;
  occurredAt: string;
  attachments: string[];
}

export function isPublicIncidentPath(location: Location = window.location): boolean {
  const path = (location.pathname || '/').replace(/\/+$/, '') || '/';
  const hashPath = (location.hash || '').replace(/^#/, '').split('?')[0];
  return path === '/reclamo' || path === '/reclamos' || hashPath === '/reclamo' || hashPath === '/reclamos';
}

export function readPublicIncidentToken(location: Location = window.location): string {
  const fromSearch = new URLSearchParams(location.search).get('t')?.trim().toLowerCase();
  if (fromSearch) return fromSearch;
  const hash = location.hash || '';
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return new URLSearchParams(query).get('t')?.trim().toLowerCase() || '';
}

function contentTypeFor(file: File): string {
  const raw = file.type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : file.type.toLowerCase();
  if (raw) return raw;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const types: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
  };
  return types[ext] || '';
}

function publicIncidentUrl(token: string): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return `${origin}${PUBLIC_INCIDENT_PATH}?t=${encodeURIComponent(token)}`;
}

async function messageFromInvokeError(error: { message?: string; context?: Response }): Promise<string> {
  const context = error.context;
  if (context && typeof context.clone === 'function') {
    try {
      const body = await context.clone().json() as { message?: string };
      if (body?.message) return body.message;
    } catch {
      /* el cuerpo no es JSON */
    }
  }
  const message = error.message || 'No se pudo contactar el formulario público';
  if (/Failed to send a request to the Edge Function|FunctionsFetchError|Failed to fetch|404/i.test(message)) {
    return 'El formulario público aún no está publicado. Falta desplegar la función public-incident-form.';
  }
  return message;
}

function deskFromUnknown(data: unknown): PublicIncidentDeskState {
  if (!data || typeof data !== 'object') throw new Error('No se recibió el formulario de la unidad');
  const record = data as Record<string, unknown>;
  if (typeof record.message === 'string' && typeof record.active !== 'boolean') {
    throw new Error(record.message);
  }
  const people = Array.isArray(record.people) ? record.people : [];
  return {
    active: record.active === true,
    token: typeof record.token === 'string' ? record.token : null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
    people: people.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const person = item as Record<string, unknown>;
      if (typeof person.id !== 'string' || typeof person.dni !== 'string') return [];
      return [{
        id: person.id,
        dni: person.dni,
        fullName: typeof person.fullName === 'string' ? person.fullName : '',
      }];
    }),
  };
}

async function invokeStaff(action: string, body: Record<string, unknown>): Promise<PublicIncidentDeskState> {
  const { data, error } = await supabase.functions.invoke('public-incident-form', {
    body: { action, ...body },
  });
  if (data) return deskFromUnknown(data);
  if (error) throw new Error(await messageFromInvokeError(error));
  throw new Error('No se pudo actualizar el formulario público');
}

async function postPublic(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/public-incident-form`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
    } catch {
      throw new Error('No se pudo leer la respuesta del formulario');
    }
  }
  if (!response.ok) {
    const message = typeof data.message === 'string' ? data.message : '';
    if (response.status === 404 && !message) {
      throw new Error('El formulario público aún no está publicado. Falta desplegar la función public-incident-form.');
    }
    throw new Error(message || 'No se pudo completar el registro');
  }
  return data;
}

export const publicIncidentService = {
  isPath: isPublicIncidentPath,
  readToken: readPublicIncidentToken,
  urlFor: publicIncidentUrl,
  getDesk(unitId: string) {
    return invokeStaff('status', { unitId });
  },
  createLink(unitId: string) {
    return invokeStaff('create', { unitId });
  },
  revokeLink(unitId: string) {
    return invokeStaff('revoke', { unitId });
  },
  rotateLink(unitId: string) {
    return invokeStaff('rotate', { unitId });
  },
  addPerson(unitId: string, dni: string, fullName: string) {
    return invokeStaff('add-person', {
      unitId,
      dni: normalizeDocumentNumber(dni),
      fullName,
    });
  },
  removePerson(unitId: string, personId: string) {
    return invokeStaff('remove-person', { unitId, personId });
  },
  async open(token: string, dni: string): Promise<PublicIncidentSession> {
    const data = await postPublic({ action: 'open', token, dni: normalizeDocumentNumber(dni) });
    if (typeof data.sessionToken !== 'string' || typeof data.unitName !== 'string') {
      throw new Error(typeof data.message === 'string' ? data.message : 'No se pudo abrir el formulario');
    }
    return {
      sessionToken: data.sessionToken,
      expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : '',
      holderName: typeof data.holderName === 'string' ? data.holderName : '',
      unitName: data.unitName,
      clientName: typeof data.clientName === 'string' ? data.clientName : '',
      zones: Array.isArray(data.zones) ? data.zones.filter((zone): zone is string => typeof zone === 'string') : [],
    };
  },
  async upload(token: string, sessionToken: string, file: File): Promise<string> {
    const signed = await postPublic({
      action: 'upload-url',
      token,
      sessionToken,
      fileName: file.name,
      contentType: contentTypeFor(file),
      size: file.size,
    });
    const path = typeof signed.path === 'string' ? signed.path : '';
    const uploadToken = typeof signed.token === 'string' ? signed.token : '';
    const publicUrl = typeof signed.publicUrl === 'string' ? signed.publicUrl : '';
    if (!path || !uploadToken || !publicUrl) {
      throw new Error('No se pudo preparar el archivo');
    }
    const { error } = await supabase.storage.from('unit-images').uploadToSignedUrl(path, uploadToken, file, {
      contentType: file.type,
      upsert: false,
    });
    if (error) throw new Error(error.message || 'No se pudo subir el archivo');
    return publicUrl;
  },
  async submit(token: string, sessionToken: string, submission: PublicIncidentSubmission): Promise<{ id: string; reference: string }> {
    const data = await postPublic({
      action: 'submit',
      token,
      sessionToken,
      ...submission,
    });
    if (typeof data.id !== 'string' || typeof data.reference !== 'string') {
      throw new Error(typeof data.message === 'string' ? data.message : 'No se pudo registrar el caso');
    }
    return { id: data.id, reference: data.reference };
  },
};
