import { supabase, handleSupabaseError } from './supabase';
import { ResourceType, SalaryIncrement } from '../types';

const SALARY_EPSILON = 0.005;

export interface SalaryIncrementSnapshot {
  previousSalary: number;
  newSalary: number;
  effectiveDate: string;
  createdAt?: string;
}

export function salariesMatch(left: number, right: number): boolean {
  return Math.abs(left - right) < SALARY_EPSILON;
}

/** Incremento vigente: el de fecha de aplicación más reciente. Si empatan, el registrado después. */
export function latestIncrement<T extends SalaryIncrementSnapshot>(increments: T[]): T | null {
  if (increments.length === 0) return null;
  return [...increments].sort((a, b) => {
    const byDate = (b.effectiveDate || '').localeCompare(a.effectiveDate || '');
    if (byDate !== 0) return byDate;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  })[0];
}

/**
 * El resumen debe mostrar el sueldo del incremento vigente cuando el monto guardado
 * todavía es uno anterior de esa misma cadena. Un monto distinto, escrito a mano
 * y que no aparece en el historial, se conserva.
 */
export function resolveDisplayedSalary(
  stored: number | null | undefined,
  increments: SalaryIncrementSnapshot[]
): number | null | undefined {
  const latest = latestIncrement(increments);
  if (!latest || !Number.isFinite(latest.newSalary)) return stored;
  const next = latest.newSalary;
  if (stored == null || !Number.isFinite(Number(stored)) || Number(stored) === 0) return next;
  const current = Number(stored);
  if (salariesMatch(current, next)) return current;
  const stale = increments.some((item) => {
    if (salariesMatch(current, item.previousSalary)) return true;
    return !salariesMatch(item.newSalary, next) && salariesMatch(current, item.newSalary);
  });
  return stale ? next : current;
}

function isPersonnelResource(type?: string): boolean {
  return type === ResourceType.PERSONNEL || type === 'Personal';
}

// ============================================
// CRUD PARA SALARY INCREMENTS
// ============================================

