import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const MEDICAL_DIR = path.join(process.cwd(), 'uploads', 'medical-reports');
const MAX_BYTES = 5 * 1024 * 1024;

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function medicalReportPublicPath(filename: string): string {
  return `/api/uploads/medical-reports/${filename}`;
}

export async function ensureMedicalReportDir(): Promise<void> {
  await fs.mkdir(MEDICAL_DIR, { recursive: true });
}

export function parseMedicalReportDataUrl(dataUrl: string): { buffer: Buffer; ext: string; mime: string } {
  const match = /^data:((?:application\/pdf|image\/(?:jpeg|png|webp)));base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Formato inválido. Envie PDF, JPEG, PNG ou WebP.');
  }

  const mime = match[1].toLowerCase();
  if (!ALLOWED_MIME.has(mime)) {
    throw new Error('Tipo de arquivo não permitido. Use PDF, JPEG, PNG ou WebP.');
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    throw new Error('Arquivo vazio.');
  }
  if (buffer.length > MAX_BYTES) {
    throw new Error('Arquivo muito grande. Máximo 5 MB.');
  }

  const ext =
    mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { buffer, ext, mime };
}

export async function deleteMedicalReportFile(publicUrl: string | null | undefined): Promise<void> {
  if (!publicUrl) return;
  const prefix = '/api/uploads/medical-reports/';
  if (!publicUrl.startsWith(prefix)) return;
  const filename = publicUrl.slice(prefix.length);
  if (!filename || filename.includes('..')) return;
  try {
    await fs.unlink(path.join(MEDICAL_DIR, filename));
  } catch {
    // ignore missing file
  }
}

export async function saveMedicalReport(studentId: string, dataUrl: string): Promise<string> {
  await ensureMedicalReportDir();
  const { buffer, ext } = parseMedicalReportDataUrl(dataUrl);
  const filename = `${studentId}-${randomUUID()}.${ext}`;
  await fs.writeFile(path.join(MEDICAL_DIR, filename), buffer);
  return medicalReportPublicPath(filename);
}
