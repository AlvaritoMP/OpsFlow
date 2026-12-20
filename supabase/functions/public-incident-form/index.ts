import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-api-version, x-region, prefer, accept',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
};

const STAFF_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'OPERATIONS_SUPERVISOR']);
const TOKEN_RE = /^[a-f0-9]{32,128}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CASE_KINDS = new Set(['RECLAMO', 'INCIDENCIA', 'OTRO']);
const PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH']);
const MAX_FILES = 6;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
const SESSION_HOURS = 12;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const ATTEMPT_LIMIT = 30;
const DAILY_SUBMIT_LIMIT = 20;
const DETECTA_UNIT_ID = '817c9d48-273a-4682-9420-cc96915ba120';
const OPSFLOW_PUBLIC_URL = 'https://opalo-opsflow.bouasv.easypanel.host';

const FILE_TYPES: Record<string, { ext: string; video: boolean }> = {
  'image/jpeg': { ext: 'jpg', video: false },
  'image/jpg': { ext: 'jpg', video: false },
  'image/png': { ext: 'png', video: false },
  'image/webp': { ext: 'webp', video: false },
  'image/heic': { ext: 'heic', video: false },
  'image/heif': { ext: 'heif', video: false },
  'video/mp4': { ext: 'mp4', video: true },
  'video/webm': { ext: 'webm', video: true },
  'video/quicktime': { ext: 'mov', video: true },
};

type JsonRecord = Record<string, unknown>;

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeRole(value: unknown): string {
  return String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function normalizeDni(value: unknown): string {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
}

function dniIsValid(dni: string): boolean {
  return dni.length >= 5 && dni.length <= 15;
}

function cleanLine(value: unknown, max: number): string {
  return String(value || '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanMultiline(value: unknown, max: number): string {
  return String(value || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function newToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function limaDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

function parseOccurredAt(value: unknown): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;
  const utc = new Date(Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]) + 5,
    Number(match[5]),
  ));
  if (Number.isNaN(utc.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utc);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || '';
  if (pick('year') !== match[1] || pick('month') !== match[2] || pick('day') !== match[3] || pick('hour') !== match[4] || pick('minute') !== match[5]) {
    return null;
  }
  const now = Date.now();
  if (utc.getTime() > now + 2 * 60 * 60 * 1000) return null;
  if (utc.getTime() < now - 180 * 24 * 60 * 60 * 1000) return null;
  return utc.toISOString();
}

function kindLabel(kind: string): string {
  if (kind === 'RECLAMO') return 'Reclamo';
  if (kind === 'INCIDENCIA') return 'Incidencia';
  return 'Otro';
}

async function notifyDetectaMattermost(requestId: string, serviceKey: string) {
  const base = String(Deno.env.get('APP_BASE_URL') || Deno.env.get('OPS_FLOW_PUBLIC_URL') || OPSFLOW_PUBLIC_URL).replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    await fetch(`${base}/api/webhooks/mattermost/public-incident`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requestId }),
      signal: controller.signal,
    });
  } catch (error) {
    console.error('public-incident-form mattermost', error);
  } finally {
    clearTimeout(timer);
  }
}

async function requireStaff(req: Request, admin: SupabaseClient, anonKey: string, url: string) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt || jwt === anonKey) {
    return jsonResponse({ message: 'Debes iniciar sesión en OpsFlow para administrar este formulario.' }, 401);
  }
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(jwt);
  if (authError || !authData.user) {
    return jsonResponse({ message: 'Sesión no válida. Vuelve a entrar a OpsFlow e intenta otra vez.' }, 401);
  }

  const { data: byId, error } = await admin.from('users').select('id, role, email').eq('id', authData.user.id).maybeSingle();
  if (error) throw new Error(error.message);
  let row = byId;
  const email = String(authData.user.email || '').trim();
  const idRole = normalizeRole(row?.role);
  if (!(row?.id && STAFF_ROLES.has(idRole)) && email) {
    const { data: byEmail, error: emailError } = await admin
      .from('users')
      .select('id, role, email')
      .ilike('email', email)
      .limit(1)
      .maybeSingle();
    if (emailError) throw new Error(emailError.message);
    if (byEmail?.id) row = byEmail;
  }
  if (!row?.id || !STAFF_ROLES.has(normalizeRole(row.role))) {
    return jsonResponse({ message: 'Tu usuario no puede administrar el formulario público.' }, 403);
  }
  return String(row.id);
}

