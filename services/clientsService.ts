import { supabase, handleSupabaseError } from './supabase';
import { Client, ClientRepresentative } from '../types';

// Tipos para la base de datos
interface ClientRow {
  id: string;
  name: string;
  ruc: string;
  administered_employer?: boolean;
  opalosis_company_id?: number | null;
  show_full_log_history?: boolean;
  created_at?: string;
  updated_at?: string;
}

function missingClientColumn(error: unknown): boolean {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: string }).message || '')
      : String(error ?? '');
  return /administered_employer|opalosis_company_id|show_full_log_history/i.test(message);
}

function clientColumnError(error: unknown): Error {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: string }).message || '')
      : String(error ?? '');
  if (/show_full_log_history/i.test(message)) {
    return new Error(
      'Falta aplicar database/migrations/add_client_show_full_log_history.sql en la base de datos.',
    );
  }
  return new Error(
    'Falta aplicar database/migrations/add_administered_employer_clients.sql en la base de datos.',
  );
}

interface ClientRepresentativeRow {
  id: string;
  client_id: string;
  name: string;
  phone: string;
  email: string;
  created_at?: string;
}

// ============================================
// CRUD PARA CLIENTS
// ============================================

export const clientsService = {
  // Obtener todos los clientes
  async getAll(): Promise<Client[]> {
    try {
      const { data: clientsData, error: clientsError } = await supabase
        .from('clients')
        .select('*')
        .order('name', { ascending: true });

      if (clientsError) throw clientsError;

      if (!clientsData || clientsData.length === 0) return [];

      const repsByClient = new Map<string, ClientRepresentativeRow[]>();
      const ids = clientsData.map((client) => client.id);
      const CHUNK = 80;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const { data: representativesData, error: repsError } = await supabase
          .from('client_representatives')
          .select('client_id, name, phone, email')
          .in('client_id', ids.slice(i, i + CHUNK));
        if (repsError) throw repsError;
        for (const rep of (representativesData || []) as ClientRepresentativeRow[]) {
          const list = repsByClient.get(rep.client_id) || [];
          list.push(rep);
          repsByClient.set(rep.client_id, list);
        }
      }
      for (const list of repsByClient.values()) {
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
      }

      return clientsData.map((client) =>
        transformClientFromDB(client, repsByClient.get(client.id) || []),
      );
    } catch (error) {
      handleSupabaseError(error);
      return [];
    }
  },

  // Obtener un cliente por ID
  async getById(id: string): Promise<Client | null> {
    try {
      const { data: clientData, error: clientError } = await supabase
        .from('clients')
        .select('*')
        .eq('id', id)
        .single();

      if (clientError) {
        if (clientError.code === 'PGRST116') return null; // No encontrado
        throw clientError;
      }

      if (!clientData) return null;

      // Obtener representantes
      const { data: representativesData } = await supabase
        .from('client_representatives')
        .select('*')
        .eq('client_id', id)
        .order('name', { ascending: true });

      return transformClientFromDB(clientData, representativesData || []);
    } catch (error) {
      handleSupabaseError(error);
      return null;
    }
  },

  // Obtener un cliente por nombre
  async getByName(name: string): Promise<Client | null> {
    try {
      const { data: clientData, error: clientError } = await supabase
        .from('clients')
        .select('*')
        .eq('name', name)
        .single();

      if (clientError) {
        if (clientError.code === 'PGRST116') return null;
        throw clientError;
      }

      if (!clientData) return null;

      const { data: representativesData } = await supabase
        .from('client_representatives')
        .select('*')
        .eq('client_id', clientData.id)
        .order('name', { ascending: true });

      return transformClientFromDB(clientData, representativesData || []);
    } catch (error) {
      handleSupabaseError(error);
      return null;
    }
  },

  // Crear un cliente
  async create(client: Partial<Client>): Promise<Client> {
    try {
      if (!client.name || !client.ruc) {
        throw new Error('El nombre y RUC del cliente son requeridos');
      }

      const clientData: Partial<ClientRow> = {
        name: client.name,
        ruc: client.ruc,
      };
      if (client.administeredEmployer !== undefined) {
        clientData.administered_employer = client.administeredEmployer === true;
      }
      if (client.opalosisCompanyId !== undefined) {
        clientData.opalosis_company_id = client.opalosisCompanyId;
      }
      if (client.showFullLogHistory !== undefined) {
        clientData.show_full_log_history = client.showFullLogHistory === true;
      }

      const { data: createdClient, error: createError } = await supabase
        .from('clients')
        .insert(clientData)
        .select()
        .single();

      if (createError) {
        if (missingClientColumn(createError)) throw clientColumnError(createError);
        throw createError;
      }

      // Crear representantes si existen
      if (client.representatives && client.representatives.length > 0) {
        const representativesData = client.representatives.map((rep) => ({
          client_id: createdClient.id,
          name: rep.name,
          phone: rep.phone,
          email: rep.email,
        }));

        const { error: repsError } = await supabase
          .from('client_representatives')
          .insert(representativesData);

        if (repsError) {
          // Si falla al crear representantes, eliminar el cliente creado
          await supabase.from('clients').delete().eq('id', createdClient.id);
          throw repsError;
        }
      }

      return await this.getById(createdClient.id) || client as Client;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Actualizar un cliente
  async update(id: string, client: Partial<Client>): Promise<Client> {
    try {
      const clientData: Partial<ClientRow> = {};
      if (client.name) clientData.name = client.name;
      if (client.ruc) clientData.ruc = client.ruc;
      if (client.administeredEmployer !== undefined) {
        clientData.administered_employer = client.administeredEmployer === true;
      }
      if (client.opalosisCompanyId !== undefined) {
        clientData.opalosis_company_id = client.opalosisCompanyId;
      }
      if (client.showFullLogHistory !== undefined) {
        clientData.show_full_log_history = client.showFullLogHistory === true;
      }

      if (Object.keys(clientData).length > 0) {
        const { error: updateError } = await supabase
          .from('clients')
          .update(clientData)
          .eq('id', id);

        if (updateError) {
          if (missingClientColumn(updateError)) throw clientColumnError(updateError);
          throw updateError;
        }
      }

      // Actualizar representantes si se proporcionan
      if (client.representatives !== undefined) {
        // Eliminar representantes existentes
        await supabase
          .from('client_representatives')
          .delete()
          .eq('client_id', id);

        // Insertar nuevos representantes
        if (client.representatives.length > 0) {
          const representativesData = client.representatives.map((rep) => ({
            client_id: id,
            name: rep.name,
            phone: rep.phone,
            email: rep.email,
          }));

          const { error: repsError } = await supabase
            .from('client_representatives')
            .insert(representativesData);

          if (repsError) throw repsError;
        }
      }

      return await this.getById(id) || client as Client;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  /** True si las unidades de este cliente deben mostrar todo el historial de Supervisión. */
  async showsFullLogHistoryByName(clientName: string): Promise<boolean> {
    const name = clientName.trim();
    if (!name) return false;
    try {
      const { data, error } = await supabase
        .from('clients')
        .select('show_full_log_history')
        .eq('name', name)
        .maybeSingle();
      if (error) {
        if (missingClientColumn(error)) return false;
        throw error;
      }
      return (data as { show_full_log_history?: boolean } | null)?.show_full_log_history === true;
    } catch (error) {
      if (missingClientColumn(error)) return false;
      handleSupabaseError(error);
      return false;
    }
  },

  // Eliminar un cliente
  async delete(id: string): Promise<void> {
    try {
      // Primero eliminar representantes
      await supabase
        .from('client_representatives')
        .delete()
        .eq('client_id', id);

      // Luego eliminar el cliente
      const { error } = await supabase
        .from('clients')
        .delete()
        .eq('id', id);

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },
};

// ============================================
// FUNCIONES DE TRANSFORMACIÓN
// ============================================

function transformClientFromDB(
  data: any,
  representativesData: any[] = []
): Client {
  return {
    id: data.id,
    name: data.name,
    ruc: data.ruc,
    administeredEmployer: data.administered_employer === true,
    showFullLogHistory: data.show_full_log_history === true,
    opalosisCompanyId:
      data.opalosis_company_id !== null && data.opalosis_company_id !== undefined
        ? Number(data.opalosis_company_id)
        : null,
    representatives: representativesData.map((rep) => ({
      name: rep.name,
      phone: rep.phone,
      email: rep.email,
    })),
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

