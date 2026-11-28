import Contract from '../models/Contract.js';
import Chunk from '../models/Chunk.js';
import { processContract, runAnalysis } from './contractService.js';
import { describeAiError, isAiError } from './geminiService.js';
import { assertTransition, describeProcessing, retryPlan, INTERRUPTED_MESSAGE, RESTART_STAGES } from './processingStatus.js';

export const AUTO_ANALYZE = !/^(off|false|0|no)$/i.test(process.env.AUTO_ANALYZE || 'on');
const CONCURRENCY = Math.min(Math.max(Number(process.env.PROCESSING_CONCURRENCY) || 2, 1), 4);

const waiting = [];
const inFlight = new Set();
let running = 0;

function saveProcessing(id, fields) {
  const $set = { 'processing.updatedAt': new Date() };
  for (const [key, value] of Object.entries(fields)) $set[`processing.${key}`] = value;
  return Contract.updateOne({ _id: id }, { $set });
}

export function failureMessage(err) {
  if (isAiError(err)) return describeAiError(err).message;
  if (err?.name === 'DocumentNotFoundError') return 'The contract was deleted while it was being processed.';
  if (/^Mongo/.test(err?.name ?? '')) return 'Database error while saving the contract. Try again.';
  return (err?.message || 'Unexpected error').slice(0, 300);
}

class StageError extends Error {
  constructor(stage, cause) {
    super(failureMessage(cause));
    this.stage = stage;
  }
}

export async function runPipeline(id, { from = 'chunking', autoAnalyze = AUTO_ANALYZE, steps = { processContract, runAnalysis } } = {}) {
  let stage = from;
  const enter = async (next, progress = null) => {
    if (next === stage && !progress) return;
    if (next !== stage) assertTransition(stage, next);
    stage = next;
    await saveProcessing(id, { stage: next, state: 'running', progress, error: null });
  };

  try {
    const contract = await Contract.findById(id);
    if (!contract) return;
    await saveProcessing(id, { stage: from, state: 'running', progress: null, error: null, finishedAt: null });

    if (from === 'chunking') {
      await steps.processContract(contract, {
        onStage: enter,
        onProgress: (done, total) => saveProcessing(id, { progress: { done, total } }),
      });
      if (contract.status !== 'embedded') {
        throw new StageError('embedding', contract.$locals.embedError ?? new Error(contract.error || 'Embeddings were not generated.'));
      }
    }

    const analyse = autoAnalyze || from === 'analyzing';
    if (analyse) {
      await enter('analyzing');
      await steps.runAnalysis(contract);
    }

    if (!(await Contract.exists({ _id: id }))) {
      await Chunk.deleteMany({ contractId: id });
      return;
    }
    assertTransition(stage, 'completed');
    await saveProcessing(id, {
      stage: 'completed',
      state: 'completed',
      progress: null,
      error: null,
      analysisSkipped: !analyse,
      finishedAt: new Date(),
    });
  } catch (err) {
    const failedStage = err instanceof StageError ? err.stage : stage;
    console.error(`Processing ${id} failed at ${failedStage}:`, err.message);
    if (!(await Contract.exists({ _id: id }).catch(() => true))) {
      await Chunk.deleteMany({ contractId: id }).catch(() => {});
      return;
    }
    await saveProcessing(id, {
      stage: failedStage,
      state: 'failed',
      progress: null,
      error: err instanceof StageError ? err.message : failureMessage(err),
      finishedAt: new Date(),
    }).catch((e) => console.error('Could not save failure state:', e.message));
  }
}

function pump() {
  while (running < CONCURRENCY && waiting.length) {
    const job = waiting.shift();
    running++;
    runPipeline(job.id, { from: job.from })
      .catch((err) => console.error('Pipeline crashed:', err))
      .finally(() => {
        running--;
        inFlight.delete(job.id);
        pump();
      });
  }
}

export function enqueue(id, { from = 'chunking' } = {}) {
  const key = String(id);
  if (inFlight.has(key)) return false;
  if (!RESTART_STAGES.includes(from)) throw new Error(`Cannot start processing from "${from}"`);
  inFlight.add(key);
  waiting.push({ id: key, from });
  pump();
  return true;
}

export const isInFlight = (id) => inFlight.has(String(id));

async function claim(id, from) {
  const now = new Date();
  return Contract.findOneAndUpdate(
    { _id: id, 'processing.state': { $nin: ['queued', 'running'] } },
    {
      $set: {
        'processing.stage': from,
        'processing.state': 'queued',
        'processing.error': null,
        'processing.progress': null,
        'processing.startedAt': now,
        'processing.updatedAt': now,
        'processing.finishedAt': null,
      },
      $inc: { 'processing.attempts': 1 },
    },
    { returnDocument: 'after', projection: 'title vendor version status error chunkCount pageCount processing' }
  ).lean();
}

export async function retry(contract) {
  const plan = retryPlan(contract);
  if (!plan.retryable) return { ok: false, status: 409, error: plan.reason };
  return start(contract._id, plan.from);
}

export async function reprocess(contract) {
  if (!contract.pageCount) return { ok: false, status: 409, error: 'No extracted text. Delete the contract and upload the PDF again.' };
  return start(contract._id, 'chunking');
}

async function start(id, from) {
  if (isInFlight(id)) return { ok: false, status: 409, error: 'This contract is already being processed.' };
  const claimed = await claim(id, from);
  if (!claimed) return { ok: false, status: 409, error: 'This contract is already being processed.' };
  enqueue(id, { from });
  return { ok: true, status: 202, contract: { ...claimed, processing: describeProcessing(claimed) } };
}

export async function recoverInterruptedJobs() {
  const { modifiedCount } = await Contract.updateMany(
    { 'processing.state': { $in: ['queued', 'running'] } },
    {
      $set: {
        'processing.state': 'failed',
        'processing.error': INTERRUPTED_MESSAGE,
        'processing.progress': null,
        'processing.finishedAt': new Date(),
        'processing.updatedAt': new Date(),
      },
    }
  );
  if (modifiedCount) console.warn(`Marked ${modifiedCount} interrupted contract(s) as failed (retry them from the UI).`);
  return modifiedCount;
}
