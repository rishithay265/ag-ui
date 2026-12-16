import type { Attachment } from "./types";
import { MAX_TEXT_CHARS } from "./attachments";

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|xml|html?|css|sql|log|ini|toml|env|sh|py|rb|go|rs|java|kt|c|h|cpp|cs|php|swift|jsx?|tsx?)$/i;
const MAX_PDF_BYTES = 2_000_000;
const MAX_EDGE = 1600;

const dataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Shrinks a photo so it fits the request: longest edge 1600px, JPEG. Small images pass through. */
async function imageDataUrl(file: File): Promise<string> {
  const passThrough = /^image\/(png|jpeg|webp|gif)$/.test(file.type) && file.size <= 350_000;
  if (passThrough) return dataUrl(file);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export type ReadResult = { attachment: Attachment } | { error: string };

/** Turns a picked file into an attachment, or says why it cannot be sent. */
export async function readAttachment(file: File): Promise<ReadResult> {
  const base = { id: `att_${crypto.randomUUID()}`, name: file.name || "pasted image", mime: file.type, size: file.size };
  try {
    if (file.type.startsWith("image/")) {
      return { attachment: { ...base, kind: "image", data: await imageDataUrl(file) } };
    }
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      if (file.size > MAX_PDF_BYTES) return { error: `${file.name} is over the 2 MB limit for PDFs.` };
      const url = await dataUrl(file);
      return {
        attachment: { ...base, mime: "application/pdf", kind: "pdf", data: url.replace(/^data:[^;]*;/, "data:application/pdf;") },
      };
    }
    if (file.type.startsWith("text/") || file.type === "application/json" || TEXT_EXT.test(file.name)) {
      return { attachment: { ...base, kind: "text", data: (await file.text()).slice(0, MAX_TEXT_CHARS) } };
    }
    if (/^(audio|video)\//.test(file.type)) {
      return { error: `${file.name}: the models here read images, PDFs and text files, not audio or video.` };
    }
    return { error: `${file.name}: this file type cannot be read. Send an image, a PDF or a text file.` };
  } catch {
    return { error: `${file.name} could not be read.` };
  }
}
