import { supabase, handleSupabaseError } from './supabase';
import { Resource, ResourceType, Training, AssignedAsset, DailyShift, MaintenanceRecord } from '../types';
import { normalizeShiftTime, isVacationWithCoverage } from '../utils/rosterHours';
import { mapContractFromDB } from './contractService';
import { todayLocalISODate } from '../utils/queryBatch';
import { isoShiftDays } from '../utils/queryWindow';
import { documentNumbersMatch, normalizeDocumentNumber } from '../utils/documentNumber';

/** Listados: sin foto, sin JSON de ficha ATS y sin texto largo de cese. */
const RESOURCE_LIST_COLUMNS = [
  'id', 'unit_id', 'name', 'type', 'quantity', 'unit_of_measure', 'status',
  'assigned_shift', 'compliance_percentage', 'last_restock', 'next_maintenance',
  'external_id', 'last_sync', 'dni', 'localidad', 'phone', 'email', 'puesto',
  'birth_date', 'is_shared', 'start_date', 'end_date', 'personnel_status', 'archived',
  'termination_reason', 'in_training', 'training_start_date', 'contract_generated',
  'monthly_salary', 'work_condition_amount', 'work_days', 'entry_time', 'exit_time',
  'jornada_type', 'labor_regime', 'mobility_bonus', 'family_allowance',
  'employer_company_code', 'rehired_from_resource_id', 'rehire_reason', 'created_at',
].join(', ');

const RESOURCE_DETAIL_COLUMNS = `${RESOURCE_LIST_COLUMNS}, image, inbound_source_data, termination_detail`;
/** Personal de una unidad: la foto es una URL corta. La ficha ATS se pide al abrir ese trabajador. */
const RESOURCE_UNIT_COLUMNS = `${RESOURCE_LIST_COLUMNS}, image`;

const DAILY_SHIFT_COLUMNS = 'resource_id, date, type, hours, start_time, end_time';

const TRAINING_LIST_COLUMNS = 'id, resource_id, topic, date, status, score';

const MAINTENANCE_LIST_COLUMNS = 'id, resource_id, date, type, description, technician, cost, status, next_scheduled_date';

function isMissingSelectedColumn(error: any): boolean {
  const msg = `${error?.message || ''} ${error?.details || ''}`.toLowerCase();
  return error?.code === '42703' || error?.code === 'PGRST204' || msg.includes('column');
}

export interface PersonnelDocumentMatch {
  id: string;
  name: string;
  dni: string;
  unitId?: string;
  unitName: string;
  statusLabel: 'Activo' | 'Cesado' | 'Archivado';
}

function personnelDocumentStatus(
  archived: boolean | null | undefined,
  personnelStatus: string | null | undefined,
): PersonnelDocumentMatch['statusLabel'] {
  if (archived || personnelStatus === 'archivado') return 'Archivado';
  if (personnelStatus === 'cesado') return 'Cesado';
  return 'Activo';
}

export function formatPersonnelDocumentAlert(dni: string, matches: PersonnelDocumentMatch[]): string {
  const title = matches.length === 1
    ? `Ya existe un trabajador con el DNI ${dni}:`
    : `Ya existen ${matches.length} trabajadores con el DNI ${dni}:`;
  const lines = matches.map((match) => `• ${match.name} — ${match.unitName} (${match.statusLabel})`);
  return `${title}\n\n${lines.join('\n')}`;
}

async function listPersonnelDocumentIndex(): Promise<PersonnelDocumentMatch[]> {
  const pageSize = 1000;
  const rows: Array<{
    id: string;
    name: string | null;
    dni: string | null;
    unit_id: string | null;
    archived: boolean | null;
    personnel_status: string | null;
  }> = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('resources')
      .select('id, name, dni, unit_id, archived, personnel_status')
      .eq('type', 'Personal')
      .not('dni', 'is', null)
      .range(from, from + pageSize - 1);

    if (error) throw error;
    const page = (data || []) as any as typeof rows;
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  const unitIds = [...new Set(rows.map((row) => row.unit_id).filter((id): id is string => Boolean(id)))];
  const unitNames = new Map<string, string>();
  for (let i = 0; i < unitIds.length; i += pageSize) {
    const slice = unitIds.slice(i, i + pageSize);
    const { data, error } = await supabase.from('units').select('id, name').in('id', slice);
    if (error) throw error;
    for (const unit of (data || []) as Array<{ id: string; name: string | null }>) {
      unitNames.set(unit.id, unit.name || 'Unidad sin nombre');
    }
  }

  return rows
    .filter((row) => normalizeDocumentNumber(row.dni))
    .map((row) => ({
      id: row.id,
      name: row.name?.trim() || 'Trabajador',
      dni: normalizeDocumentNumber(row.dni),
      unitId: row.unit_id || undefined,
      unitName: (row.unit_id && unitNames.get(row.unit_id)) || 'Sin unidad',
      statusLabel: personnelDocumentStatus(row.archived, row.personnel_status),
    }));
}

// ============================================
// CRUD PARA RESOURCES
// ============================================

