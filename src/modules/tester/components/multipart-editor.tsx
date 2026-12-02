"use client";

import { useState } from "react";
import { FileUp, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Field = { name: string; value: string };
type FileSpec = { field: string; fileName: string; contentType?: string; base64: string };
type Spec = { fields: Field[]; file: FileSpec | null };

/** Mesmo limite do servidor (src/modules/tester/multipart.ts), repetido aqui para não importar código de servidor. */
const MAX_FILE_BYTES = 3_000_000;

const inputClass = "rounded-lg bg-surface px-2.5 py-1.5 text-sm placeholder:text-muted ring-1 ring-border transition focus:ring-2 focus:ring-accent focus:outline-none";

function read(value: string): Spec {
  try {
    const o = JSON.parse(value) as Partial<Spec>;
    return { fields: Array.isArray(o.fields) ? o.fields : [], file: o.file ?? null };
  } catch {
    return { fields: [], file: null };
  }
}

async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const sizeLabel = (base64: string) => {
  const bytes = Math.floor((base64.length * 3) / 4);
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

/**
 * Editor do corpo multipart/form-data: campos de texto e um arquivo. O valor é um JSON
 * (`{ fields, file }`) que o servidor transforma no corpo binário. O arquivo só passa pelo servidor
 * na hora de executar; não é guardado no histórico nem em coleções.
 */
export function MultipartEditor({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const spec = read(value);
  const [error, setError] = useState<string | null>(null);

  const commit = (next: Spec) => onChange(JSON.stringify(next));

  async function pick(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setError(`O arquivo tem ${(f.size / 1024 / 1024).toFixed(1)} MB. O limite é ${MAX_FILE_BYTES / 1_000_000} MB.`);
      return;
    }
    setError(null);
    commit({
      ...spec,
      file: { field: spec.file?.field || "file", fileName: f.name, contentType: f.type || "application/octet-stream", base64: await toBase64(f) },
    });
  }

  return (
    <div className="space-y-3 rounded-lg bg-surface-2/50 p-3">
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted">Campos de texto</p>
        {spec.fields.map((f, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              aria-label={`Nome do campo ${i + 1}`}
              value={f.name}
              onChange={(e) => commit({ ...spec, fields: spec.fields.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
              placeholder="nome"
              className={cn(inputClass, "w-40")}
            />
            <input
              aria-label={`Valor do campo ${i + 1}`}
              value={f.value}
              onChange={(e) => commit({ ...spec, fields: spec.fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })}
              placeholder="valor"
              className={cn(inputClass, "min-w-0 flex-1")}
            />
            <button
              type="button"
              onClick={() => commit({ ...spec, fields: spec.fields.filter((_, j) => j !== i) })}
              aria-label={`Remover campo ${i + 1}`}
              className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => commit({ ...spec, fields: [...spec.fields, { name: "", value: "" }] })}
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
        >
          <Plus className="size-3.5" aria-hidden />
          Adicionar campo
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted">Arquivo</p>
        {spec.file ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-2 px-2.5 py-1.5 text-sm">
              <FileUp className="size-4 text-accent" aria-hidden />
              {spec.file.fileName}
              <span className="text-xs text-muted">{sizeLabel(spec.file.base64)}</span>
            </span>
            <input
              aria-label="Nome do campo do arquivo"
              value={spec.file.field}
              onChange={(e) => commit({ ...spec, file: { ...spec.file!, field: e.target.value } })}
              placeholder="campo (ex.: file)"
              className={cn(inputClass, "w-40")}
            />
            <button
              type="button"
              onClick={() => commit({ ...spec, file: null })}
              aria-label="Remover arquivo"
              className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ) : (
          <label className="cursor-pointer inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50">
            <FileUp className="size-4" aria-hidden />
            Selecionar arquivo
            <input type="file" className="sr-only" onChange={(e) => void pick(e.target.files)} />
          </label>
        )}
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <p className="text-xs text-muted">
          Limite de {MAX_FILE_BYTES / 1_000_000} MB. O arquivo é enviado ao ambiente na hora da execução e não é salvo no
          histórico nem em coleções.
        </p>
      </div>
    </div>
  );
}
