import { supabase, handleSupabaseError } from './supabase';
import { ClientRequest, RequestComment, UserRole } from '../types';
import { fetchAllPaged, fetchInChunks } from '../utils/queryBatch';
import { isoShiftDays, LIST_PAGE_SIZE } from '../utils/queryWindow';

/**
 * Coincide con el CHECK en BD: role IN ('ADMIN','OPERATIONS','OPERATIONS_SUPERVISOR','CLIENT').
 * SUPER_ADMIN no existe en la tabla → se guarda como ADMIN.
 */
export function mapUserRoleToRequestCommentDbRole(
  role: UserRole | string
): 'CLIENT' | 'ADMIN' | 'OPERATIONS' | 'OPERATIONS_SUPERVISOR' {
  const r = String(role);
  if (r === 'CLIENT') return 'CLIENT';
  if (r === 'OPERATIONS_SUPERVISOR') return 'OPERATIONS_SUPERVISOR';
  if (r === 'OPERATIONS') return 'OPERATIONS';
  if (r === 'ADMIN' || r === 'SUPER_ADMIN') return 'ADMIN';
  return 'OPERATIONS';
}

/** Comparar si el comentario es “del usuario actual” en burbuja (tras mapeo a rol BD). */
export function requestCommentIsFromViewer(commentRole: UserRole | string, viewerRole: UserRole): boolean {
  return mapUserRoleToRequestCommentDbRole(commentRole) === mapUserRoleToRequestCommentDbRole(viewerRole);
}

function mapDbRequestCommentRoleToUserRole(db: string): UserRole {
  const r = String(db);
  if (r === 'CLIENT') return 'CLIENT';
  if (r === 'OPERATIONS_SUPERVISOR') return 'OPERATIONS_SUPERVISOR';
  if (r === 'OPERATIONS') return 'OPERATIONS';
  if (r === 'ADMIN') return 'ADMIN';
  return 'OPERATIONS';
}

// ============================================
// CRUD PARA CLIENT_REQUESTS
// ============================================