export const resourcesService = {
  // Obtener todos los recursos de una unidad (excluyendo archivados por defecto)
  async getByUnitId(unitId: string, includeArchived: boolean = false): Promise<Resource[]> {
    try {
      let query = supabase
        .from('resources')
        .select(RESOURCE_UNIT_COLUMNS)
        .eq('unit_id', unitId);
      
      // Si no se incluyen archivados, filtrarlos (solo para Personal)
      if (!includeArchived) {
        query = query.or('archived.is.null,archived.eq.false,type.neq.Personal');
      }
      
      const { data, error } = await query
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (!data || data.length === 0) return [];

      // Cargar datos relacionados en lote (evita N×6 requests y ERR_CONNECTION_CLOSED)
      const related = await loadRelatedDataBatched(data.map((r: any) => r.id), {
        includeContracts: true,
        includeShifts: 'today',
      });

      const resources = data.map((resource: any) => {
        const transformed = transformResourceFromDB(
          resource,
          related.trainingsById.get(resource.id) || [],
          related.assetsById.get(resource.id) || [],
          related.shiftsById.get(resource.id) || [],
          related.maintenanceById.get(resource.id) || [],
          related.zonesById.get(resource.id) || []
        );
        return {
          ...transformed,
          contractHistory: related.contractsById.get(resource.id) || [],
        };
      });
      return alignPersonnelSalaries(resources);
    } catch (error) {
      handleSupabaseError(error);
      return [];
    }
  },

  /**
   * Carga recursos de muchas unidades en consultas por lote (no N+1).
   * mode 'list': turnos de hoy + capacitaciones/mantenimiento; sin contratos ni activos.
   * mode 'full': mismo detalle que getByUnitId.
   */
  async getForUnits(unitIds: string[], mode: 'list' | 'full' = 'list'): Promise<Map<string, Resource[]>> {
    const grouped = new Map<string, Resource[]>();
    if (unitIds.length === 0) return grouped;

    try {
      const rows = await fetchInChunks(unitIds, 80, (ids) =>
        fetchAllPaged(async (from, to) => {
          const run = (columns: string) =>
            supabase
              .from('resources')
              .select(columns)
              .in('unit_id', ids)
              .or('archived.is.null,archived.eq.false,type.neq.Personal')
              .order('created_at', { ascending: false })
              .range(from, to);
          let { data, error } = await run(RESOURCE_LIST_COLUMNS);
          if (error && isMissingSelectedColumn(error)) {
            const fallback = await run('*');
            data = fallback.data;
            error = fallback.error;
          }
          if (error) throw error;
          return data || [];
        })
      );

      if (rows.length === 0) return grouped;

      const related = await loadRelatedDataBatched(
        rows.map((r: any) => r.id),
        mode === 'full'
          ? { includeContracts: true, includeAssets: true, includeShifts: 'window' as const, recentOnly: true }
          : {
              includeContracts: false,
              includeAssets: false,
              includeShifts: 'today' as const,
              includeZoneAssignments: false,
              recentOnly: true,
            }
      );

      const transformedRows: Resource[] = [];
      for (const resource of rows as any[]) {
        const transformed = transformResourceFromDB(
          resource,
          related.trainingsById.get(resource.id) || [],
          related.assetsById.get(resource.id) || [],
          related.shiftsById.get(resource.id) || [],
          related.maintenanceById.get(resource.id) || [],
          related.zonesById.get(resource.id) || []
        );
        transformedRows.push({
          ...transformed,
          contractHistory: related.contractsById.get(resource.id) || [],
        });
      }

      const aligned = await alignPersonnelSalaries(transformedRows);
      for (const item of aligned) {
        const unitId = item.unitId;
        if (!unitId) continue;
        const list = grouped.get(unitId) || [];
        list.push(item);
        grouped.set(unitId, list);
      }

      return grouped;
    } catch (error) {
      handleSupabaseError(error);
      return grouped;
    }
  },

  // Obtener solo personal archivado de una unidad
  async getArchivedPersonnel(unitId: string): Promise<Resource[]> {
    try {
      const { data, error } = await supabase
        .from('resources')
        .select(RESOURCE_LIST_COLUMNS)
        .eq('unit_id', unitId)
        .eq('type', 'Personal')
        .eq('archived', true)
        .order('end_date', { ascending: false });

      if (error) throw error;
      if (!data || data.length === 0) return [];

      const related = await loadRelatedDataBatched(data.map((r: any) => r.id), {
        includeContracts: true,
        includeShifts: 'none',
        includeTrainings: false,
        includeMaintenance: false,
      });

      const resources = data.map((resource: any) => {
        const transformed = transformResourceFromDB(
          resource,
          related.trainingsById.get(resource.id) || [],
          related.assetsById.get(resource.id) || [],
          related.shiftsById.get(resource.id) || [],
          related.maintenanceById.get(resource.id) || [],
          related.zonesById.get(resource.id) || []
        );
        return {
          ...transformed,
          contractHistory: related.contractsById.get(resource.id) || [],
        };
      });
      return alignPersonnelSalaries(resources);
    } catch (error) {
      handleSupabaseError(error);
      return [];
    }
  },

  // Obtener todos los trabajadores archivados/cesados de todas las unidades
  // Solo incluir trabajadores que están EXPLÍCITAMENTE archivados (archived = true)
  // O que tienen personnel_status = 'cesado' Y archived = true
  // NO incluir trabajadores activos con solo endDate o solo personnel_status = 'cesado'
  async getAllArchivedPersonnel(options?: { includeRelated?: boolean }): Promise<Array<Resource & { originalUnitId: string; originalUnitName: string }>> {
    try {
      const { data, error } = await supabase
        .from('resources')
        .select(`
          ${RESOURCE_LIST_COLUMNS},
          unit:units!resources_unit_id_fkey(id, name)
        `)
        .eq('type', 'Personal')
        .eq('archived', true)
        .order('end_date', { ascending: false });

      if (error) throw error;
      if (!data || data.length === 0) return [];

      const includeRelated = options?.includeRelated !== false;
      const related = includeRelated
        ? await loadRelatedDataBatched(data.map((r: any) => r.id), {
            includeContracts: false,
            includeShifts: 'none',
            includeTrainings: false,
            includeMaintenance: false,
            includeAssets: false,
            includeZoneAssignments: false,
          })
        : {
            trainingsById: new Map<string, Training[]>(),
            assetsById: new Map<string, AssignedAsset[]>(),
            shiftsById: new Map<string, DailyShift[]>(),
            maintenanceById: new Map<string, MaintenanceRecord[]>(),
            zonesById: new Map<string, string[]>(),
            contractsById: new Map<string, any[]>(),
          };

      const resources = data.map((resource: any) => {
        const transformed = transformResourceFromDB(
          resource,
          related.trainingsById.get(resource.id) || [],
          related.assetsById.get(resource.id) || [],
          related.shiftsById.get(resource.id) || [],
          related.maintenanceById.get(resource.id) || [],
          related.zonesById.get(resource.id) || []
        );
        return {
          ...transformed,
          originalUnitId: resource.unit_id,
          originalUnitName: resource.unit?.name || 'Unidad desconocida',
        };
      });
      return alignPersonnelSalaries(resources);
    } catch (error) {
      handleSupabaseError(error);
      return [];
    }
  },

  /** Índice de documentos del personal, para revisar varios DNI sin repetir la consulta. */
  async listPersonnelDocuments(): Promise<PersonnelDocumentMatch[]> {
    return listPersonnelDocumentIndex();
  },

  /** Personal ya registrado con el mismo DNI, CE o pasaporte, en cualquier unidad. */
  async findPersonnelByDocument(dni?: string | null, excludeId?: string): Promise<PersonnelDocumentMatch[]> {
    const normalized = normalizeDocumentNumber(dni);
    if (!normalized) return [];

    const index = await listPersonnelDocumentIndex();
    const rank = { Activo: 0, Cesado: 1, Archivado: 2 };
    return index
      .filter((row) => row.id !== excludeId && documentNumbersMatch(row.dni, normalized))
      .sort((a, b) => rank[a.statusLabel] - rank[b.statusLabel] || a.unitName.localeCompare(b.unitName) || a.name.localeCompare(b.name));
  },

  // Obtener un recurso por ID
  /** Ficha ATS (puede pesar varios MB). Solo al abrir el detalle de un trabajador. */
  async getInboundSourceData(id: string): Promise<Resource['inboundSourceData']> {
    const { data, error } = await supabase
      .from('resources')
      .select('inbound_source_data')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return (data as { inbound_source_data?: Resource['inboundSourceData'] } | null)?.inbound_source_data ?? undefined;
  },

  async getById(id: string): Promise<Resource | null> {
    try {
      const { data, error } = await supabase
        .from('resources')
        .select(RESOURCE_DETAIL_COLUMNS)
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return null;
        throw error;
      }

      const [trainings, assets, shifts, maintenance, zoneAssignments, contractHistory] = await Promise.all([
        this.getTrainings(id),
        this.getAssignedAssets(id),
        this.getDailyShifts(id),
        this.getMaintenanceRecords(id),
        this.getZoneAssignments(id),
        this.getContractHistory(id),
      ]);

      const transformed = transformResourceFromDB(data, trainings, assets, shifts, maintenance, zoneAssignments);
      const [aligned] = await alignPersonnelSalaries([{
        ...transformed,
        contractHistory: contractHistory,
      }]);
      return aligned ?? null;
    } catch (error) {
      handleSupabaseError(error);
      return null;
    }
  },

  // Crear un recurso
  async create(resource: Partial<Resource>, unitId: string): Promise<Resource> {
    try {
      const resourceData = transformResourceToDB(resource, unitId);

      const { data, error } = await supabase
        .from('resources')
        .insert(resourceData)
        .select()
        .single();

      if (error) throw error;

      // Insertar datos relacionados
      if (resource.trainings) {
        await this.createTrainings(data.id, resource.trainings);
      }
      if (resource.assignedAssets) {
        await this.createAssignedAssets(data.id, resource.assignedAssets);
      }
      if (resource.workSchedule) {
        await this.createDailyShifts(data.id, resource.workSchedule);
      }
      if (resource.assignedZones) {
        await this.createZoneAssignments(data.id, resource.assignedZones);
      }

      // Si es personal y tiene startDate y endDate, crear contrato inicial
      if (resource.type === ResourceType.PERSONNEL && resource.startDate && resource.endDate) {
        try {
          const { contractService } = await import('./contractService');
          await contractService.createContract(data.id, resource.startDate, resource.endDate);
        } catch (error) {
          console.error('Error al crear contrato inicial:', error);
          // No lanzar error, solo registrar
        }
      }

      return await this.getById(data.id) || resource as Resource;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Actualizar un recurso
  async update(id: string, resource: Partial<Resource>, newUnitId?: string): Promise<Resource> {
    try {
      const resourceData = transformResourceToDB(resource, newUnitId);
      
      if (Object.keys(resourceData).length > 0) {
        const { data: updateResult, error } = await supabase
          .from('resources')
          .update(resourceData)
          .eq('id', id)
          .select(); // Agregar select para verificar que se actualizó

        if (error) {
          console.error('❌ [resourcesService.update] Error al actualizar:', error);
          throw error;
        }
        
        if (!updateResult || updateResult.length === 0) {
          console.warn('⚠️ [resourcesService.update] No se encontró el recurso después de actualizar');
        }
      }

      // Actualizar workSchedule (turnos) si se proporcionan
      if (resource.workSchedule !== undefined) {
        
        // Eliminar turnos existentes
        const { error: deleteError } = await supabase.from('daily_shifts').delete().eq('resource_id', id);
        if (deleteError) {
          console.error('❌ Error al eliminar turnos existentes:', deleteError);
          throw deleteError;
        }
        
        // Insertar nuevos turnos
        if (resource.workSchedule.length > 0) {
          await this.createDailyShifts(id, resource.workSchedule);
        }
      }

      // Actualizar assignedAssets si se proporcionan
      if (resource.assignedAssets !== undefined) {
        
        // Eliminar activos existentes
        const { error: deleteError } = await supabase.from('assigned_assets').delete().eq('resource_id', id);
        if (deleteError) {
          console.error('Error al eliminar activos existentes:', deleteError);
          throw deleteError;
        }
        
        // Insertar nuevos activos
        if (resource.assignedAssets.length > 0) {
          await this.createAssignedAssets(id, resource.assignedAssets);
        }
      }

      // Actualizar trainings (capacitaciones) si se proporcionan
      if (resource.trainings !== undefined) {
        
        // Eliminar capacitaciones existentes
        const { error: deleteError } = await supabase.from('trainings').delete().eq('resource_id', id);
        if (deleteError) {
          console.error('Error al eliminar capacitaciones existentes:', deleteError);
          throw deleteError;
        }
        
        // Insertar nuevas capacitaciones
        if (resource.trainings.length > 0) {
          await this.createTrainings(id, resource.trainings);
        }
      }

      // Actualizar zonas asignadas si se proporcionan
      if (resource.assignedZones !== undefined) {
        const { error: deleteError } = await supabase
          .from('resource_zone_assignments')
          .delete()
          .eq('resource_id', id);

        if (deleteError) {
          console.error('Error al eliminar asignaciones de zonas existentes:', deleteError);
          throw deleteError;
        }

        if (resource.assignedZones.length > 0) {
          await this.createZoneAssignments(id, resource.assignedZones);
        }
      }

      if (resource.type === ResourceType.PERSONNEL && (resource.startDate !== undefined || resource.endDate !== undefined)) {
        try {
          const { contractService } = await import('./contractService');
          await contractService.syncOperationalContractDates(id, {
            startDate: resource.startDate,
            endDate: resource.endDate,
          });
        } catch (syncError) {
          console.warn('No se pudo sincronizar el contrato operativo con las fechas de la ficha:', syncError);
        }
      }

      return await this.getById(id) || resource as Resource;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Eliminar un recurso y filas dependientes (evita FK y filas huérfanas)
  async delete(id: string): Promise<void> {
    const safe = async (
      label: string,
      run: () => Promise<{ error: { code?: string; message?: string } | null }>
    ) => {
      try {
        const { error } = await run();
        if (error && error.code !== '42P01') {
          console.warn(`⚠️ [resources.delete] ${label}:`, error);
        }
      } catch (e) {
        console.warn(`⚠️ [resources.delete] ${label}:`, e);
      }
    };

    try {
      await safe('maintenance_responsible', () =>
        supabase.from('maintenance_responsible').delete().eq('resource_id', id)
      );

      try {
        const { data: maintenanceRecords } = await supabase
          .from('maintenance_records')
          .select('id')
          .eq('resource_id', id);
        if (maintenanceRecords?.length) {
          const recordIds = maintenanceRecords.map((r: { id: string }) => r.id);
          await safe('maintenance_images', () =>
            supabase.from('maintenance_images').delete().in('maintenance_record_id', recordIds)
          );
          await safe('maintenance_records', () =>
            supabase.from('maintenance_records').delete().eq('resource_id', id)
          );
        }
      } catch (e) {
        console.warn('⚠️ [resources.delete] maintenance_records (bloque):', e);
      }

      await safe('daily_shifts', () =>
        supabase.from('daily_shifts').delete().eq('resource_id', id)
      );
      await safe('assigned_assets', () =>
        supabase.from('assigned_assets').delete().eq('resource_id', id)
      );
      await safe('trainings', () =>
        supabase.from('trainings').delete().eq('resource_id', id)
      );
      await safe('resource_zone_assignments', () =>
        supabase.from('resource_zone_assignments').delete().eq('resource_id', id)
      );

      await safe('contract_history', () =>
        supabase.from('contract_history').delete().eq('resource_id', id)
      );
      await safe('salary_increments', () =>
        supabase.from('salary_increments').delete().eq('resource_id', id)
      );
      await safe('variable_compensations', () =>
        supabase.from('variable_compensations').delete().eq('resource_id', id)
      );

      // El requerimiento del cliente se conserva; solo se suelta el vínculo al recurso.
      // Sin esto, el DELETE de resources falla con 23503 (client_requests_related_resource_id_fkey).
      const { error: requestLinkError } = await supabase
        .from('client_requests')
        .update({ related_resource_id: null })
        .eq('related_resource_id', id);
      if (requestLinkError && requestLinkError.code !== '42P01') throw requestLinkError;
      await safe('resources.rehired_from_resource_id', () =>
        supabase.from('resources').update({ rehired_from_resource_id: null }).eq('rehired_from_resource_id', id)
      );
      await safe('worker_rehire_events.source', () =>
        supabase.from('worker_rehire_events').delete().eq('source_resource_id', id)
      );
      await safe('worker_rehire_events.new', () =>
        supabase.from('worker_rehire_events').delete().eq('new_resource_id', id)
      );

      const { error } = await supabase.from('resources').delete().eq('id', id);

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Archivar un trabajador (solo para Personal)
  async archivePersonnel(id: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('resources')
        .update({ archived: true })
        .eq('id', id)
        .eq('type', 'Personal');

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // Desarchivar un trabajador (solo para Personal)
  async unarchivePersonnel(id: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('resources')
        .update({ archived: false })
        .eq('id', id)
        .eq('type', 'Personal');

      if (error) throw error;
    } catch (error) {
      handleSupabaseError(error);
      throw error;
    }
  },

  // ============================================
  // MÉTODOS PARA DATOS RELACIONADOS
  // ============================================

  async getTrainings(resourceId: string): Promise<Training[]> {
    try {
      const { data, error } = await supabase
        .from('trainings')
        .select('*')
        .eq('resource_id', resourceId)
        .order('date', { ascending: false });
      
      if (error) throw error;
      return mapTrainingsFromDB(data || []);
    } catch (error: any) {
      if (error?.name === 'NetworkError' || error?.message?.includes('Failed to fetch') || error?.message?.includes('ERR_FAILED')) {
        console.warn(`⚠️ Error de red al obtener capacitaciones para ${resourceId}`);
        return [];
      }
      console.error('Error al obtener capacitaciones:', error);
      return [];
    }
  },

  async createTrainings(resourceId: string, trainings: Training[]): Promise<void> {
    await supabase.from('trainings').insert(
      trainings.map(t => ({
        resource_id: resourceId,
        topic: t.topic,
        date: t.date,
        status: t.status,
        score: t.score,
        certificate_url: t.certificateUrl,
      }))
    );
  },

  async getAssignedAssets(resourceId: string): Promise<AssignedAsset[]> {
    try {
      const { data, error } = await supabase
        .from('assigned_assets')
        .select('*')
        .eq('resource_id', resourceId)
        .order('date_assigned', { ascending: false });
      
      if (error) throw error;

      return data?.map(a => ({
        id: a.id,
        name: a.name,
        type: normalizeAssignedAssetType(a.type),
        dateAssigned: a.date_assigned,
        serialNumber: a.serial_number,
        phoneNumber: a.phone_number,
        notes: a.notes,
        constancyCode: a.constancy_code || undefined,
        constancyGeneratedAt: a.constancy_generated_at || undefined,
        standardAssetId: a.standard_asset_id || undefined,
      })) || [];
    } catch (error: any) {
      if (error?.name === 'NetworkError' || error?.message?.includes('Failed to fetch') || error?.message?.includes('ERR_FAILED')) {
        console.warn(`⚠️ Error de red al obtener activos asignados para ${resourceId}`);
        return [];
      }
      console.error('Error al obtener activos asignados:', error);
      return [];
    }
  },

  async createAssignedAssets(resourceId: string, assets: AssignedAsset[]): Promise<void> {
    const assetsToInsert = assets.map(a => {
      const assetData = {
        resource_id: resourceId,
        name: a.name,
        type: normalizeAssignedAssetType(a.type),
        date_assigned: a.dateAssigned,
        serial_number: a.serialNumber,
        phone_number: a.phoneNumber || null,
        notes: a.notes,
        constancy_code: a.constancyCode || null,
        constancy_generated_at: a.constancyGeneratedAt || null,
      };
      
      if (a.constancyCode) {
        console.log(`📄 Activo con constancia: ${a.name} -> Código: ${a.constancyCode}`);
      }
      
      return assetData;
    });
    
    console.log(`💾 Insertando ${assetsToInsert.length} activos para recurso ${resourceId}`);
    const withConstancy = assetsToInsert.filter(a => a.constancy_code);
    if (withConstancy.length > 0) {
      console.log(`📋 ${withConstancy.length} activos con código de constancia:`, 
        withConstancy.map(a => ({ name: a.name, code: a.constancy_code })));
    }
    
    const { data, error } = await supabase.from('assigned_assets').insert(assetsToInsert).select();
    
    if (error) {
      console.error('❌ Error al crear assigned assets:', error);
      throw error;
    }
    
    console.log(`✅ Activos insertados correctamente:`, data?.length || 0);
    if (data) {
      const insertedWithConstancy = data.filter((d: any) => d.constancy_code);
      if (insertedWithConstancy.length > 0) {
        console.log(`✅ Activos con constancia guardados:`, 
          insertedWithConstancy.map((d: any) => ({ name: d.name, code: d.constancy_code })));
      }
    }
  },

  // Limpiar duplicados de activos asignados
  async cleanupDuplicateAssets(): Promise<{ totalDuplicates: number; cleanedResources: number }> {
    try {
      // Obtener todos los activos agrupados por recurso
      const { data: allAssets, error: fetchError } = await supabase
        .from('assigned_assets')
        .select('*')
        .order('resource_id')
        .order('date_assigned', { ascending: false });

      if (fetchError) throw fetchError;
      if (!allAssets || allAssets.length === 0) {
        return { totalDuplicates: 0, cleanedResources: 0 };
      }

      // Agrupar por resource_id
      const assetsByResource = new Map<string, any[]>();
      allAssets.forEach(asset => {
        if (!assetsByResource.has(asset.resource_id)) {
          assetsByResource.set(asset.resource_id, []);
        }
        assetsByResource.get(asset.resource_id)!.push(asset);
      });

      let totalDuplicates = 0;
      let cleanedResources = 0;
      const idsToDelete: string[] = [];

      // Para cada recurso, identificar duplicados
      for (const [resourceId, assets] of assetsByResource.entries()) {
        if (assets.length <= 1) continue; // No hay duplicados si solo hay uno

        // Agrupar por combinación de: name, date_assigned, serial_number
        const uniqueGroups = new Map<string, any[]>();
        
        assets.forEach(asset => {
          // Crear clave única basada en nombre, fecha y serial number
          const key = `${asset.name}|${asset.date_assigned || ''}|${asset.serial_number || ''}`;
          if (!uniqueGroups.has(key)) {
            uniqueGroups.set(key, []);
          }
          uniqueGroups.get(key)!.push(asset);
        });

        // Para cada grupo, si hay más de uno, mantener el más reciente (o el que tiene constancia) y eliminar los demás
        for (const [key, group] of uniqueGroups.entries()) {
          if (group.length > 1) {
            // Ordenar: primero los que tienen constancia, luego por fecha más reciente, luego por id más reciente
            group.sort((a, b) => {
              // Priorizar los que tienen constancia
              if (a.constancy_code && !b.constancy_code) return -1;
              if (!a.constancy_code && b.constancy_code) return 1;
              // Luego por fecha más reciente
              if (a.date_assigned && b.date_assigned) {
                const dateCompare = b.date_assigned.localeCompare(a.date_assigned);
                if (dateCompare !== 0) return dateCompare;
              }
              // Finalmente por id más reciente (asumiendo que los IDs más nuevos son mayores)
              return b.id.localeCompare(a.id);
            });

            // Mantener el primero (el mejor), eliminar los demás
            const toKeep = group[0];
            const toDelete = group.slice(1);
            
            totalDuplicates += toDelete.length;
            idsToDelete.push(...toDelete.map(a => a.id));
            
            if (toDelete.length > 0) {
              cleanedResources++;
              console.log(`🧹 Recurso ${resourceId}: ${toDelete.length} duplicado(s) de "${toKeep.name}" - Manteniendo: ${toKeep.id}, Eliminando: ${toDelete.map(d => d.id).join(', ')}`);
            }
          }
        }
      }

      // Eliminar duplicados en lotes para mejor rendimiento
      if (idsToDelete.length > 0) {
        const batchSize = 100;
        for (let i = 0; i < idsToDelete.length; i += batchSize) {
          const batch = idsToDelete.slice(i, i + batchSize);
          const { error: deleteError } = await supabase
            .from('assigned_assets')
            .delete()
            .in('id', batch);

          if (deleteError) {
            console.error(`❌ Error al eliminar lote de duplicados (${i} a ${i + batch.length}):`, deleteError);
            throw deleteError;
          }
        }

        console.log(`✅ Limpieza completada: ${totalDuplicates} duplicados eliminados de ${cleanedResources} recursos`);
      }

      return { totalDuplicates, cleanedResources };
    } catch (error) {
      console.error('❌ Error al limpiar duplicados:', error);
      handleSupabaseError(error);
      throw error;
    }
  },

  async getDailyShifts(resourceId: string, range?: { from?: string; to?: string }): Promise<DailyShift[]> {
    try {
      const fromDay = range?.from || isoShiftDays(-120);
      const toDay = range?.to || isoShiftDays(90);
      const data = await fetchAllPaged(async (from, to) => {
        const { data: page, error } = await supabase
          .from('daily_shifts')
          .select(DAILY_SHIFT_COLUMNS)
          .eq('resource_id', resourceId)
          .gte('date', fromDay)
          .lte('date', toDay)
          .order('date', { ascending: true })
          .range(from, to);
        if (error) throw error;
        return page || [];
      });
      return mapShiftsFromDB(data);
    } catch (error: any) {
      if (error?.name === 'NetworkError' || error?.message?.includes('Failed to fetch') || error?.message?.includes('ERR_FAILED')) {
        console.warn(`⚠️ Error de red al obtener turnos para ${resourceId}`);
        return [];
      }
      console.error('Error al obtener turnos:', error);
      return [];
    }
  },

  async getDailyShiftsByResourceIds(
    resourceIds: string[],
    range?: { from?: string; to?: string }
  ): Promise<Map<string, DailyShift[]>> {
    const shiftsById = new Map<string, DailyShift[]>();
    if (resourceIds.length === 0) return shiftsById;
    const fromDay = range?.from || isoShiftDays(-21);
    const toDay = range?.to || isoShiftDays(28);

    const shiftRows = await fetchInChunks(resourceIds, 80, async (ids) =>
      fetchAllPaged(async (from, to) => {
        const { data, error } = await supabase
          .from('daily_shifts')
          .select(DAILY_SHIFT_COLUMNS)
          .in('resource_id', ids)
          .gte('date', fromDay)
          .lte('date', toDay)
          .order('resource_id', { ascending: true })
          .order('date', { ascending: true })
          .range(from, to);
        if (error) throw error;
        return data || [];
      })
    );

    for (const [id, rows] of groupByResourceId(shiftRows as Array<{ resource_id?: string }>)) {
      shiftsById.set(id, mapShiftsFromDB(rows));
    }
    return shiftsById;
  },

  async createDailyShifts(resourceId: string, shifts: DailyShift[]): Promise<void> {
    const rows = flattenShiftsForWrite(resourceId, shifts, !dailyShiftOmitTimes);
    try {
      await insertDailyShiftRows(rows);
    } catch (error) {
      if (!dailyShiftOmitTimes && isMissingTimeColumns(error)) {
        dailyShiftOmitTimes = true;
        await insertDailyShiftRows(stripTimes(rows));
        return;
      }
      throw error;
    }
  },

  async upsertDailyShiftsForResource(resourceId: string, shifts: DailyShift[]): Promise<void> {
    await this.upsertDailyShiftsBatch([{ resourceId, shifts }]);
  },

  async upsertDailyShiftsBatch(
    entries: Array<{ resourceId: string; shifts: DailyShift[] }>
  ): Promise<void> {
    const rows = entries.flatMap(({ resourceId, shifts }) =>
      flattenShiftsForWrite(resourceId, shifts, !dailyShiftOmitTimes)
    );
    if (rows.length === 0) return;

    const hasTimes = rows.some((row) => row.start_time || row.end_time);

    // Un RPC antiguo ignora start_time/end_time; no usarlo si hay horario que persistir.
    if (dailyShiftWriteMode === 'rpc' && !hasTimes) {
      const { error: rpcError } = await (supabase as any).rpc('upsert_daily_shifts', { p_shifts: rows });
      if (!rpcError) return;
      if (!isMissingRpc(rpcError)) {
        console.error('❌ Error al guardar turnos (RPC):', rpcError);
        throw rpcError;
      }
      dailyShiftWriteMode = 'upsert';
    } else if (hasTimes) {
      dailyShiftWriteMode = dailyShiftWriteMode === 'rpc' ? 'upsert' : dailyShiftWriteMode;
    }

    if (dailyShiftWriteMode !== 'replace') {
      try {
        const upserted = await upsertDailyShiftRows(dailyShiftOmitTimes ? stripTimes(rows) : rows);
        if (upserted) {
          dailyShiftWriteMode = 'upsert';
          return;
        }
        dailyShiftWriteMode = 'replace';
      } catch (error) {
        if (!dailyShiftOmitTimes && isMissingTimeColumns(error)) {
          dailyShiftOmitTimes = true;
          await this.upsertDailyShiftsBatch(entries);
          return;
        }
        if (isMissingOnConflictConstraint(error)) {
          dailyShiftWriteMode = 'replace';
        } else {
          console.error('❌ Error al guardar turnos (upsert):', error);
          throw error;
        }
      }
    }

    await mapWithConcurrency(
      entries.filter((entry) => entry.shifts.length > 0),
      SHIFT_WRITE_CONCURRENCY,
      async ({ resourceId, shifts }) => {
        try {
          await replaceDailyShiftsForResource(resourceId, shifts);
        } catch (error) {
          console.error(`❌ Error al guardar turnos para recurso ${resourceId}:`, error);
          throw error;
        }
      }
    );
  },

  async upsertDailyShift(resourceId: string, shift: DailyShift): Promise<void> {
    await this.upsertDailyShiftsBatch([{ resourceId, shifts: [shift] }]);
  },

  async getMaintenanceRecords(resourceId: string): Promise<MaintenanceRecord[]> {
    try {
      const { data, error } = await supabase
        .from('maintenance_records')
        .select('*, maintenance_images(*)')
        .eq('resource_id', resourceId)
        .order('date', { ascending: false });
      
      if (error) throw error;
      return mapMaintenanceFromDB(data || []);
    } catch (error: any) {
      if (error?.name === 'NetworkError' || error?.message?.includes('Failed to fetch') || error?.message?.includes('ERR_FAILED')) {
        console.warn(`⚠️ Error de red al obtener registros de mantenimiento para ${resourceId}`);
        return [];
      }
      console.error('Error al obtener registros de mantenimiento:', error);
      return [];
    }
  },

  // Obtener historial de contratos para un recurso
  async getContractHistory(resourceId: string): Promise<any[]> {
    try {
      const { contractService } = await import('./contractService');
      return await contractService.getContractHistory(resourceId);
    } catch (error: any) {
      // Si es un error de red, no loguear como error crítico
      if (error?.name === 'NetworkError' || error?.message?.includes('Failed to fetch') || error?.message?.includes('ERR_FAILED')) {
        console.warn(`⚠️ Error de red al obtener historial de contratos para ${resourceId}:`, error.message);
      } else {
        console.error('Error al obtener historial de contratos:', error);
      }
      return [];
    }
  },

  async getZoneAssignments(resourceId: string): Promise<string[]> {
    try {
      const { data, error } = await supabase
        .from('resource_zone_assignments')
        .select('zone_id, zones(name)')
        .eq('resource_id', resourceId);

      if (error) throw error;

      const fromEmbed = (data || [])
        .map((item: any) => item.zones?.name)
        .filter((n: unknown): n is string => typeof n === 'string' && n.length > 0);

      if (fromEmbed.length > 0) {
        return fromEmbed;
      }

      const zoneIds = (data || [])
        .map((row: any) => row.zone_id)
        .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

      if (zoneIds.length === 0) return [];

      const { data: zoneRows, error: zoneErr } = await supabase
        .from('zones')
        .select('name')
        .in('id', zoneIds);

      if (zoneErr) throw zoneErr;
      return zoneRows?.map((z: { name: string }) => z.name) || [];
    } catch (error: any) {
      if (error?.name === 'NetworkError' || error?.message?.includes('Failed to fetch') || error?.message?.includes('ERR_FAILED')) {
        console.warn(`⚠️ Error de red al obtener asignaciones de zonas para ${resourceId}`);
        return [];
      }
      console.error('Error al obtener asignaciones de zonas:', error);
      return [];
    }
  },

  async createZoneAssignments(resourceId: string, zoneNames: string[]): Promise<void> {
    if (zoneNames.length === 0) return;

    const uniqueRequested = [...new Set(zoneNames.map((z) => z.trim()).filter(Boolean))];
    if (uniqueRequested.length === 0) return;

    const { data: resource, error: resourceError } = await supabase
      .from('resources')
      .select('unit_id')
      .eq('id', resourceId)
      .single();

    if (resourceError) throw resourceError;

    const { data: allZones, error: zonesError } = await supabase
      .from('zones')
      .select('id, name')
      .eq('unit_id', resource.unit_id);

    if (zonesError) throw zonesError;

    const zonesList = allZones || [];
    const normalize = (s: string) => s.trim().toLocaleLowerCase('es');

    const matchedIds: string[] = [];
    const unmatched: string[] = [];

    for (const requested of uniqueRequested) {
      const n = normalize(requested);
      const found = zonesList.find((z) => normalize(z.name) === n);
      if (found) {
        matchedIds.push(found.id);
      } else {
        unmatched.push(requested);
      }
    }

    if (unmatched.length > 0) {
      const available = zonesList.map((z) => z.name).join(', ') || '(ninguna)';
      throw new Error(
        `No se encontraron zonas para: ${unmatched.join(', ')}. Zonas de la unidad: ${available}`
      );
    }

    const uniqueIds = [...new Set(matchedIds)];

    const { error } = await supabase.from('resource_zone_assignments').insert(
      uniqueIds.map((zone_id) => ({
        resource_id: resourceId,
        zone_id,
      }))
    );

    if (error) throw error;
  },
};

// ============================================
// FUNCIONES DE TRANSFORMACIÓN
// ============================================

async function alignPersonnelSalaries<T extends { id: string; type?: string; monthlySalary?: number }>(
  resources: T[]
): Promise<T[]> {
  if (!resources.some((resource) => resource.type === ResourceType.PERSONNEL)) return resources;
  const { salaryIncrementsService } = await import('./salaryIncrementsService');
  return salaryIncrementsService.alignPersonnelSalaries(resources);
}

function transformResourceFromDB(
  data: any,
  trainings: Training[] = [],
  assets: AssignedAsset[] = [],
  shifts: DailyShift[] = [],
  maintenance: MaintenanceRecord[] = [],
  zoneNames: string[] = []
): Resource {
  return {
    id: data.id,
    name: data.name,
    type: data.type as ResourceType,
    quantity: Number(data.quantity || 1),
    unitOfMeasure: data.unit_of_measure,
    status: data.status,
    assignedZones: zoneNames,
    assignedShift: data.assigned_shift,
    compliancePercentage: data.compliance_percentage ? Number(data.compliance_percentage) : undefined,
    lastRestock: data.last_restock,
    nextMaintenance: data.next_maintenance,
    image: data.image,
    externalId: data.external_id,
    lastSync: data.last_sync,
    inboundSourceData: data.inbound_source_data ?? undefined,
    trainings,
    assignedAssets: assets,
    workSchedule: shifts,
    maintenanceHistory: maintenance,
    // Nuevos campos para personal
    dni: data.dni,
    localidad: data.localidad || undefined,
    phone: data.phone || undefined,
    email: data.email || undefined,
    puesto: data.puesto,
    birthDate: normalizeDateFromDB(data.birth_date),
    isShared: data.is_shared ?? false, // Por defecto false (único)
    // Normalizar fechas para evitar problemas de timezone
    startDate: normalizeDateFromDB(data.start_date),
    endDate: normalizeDateFromDB(data.end_date),
    // endDate es solo para monitoreo, NO cambia automáticamente el estado
    // El estado se cambia manualmente mediante el proceso de cese
    personnelStatus: (() => {
      // Usar el valor de la BD directamente, sin lógica automática basada en endDate
      return (data.personnel_status as 'activo' | 'cesado' | 'archivado') || (data.type === 'Personal' ? 'activo' : undefined);
    })(),
    // archived solo se cambia manualmente mediante el proceso de cese/archivo
    archived: data.archived || false,
    terminationReason: data.termination_reason || undefined,
    terminationDetail: data.termination_detail || undefined,
    // Campos de capacitación
    inTraining: data.in_training || false,
    trainingStartDate: normalizeDateFromDB(data.training_start_date),
    contractGenerated: data.contract_generated || false,
    // Campos de salario (0 es un monto válido; no tratarlo como vacío)
    monthlySalary:
      data.monthly_salary !== null && data.monthly_salary !== undefined
        ? Number(data.monthly_salary)
        : undefined,
    workConditionAmount:
      data.work_condition_amount !== null && data.work_condition_amount !== undefined
        ? Number(data.work_condition_amount)
        : undefined,
    workDays: Array.isArray(data.work_days) ? data.work_days.filter(Boolean) : undefined,
    entryTime: data.entry_time || undefined,
    exitTime: data.exit_time || undefined,
    jornadaType: data.jornada_type || undefined,
    laborRegime: data.labor_regime || undefined,
    mobilityBonus:
      data.mobility_bonus !== null && data.mobility_bonus !== undefined
        ? Number(data.mobility_bonus)
        : undefined,
    familyAllowance:
      data.family_allowance === true
        ? true
        : data.family_allowance === false
          ? false
          : undefined,
    unitId: data.unit_id || undefined,
    employerCompanyCode:
      data.employer_company_code !== null && data.employer_company_code !== undefined
        ? Number(data.employer_company_code)
        : undefined,
    rehiredFromResourceId: data.rehired_from_resource_id || undefined,
    rehireReason: data.rehire_reason || undefined,
  };
}

// Función helper para normalizar fechas desde la BD (evita problemas de timezone)
function normalizeDateFromDB(dateValue: any): string | undefined {
  if (!dateValue) return undefined;
  
  // Si es un string, extraer solo la parte de la fecha (YYYY-MM-DD)
  if (typeof dateValue === 'string') {
    return dateValue.split('T')[0].split(' ')[0];
  } else if (dateValue instanceof Date) {
    // Si es un objeto Date, usar UTC para evitar problemas de zona horaria
    const year = dateValue.getUTCFullYear();
    const month = String(dateValue.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dateValue.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  
  return undefined;
}

// Función helper para normalizar fechas antes de guardar en la BD
function normalizeDateToDB(dateValue: any): string | null | undefined {
  if (dateValue === null || dateValue === undefined) return null; // null elimina el campo en BD
  if (!dateValue) return null;
  
  // Si es un string, extraer solo la parte de la fecha (YYYY-MM-DD)
  if (typeof dateValue === 'string') {
    return dateValue.split('T')[0].split(' ')[0];
  } else if (dateValue instanceof Date) {
    // Si es un objeto Date, convertir a YYYY-MM-DD usando hora local
    const year = dateValue.getFullYear();
    const month = String(dateValue.getMonth() + 1).padStart(2, '0');
    const day = String(dateValue.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  
  return undefined;
}

function mapTrainingsFromDB(rows: any[]): Training[] {
  return rows.map(t => ({
    id: t.id,
    topic: t.topic,
    date: t.date,
    status: t.status as 'Completado' | 'Programado' | 'Vencido',
    score: t.score,
    certificateUrl: t.certificate_url,
  }));
}

function normalizeAssignedAssetType(value: unknown): AssignedAsset['type'] {
  const key = String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (key === 'epp') return 'EPP';
  if (key === 'uniforme') return 'Uniforme';
  if (key === 'tecnologia' || key === 'tecnologico') return 'Tecnologia';
  if (key === 'herramienta') return 'Herramienta';
  return 'Otro';
}

function mapAssetsFromDB(rows: any[]): AssignedAsset[] {
  return rows.map(a => ({
    id: a.id,
    name: a.name,
    type: normalizeAssignedAssetType(a.type),
    dateAssigned: a.date_assigned,
    serialNumber: a.serial_number,
    phoneNumber: a.phone_number,
    notes: a.notes,
    constancyCode: a.constancy_code || undefined,
    constancyGeneratedAt: a.constancy_generated_at || undefined,
    standardAssetId: a.standard_asset_id || undefined,
  }));
}

function normalizeShiftDate(value: any): string {
  if (!value) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, '0');
    const day = String(value.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).split('T')[0].split(' ')[0].slice(0, 10);
}

function normalizeShiftType(value: unknown): DailyShift['type'] | '' {
  const raw = String(value || '').trim();
  const key = raw.toLowerCase();
  if (key === 'day' || key === 'dia' || key === 'día') return 'Day';
  if (key === 'afternoon' || key === 'tarde') return 'Afternoon';
  if (key === 'night' || key === 'noche' || key === 'nocturno') return 'Night';
  if (key === 'off' || key === 'descanso') return 'OFF';
  if (key === 'vacation' || key === 'vac' || key === 'vacaciones') return 'Vacation';
  if (key === 'sick' || key === 'descanso medico' || key === 'descanso médico') return 'Sick';
  return raw as DailyShift['type'];
}

function mapShiftsFromDB(rows: any[]): DailyShift[] {
  const byDate = new Map<string, DailyShift>();
  const rank = (type: string) => (type === 'Vacation' ? 3 : type === 'Sick' ? 2 : type === 'OFF' ? 0 : 1);
  for (const s of rows) {
    const startTime = normalizeShiftTime(s.start_time);
    const endTime = normalizeShiftTime(s.end_time);
    const hours = Number(s.hours);
    const type = normalizeShiftType(s.type);
    const date = normalizeShiftDate(s.date);
    if (!date || !type) continue;
    const next: DailyShift = {
      date,
      type,
      hours,
      startTime,
      endTime,
      hasCoverage: type === 'Vacation' ? hours > 0 : undefined,
    };
    const previous = byDate.get(date);
    if (!previous || rank(type) >= rank(previous.type)) {
      byDate.set(date, next);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function mapMaintenanceFromDB(rows: any[]): MaintenanceRecord[] {
  return rows.map((m) => {
    const images = m.maintenance_images?.map((img: any) => img.image_url) || [];
    return {
      id: m.id,
      date: m.date,
      type: m.type as any,
      description: m.description,
      technician: m.technician,
      cost: m.cost ? Number(m.cost) : undefined,
      status: m.status as 'Realizado' | 'Programado',
      nextScheduledDate: m.next_scheduled_date,
      images,
    };
  });
}

function groupByResourceId<T extends { resource_id?: string }>(
  rows: T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.resource_id;
    if (!id) continue;
    const list = map.get(id);
    if (list) list.push(row);
    else map.set(id, [row]);
  }
  return map;
}

async function fetchInChunks<T>(
  ids: string[],
  chunkSize: number,
  fetcher: (chunkIds: string[]) => Promise<T[]>
): Promise<T[]> {
  if (ids.length === 0) return [];
  const results: T[] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const rows = await fetcher(chunk);
    results.push(...rows);
  }
  return results;
}

const POSTGREST_PAGE_SIZE = 1000;
const SHIFT_UPSERT_BATCH = 500;
const SHIFT_WRITE_CONCURRENCY = 6;

async function fetchAllPaged<T>(
  fetcher: (from: number, to: number) => Promise<T[]>
): Promise<T[]> {
  const results: T[] = [];
  let from = 0;
  while (true) {
    const page = await fetcher(from, from + POSTGREST_PAGE_SIZE - 1);
    results.push(...page);
    if (page.length < POSTGREST_PAGE_SIZE) break;
    from += POSTGREST_PAGE_SIZE;
  }
  return results;
}

type DailyShiftRow = {
  resource_id: string;
  date: string;
  type: string;
  hours: number;
  start_time?: string | null;
  end_time?: string | null;
};

function flattenShiftsForWrite(resourceId: string, shifts: DailyShift[], includeTimes = true): DailyShiftRow[] {
  const uniqueShifts = [...new Map(shifts.map((shift) => [shift.date, shift])).values()];
  return uniqueShifts.map((shift) => {
    const uncoveredVacation = shift.type === 'Vacation' && !isVacationWithCoverage(shift);
    const row: DailyShiftRow = {
      resource_id: resourceId,
      date: normalizeShiftDate(shift.date),
      type: shift.type,
      hours: uncoveredVacation ? 0 : Number(shift.hours || 0),
    };
    if (includeTimes) {
      if (uncoveredVacation) {
        row.start_time = null;
        row.end_time = null;
      } else {
        const startTime = normalizeShiftTime(shift.startTime);
        const endTime = normalizeShiftTime(shift.endTime);
        row.start_time = startTime || null;
        row.end_time = endTime || null;
      }
    }
    return row;
  });
}

function isMissingTimeColumns(error: any): boolean {
  const msg = `${error?.message || ''} ${error?.details || ''}`.toLowerCase();
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    ((msg.includes('start_time') || msg.includes('end_time')) && (msg.includes('column') || msg.includes('schema cache')))
  );
}

function isMissingRpc(error: any): boolean {
  const msg = `${error?.message || ''}`.toLowerCase();
  return error?.code === 'PGRST202' || msg.includes('could not find the function') || msg.includes('schema cache');
}

function isMissingOnConflictConstraint(error: any): boolean {
  const msg = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`.toLowerCase();
  return (
    error?.code === '42P10' ||
    msg.includes('on conflict') ||
    msg.includes('no unique or exclusion constraint')
  );
}

let dailyShiftWriteMode: 'rpc' | 'upsert' | 'replace' = 'rpc';
let dailyShiftOmitTimes = false;

function stripTimes(rows: DailyShiftRow[]): DailyShiftRow[] {
  return rows.map(({ start_time, end_time, ...row }) => row);
}

async function insertDailyShiftRows(rows: DailyShiftRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += SHIFT_UPSERT_BATCH) {
    const chunk = rows.slice(i, i + SHIFT_UPSERT_BATCH);
    const { error } = await supabase.from('daily_shifts').insert(chunk);
    if (error) throw error;
  }
}

async function upsertDailyShiftRows(rows: DailyShiftRow[]): Promise<boolean> {
  for (let i = 0; i < rows.length; i += SHIFT_UPSERT_BATCH) {
    const chunk = rows.slice(i, i + SHIFT_UPSERT_BATCH);
    const { error } = await supabase.from('daily_shifts').upsert(chunk, {
      onConflict: 'resource_id,date',
    });
    if (error) {
      if (isMissingOnConflictConstraint(error)) return false;
      throw error;
    }
  }
  return true;
}

async function replaceDailyShiftsForResource(resourceId: string, shifts: DailyShift[]): Promise<void> {
  const rows = flattenShiftsForWrite(resourceId, shifts, !dailyShiftOmitTimes);
  if (rows.length === 0) return;

  const { error: deleteError } = await supabase
    .from('daily_shifts')
    .delete()
    .eq('resource_id', resourceId)
    .in('date', rows.map((row) => row.date));

  if (deleteError) throw deleteError;
  try {
    await insertDailyShiftRows(rows);
  } catch (error) {
    if (!dailyShiftOmitTimes && isMissingTimeColumns(error)) {
      dailyShiftOmitTimes = true;
      await insertDailyShiftRows(stripTimes(rows));
      return;
    }
    throw error;
  }
}

type RelatedDataMaps = {
  trainingsById: Map<string, Training[]>;
  assetsById: Map<string, AssignedAsset[]>;
  shiftsById: Map<string, DailyShift[]>;
  maintenanceById: Map<string, MaintenanceRecord[]>;
  zonesById: Map<string, string[]>;
  contractsById: Map<string, any[]>;
};

/**
 * Carga datos relacionados de muchos recursos en pocas consultas (.in),
 * en lugar de 6 requests por recurso (causa típica de ERR_CONNECTION_CLOSED).
 */
type RelatedLoadOptions = {
  includeContracts?: boolean;
  includeAssets?: boolean;
  includeShifts?: 'none' | 'today' | 'window' | 'all';
  includeTrainings?: boolean;
  includeMaintenance?: boolean;
  includeZoneAssignments?: boolean;
  /** Calendario y padrón: sin certificados, sin fotos de mantenimiento y sin histórico largo. */
  recentOnly?: boolean;
};

async function loadRelatedDataBatched(
  resourceIds: string[],
  options: RelatedLoadOptions = {}
): Promise<RelatedDataMaps> {
  const empty: RelatedDataMaps = {
    trainingsById: new Map(),
    assetsById: new Map(),
    shiftsById: new Map(),
    maintenanceById: new Map(),
    zonesById: new Map(),
    contractsById: new Map(),
  };

  if (resourceIds.length === 0) return empty;

  const CHUNK = 80;
  const includeContracts = options.includeContracts !== false;
  const includeAssets = options.includeAssets !== false;
  const includeShifts = options.includeShifts ?? 'all';
  const includeTrainings = options.includeTrainings !== false;
  const includeMaintenance = options.includeMaintenance !== false;
  const includeZoneAssignments = options.includeZoneAssignments !== false;

  const safeFetch = async <T>(label: string, fn: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await fn();
    } catch (error: any) {
      console.warn(`⚠️ Error de red al cargar ${label} en lote:`, error?.message || error);
      return [];
    }
  };

  const [trainingRows, assetRows, shiftRows, maintenanceRows, zoneRows, contractRows] = await Promise.all([
    includeTrainings
      ? safeFetch('capacitaciones', () =>
          fetchInChunks(resourceIds, CHUNK, async (ids) => {
            let query = supabase
              .from('trainings')
              .select(options.recentOnly ? TRAINING_LIST_COLUMNS : 'id, resource_id, topic, date, status, score, certificate_url')
              .in('resource_id', ids);
            if (options.recentOnly) {
              query = query.or(`date.gte.${isoShiftDays(-45)},status.eq.Programado`);
            }
            const { data, error } = await query.order('date', { ascending: false });
            if (error) throw error;
            return data || [];
          })
        )
      : Promise.resolve([] as any[]),
    includeAssets
      ? safeFetch('activos', () =>
          fetchInChunks(resourceIds, CHUNK, async (ids) => {
            const { data, error } = await supabase
              .from('assigned_assets')
              .select('*')
              .in('resource_id', ids)
              .order('date_assigned', { ascending: false });
            if (error) throw error;
            return data || [];
          })
        )
      : Promise.resolve([] as any[]),
    includeShifts === 'none'
      ? Promise.resolve([] as any[])
      : safeFetch('turnos', () =>
          fetchInChunks(resourceIds, CHUNK, async (ids) =>
            fetchAllPaged(async (from, to) => {
              let query = supabase
                .from('daily_shifts')
                .select(DAILY_SHIFT_COLUMNS)
                .in('resource_id', ids);
              if (includeShifts === 'today') {
                query = query.eq('date', todayLocalISODate());
              } else if (includeShifts === 'window') {
                query = query.gte('date', isoShiftDays(-21)).lte('date', isoShiftDays(35));
              } else {
                query = query.gte('date', isoShiftDays(-120)).lte('date', isoShiftDays(90));
              }
              const { data, error } = await query
                .order('resource_id', { ascending: true })
                .order('date', { ascending: true })
                .range(from, to);
              if (error) throw error;
              return data || [];
            })
          )
        ),
    includeMaintenance
      ? safeFetch('mantenimiento', () =>
          fetchInChunks(resourceIds, CHUNK, async (ids) => {
            let query = supabase
              .from('maintenance_records')
              .select(options.recentOnly ? MAINTENANCE_LIST_COLUMNS : `${MAINTENANCE_LIST_COLUMNS}, maintenance_images(image_url)`)
              .in('resource_id', ids);
            if (options.recentOnly) query = query.gte('date', isoShiftDays(-45));
            const { data, error } = await query.order('date', { ascending: false });
            if (error) throw error;
            return data || [];
          })
        )
      : Promise.resolve([] as any[]),
    includeZoneAssignments
      ? safeFetch('zonas', () =>
          fetchInChunks(resourceIds, CHUNK, async (ids) => {
            const { data, error } = await supabase
              .from('resource_zone_assignments')
              .select('resource_id, zone_id, zones(name)')
              .in('resource_id', ids);
            if (error) throw error;
            return data || [];
          })
        )
      : Promise.resolve([] as any[]),
    includeContracts
      ? safeFetch('contratos', () =>
          fetchInChunks(resourceIds, CHUNK, async (ids) => {
            const { data, error } = await supabase
              .from('contract_history')
              .select('*')
              .in('resource_id', ids)
              .order('contract_number', { ascending: true });
            if (error) throw error;
            return data || [];
          })
        )
      : Promise.resolve([] as any[]),
  ]);

  const trainingsGrouped = groupByResourceId(trainingRows);
  const assetsGrouped = groupByResourceId(assetRows);
  const shiftsGrouped = groupByResourceId(shiftRows);
  const maintenanceGrouped = groupByResourceId(maintenanceRows);
  const contractsGrouped = groupByResourceId(contractRows);

  const trainingsById = new Map<string, Training[]>();
  for (const [id, rows] of trainingsGrouped) {
    trainingsById.set(id, mapTrainingsFromDB(rows));
  }

  const assetsById = new Map<string, AssignedAsset[]>();
  for (const [id, rows] of assetsGrouped) {
    assetsById.set(id, mapAssetsFromDB(rows));
  }

  const shiftsById = new Map<string, DailyShift[]>();
  for (const [id, rows] of shiftsGrouped) {
    shiftsById.set(id, mapShiftsFromDB(rows));
  }

  const maintenanceById = new Map<string, MaintenanceRecord[]>();
  for (const [id, rows] of maintenanceGrouped) {
    maintenanceById.set(id, mapMaintenanceFromDB(rows));
  }

  const zonesById = new Map<string, string[]>();
  for (const row of zoneRows as any[]) {
    const resourceId = row.resource_id as string;
    const zoneName = row.zones?.name as string | undefined;
    if (!resourceId || !zoneName) continue;
    const list = zonesById.get(resourceId) || [];
    list.push(zoneName);
    zonesById.set(resourceId, list);
  }

  // Fallback: si el embed de zones falló, resolver nombres por zone_id
  const missingZoneResourceIds = (zoneRows as any[])
    .filter((r) => r.resource_id && r.zone_id && !r.zones?.name)
    .map((r) => r.zone_id as string);
  if (missingZoneResourceIds.length > 0) {
    const uniqueZoneIds = [...new Set(missingZoneResourceIds)];
    try {
      const { data: zoneNameRows } = await supabase
        .from('zones')
        .select('id, name')
        .in('id', uniqueZoneIds);
      const nameById = new Map((zoneNameRows || []).map((z: any) => [z.id, z.name]));
      for (const row of zoneRows as any[]) {
        if (row.zones?.name || !row.resource_id || !row.zone_id) continue;
        const name = nameById.get(row.zone_id);
        if (!name) continue;
        const list = zonesById.get(row.resource_id) || [];
        list.push(name);
        zonesById.set(row.resource_id, list);
      }
    } catch {
      // ignorar; zonas quedan vacías para esos recursos
    }
  }

  const contractsById = new Map<string, any[]>();
  for (const [id, rows] of contractsGrouped) {
    contractsById.set(id, rows.map(mapContractFromDB));
  }

  return {
    trainingsById,
    assetsById,
    shiftsById,
    maintenanceById,
    zonesById,
    contractsById,
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  });

  await Promise.all(workers);
  return results;
}

function transformResourceToDB(resource: Partial<Resource>, unitId?: string): any {
  const result: any = {};
  const setIfDefined = (key: string, value: any) => {
    if (value !== undefined) {
      result[key] = value;
    }
  };

  setIfDefined('name', resource.name);
  setIfDefined('type', resource.type);
  setIfDefined('quantity', resource.quantity);
  setIfDefined('unit_of_measure', resource.unitOfMeasure);
  setIfDefined('status', resource.status);
  setIfDefined('assigned_shift', resource.assignedShift);
  setIfDefined('compliance_percentage', resource.compliancePercentage);
  setIfDefined('last_restock', resource.lastRestock);
  setIfDefined('next_maintenance', resource.nextMaintenance);
  // No persistir null para image: las recargas antiguas pueden traer image=null y
  // borrar accidentalmente una foto ya subida cuando se actualiza la unidad completa.
  // Para quitar una foto explícitamente se usa string vacío.
  if (resource.image !== undefined && resource.image !== null) {
    result.image = resource.image;
  }
  setIfDefined('external_id', resource.externalId);
  setIfDefined('last_sync', resource.lastSync);
  setIfDefined('inbound_source_data', resource.inboundSourceData);

  // Solo incluir unit_id si se proporciona (para actualizaciones que cambian de unidad)
  if (unitId !== undefined) {
    result.unit_id = unitId;
  }

  // Incluir nuevos campos de personal si están presentes
  // Procesar campos de personal si el tipo es PERSONNEL o si hay campos de personal presentes
  // (esto permite actualizaciones parciales sin requerir el type)
  const hasPersonnelFields = resource.type === ResourceType.PERSONNEL || 
                             resource.personnelStatus !== undefined ||
                             resource.dni !== undefined ||
                             resource.localidad !== undefined ||
                             resource.phone !== undefined ||
                             resource.email !== undefined ||
                             resource.puesto !== undefined ||
                             resource.archived !== undefined ||
                             resource.terminationReason !== undefined ||
                             resource.terminationDetail !== undefined ||
                             resource.endDate !== undefined ||
                             resource.startDate !== undefined ||
                             resource.monthlySalary !== undefined ||
                             resource.workConditionAmount !== undefined ||
                             resource.workDays !== undefined ||
                             resource.entryTime !== undefined ||
                             resource.exitTime !== undefined ||
                             resource.jornadaType !== undefined ||
                             resource.laborRegime !== undefined ||
                             resource.mobilityBonus !== undefined ||
                             resource.familyAllowance !== undefined ||
                             resource.rehiredFromResourceId !== undefined ||
                             resource.rehireReason !== undefined ||
                             resource.employerCompanyCode !== undefined;
  
  if (hasPersonnelFields) {
    if (resource.dni !== undefined) result.dni = resource.dni;
    if (resource.localidad !== undefined) result.localidad = resource.localidad;
    if (resource.phone !== undefined) result.phone = resource.phone;
    if (resource.email !== undefined) result.email = resource.email;
    if (resource.puesto !== undefined) result.puesto = resource.puesto;
    if (resource.birthDate !== undefined) result.birth_date = normalizeDateToDB(resource.birthDate);
    if (resource.isShared !== undefined) result.is_shared = resource.isShared;
    // Normalizar fechas antes de guardar para evitar problemas de timezone
    // endDate es solo referencial, NO debe archivar automáticamente
    if (resource.startDate !== undefined) result.start_date = normalizeDateToDB(resource.startDate);
    if (resource.endDate !== undefined) {
      // Si endDate es null, establecerlo explícitamente para eliminar la fecha de fin
      result.end_date = normalizeDateToDB(resource.endDate);
    }
    if (resource.personnelStatus !== undefined) result.personnel_status = resource.personnelStatus;
    if (resource.archived !== undefined) result.archived = resource.archived;
    if (resource.terminationReason !== undefined) {
      result.termination_reason = resource.terminationReason?.trim() || null;
    }
    if (resource.terminationDetail !== undefined) {
      result.termination_detail = resource.terminationDetail?.trim().slice(0, 1000) || null;
    }
    // Campos de capacitación
    if (resource.inTraining !== undefined) result.in_training = resource.inTraining;
    if (resource.trainingStartDate !== undefined) result.training_start_date = normalizeDateToDB(resource.trainingStartDate);
    if (resource.contractGenerated !== undefined) result.contract_generated = resource.contractGenerated;
    // Campos de salario
    if (resource.monthlySalary !== undefined) result.monthly_salary = resource.monthlySalary;
    if (resource.workConditionAmount !== undefined) result.work_condition_amount = resource.workConditionAmount;
    if (resource.workDays !== undefined) result.work_days = resource.workDays;
    if (resource.entryTime !== undefined) result.entry_time = resource.entryTime || null;
    if (resource.exitTime !== undefined) result.exit_time = resource.exitTime || null;
    if (resource.jornadaType !== undefined) result.jornada_type = resource.jornadaType || null;
    if (resource.laborRegime !== undefined) result.labor_regime = resource.laborRegime || null;
    if (resource.mobilityBonus !== undefined) result.mobility_bonus = resource.mobilityBonus;
    if (resource.familyAllowance !== undefined) {
      result.family_allowance =
        resource.familyAllowance === true
          ? true
          : resource.familyAllowance === false
            ? false
            : null;
    }
    if (resource.rehiredFromResourceId !== undefined) {
      result.rehired_from_resource_id = resource.rehiredFromResourceId || null;
    }
    if (resource.rehireReason !== undefined) {
      result.rehire_reason = resource.rehireReason?.trim() || null;
    }
    if (resource.employerCompanyCode !== undefined) {
      result.employer_company_code = resource.employerCompanyCode;
    }
  }

  return result;
}

