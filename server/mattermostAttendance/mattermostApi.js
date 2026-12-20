import { loadConfig } from './config.js';

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

/** Caída de red, timeout o 5xx: no seguir recorriendo hilos ni consultar Supabase. */
export function isTransientMattermostError(err) {
  const msg = String(err instanceof Error ? err.message : err || '');
  if (/HTTP 5\d\d/.test(msg)) return true;
  return /fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|aborted|timeout|socket|network|other side closed/i.test(
    msg,
  );
}

export async function mattermostFetch(path, { method = 'GET', body, headers = {}, asBuffer = false } = {}) {
  const cfg = loadConfig();
  if (!cfg.mattermostUrl || !cfg.botToken) {
    throw new Error('Faltan MATTERMOST_URL o MATTERMOST_BOT_TOKEN');
  }
  const url = `${cfg.mattermostUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const reqHeaders = {
    Authorization: `Bearer ${cfg.botToken}`,
    Accept: asBuffer ? '*/*' : 'application/json',
    ...headers,
  };
  let payload = body;
  if (body && typeof body === 'object' && !Buffer.isBuffer(body) && !headers['Content-Type']) {
    reqHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: payload,
    signal: AbortSignal.timeout(asBuffer ? 30_000 : 8_000),
  });
  if (asBuffer) {
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Mattermost ${method} ${path} → HTTP ${res.status}: ${errBody.slice(0, 300)}`);
    }
    const mime = res.headers.get('content-type') || 'application/octet-stream';
    const buf = Buffer.from(await res.arrayBuffer());
    return { buffer: buf, mime, status: res.status };
  }
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const msg = data.message || data.error || data.detailed_error || JSON.stringify(data).slice(0, 300);
    throw new Error(`Mattermost ${method} ${path} → HTTP ${res.status}: ${msg}`);
  }
  return data;
}

export async function openDialog({ triggerId, url, dialog }) {
  return mattermostFetch('/api/v4/actions/dialogs/open', {
    method: 'POST',
    body: {
      trigger_id: triggerId,
      url,
      dialog,
    },
  });
}

export async function patchPost(postId, patch) {
  if (!postId) throw new Error('Falta post_id para actualizar el mensaje');
  return mattermostFetch(`/api/v4/posts/${encodeURIComponent(postId)}/patch`, {
    method: 'PUT',
    body: patch,
  });
}

export async function updatePost(postId, post) {
  if (!postId) throw new Error('Falta post_id para actualizar el mensaje');
  return mattermostFetch(`/api/v4/posts/${encodeURIComponent(postId)}`, {
    method: 'PUT',
    body: { id: postId, ...post },
  });
}

export async function createPost(post) {
  return mattermostFetch('/api/v4/posts', { method: 'POST', body: post });
}

export async function createEphemeralPost(userId, post) {
  return mattermostFetch('/api/v4/posts/ephemeral', {
    method: 'POST',
    body: { user_id: userId, post },
  });
}

export async function getPost(postId) {
  return mattermostFetch(`/api/v4/posts/${encodeURIComponent(postId)}`);
}

export async function getPostThread(postId) {
  return mattermostFetch(`/api/v4/posts/${encodeURIComponent(postId)}/thread`);
}

export async function getFileInfo(fileId) {
  return mattermostFetch(`/api/v4/files/${encodeURIComponent(fileId)}/info`);
}

export async function downloadFile(fileId) {
  return mattermostFetch(`/api/v4/files/${encodeURIComponent(fileId)}`, { asBuffer: true });
}

export async function getTeam(teamId) {
  return mattermostFetch(`/api/v4/teams/${encodeURIComponent(teamId)}`);
}

export async function getChannel(channelId) {
  return mattermostFetch(`/api/v4/channels/${encodeURIComponent(channelId)}`);
}

export async function getMe() {
  return mattermostFetch('/api/v4/users/me');
}

export async function getMyTeams() {
  return mattermostFetch('/api/v4/users/me/teams');
}

export async function getMyTeamChannels(teamId) {
  return mattermostFetch(`/api/v4/users/me/teams/${encodeURIComponent(teamId)}/channels`);
}

export async function getTeamByName(teamName) {
  return mattermostFetch(`/api/v4/teams/name/${encodeURIComponent(teamName)}`);
}

export async function getChannelByName(teamId, channelName) {
  return mattermostFetch(
    `/api/v4/teams/${encodeURIComponent(teamId)}/channels/name/${encodeURIComponent(channelName)}`,
  );
}

export async function searchChannels(term) {
  return mattermostFetch('/api/v4/channels/search', {
    method: 'POST',
    body: { term: String(term || '').trim() },
  });
}

export async function getUser(userId) {
  return mattermostFetch(`/api/v4/users/${encodeURIComponent(userId)}`);
}

export async function getTeamMember(teamId, userId) {
  return mattermostFetch(
    `/api/v4/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(userId)}`,
  );
}

export function buildPermalink(teamName, postId) {
  const cfg = loadConfig();
  if (!cfg.mattermostUrl || !teamName || !postId) return '';
  return `${cfg.mattermostUrl}/${teamName}/pl/${postId}`;
}
