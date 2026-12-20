import { getSupabaseAdmin, loadConfig, normalizeChannelKey } from './config.js';
import {
  buildPermalink,
  createPost,
  getChannel,
  getChannelByName,
  getMyTeamChannels,
  getMyTeams,
  getTeamByName,
  searchChannels,
} from './mattermostApi.js';

const DETECTA_UNIT_NAME = 'Clinica Detecta';
const STALE_CLAIM_MS = 5 * 60 * 1000;

let notifyStarted = false;
let notifyBusy = false;
let cachedChannel = null;
let cachedUnit = null;
let missingTableWarned = false;

function kindLabel(kind) {
  if (kind === 'RECLAMO') return 'Reclamo';
  if (kind === 'INCIDENCIA') return 'Incidencia';
  if (kind === 'OTRO') return 'Otro';
  return 'Caso';
}

function priorityLabel(priority) {
  if (priority === 'HIGH') return 'Alta';
  if (priority === 'LOW') return 'Baja';
  return 'Media';
}

function statusLabel(status) {
  if (status === 'IN_PROGRESS') return 'En proceso';
  if (status === 'RESOLVED') return 'Resuelto';
  return 'Pendiente';
}

function limaStamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function escapeMd(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/([*_`[\]])/g, '\\$1')
    .trim();
}

function isVideoUrl(url) {
  return /\.(mp4|webm|mov)(\?|$)/i.test(String(url || ''));
}

function channelSlug(value) {
  return String(value || '')
    .trim()
    .replace(/^#/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function channelMatches(channel, wanted) {
  const key = normalizeChannelKey(wanted);
  if (!key || !channel) return false;
  return [channel.id, channel.name, channel.display_name].some((item) => normalizeChannelKey(item) === key);
}

function isMissingTable(error) {
  const message = String(error?.message || error || '');
  return /public_incident_mattermost_posts|schema cache|42P01|PGRST204|PGRST205/i.test(message);
}

async function resolveDetectaChannel() {
  const cfg = loadConfig();
  const wanted = cfg.detectaPublicChannel;
  if (cachedChannel && channelMatches(cachedChannel, wanted)) return cachedChannel;

  if (/^[a-z0-9]{26}$/i.test(wanted)) {
    cachedChannel = await getChannel(wanted);
    return cachedChannel;
  }

  const teams = [];
  if (cfg.teamName) {
    try {
      teams.push(await getTeamByName(cfg.teamName));
    } catch {
      /* el slug del equipo puede no coincidir */
    }
  }
  try {
    const mine = await getMyTeams();
    if (Array.isArray(mine)) teams.push(...mine);
  } catch {
    /* se intenta la búsqueda general */
  }

  const seen = new Set();
  for (const team of teams) {
    if (!team?.id || seen.has(team.id)) continue;
    seen.add(team.id);
    try {
      const channels = await getMyTeamChannels(team.id);
      const match = (Array.isArray(channels) ? channels : []).find((channel) => channelMatches(channel, wanted));
      if (match) {
        cachedChannel = { ...match, team_name: team.name };
        return cachedChannel;
      }
    } catch {
      /* sigue con el siguiente equipo */
    }
    const slug = channelSlug(wanted);
    if (slug) {
      try {
        const byName = await getChannelByName(team.id, slug);
        if (byName?.id) {
          cachedChannel = { ...byName, team_name: team.name };
          return cachedChannel;
        }
      } catch {
        /* el slug puede ser distinto al nombre visible */
      }
    }
  }

  try {
    const found = await searchChannels(wanted);
    const match = (Array.isArray(found) ? found : []).find((channel) => channelMatches(channel, wanted));
    if (match) {
      cachedChannel = match;
      return cachedChannel;
    }
  } catch {
    /* el bot puede no tener permiso de búsqueda */
  }

  throw new Error(`No se encontró el canal de Mattermost "${wanted}". Invita al bot a ese canal.`);
}

function attachmentLines(urls) {
  if (!urls.length) return ['Sin fotos ni videos.'];
  return urls.map((url, index) => {
    const label = isVideoUrl(url) ? `Video ${index + 1}` : `Foto ${index + 1}`;
    if (isVideoUrl(url)) return `- [${label}](${url})`;
    return `- [${label}](${url})\n![${label}](${url})`;
  });
}

export function detectaCaseMessage(row, unitName) {
  const reference = String(row.id || '').slice(0, 8).toUpperCase();
  const attachments = Array.isArray(row.attachments) ? row.attachments.filter(Boolean) : [];
  const lines = [
    `#### ${kindLabel(row.case_kind)} · ${escapeMd(unitName || DETECTA_UNIT_NAME)}`,
    `**Referencia:** ${reference}`,
    `**Zona:** ${escapeMd(row.zone_name) || 'Sin zona'}`,
    `**Prioridad:** ${priorityLabel(row.priority)}`,
    `**Estado:** ${statusLabel(row.status)}`,
    `**Reporta:** ${escapeMd(row.reporter_name || row.author) || 'Sin nombre'}`,
  ];
  if (row.reporter_dni) lines.push(`**DNI:** ${escapeMd(row.reporter_dni)}`);
  if (row.occurred_at) lines.push(`**Hecho:** ${limaStamp(row.occurred_at)} (Perú)`);
  lines.push(`**Registrado:** ${limaStamp(row.created_at)} (Perú)`);
  lines.push('');
  lines.push(escapeMd(row.description) || 'Sin descripción.');
  lines.push('');
  lines.push('**Sustento**');
  lines.push(...attachmentLines(attachments));
  return lines.join('\n');
}

async function loadDetectaUnit(supabase, unitId) {
  if (cachedUnit?.id) return cachedUnit;
  const { data, error } = await supabase.from('units').select('id, name').eq('id', unitId).maybeSingle();
  if (error) throw error;
  if (data?.id) {
    cachedUnit = data;
    return cachedUnit;
  }
  const { data: byName, error: nameError } = await supabase
    .from('units')
    .select('id, name')
    .eq('name', DETECTA_UNIT_NAME)
    .maybeSingle();
  if (nameError) throw nameError;
  cachedUnit = byName;
  return cachedUnit;
}

function caseAttachments(row) {
  return Array.isArray(row.request_attachments)
    ? row.request_attachments.map((item) => item.attachment_url).filter(Boolean)
    : [];
}

async function listPendingCases(supabase, unitId, requestId = '') {
  let query = supabase
    .from('client_requests')
    .select('id, title, case_kind, priority, status, description, author, reporter_name, reporter_dni, occurred_at, zone_name, created_at, request_attachments(attachment_url)')
    .eq('unit_id', unitId)
    .eq('source', 'PUBLIC_FORM')
    .order('created_at', { ascending: true })
    .limit(50);
  if (requestId) query = query.eq('id', requestId);
  const { data: cases, error } = await query;
  if (error) throw error;

  const ids = (cases || []).map((row) => row.id);
  if (!ids.length) return [];

  const { data: posted, error: postedError } = await supabase
    .from('public_incident_mattermost_posts')
    .select('client_request_id, post_id, claimed_at')
    .in('client_request_id', ids);
  if (postedError) throw postedError;

  const postedById = new Map((posted || []).map((row) => [row.client_request_id, row]));
  const now = Date.now();
  return (cases || []).flatMap((row) => {
    const current = postedById.get(row.id);
    if (current?.post_id) return [];
    if (current?.claimed_at && now - Date.parse(current.claimed_at) < STALE_CLAIM_MS) return [];
    return [{ ...row, attachments: caseAttachments(row) }];
  });
}

async function claimCase(supabase, requestId) {
  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
  const { data: existing, error: readError } = await supabase
    .from('public_incident_mattermost_posts')
    .select('client_request_id, post_id, claimed_at')
    .eq('client_request_id', requestId)
    .maybeSingle();
  if (readError) throw readError;
  if (existing?.post_id) return false;
  if (existing?.claimed_at && Date.parse(existing.claimed_at) >= Date.parse(staleBefore)) return false;

  if (existing) {
    const { data: updated, error: updateError } = await supabase
      .from('public_incident_mattermost_posts')
      .update({ claimed_at: new Date().toISOString() })
      .eq('client_request_id', requestId)
      .is('post_id', null)
      .select('client_request_id');
    if (updateError) throw updateError;
    return Array.isArray(updated) && updated.length > 0;
  }

  const { error: insertError } = await supabase.from('public_incident_mattermost_posts').insert({
    client_request_id: requestId,
  });
  if (insertError) {
    if (/duplicate|unique/i.test(insertError.message || '')) return false;
    throw insertError;
  }
  return true;
}

async function markPosted(supabase, requestId, post, channel, permalink) {
  const { error } = await supabase
    .from('public_incident_mattermost_posts')
    .update({
      post_id: post.id,
      channel_id: channel.id,
      permalink: permalink || null,
      posted_at: new Date().toISOString(),
    })
    .eq('client_request_id', requestId);
  if (error) throw error;
}

async function releaseClaim(supabase, requestId) {
  await supabase
    .from('public_incident_mattermost_posts')
    .delete()
    .eq('client_request_id', requestId)
    .is('post_id', null);
}

export async function publishPendingDetectaCases(requestId = '') {
  const cfg = loadConfig();
  if (!cfg.mattermostUrl || !cfg.botToken) return { published: 0, skipped: true };
  if (notifyBusy) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    if (notifyBusy) return { published: 0, busy: true };
  }
  notifyBusy = true;
  try {
    const supabase = getSupabaseAdmin();
    const unit = await loadDetectaUnit(supabase, cfg.detectaUnitId);
    if (!unit?.id) {
      console.warn('⚠️  No se encontró la unidad Clinica Detecta para avisar a Mattermost.');
      return { published: 0 };
    }
    const pending = await listPendingCases(supabase, unit.id, requestId);
    if (!pending.length) return { published: 0 };

    const channel = await resolveDetectaChannel();
    const teamName = channel.team_name || cfg.teamName;
    let published = 0;
    for (const row of pending) {
      const claimed = await claimCase(supabase, row.id);
      if (!claimed) continue;
      try {
        const post = await createPost({
          channel_id: channel.id,
          message: detectaCaseMessage(row, unit.name),
        });
        const permalink = buildPermalink(teamName, post.id);
        await markPosted(supabase, row.id, post, channel, permalink);
        published += 1;
      } catch (err) {
        await releaseClaim(supabase, row.id);
        throw err;
      }
    }
    if (published) {
      console.log(`📣 Mattermost: ${published} caso${published === 1 ? '' : 's'} de Detecta publicado${published === 1 ? '' : 's'} en ${cfg.detectaPublicChannel}`);
    }
    return { published };
  } catch (err) {
    if (isMissingTable(err)) {
      if (!missingTableWarned) {
        missingTableWarned = true;
        console.warn('⚠️  Falta aplicar database/migrations/public_incident_mattermost.sql para avisar los casos de Detecta en Mattermost.');
      }
      return { published: 0, missingTable: true };
    }
    throw err;
  } finally {
    notifyBusy = false;
  }
}

export function startDetectaMattermostNotifier() {
  if (notifyStarted) return;
  const cfg = loadConfig();
  if (!cfg.botToken || !cfg.mattermostUrl) {
    console.log('ℹ️  Avisos de Detecta a Mattermost desactivados (faltan MATTERMOST_URL / MATTERMOST_BOT_TOKEN)');
    return;
  }
  notifyStarted = true;
  const retryMs = Math.max(5 * 60_000, Number(cfg.detectaRetryIntervalMs) || 600_000);

  const tick = () => {
    void publishPendingDetectaCases().catch((err) => {
      cachedChannel = null;
      console.error('❌ No se pudieron publicar casos de Detecta en Mattermost:', err instanceof Error ? err.message : err);
    });
  };

  tick();
  setInterval(tick, retryMs);
  console.log(`📣 Avisos de Detecta a Mattermost al registrar el caso; reintento cada ${Math.round(retryMs / 60000)} min → ${cfg.detectaPublicChannel}`);
}
