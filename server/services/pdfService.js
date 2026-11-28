import crypto from 'node:crypto';
import { PDFParse } from 'pdf-parse';

export function cleanText(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .split('\n').map((line) => line.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function looksLikePdf(buffer) {
  return Buffer.from(buffer.subarray(0, 1024)).includes('%PDF-');
}

export function hashBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function extractPages(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    const pages = result.pages.map((p) => ({ pageNumber: p.num, text: cleanText(p.text) }));
    const charCount = pages.reduce((sum, p) => sum + p.text.length, 0);
    return { pageCount: result.total, pages, charCount };
  } finally {
    await parser.destroy();
  }
}