export const salaryIncrementsService = {
  // Obtener todos los incrementos de un trabajador
  async getByResourceId(resourceId: string): Promise<SalaryIncrement[]> {
    try {
      const { data, error } = await supabase
        .from('salary_increments')
        .select('*')
        .eq('resource_id', resourceId)
        .order('effective_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;

      return data.map(transformFromDB);
    } catch (error) {
      handleSupabaseError(error);
      return [];
    }
  },

  // Crear un nuevo incremento salarial
  async create(increment: {
    resourceId: string;
    previousSalary: number;
    newSalary: number;
    incrementDate: string;
    effectiveDate: string;
    notes?: string;
  }): Promise<SalaryIncrement> {
    try {
      const { data, error } = await supabase
        .from('salary_increments')
        .insert({
          resource_id: increment.resourceId,
          previous_salary: increment.previousSalary,
          new_salary: increment.newSalary,
          increment_date: increment.incrementDate,
          effective_date: increment.effectiveDate,
          notes: increment.notes || null,
        })
        .select()
        .single();

      if (error) throw error;

      await this.syncWorkerSalaryFromIncrements(increment.resourceId);

      return transformFromDB(data);
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Obtener un incremento por ID
  async getById(id: string): Promise<SalaryIncrement | null> {
    try {
      const { data, error } = await supabase
        .from('salary_increments')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }

      return transformFromDB(data);
    } catch (error) {
      handleSupabaseError(error);
      return null;
    }
  },

  // Actualizar un incremento
  async update(id: string, updates: {
    previousSalary?: number;
    newSalary?: number;
    incrementDate?: string;
    effectiveDate?: string;
    notes?: string;
  }): Promise<SalaryIncrement> {
    try {
      const updateData: any = {};
      if (updates.previousSalary !== undefined) updateData.previous_salary = updates.previousSalary;
      if (updates.newSalary !== undefined) updateData.new_salary = updates.newSalary;
      if (updates.incrementDate !== undefined) updateData.increment_date = updates.incrementDate;
      if (updates.effectiveDate !== undefined) updateData.effective_date = updates.effectiveDate;
      if (updates.notes !== undefined) updateData.notes = updates.notes || null;

      updateData.updated_at = new Date().toISOString();

      const { data, error } = await supabase
        .from('salary_increments')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      await this.syncWorkerSalaryFromIncrements(data.resource_id);

      return transformFromDB(data);
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  /** Montos de la cadena de incrementos, agrupados por trabajador. */
  async getSnapshotsByResourceIds(resourceIds: string[]): Promise<Map<string, SalaryIncrementSnapshot[]>> {
    const unique = [...new Set(resourceIds.filter(Boolean))];
    const grouped = new Map<string, SalaryIncrementSnapshot[]>();
    if (unique.length === 0) return grouped;

    const chunkSize = 100;
    for (let index = 0; index < unique.length; index += chunkSize) {
      const chunk = unique.slice(index, index + chunkSize);
      const { data, error } = await supabase
        .from('salary_increments')
        .select('resource_id, previous_salary, new_salary, effective_date, created_at')
        .in('resource_id', chunk);

      if (error) throw error;

      const rows = (data || []) as Array<{
        resource_id: string;
        previous_salary: number | string | null;
        new_salary: number | string | null;
        effective_date: string | null;
        created_at?: string | null;
      }>;
      for (const row of rows) {
        const resourceId = row.resource_id;
        const snapshot: SalaryIncrementSnapshot = {
          previousSalary: parseFloat(row.previous_salary) || 0,
          newSalary: parseFloat(row.new_salary) || 0,
          effectiveDate: String(row.effective_date || '').slice(0, 10),
          createdAt: row.created_at || '',
        };
        const list = grouped.get(resourceId);
        if (list) list.push(snapshot);
        else grouped.set(resourceId, [snapshot]);
      }
    }

    return grouped;
  },

  /**
   * Corrige el sueldo que ve el resumen cuando la ficha se quedó con un monto
   * anterior al incremento vigente. También lo guarda en la ficha.
   */
  async alignPersonnelSalaries<T extends { id: string; type?: string; monthlySalary?: number }>(
    resources: T[]
  ): Promise<T[]> {
    const personnelIds = resources.filter((resource) => isPersonnelResource(resource.type)).map((resource) => resource.id);
    if (personnelIds.length === 0) return resources;

    let snapshots: Map<string, SalaryIncrementSnapshot[]>;
    try {
      snapshots = await this.getSnapshotsByResourceIds(personnelIds);
    } catch (error) {
      console.warn('No se pudieron leer los incrementos para alinear el sueldo:', error);
      return resources;
    }

    const updates: { id: string; salary: number; previous?: number }[] = [];
    const next = resources.map((resource) => {
      const rows = snapshots.get(resource.id);
      if (!rows?.length) return resource;
      const resolved = resolveDisplayedSalary(resource.monthlySalary, rows);
      if (resolved == null || !Number.isFinite(resolved)) return resource;
      if (resource.monthlySalary != null && salariesMatch(resource.monthlySalary, resolved)) return resource;
      updates.push({ id: resource.id, salary: resolved, previous: resource.monthlySalary });
      return { ...resource, monthlySalary: resolved };
    });

    if (updates.length > 0) {
      void this.persistSalaries(updates).catch((error) => {
        console.warn('No se pudo guardar el sueldo vigente en la ficha:', error);
      });
    }

    return next;
  },

  async persistSalaries(updates: { id: string; salary: number; previous?: number }[]): Promise<void> {
    const concurrency = 8;
    for (let index = 0; index < updates.length; index += concurrency) {
      const slice = updates.slice(index, index + concurrency);
      await Promise.all(slice.map(async (item) => {
        // Solo pisa el monto si nadie lo cambió después de leerlo.
        let query = supabase
          .from('resources')
          .update({ monthly_salary: item.salary })
          .eq('id', item.id);
        query = item.previous == null ? query.is('monthly_salary', null) : query.eq('monthly_salary', item.previous);
        const { error } = await query;
        if (error) throw error;
      }));
    }
  },

  /** Alinea monthly_salary del trabajador con el incremento vigente (fecha de aplicación más reciente). */
  async syncWorkerSalaryFromIncrements(resourceId: string): Promise<number | null> {
    const grouped = await this.getSnapshotsByResourceIds([resourceId]);
    const latest = latestIncrement(grouped.get(resourceId) || []);
    if (!latest) return null;

    const { error } = await supabase
      .from('resources')
      .update({ monthly_salary: latest.newSalary })
      .eq('id', resourceId);

    if (error) throw error;
    return latest.newSalary;
  },

  // Eliminar un incremento
  async delete(id: string): Promise<void> {
    try {
      const increment = await this.getById(id);
      if (!increment) return;

      const { error } = await supabase
        .from('salary_increments')
        .delete()
        .eq('id', id);

      if (error) throw error;

      await this.syncWorkerSalaryFromIncrements(increment.resourceId);
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },
};

// Transformar datos de la base de datos al formato de la aplicación
function transformFromDB(data: any): SalaryIncrement {
  return {
    id: data.id,
    resourceId: data.resource_id,
    previousSalary: parseFloat(data.previous_salary) || 0,
    newSalary: parseFloat(data.new_salary) || 0,
    incrementDate: data.increment_date,
    effectiveDate: data.effective_date,
    notes: data.notes || undefined,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}
