import { getSupabaseAdmin } from './config.js';
import { getMe, getPost, getPostThread, getUser } from './mattermostApi.js';

const userNameCache = new Map();
let botUserId = '';

function displayName(user, fallback) {
  const full = [user?.first_name, user?.last_name].map((part) => String(part || '').trim()).filter(Boolean).join(' ');
  return full || String(user?.nickname || '').trim() || String(user?.username || '').trim() || fallback || 'Mattermost';
}

async function resolveAuthor(userId, fallback) {
  const id = String(userId || '').trim();
  if (!id) return fallback || 'Mattermost';
  if (userNameCache.has(id)) return userNameCache.get(id);
  try {
    const user = await getUser(id);
    const name = displayName(user, fallback);
    userNameCache.set(id, name);
    return name;
  } catch {
    return fallback || 'Mattermost';
  }
}

async function resolveBotUserId() {
  if (botUserId) return botUserId;
  try {
    const me = await getMe();
    botUserId = String(me?.id || '');
  } catch {
    botUserId = '';
  }
  return botUserId;
}

function commentText(post) {
  const text = String(post?.message || '').trim();
  if (text) return text.slice(0, 4000);
  const files = Array.isArray(post?.file_ids) ? post.file_ids.filter(Boolean) : [];
  if (files.length) return files.length === 1 ? 'Adjuntó un archivo en Mattermost.' : `Adjuntó ${files.length} archivos en Mattermost.`;
  return '';
}

function isMissingSchema(error) {
  const message = String(error?.message || error || '');
  return /mattermost_post_id|deleted_at|schema cache|42P01|PGRST204|PGRST205/i.test(message);
}

async function findRequestByRootPost(supabase, rootId) {
  const { data, error } = await supabase
    .from('public_incident_mattermost_posts')
    .select('client_request_id, post_id')
    .eq('post_id', rootId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function existingCommentPostIds(supabase, postIds) {
  if (!postIds.length) return new Set();
  const { data, error } = await supabase
    .from('request_comments')
    .select('mattermost_post_id')
    .in('mattermost_post_id', postIds);
  if (error) throw error;
  return new Set((data || []).map((row) => String(row.mattermost_post_id)).filter(Boolean));
}

async function insertThreadComment(supabase, requestId, post, authorFallback) {
  const text = commentText(post);
  if (!text) return false;
  const author = await resolveAuthor(post.user_id, authorFallback);
  const created = Number(post.create_at) > 0 ? new Date(Number(post.create_at)).toISOString() : new Date().toISOString();
  const { error } = await supabase.from('request_comments').insert({
    client_request_id: requestId,
    author,
    role: 'OPERATIONS',
    date: created,
    text,
    mattermost_post_id: post.id,
    source: 'MATTERMOST',
  });
  if (error) {
    if (/duplicate|unique/i.test(error.message || '')) return false;
    throw error;
  }
  return true;
}

export async function ingestPublicIncidentThreadReply(event) {
  const postId = String(event?.postId || '').trim();
  if (!postId) return { imported: false, reason: 'sin_post' };

  let post;
  try {
    post = await getPost(postId);
  } catch (err) {
    return { imported: false, reason: err instanceof Error ? err.message : 'post_no_leido' };
  }

  const rootId = String(post.root_id || event.rootId || '').trim();
  if (!rootId || rootId === post.id) return { imported: false, reason: 'no_es_respuesta' };

  const supabase = getSupabaseAdmin();
  let link;
  try {
    link = await findRequestByRootPost(supabase, rootId);
  } catch (err) {
    if (isMissingSchema(err)) return { imported: false, reason: 'schema' };
    throw err;
  }
  if (!link?.client_request_id) return { imported: false, reason: 'hilo_no_rastreado' };

  const botId = await resolveBotUserId();
  if (botId && post.user_id === botId) return { imported: false, reason: 'mensaje_del_bot' };

  const existing = await existingCommentPostIds(supabase, [post.id]);
  if (existing.has(post.id)) return { imported: false, reason: 'ya_estaba' };

  const imported = await insertThreadComment(supabase, link.client_request_id, post, event.userName);
  return { imported, requestId: link.client_request_id };
}

export async function syncPublicIncidentThread(requestId) {
  const id = String(requestId || '').trim();
  if (!id) return { imported: 0 };
  const supabase = getSupabaseAdmin();
  const { data: link, error } = await supabase
    .from('public_incident_mattermost_posts')
    .select('client_request_id, post_id')
    .eq('client_request_id', id)
    .maybeSingle();
  if (error) throw error;
  if (!link?.post_id) return { imported: 0 };

  const thread = await getPostThread(link.post_id);
  const posts = thread?.posts && typeof thread.posts === 'object' ? Object.values(thread.posts) : [];
  const replies = posts.filter((post) => post?.id && post.id !== link.post_id && (post.root_id === link.post_id || !post.root_id));
  const replyIds = replies.map((post) => String(post.id));
  const [existing, botId] = await Promise.all([
    existingCommentPostIds(supabase, replyIds),
    resolveBotUserId(),
  ]);

  let imported = 0;
  const ordered = [...replies].sort((a, b) => Number(a.create_at || 0) - Number(b.create_at || 0));
  for (const post of ordered) {
    if (botId && post.user_id === botId) continue;
    if (existing.has(String(post.id))) continue;
    if (await insertThreadComment(supabase, link.client_request_id, post, '')) {
      imported += 1;
      existing.add(String(post.id));
    }
  }
  return { imported, requestId: link.client_request_id };
}

export async function syncPublicIncidentThreads(requestIds) {
  const ids = [...new Set((requestIds || []).map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 20);
  let imported = 0;
  for (const id of ids) {
    const result = await syncPublicIncidentThread(id);
    imported += result.imported || 0;
  }
  return { imported, checked: ids.length };
}
