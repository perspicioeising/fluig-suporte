import { randomUUID } from "node:crypto";
import * as z from "zod";

/**
 * Corpo multipart/form-data do API Tester. O navegador manda a especificação como JSON (campos de
 * texto e um arquivo em base64); o servidor monta o corpo binário e o cabeçalho com o boundary.
 */

/** Tamanho máximo do arquivo (antes do base64). O limite da plataforma para o corpo da requisição é ~4,5 MB. */
export const MAX_MULTIPART_FILE_BYTES = 3_000_000;

export const MultipartSpecSchema = z.object({
  fields: z
    .array(z.object({ name: z.string().trim().min(1).max(200), value: z.string().max(10_000) }))
    .max(30),
  file: z
    .object({
      field: z.string().trim().min(1).max(200),
      fileName: z.string().trim().min(1).max(255),
      contentType: z.string().trim().max(200).optional(),
      base64: z.string(),
    })
    .nullable()
    .optional(),
});
export type MultipartSpec = z.infer<typeof MultipartSpecSchema>;

export function parseMultipartSpec(raw: string | undefined): { ok: true; spec: MultipartSpec } | { ok: false; error: string } {
  if (!raw || !raw.trim()) return { ok: false, error: "Adicione ao menos um campo ou um arquivo ao corpo multipart." };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: "O corpo multipart está inválido. Reabra o editor de campos." };
  }
  const parsed = MultipartSpecSchema.safeParse(json);
  if (!parsed.success) return { ok: false, error: "O corpo multipart tem campos inválidos." };
  const { fields, file } = parsed.data;
  if (fields.length === 0 && !file) return { ok: false, error: "Adicione ao menos um campo ou um arquivo ao corpo multipart." };
  return { ok: true, spec: parsed.data };
}

/** Remove aspas e quebras de linha de nomes que vão para os cabeçalhos das partes (evita injeção de cabeçalho). */
const headerSafe = (s: string) => s.replace(/["\r\n\\]/g, "_");

export function buildMultipart(spec: MultipartSpec): { ok: true; contentType: string; body: Buffer; summary: string } | { ok: false; error: string } {
  const boundary = `----FluigStudio${randomUUID().replaceAll("-", "")}`;
  const parts: Buffer[] = [];
  const crlf = "\r\n";

  for (const f of spec.fields) {
    parts.push(
      Buffer.from(`--${boundary}${crlf}Content-Disposition: form-data; name="${headerSafe(f.name)}"${crlf}${crlf}${f.value}${crlf}`, "utf8"),
    );
  }

  let fileSummary = "";
  if (spec.file) {
    const content = Buffer.from(spec.file.base64, "base64");
    if (content.length === 0) return { ok: false, error: "O arquivo selecionado está vazio." };
    if (content.length > MAX_MULTIPART_FILE_BYTES) {
      return { ok: false, error: `O arquivo passa do limite de ${(MAX_MULTIPART_FILE_BYTES / 1_000_000).toFixed(0)} MB.` };
    }
    const type = (spec.file.contentType || "application/octet-stream").replace(/[\r\n]/g, "");
    parts.push(
      Buffer.from(
        `--${boundary}${crlf}Content-Disposition: form-data; name="${headerSafe(spec.file.field)}"; filename="${headerSafe(spec.file.fileName)}"${crlf}Content-Type: ${type}${crlf}${crlf}`,
        "utf8",
      ),
      content,
      Buffer.from(crlf, "utf8"),
    );
    fileSummary = `; arquivo ${spec.file.fileName} (${content.length} bytes)`;
  }
  parts.push(Buffer.from(`--${boundary}--${crlf}`, "utf8"));

  return {
    ok: true,
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
    summary: `[multipart] campos: ${spec.fields.map((f) => f.name).join(", ") || "nenhum"}${fileSummary}`,
  };
}
