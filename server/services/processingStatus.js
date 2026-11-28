
export const STAGES = [
  { key: 'uploaded', label: 'File uploaded', weight: 5 },
  { key: 'parsing', label: 'Extracting text from PDF', weight: 10 },
  { key: 'chunking', label: 'Splitting document into chunks', weight: 5 },
  { key: 'embedding', label: 'Generating embeddings', weight: 35 },
  { key: 'indexing', label: 'Indexing document for search', weight: 10 },
  { key: 'analyzing', label: 'Analyzing contract clauses', weight: 35 },
  { key: 'completed', label: 'Processing completed', weight: 0 },
];
export const STAGE_KEYS = STAGES.map((s) => s.key);
export const PROCESSING_STATES = ['queued', 'running', 'completed', 'failed'];

export const RESTART_STAGES = ['chunking', 'analyzing'];

export const INTERRUPTED_MESSAGE = 'Processing was interrupted because the server restarted. Click Retry to continue.';

const indexOf = (stage) => STAGE_KEYS.indexOf(stage);

export function isValidTransition(from, to) {
  const a = indexOf(from);
  const b = indexOf(to);
  if (a < 0 || b < 0) return false;
  return b > a;
}

export function assertTransition(from, to) {
  if (!isValidTransition(from, to)) throw new Error(`Invalid processing transition: ${from} → ${to}`);
}

export function legacyProcessing(contract) {
  switch (contract.status) {
    case 'analyzed':
      return { stage: 'completed', state: 'completed' };
    case 'embedded':
      return { stage: 'completed', state: 'completed', analysisSkipped: true };
    case 'chunked':
      return { stage: 'embedding', state: 'failed', error: contract.error || 'Embeddings were not generated.' };
    default:
      return { stage: 'chunking', state: 'failed', error: contract.error || 'Processing did not finish for this contract.' };
  }
}

export function retryPlan(contract, processing = contract.processing?.state ? contract.processing : legacyProcessing(contract)) {
  if (processing.state !== 'failed') return { retryable: false, reason: `Contract is ${processing.state}` };
  if (!contract.pageCount) return { retryable: false, reason: 'No extracted text. Delete the contract and upload the PDF again.' };
  if (processing.stage === 'analyzing' && ['embedded', 'analyzed'].includes(contract.status)) {
    return { retryable: true, from: 'analyzing' };
  }
  return { retryable: true, from: 'chunking' };
}

export function percentFor(processing) {
  if (processing.state === 'completed') return 100;
  const current = indexOf(processing.stage);
  let percent = STAGES.slice(0, Math.max(current, 0)).reduce((sum, s) => sum + s.weight, 0);
  const { done, total } = processing.progress ?? {};
  if (processing.state === 'running' && total > 0 && current >= 0) {
    percent += STAGES[current].weight * Math.min(done / total, 1);
  }
  return Math.min(Math.round(percent), 99);
}

export function describeProcessing(contract) {
  const p = contract.processing?.state ? contract.processing : legacyProcessing(contract);
  const current = indexOf(p.stage);
  const done = p.state === 'completed';

  const stages = STAGES.map((s, i) => {
    let status;
    if (done) status = s.key === 'analyzing' && p.analysisSkipped ? 'skipped' : 'done';
    else if (i < current) status = 'done';
    else if (i > current) status = 'pending';
    else status = p.state === 'failed' ? 'failed' : p.state === 'queued' ? 'queued' : 'active';
    return { key: s.key, label: s.label, status };
  });

  const plan = retryPlan(contract, p);
  return {
    stage: p.stage,
    state: p.state,
    label: STAGES[current]?.label ?? p.stage,
    error: p.state === 'failed' ? p.error || 'Processing failed.' : null,
    progress: p.progress?.total ? { done: p.progress.done, total: p.progress.total } : null,
    percent: percentFor(p),
    active: p.state === 'queued' || p.state === 'running',
    analysisSkipped: Boolean(p.analysisSkipped),
    retryable: plan.retryable,
    retryFrom: plan.from ?? null,
    attempts: p.attempts ?? 0,
    updatedAt: p.updatedAt ?? null,
    stages,
  };
}