async function unitExists(admin: SupabaseClient, unitId: string) {
  const { data, error } = await admin.from('units').select('id').eq('id', unitId).maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.id);
}

async function deskForUnit(admin: SupabaseClient, unitId: string) {
  const { data: link, error } = await admin
    .from('public_incident_links')
    .select('id, token, created_at, revoked_at')
    .eq('unit_id', unitId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!link) return { active: false, token: null, createdAt: null, people: [] };

  const { data: people, error: peopleError } = await admin
    .from('public_incident_people')
    .select('id, dni, full_name')
    .eq('link_id', link.id)
    .eq('is_active', true)
    .order('full_name', { ascending: true });
  if (peopleError) throw new Error(peopleError.message);

  return {
    active: !link.revoked_at,
    token: link.revoked_at ? null : String(link.token),
    createdAt: link.created_at,
    people: (people || []).map((person) => ({
      id: person.id,
      dni: person.dni,
      fullName: person.full_name,
    })),
  };
}

async function ensureLink(admin: SupabaseClient, unitId: string, userId: string) {
  const { data: existing, error } = await admin
    .from('public_incident_links')
    .select('id, revoked_at')
    .eq('unit_id', unitId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!existing) {
    const { error: insertError } = await admin.from('public_incident_links').insert({
      unit_id: unitId,
      token: newToken(),
      created_by: userId,
    });
    if (insertError) throw new Error(insertError.message);
    return;
  }
  if (existing.revoked_at) {
    const { error: updateError } = await admin
      .from('public_incident_links')
      .update({ revoked_at: null })
      .eq('id', existing.id);
    if (updateError) throw new Error(updateError.message);
  }
}

async function activeLinkByToken(admin: SupabaseClient, token: string) {
  const { data, error } = await admin
    .from('public_incident_links')
    .select('id, unit_id, token, revoked_at')
    .eq('token', token)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.revoked_at) return null;
  return data;
}

