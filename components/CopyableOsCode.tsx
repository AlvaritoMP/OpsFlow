import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** Código de orden de OpaloSis: un clic lo copia completo. */
export function CopyableOsCode(props: {
  value: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    const value = props.value.trim();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={(event) => void copy(event)}
      title={`Copiar orden ${props.value}`}
      className={`inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-xs font-medium text-indigo-950 hover:bg-indigo-100 ${props.className || ''}`}
    >
      <span className="select-all">{props.value}</span>
      {copied ? <Check size={12} className="shrink-0 text-emerald-700" /> : <Copy size={12} className="shrink-0 text-indigo-500" />}
      {copied ? <span className="font-sans text-[10px] font-medium text-emerald-700">Copiado</span> : null}
    </button>
  );
}
