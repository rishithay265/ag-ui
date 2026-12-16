import type { Attachment } from "./types";

export const MAX_ATTACHMENTS = 6;
export const MAX_TEXT_CHARS = 50_000;
/** Base64 characters of images and PDFs allowed in one request (about 2.6 MB of files). */
export const MAX_BINARY_CHARS = 3_500_000;

const IMAGE_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const PDF_URL = /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/;

export const isBinary = (a: Attachment) => a.kind !== "text";

/** Keeps only well-formed attachments. Used on the server before storing or forwarding. */
export function sanitizeAttachments(input: unknown): Attachment[] {
  if (!Array.isArray(input)) return [];
  const out: Attachment[] = [];
  for (const raw of input.slice(0, MAX_ATTACHMENTS)) {
    if (!raw || typeof raw !== "object") continue;
    const a = raw as Record<string, unknown>;
    const data = typeof a.data === "string" ? a.data : "";
    const kind = a.kind;
    if (kind === "image" ? !IMAGE_URL.test(data) : kind === "pdf" ? !PDF_URL.test(data) : kind !== "text") continue;
    if (kind !== "text" && data.length > MAX_BINARY_CHARS) continue;
    out.push({
      id: String(a.id ?? `att_${out.length}`).slice(0, 80),
      name: String(a.name ?? "file").slice(0, 200),
      mime: String(a.mime ?? "").slice(0, 100),
      size: Number(a.size) || 0,
      kind: kind as Attachment["kind"],
      data: kind === "text" ? data.slice(0, MAX_TEXT_CHARS) : data,
    });
  }
  return out;
}

type Part =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };

/**
 * A user message in the OpenAI-compatible chat format. Text files are inlined
 * into the text; images and PDFs become content parts when the model accepts them.
 */
export function toModelContent(
  text: string,
  attachments: Attachment[],
  accepts: { image: boolean; pdf: boolean }
): string | Part[] {
  if (attachments.length === 0) return text;
  let body = text;
  const parts: Part[] = [];
  for (const a of attachments) {
    if (a.kind === "text") {
      body += `\n\n[Attached file: ${a.name}]\n${a.data}`;
    } else if (a.kind === "image" && accepts.image) {
      parts.push({ type: "image_url", image_url: { url: a.data } });
    } else if (a.kind === "pdf" && accepts.pdf) {
      parts.push({ type: "file", file: { filename: a.name, file_data: a.data } });
    } else {
      body += `\n\n[Attached ${a.kind}: ${a.name}. This model cannot read it.]`;
    }
  }
  if (parts.length === 0) return body;
  return [{ type: "text", text: body || "See the attached files." }, ...parts];
}
