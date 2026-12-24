import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { CopyableOsCode } from './CopyableOsCode';
import {
  BillingNoteKind,
  BillingNoteStatus,
  ClientBillingNote,
  ClientBillingRecord,
  ClientBillingRun,
  SavedBillingCalc,
  buildSavedCalcs,
  calcLiquidationCode,
  calcOptionLabel,
  calcRunCode,
  defaultComparisonBase,
} from '../services/clientBillingService';
import {
  defaultAdjustmentDescription,
  formatBillingDateTime,
  formatPeriodLabel,
  pen,
  snapshotFromSavedTotals,
  subtractBillingSnapshots,
  suggestedNoteKind,
} from '../utils/clientBillingCalc';

const fieldClass = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 disabled:bg-slate-50';

export function BillingRunCompare(props: {
  records: ClientBillingRecord[];
  runs: ClientBillingRun[];
  notes: ClientBillingNote[];
  notesError: string | null;
  canEdit: boolean;
  busy: boolean;
  showForm: boolean;
  presetSourceId?: string;
  contextUnitId?: string;
  unsavedWarning?: boolean;
  onSave: (input: { source: SavedBillingCalc; base: SavedBillingCalc; noteKind: BillingNoteKind; itemDescription: string }) => void;
  onIssue: (id: string) => void;
  onReopen: (id: string) => void;
  onVoid: (id: string) => void;
  onExportPdf: (id: string) => void;
  onExportExcel: (id: string) => void;
  onAttachPdf: (id: string) => void;
  onOpenBilling: (id: string) => void;
}) {
  const calcs = useMemo(() => buildSavedCalcs(props.records, props.runs), [props.records, props.runs]);
  const calcsRef = useRef(calcs);
  calcsRef.current = calcs;
  const [sourceId, setSourceId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [kind, setKind] = useState<BillingNoteKind>('debit');
  const [description, setDescription] = useState('');
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const [kindTouched, setKindTouched] = useState(false);
  const [sameUnitOnly, setSameUnitOnly] = useState(Boolean(props.contextUnitId));
  const [showVoidNotes, setShowVoidNotes] = useState(false);

  useEffect(() => {
    if (!props.presetSourceId) return;
    const list = calcsRef.current;
    const sourceKey = list.find((calc) => calc.billingId === props.presetSourceId && calc.version === 'current')?.id || '';
    setSourceId(sourceKey);
    setBaseId(sourceKey ? defaultComparisonBase(list, sourceKey) : '');
    setDescriptionTouched(false);
    setKindTouched(false);
  }, [props.presetSourceId]);

  const source = calcs.find((calc) => calc.id === sourceId) || null;
  const base = calcs.find((calc) => calc.id === baseId) || null;
  const diff = useMemo(() => {
    if (!source || !base || source.id === base.id) return null;
    return subtractBillingSnapshots(snapshotFromSavedTotals(source), snapshotFromSavedTotals(base));
  }, [source, base]);

  useEffect(() => {
    if (!source || !base || descriptionTouched) return;
    setDescription(defaultAdjustmentDescription(source, base));
  }, [source, base, descriptionTouched]);

  useEffect(() => {
    if (!diff || kindTouched) return;
    const suggested = suggestedNoteKind(diff.signedGrand);
    if (suggested) setKind(suggested);
  }, [diff, kindTouched]);

  const visibleCalcs = calcs.filter((calc) => {
    if (sameUnitOnly && props.contextUnitId && calc.unitId !== props.contextUnitId && calc.id !== sourceId && calc.id !== baseId) return false;
    return true;
  });

  const visibleNotes = props.notes.filter((note) => {
    if (note.status === 'issued') return false;
    if (!showVoidNotes && note.status === 'void') return false;
    if (props.contextUnitId && note.unitId && note.unitId !== props.contextUnitId && note.sourceBillingId !== props.presetSourceId && note.baseBillingId !== props.presetSourceId) {
      return false;
    }
    return true;
  });

  const groups = groupCalcs(visibleCalcs);
  const zero = !!diff && diff.absoluteGrand < 0.005;
  const canCreate = props.canEdit && !!source && !!base && !!diff && !zero && !props.busy;

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 space-y-4">
      <div>
        <h2 className="font-semibold text-slate-900 flex items-center gap-2">
          <ArrowLeftRight size={18} /> Corrida entre cálculos
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Resta un cálculo guardado de otro, incluidas las liquidaciones históricas. Cada liquidación se identifica por su código LIQ; una corrida anterior, además, por su código COR. Puede abrir la liquidación desde aquí. La diferencia del total sin IGV se convierte en el ítem de una nota de crédito o de débito. Mientras la nota está en borrador o reabierta, permanece en esta lista. Al emitir la OS, pasa al listado de liquidaciones.
        </p>
      </div>

      {props.notesError && <p className="text-sm text-red-700">{props.notesError}</p>}
      {props.unsavedWarning && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Hay cambios sin guardar. La resta usa el último cálculo guardado de esta liquidación.
        </p>
      )}

      {props.showForm && (
        <div className="space-y-3">
          {calcs.length < 2 ? (
            <p className="text-sm text-slate-500">Guarde al menos dos cálculos para poder restarlos.</p>
          ) : (
            <>
              {props.contextUnitId && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={sameUnitOnly} onChange={(event) => setSameUnitOnly(event.target.checked)} />
                  Mostrar solo esta unidad
                </label>
              )}
              <div className="grid lg:grid-cols-2 gap-3">
                <label className="text-sm text-slate-600">
                  Cálculo
                  <select
                    className={fieldClass}
                    value={sourceId}
                    onChange={(event) => {
                      const next = event.target.value;
                      setSourceId(next);
                      setDescriptionTouched(false);
                      setKindTouched(false);
                      if (!baseId || baseId === next) setBaseId(defaultComparisonBase(calcs, next));
                    }}
                  >
                    <option value="">Seleccione el cálculo</option>
                    {groups.map((group) => (
                      <optgroup key={group.key} label={group.label}>
                        {group.calcs.map((calc) => (
                          <option key={calc.id} value={calc.id} disabled={calc.id === baseId}>
                            {calcOptionLabel(calc)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-slate-600">
                  Restar este cálculo
                  <select
                    className={fieldClass}
                    value={baseId}
                    onChange={(event) => {
                      setBaseId(event.target.value);
                      setDescriptionTouched(false);
                      setKindTouched(false);
                    }}
                  >
                    <option value="">Seleccione el cálculo a restar</option>
                    {groups.map((group) => (
                      <optgroup key={`base-${group.key}`} label={group.label}>
                        {group.calcs.map((calc) => (
                          <option key={calc.id} value={calc.id} disabled={calc.id === sourceId}>
                            {calcOptionLabel(calc)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </div>

              {(source || base) && (
                <div className="grid lg:grid-cols-2 gap-3">
                  <CalcIdentity
                    title="Cálculo elegido"
                    calc={source}
                    onOpen={source ? () => props.onOpenBilling(source.billingId) : undefined}
                  />
                  <CalcIdentity
                    title="Cálculo a restar"
                    calc={base}
                    onOpen={base ? () => props.onOpenBilling(base.billingId) : undefined}
                  />
                </div>
              )}

              {diff && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <p className="px-3 py-2 text-xs text-slate-600 bg-slate-50 border-b border-slate-100">
                    Cálculo {sideMark(source)} menos {sideMark(base)}
                  </p>
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500 text-left">
                      <tr>
                        <th className="px-3 py-2 font-medium">Concepto</th>
                        <th className="px-3 py-2 font-medium text-right">{sideMark(source)}</th>
                        <th className="px-3 py-2 font-medium text-right">{sideMark(base)}</th>
                        <th className="px-3 py-2 font-medium text-right">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diff.lines.map((line) => {
                        const emphasis = line.key === 'grand';
                        const reference = line.key === 'igv' || line.key === 'withIgv';
                        return (
                          <tr key={line.key} className={emphasis ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-700'}>
                            <td className="px-3 py-2 border-t border-slate-100">
                              {line.label}
                              {reference ? <span className="block text-[11px] font-normal text-slate-400">Referencia. No entra en el ítem.</span> : null}
                            </td>
                            <td className="px-3 py-2 border-t border-slate-100 text-right">{pen(line.source)}</td>
                            <td className="px-3 py-2 border-t border-slate-100 text-right">{pen(line.base)}</td>
                            <td className={`px-3 py-2 border-t border-slate-100 text-right ${line.difference < 0 ? 'text-emerald-700' : line.difference > 0 ? 'text-amber-800' : ''}`}>
                              {pen(line.difference)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {diff && !zero && (
                <p className="text-sm text-slate-600">
                  {diff.signedGrand > 0
                    ? `El cálculo elegido es mayor por ${pen(diff.signedGrand)}. Lo habitual es una nota de débito, porque el cliente pagaría más.`
                    : `El cálculo elegido es menor por ${pen(diff.absoluteGrand)}. Lo habitual es una nota de crédito, porque el cliente pagaría menos.`}
                </p>
              )}
              {zero && <p className="text-sm text-slate-500">Los dos cálculos dan el mismo total sin IGV. No hay un ítem que crear.</p>}

              <div className="flex flex-wrap gap-4 text-sm text-slate-800">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="note-kind"
                    checked={kind === 'credit'}
                    onChange={() => {
                      setKind('credit');
                      setKindTouched(true);
                    }}
                  />
                  Nota de crédito
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="note-kind"
                    checked={kind === 'debit'}
                    onChange={() => {
                      setKind('debit');
                      setKindTouched(true);
                    }}
                  />
                  Nota de débito
                </label>
              </div>
              <p className="text-xs text-slate-500">
                {kind === 'credit' ? 'La nota de crédito reduce lo facturado al cliente.' : 'La nota de débito aumenta lo facturado al cliente.'} El ítem queda por {diff ? pen(diff.absoluteGrand) : pen(0)}, sin IGV.
              </p>
              <label className="text-sm text-slate-600 block">
                Descripción del ítem
                <input
                  className={fieldClass}
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setDescriptionTouched(true);
                  }}
                />
              </label>
              {props.canEdit && (
                <button
                  type="button"
                  disabled={!canCreate}
                  onClick={() => {
                    if (!source || !base) return;
                    props.onSave({ source, base, noteKind: kind, itemDescription: description });
                  }}
                  className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-60"
                >
                  Crear ítem de {kind === 'credit' ? 'nota de crédito' : 'nota de débito'}
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">Notas en armado</h3>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={showVoidNotes} onChange={(event) => setShowVoidNotes(event.target.checked)} />
            Ver anuladas
          </label>
        </div>
        {visibleNotes.length === 0 ? (
          <p className="text-sm text-slate-500">No hay notas en borrador. Las emitidas están en el listado de liquidaciones.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">Nota</th>
                  <th className="px-3 py-2 font-medium">Cálculos</th>
                  <th className="px-3 py-2 font-medium">Ítem</th>
                  <th className="px-3 py-2 font-medium text-right">Monto</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                  <th className="px-3 py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {visibleNotes.map((note) => (
                  <tr key={note.id} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-800">{note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito'}</div>
                      {note.code ? (
                        <div className="mt-1">
                          <CopyableOsCode value={note.code} label="código" tone="code" />
                        </div>
                      ) : null}
                      <div className="text-xs text-slate-500">{note.unitName}</div>
                      <div className="text-xs text-slate-500">{formatBillingDateTime(note.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-600">
                      <NoteSide
                        caption="Cálculo"
                        side={noteSide(note, 'source', props.records, props.runs)}
                        onOpen={note.sourceBillingId ? () => props.onOpenBilling(note.sourceBillingId!) : undefined}
                      />
                      <div className="mt-2">
                        <NoteSide
                          caption="Menos"
                          side={noteSide(note, 'base', props.records, props.runs)}
                          onOpen={note.baseBillingId ? () => props.onOpenBilling(note.baseBillingId!) : undefined}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {note.itemDescription}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900">{pen(note.amount)}</td>
                    <td className="px-3 py-2">
                      <NoteStatus status={note.status} />
                      {note.opalosisRegistration?.numeroOrdenServicio ? (
                        <div className="mt-1">
                          <CopyableOsCode value={note.opalosisRegistration.numeroOrdenServicio} />
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {note.opalosisRegistration.pdfAttached ? 'PDF de sustento adjunto' : 'PDF de sustento pendiente'}
                          </div>
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={props.busy}
                        onClick={() => props.onExportPdf(note.id)}
                        title="Descarga el PDF de sustento: la resta, las OS y el detalle de cada cálculo"
                        className="text-slate-700 text-xs font-medium mr-2 disabled:opacity-60"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        disabled={props.busy}
                        onClick={() => props.onExportExcel(note.id)}
                        title="Descarga el Excel de sustento: la resta, las OS y el detalle de cada cálculo"
                        className="text-slate-700 text-xs font-medium mr-2 disabled:opacity-60"
                      >
                        Excel
                      </button>
                      {props.canEdit && note.status === 'draft' && (
                        <button
                          type="button"
                          disabled={props.busy}
                          onClick={() => props.onIssue(note.id)}
                          title="Crea la orden en OpaloSis y cierra la nota"
                          className="text-blue-700 text-xs font-medium mr-2 disabled:opacity-60"
                        >
                          Emitir
                        </button>
                      )}
                      {props.canEdit && note.opalosisRegistration?.numeroOrdenServicio && note.opalosisRegistration.pdfAttached !== true && (
                        <button
                          type="button"
                          disabled={props.busy}
                          onClick={() => props.onAttachPdf(note.id)}
                          title="Vuelve a enviar el PDF de sustento a la orden en OpaloSis"
                          className="text-blue-700 text-xs font-medium mr-2 disabled:opacity-60"
                        >
                          Adjuntar PDF
                        </button>
                      )}
                      {props.canEdit && note.status === 'issued' && (
                        <button
                          type="button"
                          disabled={props.busy}
                          onClick={() => {
                            const order = note.opalosisRegistration?.numeroOrdenServicio;
                            if (
                              order &&
                              !window.confirm(
                                `Reabrir deja la nota en borrador. La orden ${order} sigue en OpaloSis; ahí se anula a mano. ¿Reabrir?`
                              )
                            ) {
                              return;
                            }
                            props.onReopen(note.id);
                          }}
                          className="text-amber-800 text-xs font-medium mr-2 disabled:opacity-60"
                        >
                          Reabrir
                        </button>
                      )}
                      {props.canEdit && note.status !== 'void' && (
                        <button
                          type="button"
                          disabled={props.busy}
                          onClick={() => {
                            const order = note.opalosisRegistration?.numeroOrdenServicio;
                            const message = order
                              ? `¿Anular esta nota? El ítem dejará de estar vigente. La orden ${order} sigue en OpaloSis; ahí se anula a mano.`
                              : '¿Anular esta nota? El ítem dejará de estar vigente.';
                            if (window.confirm(message)) props.onVoid(note.id);
                          }}
                          className="text-red-600 text-xs font-medium disabled:opacity-60"
                        >
                          Anular
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function CalcIdentity(props: { title: string; calc: SavedBillingCalc | null; onOpen?: () => void }) {
  if (!props.calc) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
        {props.title}: todavía no eligió un cálculo.
      </div>
    );
  }
  const calc = props.calc;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 space-y-1">
      <p className="text-xs font-medium text-slate-500">{props.title}</p>
      <div className="flex flex-wrap items-center gap-1">
        {calcLiquidationCode(calc) ? <CopyableOsCode value={calcLiquidationCode(calc)} label="código" tone="code" /> : null}
        {calcRunCode(calc) ? <CopyableOsCode value={calcRunCode(calc)} label="código" tone="code" /> : null}
      </div>
      <p className="font-medium text-slate-900">{calcLiquidationCode(calc) || calc.title || calc.unitName}</p>
      <p className="text-slate-600">{calc.title || calc.unitName}</p>
      <p>{calc.clientName} · {calc.unitName} · {formatPeriodLabel(calc.periodMonth)}</p>
      <p>
        {calc.version === 'current' ? 'Cálculo vigente' : 'Corrida anterior'} · {formatBillingDateTime(calc.savedAt)}
        {calc.savedByName ? ` · ${calc.savedByName}` : ''}
      </p>
      <p>
        {pen(calc.grandTotal)}
        {calc.osNumber ? ` · OS ${calc.osNumber}` : ''}
        {calc.historical ? ' · histórica' : ''}
      </p>
      {props.onOpen && (
        <button type="button" onClick={props.onOpen} className="text-blue-700 text-xs font-medium">
          Abrir esta liquidación
        </button>
      )}
    </div>
  );
}

function groupCalcs(calcs: SavedBillingCalc[]): { key: string; label: string; calcs: SavedBillingCalc[] }[] {
  const groups: { key: string; label: string; calcs: SavedBillingCalc[] }[] = [];
  calcs.forEach((calc) => {
    const key = calc.billingId || calc.id;
    const current = groups.find((group) => group.key === key);
    if (current) current.calcs.push(calc);
    else {
      const code = calcLiquidationCode(calc);
      groups.push({
        key,
        label: [code, calc.unitName, formatPeriodLabel(calc.periodMonth)].filter(Boolean).join(' · '),
        calcs: [calc],
      });
    }
  });
  return groups;
}

function sideMark(calc: SavedBillingCalc | null): string {
  if (!calc) return '—';
  return [calcLiquidationCode(calc), calcRunCode(calc)].filter(Boolean).join(' · ') || calc.title || calc.unitName;
}

function noteSide(
  note: ClientBillingNote,
  role: 'source' | 'base',
  records: ClientBillingRecord[],
  runs: ClientBillingRun[]
): { liquidationCode: string; runCode: string; title: string; detail: string; fallback: string } {
  const billingId = role === 'source' ? note.sourceBillingId : note.baseBillingId;
  const runId = role === 'source' ? note.sourceRunId : note.baseRunId;
  const record = records.find((item) => item.id === billingId);
  const run = runs.find((item) => item.id === runId);
  const period = record?.periodMonth || run?.periodMonth || '';
  return {
    liquidationCode: record?.code || '',
    runCode: run?.code || '',
    title: record?.title || run?.title || '',
    detail: [record?.unitName || run?.unitName || note.unitName, period ? formatPeriodLabel(period) : ''].filter(Boolean).join(' · '),
    fallback: role === 'source' ? note.sourceLabel : note.baseLabel,
  };
}

function NoteSide(props: {
  caption: string;
  side: { liquidationCode: string; runCode: string; title: string; detail: string; fallback: string };
  onOpen?: () => void;
}) {
  const coded = props.side.liquidationCode || props.side.runCode;
  return (
    <div>
      <p className="font-medium text-slate-700">{props.caption}</p>
      {coded ? (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {props.side.liquidationCode ? <CopyableOsCode value={props.side.liquidationCode} label="código" tone="code" /> : null}
          {props.side.runCode ? <CopyableOsCode value={props.side.runCode} label="código" tone="code" /> : null}
        </div>
      ) : (
        <p className="mt-1">{props.side.fallback}</p>
      )}
      {props.side.detail ? <p className="mt-1">{props.side.detail}</p> : null}
      {coded && props.side.title ? <p className="text-slate-500">{props.side.title}</p> : null}
      {props.onOpen && (
        <button type="button" className="text-blue-700 font-medium" onClick={props.onOpen}>
          Abrir liquidación
        </button>
      )}
    </div>
  );
}

function NoteStatus({ status }: { status: BillingNoteStatus }) {
  const styles = {
    draft: 'bg-slate-100 text-slate-700',
    issued: 'bg-emerald-100 text-emerald-800',
    void: 'bg-red-100 text-red-700',
  }[status];
  const label = { draft: 'Borrador', issued: 'Emitida', void: 'Anulada' }[status];
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${styles}`}>{label}</span>;
}
