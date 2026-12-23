import { supabase } from './supabase';
import type { OpalosisRegistration } from '../utils/clientBillingCalc';

export interface BillingOsLineInput {
  label: string;
  amount: number;
}

export interface RegisterBillingOsInput {
  billingId: string;
  pesCode: string;
  osStartDate: string;
  osEndDate: string;
  serviceMonth: string;
  documentoMaker: string;
  documentKind: string;
  workGroup: string;
  businessLine: string;
  opaloCompany: string;
  positionLabel: string;
  signedTotal: number;
  unitName: string;
  periodMonth: string;
  /** Una línea de costo por liquidación. Si hay más de una, la orden se arma con esas líneas. */
  lines?: BillingOsLineInput[];
  observation?: string;
  /** PDF de la liquidación en Base64, sin el prefijo data:. */
  documentoPdf?: string;
}

function messageFrom(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const record = data as Record<string, unknown>;
  const error = String(record.error || '').trim();
  const detail = String(record.detail || '').trim();
  if (error && detail && !error.includes(detail)) return `${error} ${detail}`.slice(0, 700);
  return error;
}

export async function attachBillingServiceOrderPdf(numeroOrdenServicio: string, documentoPdf: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('billing-opalosis-os', {
    body: { action: 'attach-os-pdf', numeroOrdenServicio, documentoPdf },
  });
  const fromBody = messageFrom(data);
  if (error || data?.ok === false) {
    throw new Error(fromBody || error?.message || 'OpaloSis no adjuntó el PDF de sustento.');
  }
}

export async function registerBillingServiceOrder(input: RegisterBillingOsInput): Promise<OpalosisRegistration> {
  const { data, error } = await supabase.functions.invoke('billing-opalosis-os', {
    body: { action: 'register-os', ...input },
  });
  const fromBody = messageFrom(data);
  if (error || data?.ok === false) {
    let detail = fromBody;
    const context = error?.context as Response | undefined;
    if (!detail && context && typeof context.json === 'function') {
      try {
        detail = messageFrom(await context.clone().json());
      } catch {
        try {
          detail = (await context.clone().text()).trim().slice(0, 600);
        } catch {
          detail = '';
        }
      }
    }
    const raw = detail || error?.message || '';
    const missingFunction = /failed to send a request|cors|failed to fetch|not_found|404/i.test(raw);
    throw new Error(
      missingFunction
        ? 'No se pudo llamar a OpaloSis: la función billing-opalosis-os no está desplegada en Supabase. La liquidación sigue en borrador.'
        : raw || 'OpaloSis no registró la orden. La liquidación sigue en borrador.'
    );
  }
  const registration = data?.registration as OpalosisRegistration | undefined;
  if (!registration?.ordenServicioId || !registration.numeroOrdenServicio) {
    throw new Error('OpaloSis no devolvió el número de la orden. La liquidación sigue en borrador.');
  }
  return registration;
}