async function sessionRow(admin: SupabaseClient, token: string, sessionToken: string) {
  const link = await activeLinkByToken(admin, token);
  if (!link) return null;
  const { data, error } = await admin
    .from('public_incident_sessions')
    .select('id, link_id, dni, upload_count, expires_at')
    .eq('token', sessionToken)
    .eq('link_id', link.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || Date.parse(String(data.expires_at)) <= Date.now()) return null;
  const { data: person, error: personError } = await admin
    .from('public_incident_people')
    .select('id, full_name')
    .eq('link_id', link.id)
    .eq('dni', data.dni)
    .eq('is_active', true)
    .maybeSingle();
  if (personError) throw new Error(personError.message);
  if (!person) return null;
  return { link, session: data, person };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ message: 'Método no permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !anonKey || !serviceKey) {
    return jsonResponse({ message: 'El formulario público no está configurado.' }, 500);
  }
  const admin = createClient(url, serviceKey);

  try {
    const body = await req.json().catch(() => ({})) as JsonRecord;
    const action = String(body.action || '');

    if (action === 'status' || action === 'create' || action === 'revoke' || action === 'rotate' || action === 'add-person' || action === 'remove-person') {
      const userIdOrResponse = await requireStaff(req, admin, anonKey, url);
      if (userIdOrResponse instanceof Response) return userIdOrResponse;
      const unitId = String(body.unitId || '').trim();
      if (!UUID_RE.test(unitId) || !(await unitExists(admin, unitId))) {
        return jsonResponse({ message: 'No se encontró la unidad.' }, 404);
      }

      if (action === 'create') {
        await ensureLink(admin, unitId, userIdOrResponse);
      }

      if (action === 'revoke' || action === 'rotate') {
        const { data: link, error } = await admin
          .from('public_incident_links')
          .select('id')
          .eq('unit_id', unitId)
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (link?.id) {
          const patch = action === 'revoke'
            ? { revoked_at: new Date().toISOString() }
            : { token: newToken(), revoked_at: null };
          const { error: updateError } = await admin.from('public_incident_links').update(patch).eq('id', link.id);
          if (updateError) throw new Error(updateError.message);
          await admin.from('public_incident_sessions').delete().eq('link_id', link.id);
        }
      }

      if (action === 'add-person') {
        await ensureLink(admin, unitId, userIdOrResponse);
        const { data: link, error } = await admin.from('public_incident_links').select('id').eq('unit_id', unitId).maybeSingle();
        if (error) throw new Error(error.message);
        const dni = normalizeDni(body.dni);
        const fullName = cleanLine(body.fullName, 120);
        if (!dniIsValid(dni)) return jsonResponse({ message: 'Ingresa un DNI válido.' }, 400);
        if (fullName.length < 2) return jsonResponse({ message: 'Ingresa el nombre de la persona autorizada.' }, 400);
        const { count, error: countError } = await admin
          .from('public_incident_people')
          .select('id', { count: 'exact', head: true })
          .eq('link_id', link.id)
          .eq('is_active', true);
        if (countError) throw new Error(countError.message);
        const { data: current, error: currentError } = await admin
          .from('public_incident_people')
          .select('id, is_active')
          .eq('link_id', link.id)
          .eq('dni', dni)
          .maybeSingle();
        if (currentError) throw new Error(currentError.message);
        if (!current && (count || 0) >= 400) {
          return jsonResponse({ message: 'Esta unidad ya tiene demasiadas personas autorizadas.' }, 400);
        }
        if (current) {
          const { error: updateError } = await admin
            .from('public_incident_people')
            .update({ full_name: fullName, is_active: true })
            .eq('id', current.id);
          if (updateError) throw new Error(updateError.message);
        } else {
          const { error: insertError } = await admin.from('public_incident_people').insert({
            link_id: link.id,
            dni,
            full_name: fullName,
          });
          if (insertError) throw new Error(insertError.message);
        }
      }

      if (action === 'remove-person') {
        const personId = String(body.personId || '').trim();
        if (!UUID_RE.test(personId)) return jsonResponse({ message: 'No se encontró la persona.' }, 404);
        const { data: link, error } = await admin.from('public_incident_links').select('id').eq('unit_id', unitId).maybeSingle();
        if (error) throw new Error(error.message);
        if (link?.id) {
          await admin.from('public_incident_people').update({ is_active: false }).eq('id', personId).eq('link_id', link.id);
        }
      }

      return jsonResponse(await deskForUnit(admin, unitId), 200);
    }

    const token = String(body.token || '').trim().toLowerCase();
    if (!TOKEN_RE.test(token)) {
      return jsonResponse({ message: 'Este enlace no es válido.' }, 404);
    }

    if (action === 'open') {
      const link = await activeLinkByToken(admin, token);
      if (!link) return jsonResponse({ message: 'Este enlace no es válido o fue desactivado.' }, 404);
      const since = new Date(Date.now() - ATTEMPT_WINDOW_MS).toISOString();
      const { count, error: attemptError } = await admin
        .from('public_incident_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('link_id', link.id)
        .gte('created_at', since);
      if (attemptError) throw new Error(attemptError.message);
      if ((count || 0) >= ATTEMPT_LIMIT) {
        return jsonResponse({ message: 'Demasiados intentos. Espera unos minutos y vuelve a ingresar tu DNI.' }, 429);
      }

      const dni = normalizeDni(body.dni);
      const { data: person, error: personError } = await admin
        .from('public_incident_people')
        .select('full_name')
        .eq('link_id', link.id)
        .eq('dni', dni)
        .eq('is_active', true)
        .maybeSingle();
      if (personError) throw new Error(personError.message);
      if (!person) {
        await admin.from('public_incident_attempts').insert({ link_id: link.id });
        return jsonResponse({ message: 'Este DNI no está autorizado para registrar casos en este enlace.' }, 403);
      }

      const { data: unit, error: unitError } = await admin
        .from('units')
        .select('name, client_name')
        .eq('id', link.unit_id)
        .maybeSingle();
      if (unitError) throw new Error(unitError.message);
      const { data: zones, error: zonesError } = await admin
        .from('zones')
        .select('name')
        .eq('unit_id', link.unit_id)
        .order('name', { ascending: true });
      if (zonesError) throw new Error(zonesError.message);

      const sessionToken = newToken();
      const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
      const { error: sessionError } = await admin.from('public_incident_sessions').insert({
        link_id: link.id,
        dni,
        token: sessionToken,
        expires_at: expiresAt,
      });
      if (sessionError) throw new Error(sessionError.message);

      const zoneNames = Array.from(new Set((zones || []).map((zone) => cleanLine(zone.name, 120)).filter(Boolean)));
      return jsonResponse({
        sessionToken,
        expiresAt,
        holderName: person.full_name,
        unitName: unit?.name || 'Unidad',
        clientName: unit?.client_name || '',
        zones: zoneNames,
      }, 200);
    }

    if (action === 'upload-url' || action === 'submit') {
      const sessionToken = String(body.sessionToken || '').trim().toLowerCase();
      if (!TOKEN_RE.test(sessionToken)) return jsonResponse({ message: 'La sesión expiró. Vuelve a ingresar tu DNI.' }, 401);
      const context = await sessionRow(admin, token, sessionToken);
      if (!context) return jsonResponse({ message: 'La sesión expiró. Vuelve a ingresar tu DNI.' }, 401);

      if (action === 'upload-url') {
        const contentType = String(body.contentType || '').trim().toLowerCase();
        const spec = FILE_TYPES[contentType];
        const size = Number(body.size);
        if (!spec || !Number.isFinite(size) || size <= 0) {
          return jsonResponse({ message: 'Adjunta una foto (JPG, PNG o WEBP) o un video (MP4, WEBM o MOV).' }, 400);
        }
        const max = spec.video ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
        if (size > max) {
          return jsonResponse({
            message: spec.video ? 'El video supera los 40 MB.' : 'La foto supera los 8 MB.',
          }, 400);
        }
        if (Number(context.session.upload_count) >= MAX_FILES * 2) {
          return jsonResponse({ message: `Puedes adjuntar hasta ${MAX_FILES} archivos.` }, 400);
        }
        const path = `public-incidents/${context.link.id}/${crypto.randomUUID()}.${spec.ext}`;
        const { data: signed, error: signError } = await admin.storage.from('unit-images').createSignedUploadUrl(path);
        if (signError || !signed) throw new Error(signError?.message || 'No se pudo preparar el archivo');
        const { error: countError } = await admin
          .from('public_incident_sessions')
          .update({ upload_count: Number(context.session.upload_count) + 1 })
          .eq('id', context.session.id);
        if (countError) throw new Error(countError.message);
        const publicUrl = `${url.replace(/\/$/, '')}/storage/v1/object/public/unit-images/${path}`;
        return jsonResponse({ path: signed.path, token: signed.token, publicUrl }, 200);
      }

      const caseKind = String(body.caseKind || '').trim().toUpperCase();
      const priority = String(body.priority || 'MEDIUM').trim().toUpperCase();
      const zoneName = cleanLine(body.zoneName, 120);
      const description = cleanMultiline(body.description, 4000);
      const reporterName = cleanLine(body.reporterName, 120);
      const occurredAt = parseOccurredAt(body.occurredAt);
      const attachments = Array.isArray(body.attachments)
        ? body.attachments.map((item) => String(item || '').trim()).filter(Boolean)
        : [];
      if (!CASE_KINDS.has(caseKind)) return jsonResponse({ message: 'Elige si es un reclamo, una incidencia u otro caso.' }, 400);
      if (!PRIORITIES.has(priority)) return jsonResponse({ message: 'Elige la prioridad.' }, 400);
      if (zoneName.length < 2) return jsonResponse({ message: 'Indica la zona del caso.' }, 400);
      if (description.length < 8) return jsonResponse({ message: 'Describe el caso con un poco más de detalle.' }, 400);
      if (reporterName.length < 2) return jsonResponse({ message: 'Indica el nombre de quien reclama.' }, 400);
      if (!occurredAt) return jsonResponse({ message: 'Indica la fecha y hora del hecho, en horario de Perú.' }, 400);
      if ((caseKind === 'RECLAMO' || caseKind === 'INCIDENCIA') && attachments.length === 0) {
        return jsonResponse({ message: 'Adjunta al menos una foto o un video como sustento del reclamo o la incidencia.' }, 400);
      }
      if (attachments.length > MAX_FILES) return jsonResponse({ message: `Puedes adjuntar hasta ${MAX_FILES} archivos.` }, 400);
      const prefix = `${url.replace(/\/$/, '')}/storage/v1/object/public/unit-images/public-incidents/${context.link.id}/`;
      if (attachments.some((item) => !item.startsWith(prefix) || item.includes('..'))) {
        return jsonResponse({ message: 'Hay un archivo que no pertenece a este formulario.' }, 400);
      }

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count, error: countError } = await admin
        .from('client_requests')
        .select('id', { count: 'exact', head: true })
        .eq('unit_id', context.link.unit_id)
        .eq('reporter_dni', context.session.dni)
        .eq('source', 'PUBLIC_FORM')
        .gte('created_at', since);
      if (countError) throw new Error(countError.message);
      if ((count || 0) >= DAILY_SUBMIT_LIMIT) {
        return jsonResponse({ message: 'Este DNI ya registró el máximo de casos de hoy.' }, 429);
      }

      const title = `${kindLabel(caseKind)} · ${zoneName}`.slice(0, 180);
      const { data: created, error: createError } = await admin
        .from('client_requests')
        .insert({
          unit_id: context.link.unit_id,
          date: limaDate(),
          title,
          category: 'GENERAL',
          priority,
          status: 'PENDING',
          description,
          author: reporterName,
          case_kind: caseKind,
          source: 'PUBLIC_FORM',
          reporter_name: reporterName,
          reporter_dni: context.session.dni,
          occurred_at: occurredAt,
          zone_name: zoneName,
        })
        .select('id')
        .single();
      if (createError || !created?.id) throw new Error(createError?.message || 'No se pudo registrar el caso');

      if (attachments.length > 0) {
        const { error: attachmentError } = await admin.from('request_attachments').insert(
          attachments.map((attachment) => ({
            client_request_id: created.id,
            attachment_url: attachment,
            attachment_type: 'request',
          })),
        );
        if (attachmentError) {
          await admin.from('client_requests').delete().eq('id', created.id);
          throw new Error(attachmentError.message);
        }
      }

      if (context.link.unit_id === DETECTA_UNIT_ID) {
        await notifyDetectaMattermost(created.id, serviceKey);
      }

      return jsonResponse({
        id: created.id,
        reference: String(created.id).slice(0, 8).toUpperCase(),
      }, 200);
    }

    return jsonResponse({ message: 'Acción no válida' }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo completar la operación';
    console.error('public-incident-form', error);
    const missing = /public_incident_|case_kind|schema cache|42P01|PGRST204/i.test(message);
    return jsonResponse({
      message: missing
        ? 'Falta aplicar la migración del formulario público de reclamos.'
        : 'No se pudo completar la operación. Intenta de nuevo en unos minutos.',
    }, missing ? 503 : 500);
  }
});
