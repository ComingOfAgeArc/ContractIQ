import fs from 'node:fs';
import path from 'node:path';
import { extractPages } from '../services/pdfService.js';
import { chunkPages } from '../services/chunkService.js';

export const SAMPLES = path.resolve(import.meta.dirname, '../../samples');

export async function sampleChunks(name) {
  const { pages } = await extractPages(fs.readFileSync(path.join(SAMPLES, `${name}.pdf`)));
  return chunkPages(pages);
}
