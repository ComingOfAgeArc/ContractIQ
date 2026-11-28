import Contract from '../models/Contract.js';
import Chunk from '../models/Chunk.js';
import { extractPages, hashBuffer, looksLikePdf } from './pdfService.js';
import { chunkPages } from './chunkService.js';
import { embedDocuments, documentInput } from './embeddingService.js';
import { analyzeContract } from './analysisService.js';
import { generateSummary } from './summaryService.js';

const MIN_CHARS = 200;
const MAX_META_LENGTH = 120;

export async function processContract(contract, { onStage, onProgress } = {}) {
  await onStage?.('chunking');
  const drafts = chunkPages(contract.pages);
  if (!drafts.length) throw new Error('No text could be split into chunks.');

  const label = `${contract.title} (${contract.vendor} ${contract.version})`;
  let vectors = null;
  let error = null;
  await onStage?.('embedding', { done: 0, total: drafts.length });
  try {
    vectors = await embedDocuments(drafts.map((d) => documentInput(label, d.text)), { onProgress });
  } catch (err) {
    error = `Embedding failed: ${err.message}`;
    contract.$locals.embedError = err;
    console.error(error);
  }

  if (vectors) await onStage?.('indexing');
  await Chunk.deleteMany({ contractId: contract._id });
  await Chunk.insertMany(
    drafts.map((d, i) => ({
      ...d,
      contractId: contract._id,
      vendor: contract.vendor,
      version: contract.version,
      embedding: vectors?.[i],
    }))
  );

  contract.chunkCount = drafts.length;
  contract.analysis = null;
  contract.executiveSummary = null;
  contract.status = vectors ? 'embedded' : 'chunked';
  contract.error = error ?? undefined;
  await contract.save();
  return contract;
}

export async function runAnalysis(contract) {
  contract.analysis = await analyzeContract(contract);
  contract.executiveSummary = null;
  if (contract.status === 'embedded') contract.status = 'analyzed';
  if (contract.processing?.state === 'failed' && contract.processing.stage === 'analyzing') {
    contract.processing.stage = 'completed';
    contract.processing.state = 'completed';
    contract.processing.error = undefined;
    contract.processing.finishedAt = new Date();
  }
  contract.markModified('analysis');
  contract.markModified('executiveSummary');
  await contract.save();
  return contract;
}

export async function runSummary(contract) {
  contract.executiveSummary = await generateSummary(contract);
  contract.markModified('executiveSummary');
  await contract.save();
  return contract;
}

export function getChunks(contractId) {
  return Chunk.find({ contractId }).select('-embedding').sort({ chunkIndex: 1 });
}

const metaText = (value) => (typeof value === 'string' ? value.trim().slice(0, MAX_META_LENGTH) : '');

export async function createContractFromPdf(file, meta = {}) {
  if (!file.buffer?.length) return { ok: false, error: 'The file is empty.' };
  if (!looksLikePdf(file.buffer)) return { ok: false, error: 'Not a valid PDF file (missing PDF header).' };

  const fileHash = hashBuffer(file.buffer);
  const existing = await Contract.findOne({ fileHash }).select('_id title').lean();
  if (existing) {
    return {
      ok: false,
      error: `Duplicate: this exact PDF is already uploaded as "${existing.title}".`,
      duplicateOf: existing,
    };
  }

  let extracted;
  try {
    extracted = await extractPages(file.buffer);
  } catch (err) {
    return { ok: false, error: `Could not read PDF: ${err.message}` };
  }

  if (extracted.charCount < MIN_CHARS) {
    return { ok: false, error: 'No selectable text found (scanned PDF?). OCR is not supported.' };
  }

  meta = meta && typeof meta === 'object' ? meta : {};
  const baseName = file.originalname.replace(/\.pdf$/i, '').slice(0, MAX_META_LENGTH);
  const now = new Date();
  const contract = await Contract.create({
    title: metaText(meta.title) || baseName,
    vendor: metaText(meta.vendor) || baseName,
    version: metaText(meta.version) || 'v1',
    originalName: file.originalname,
    fileSize: file.size,
    fileHash,
    ...extracted,
    status: 'parsed',
    processing: { stage: 'chunking', state: 'queued', attempts: 1, startedAt: now, updatedAt: now },
  });

  return { ok: true, contract };
}

export function listContracts() {
  return Contract.find().select('-pages -analysis -executiveSummary').sort({ createdAt: -1 });
}

export function getContract(id) {
  return Contract.findById(id);
}

export function getStatuses(ids) {
  return Contract.find({ _id: { $in: ids } })
    .select('title vendor version status error chunkCount pageCount processing updatedAt')
    .lean();
}

export async function deleteContract(id) {
  const contract = await Contract.findByIdAndDelete(id);
  if (contract) await Chunk.deleteMany({ contractId: id });
  return contract;
}