export const requestsService = {
  // Obtener todas las solicitudes de una unidad
  async getByUnitId(unitId: string): Promise<ClientRequest[]> {
    const detailColumns = 'id, unit_id, date, title, category, priority, status, description, author, related_resource_id, response, resolved_date, case_kind, source, reporter_name, reporter_dni, occurred_at, zone_name, request_attachments(attachment_url, attachment_type), request_comments(id, author, role, date, text, source, deleted_at)';
    const baseColumns = 'id, unit_id, date, title, category, priority, status, description, author, related_resource_id, response, resolved_date, request_attachments(attachment_url, attachment_type), request_comments(id, author, role, date, text)';
    try {
      const query = (columns: string) => supabase
        .from('client_requests')
        .select(columns)
        .eq('unit_id', unitId)
        .or(`status.eq.PENDING,status.eq.IN_PROGRESS,date.gte.${isoShiftDays(-30)}`)
        .order('date', { ascending: false })
        .limit(LIST_PAGE_SIZE);

      let { data, error } = await query(detailColumns);
      if (error && /case_kind|reporter_|occurred_at|zone_name|deleted_at|source|schema cache|PGRST204/i.test(error.message || '')) {
        const retry = await query(baseColumns);
        data = retry.data;
        error = retry.error;
      }
      if (error) throw error;

      return (data || []).map(transformRequestFromDB);
    } catch (error) {
      handleSupabaseError(error);
      return [];
    }
  },

  async getByUnitIds(unitIds: string[], options?: { light?: boolean }): Promise<Map<string, ClientRequest[]>> {
    const grouped = new Map<string, ClientRequest[]>();
    if (unitIds.length === 0) return grouped;
    const light = options?.light === true;
    const select = light
      ? 'id, unit_id, date, title, category, priority, status, description, author'
      : 'id, unit_id, date, title, category, priority, status, description, author, related_resource_id, response, resolved_date, request_attachments(attachment_url, attachment_type), request_comments(id, author, role, date, text, source, deleted_at)';
    const since = isoShiftDays(-30);
    try {
      const rows = await fetchInChunks(unitIds, 80, (ids) =>
        fetchAllPaged(async (from, to) => {
          const { data, error } = await supabase
            .from('client_requests')
            .select(select)
            .in('unit_id', ids)
            .or(`status.eq.PENDING,status.eq.IN_PROGRESS,date.gte.${since}`)
            .order('date', { ascending: false })
            .range(from, to);
          if (error) throw error;
          return data || [];
        })
      );
      for (const row of rows as any[]) {
        const unitId = row.unit_id as string;
        const list = grouped.get(unitId) || [];
        list.push(transformRequestFromDB(row));
        grouped.set(unitId, list);
      }
      return grouped;
    } catch (error) {
      handleSupabaseError(error);
      return grouped;
    }
  },

  // Obtener una solicitud por ID
  async getById(id: string): Promise<ClientRequest | null> {
    try {
      const { data, error } = await supabase
        .from('client_requests')
        .select('*, request_attachments(*), request_comments(*)')
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }

      return data ? transformRequestFromDB(data) : null;
    } catch (error) {
      handleSupabaseError(error);
      return null;
    }
  },

  // Crear una solicitud
  async create(request: Partial<ClientRequest>, unitId: string): Promise<ClientRequest> {
    try {
      const requestData = transformRequestToDB(request, unitId);
      
      let data: any;
      let cleanedData = { ...requestData };
      
      // Intentar insertar con title si existe
      const { data: insertData, error } = await supabase
        .from('client_requests')
        .insert(cleanedData)
        .select()
        .single();

      if (error) {
        // Si el error es porque la columna title no existe, intentar sin title
        if ((error.message?.includes("title") || error.code === 'PGRST204') && cleanedData.title !== undefined) {
          console.warn('⚠️ Columna title no existe en la BD, creando sin title');
          delete cleanedData.title;
          const { data: retryData, error: retryError } = await supabase
            .from('client_requests')
            .insert(cleanedData)
            .select()
            .single();
          if (retryError) throw retryError;
          data = retryData;
        } else {
          throw error;
        }
      } else {
        data = insertData;
      }

      // Insertar adjuntos si existen
      if (request.attachments && request.attachments.length > 0) {
        await supabase.from('request_attachments').insert(
          request.attachments.map(url => ({
            client_request_id: data.id,
            attachment_url: url,
            attachment_type: 'request',
          }))
        );
      }

      // Insertar comentarios si existen
      if (request.comments && request.comments.length > 0) {
        await this.createComments(data.id, request.comments);
      }

      return await this.getById(data.id) || request as ClientRequest;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Actualizar una solicitud
  async update(id: string, request: Partial<ClientRequest>): Promise<ClientRequest> {
    try {
      const requestData = transformRequestToDB(request);
      
      // Si hay un error relacionado con la columna title, intentar sin ella
      let cleanedData = { ...requestData };
      if (cleanedData.title !== undefined) {
        // Intentar primero con title
        const { error } = await supabase
          .from('client_requests')
          .update(cleanedData)
          .eq('id', id);

        if (error) {
          // Si el error es porque la columna title no existe, intentar sin title
          if (error.message?.includes("title") || error.code === 'PGRST204') {
            console.warn('⚠️ Columna title no existe en la BD, actualizando sin title');
            delete cleanedData.title;
            const { error: retryError } = await supabase
              .from('client_requests')
              .update(cleanedData)
              .eq('id', id);
            if (retryError) throw retryError;
          } else {
            throw error;
          }
        }
      } else {
        // Si no hay title, actualizar normalmente
        const { error } = await supabase
          .from('client_requests')
          .update(cleanedData)
          .eq('id', id);

        if (error) throw error;
      }

      // Actualizar adjuntos de respuesta si se proporcionan
      if (request.responseAttachments !== undefined) {
        await supabase
          .from('request_attachments')
          .delete()
          .eq('client_request_id', id)
          .eq('attachment_type', 'response');

        if (request.responseAttachments.length > 0) {
          await supabase.from('request_attachments').insert(
            request.responseAttachments.map(url => ({
              client_request_id: id,
              attachment_url: url,
              attachment_type: 'response',
            }))
          );
        }
      }

      return await this.getById(id) || request as ClientRequest;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  async getCaseReport(unitId: string, from: string, to: string): Promise<ClientRequest[]> {
    try {
      const { data, error } = await supabase
        .from('client_requests')
        .select('id, unit_id, date, title, category, priority, status, description, author, related_resource_id, response, resolved_date, case_kind, source, reporter_name, reporter_dni, occurred_at, zone_name, request_attachments(attachment_url, attachment_type)')
        .eq('unit_id', unitId)
        .gte('date', from)
        .lte('date', to)
        .order('date', { ascending: false })
        .limit(2000);
      if (error) throw error;
      return (data || []).map(transformRequestFromDB);
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Eliminar una solicitud y sus dependencias (comentarios y evidencias)
  async delete(id: string): Promise<void> {
    try {
      const { error: commentsError } = await supabase
        .from('request_comments')
        .delete()
        .eq('client_request_id', id);
      if (commentsError) throw commentsError;

      const { error: attachmentsError } = await supabase
        .from('request_attachments')
        .delete()
        .eq('client_request_id', id);
      if (attachmentsError) throw attachmentsError;

      const { error } = await supabase
        .from('client_requests')
        .delete()
        .eq('id', id);

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Eliminar todas las solicitudes de una unidad
  async deleteByUnitId(unitId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('client_requests')
        .delete()
        .eq('unit_id', unitId);

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  async deleteComment(commentId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('request_comments')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', commentId);
      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  async syncMattermostThreads(requestIds: string[]): Promise<void> {
    const ids = [...new Set(requestIds.filter(Boolean))].slice(0, 20);
    if (ids.length === 0 || typeof window === 'undefined') return;
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    const origin = window.location.origin.replace(/\/$/, '');
    try {
      await fetch(`${origin}/api/webhooks/mattermost/sync-incident-thread`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requestIds: ids }),
      });
    } catch {
      /* el chat sigue con los comentarios ya guardados */
    }
  },

  // Agregar un comentario a una solicitud
  async addComment(requestId: string, comment: RequestComment): Promise<void> {
    try {
      const { error } = await supabase
        .from('request_comments')
        .insert({
          client_request_id: requestId,
          author: comment.author,
          role: mapUserRoleToRequestCommentDbRole(comment.role),
          date: comment.date,
          text: comment.text,
        });

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Crear múltiples comentarios
  async createComments(requestId: string, comments: RequestComment[]): Promise<void> {
    await supabase.from('request_comments').insert(
      comments.map(c => ({
        client_request_id: requestId,
        author: c.author,
        role: mapUserRoleToRequestCommentDbRole(c.role),
        date: c.date,
        text: c.text,
      }))
    );
  },

  /**
   * Suscripción a cambios en la tabla de comentarios para los requerimientos dados.
   * Requiere que en Supabase la tabla `request_comments` esté en la publicación Realtime.
   * Si Realtime no está habilitado, la app puede seguir sincronizando vía polling.
   */
  subscribeToRequestComments(requestIds: string[], onChange: () => void): () => void {
    const unique = [...new Set(requestIds)].filter(Boolean);
    if (unique.length === 0) return () => {};

    const channelName =
      `request_comments:${unique.sort().join('|').slice(0, 180)}:${unique.length}`;
    let channel = supabase.channel(channelName);
    for (const requestId of unique) {
      channel = channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'request_comments',
          filter: `client_request_id=eq.${requestId}`,
        },
        () => onChange()
      );
    }
    channel.subscribe((status) => {
      if (status === 'CHANNEL_ERROR') {
        console.warn(
          '[requestsService] Realtime (request_comments) no disponible; se usará solo polling si está activo.'
        );
      }
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  },
};

// ============================================
// FUNCIONES DE TRANSFORMACIÓN
// ============================================

function transformRequestFromDB(data: any): ClientRequest {
  const requestAttachments = data.request_attachments?.filter((a: any) => a.attachment_type === 'request').map((a: any) => a.attachment_url) || [];
  const responseAttachments = data.request_attachments?.filter((a: any) => a.attachment_type === 'response').map((a: any) => a.attachment_url) || [];

  return {
    id: data.id,
    date: data.date,
    title: data.title,
    category: data.category as any,
    priority: data.priority as any,
    status: data.status as any,
    description: data.description,
    author: data.author,
    relatedResourceId: data.related_resource_id,
    caseKind: data.case_kind || 'REQUERIMIENTO',
    source: data.source || 'INTERNAL',
    reporterName: data.reporter_name || undefined,
    reporterDni: data.reporter_dni || undefined,
    occurredAt: data.occurred_at || undefined,
    zoneName: data.zone_name || undefined,
    attachments: requestAttachments,
    response: data.response,
    responseAttachments,
    resolvedDate: data.resolved_date,
    comments:
      (data.request_comments?.filter((c: any) => !c.deleted_at).map((c: any) => ({
        id: c.id,
        author: c.author,
        role: mapDbRequestCommentRoleToUserRole(c.role),
        date: c.date,
        text: c.text,
        source: c.source === 'MATTERMOST' ? 'MATTERMOST' : 'OPSFLOW',
      })) || []).sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      ),
  };
}

function transformRequestToDB(request: Partial<ClientRequest>, unitId?: string): any {
  const data: any = {
    unit_id: unitId,
    date: request.date,
    category: request.category,
    priority: request.priority,
    status: request.status,
    description: request.description,
    author: request.author,
    related_resource_id: request.relatedResourceId,
    response: request.response,
    resolved_date: request.resolvedDate,
  };
  
  // Solo incluir title si está definido (para evitar errores si la columna no existe aún)
  if (request.title !== undefined) {
    data.title = request.title;
  }
  
  return data;
}

