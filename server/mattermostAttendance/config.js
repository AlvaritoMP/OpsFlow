import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function trimEnv(name, ...fallbacks) {
  for (const key of [name, ...fallbacks]) {
    const value = process.env[key];
    if (value && String(value).trim()) return String(value).trim();
  }
  return '';
}

const DEFAULT_PUBLIC_BASE = 'https://opalo-opsflow.bouasv.easypanel.host';

function firstAbsoluteHttpUrl(...candidates) {
  for (const raw of candidates) {
    const value = String(raw || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(value)) continue;
    try {
      const parsed = new URL(value);
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1') continue;
      return `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '')}`;
    } catch {
      /* ignore invalid */
    }
  }
  return '';
}

/** URL pública absoluta de OpsFlow. Nunca relativa ni localhost. */
export function opsFlowPublicBase() {
  return (
    firstAbsoluteHttpUrl(
      process.env.APP_BASE_URL,
      process.env.OPS_FLOW_PUBLIC_URL,
      process.env.OPS_FLOW_URL,
      process.env.VITE_API_URL,
      DEFAULT_PUBLIC_BASE,
    ) || DEFAULT_PUBLIC_BASE
  );
}

/** Slash command /falta: Mattermost ya confía en esta URL para acciones interactivas. */
export function mattermostCommandUrl() {
  return `${opsFlowPublicBase()}/api/webhooks/mattermost/command`;
}

/** Alias de la URL de acciones. Usamos la del slash command para que el select dispare el POST. */
export function mattermostActionUrl() {
  return mattermostCommandUrl();
}

export function mattermostDialogSubmitUrl() {
  return `${opsFlowPublicBase()}/api/webhooks/mattermost/dialog-submit`;
}

export function mattermostIncidentActionUrl() {
  return `${opsFlowPublicBase()}/api/webhooks/mattermost/incident-action`;
}

export function mattermostDialogEditSubmitUrl() {
  return `${opsFlowPublicBase()}/api/webhooks/mattermost/dialog-edit-submit`;
}

export function loadConfig() {
  const mattermostUrl = firstAbsoluteHttpUrl(
    process.env.MATTERMOST_URL,
    process.env.MATTERMOST_BASE_URL,
  );
  const publicUrl = opsFlowPublicBase();
  const supabaseUrl = trimEnv('SUPABASE_URL', 'VITE_SUPABASE_URL');
  const serviceKey = trimEnv('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = trimEnv('SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY');

  return {
    mattermostUrl,
    botToken: trimEnv('MATTERMOST_BOT_TOKEN'),
    slashToken: trimEnv('MATTERMOST_SLASH_TOKEN', 'MATTERMOST_COMMAND_TOKEN'),
    outgoingToken: trimEnv('MATTERMOST_OUTGOING_TOKEN', 'MATTERMOST_WEBHOOK_TOKEN'),
    teamName: trimEnv('MATTERMOST_TEAM_NAME', 'MATTERMOST_TEAM'),
    publicUrl,
    supabaseUrl,
    supabaseKey: serviceKey || anonKey,
    hasServiceRole: Boolean(serviceKey),
    stateSecret: trimEnv('MATTERMOST_STATE_SECRET') || trimEnv('MATTERMOST_SLASH_TOKEN', 'MATTERMOST_COMMAND_TOKEN') || trimEnv('MATTERMOST_BOT_TOKEN'),
    pollIntervalMs: Number(trimEnv('MATTERMOST_THREAD_POLL_MS') || '300000') || 300000,
    adminUserIds: trimEnv('MATTERMOST_ADMIN_USER_IDS')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
    /** ID o nombre (sin #) del único canal donde puede ejecutarse /falta. */
    allowedIncidentsChannel: trimEnv('ALLOWED_INCIDENTS_CHANNEL_ID', 'ALLOWED_INCIDENTS_CHANNEL_NAME'),
    /** Canal donde se publican los casos del formulario público de Clinica Detecta. */
    detectaPublicChannel: trimEnv('DETECTA_MATTERMOST_CHANNEL') || 'Supervisión Detecta',
    detectaUnitId: trimEnv('DETECTA_UNIT_ID') || '817c9d48-273a-4682-9420-cc96915ba120',
    detectaRetryIntervalMs: Number(trimEnv('DETECTA_MATTERMOST_RETRY_MS') || '600000') || 600000,
  };
}

/** Nombre visible o slug del canal de novedades. No depende de mayúsculas, tildes ni del channel_id. */
export function normalizeChannelKey(value) {
  return String(value || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^#/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

/**
 * /falta corre en Novedades (slug o nombre visible) y, si está configurado,
 * también en el canal indicado por id o nombre en ALLOWED_INCIDENTS_CHANNEL_ID.
 */
export function channelMatchesAllowed(channelId, channelName, displayName, allowedRaw) {
  const candidates = [channelId, channelName, displayName].map(normalizeChannelKey).filter(Boolean);
  if (candidates.includes('novedades')) return true;
  const allowed = normalizeChannelKey(allowedRaw);
  if (allowed && candidates.includes(allowed)) return true;
  return false;
}

/** El valor de ALLOWED_INCIDENTS_CHANNEL_ID puede ser el channel_id o el nombre del canal. */
export function isAllowedIncidentsChannel(channelId, channelName, displayName = '') {
  return channelMatchesAllowed(channelId, channelName, displayName, loadConfig().allowedIncidentsChannel);
}

let cachedAdmin = null;
let cachedKey = '';

export function getSupabaseAdmin() {
  const cfg = loadConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseKey) {
    throw new Error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o ANON) en el servidor');
  }
  if (cachedAdmin && cachedKey === cfg.supabaseKey) return cachedAdmin;
  cachedKey = cfg.supabaseKey;
  cachedAdmin = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdmin;
}

export function configStatus() {
  const cfg = loadConfig();
  return {
    mattermostUrl: Boolean(cfg.mattermostUrl),
    botToken: Boolean(cfg.botToken),
    slashToken: Boolean(cfg.slashToken),
    supabase: Boolean(cfg.supabaseUrl && cfg.supabaseKey),
    serviceRole: cfg.hasServiceRole,
    publicUrl: Boolean(cfg.publicUrl),
    publicUrlValue: cfg.publicUrl || null,
    allowedIncidentsChannel: Boolean(cfg.allowedIncidentsChannel),
    detectaPublicChannel: cfg.detectaPublicChannel || null,
    actionUrl: mattermostActionUrl(),
    dialogSubmitUrl: mattermostDialogSubmitUrl(),
    incidentActionUrl: mattermostIncidentActionUrl(),
    dialogEditSubmitUrl: mattermostDialogEditSubmitUrl(),
  };
}

export function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (!left.length || !right.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function signState(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret || 'opsflow').update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyState(state, secret, maxAgeMs = 15 * 60 * 1000) {
  const raw = String(state || '');
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return { ok: false, error: 'Estado del formulario inválido.' };
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = crypto.createHmac('sha256', secret || 'opsflow').update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return { ok: false, error: 'Estado del formulario no es auténtico.' };
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Estado del formulario corrupto.' };
  }
  if (payload.ts && Date.now() - Number(payload.ts) > maxAgeMs) {
    return { ok: false, error: 'El formulario expiró. Ejecute /falta de nuevo.' };
  }
  return { ok: true, payload };
}

export function publicBaseFromRequest(_req) {
  return opsFlowPublicBase();
}
