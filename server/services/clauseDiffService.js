import { diffWords } from 'diff';

export function buildClauses(chunks) {
  const clauses = [];
  for (const chunk of [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex)) {
    const key = `${chunk.sectionNumber ?? ''}|${chunk.sectionTitle}`;
    const body = chunk.text.split('\n').slice(1).join('\n');
    const last = clauses.at(-1);
    if (last?.key === key) {
      last.body += '\n' + body;
      last.pageEnd = Math.max(last.pageEnd, chunk.pageEnd);
      last.chunkIndexes.push(chunk.chunkIndex);
    } else {
      clauses.push({
        key,
        number: chunk.sectionNumber ?? null,
        title: chunk.sectionTitle,
        body,
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        chunkIndexes: [chunk.chunkIndex],
      });
    }
  }
  return clauses;
}

const normTitle = (t) => t.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

const stripNumbering = (text) =>
  text
    .split('\n')
    .map((l) => l.replace(/^(\d+\.\d+(\.\d+)*\.?|\([a-z0-9]{1,4}\))\s+/i, ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

const words = (text) => new Set(text.toLowerCase().match(/[a-z0-9%]+/g) || []);

export function similarity(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size && !B.size) return 1;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / (A.size + B.size - shared);
}

const MIN_SIMILARITY = 0.5;

export function alignClauses(oldClauses, newClauses) {
  const pairs = [];
  const unmatchedNew = new Set(newClauses);
  const unmatchedOld = [];

  for (const o of oldClauses) {
    const match = [...unmatchedNew].find((n) => normTitle(n.title) === normTitle(o.title));
    if (match) {
      pairs.push({ old: o, new: match, matchedBy: 'title' });
      unmatchedNew.delete(match);
    } else {
      unmatchedOld.push(o);
    }
  }

  const removed = [];
  for (const o of unmatchedOld) {
    let best = null;
    let bestScore = 0;
    for (const n of unmatchedNew) {
      const score = similarity(stripNumbering(o.body), stripNumbering(n.body));
      if (score > bestScore) [best, bestScore] = [n, score];
    }
    if (best && bestScore >= MIN_SIMILARITY) {
      pairs.push({ old: o, new: best, matchedBy: 'text' });
      unmatchedNew.delete(best);
    } else {
      removed.push(o);
    }
  }

  return { pairs, removed, added: [...unmatchedNew] };
}

const NUMBER_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|forty-five|fifty|sixty|seventy-two|ninety';
const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';

const VALUE_PATTERNS = [
  {
    kind: 'duration',
    re: new RegExp(`(?:\\b(?:${NUMBER_WORDS})\\s*)?\\(?(\\d+)\\)?\\s*(business\\s+|calendar\\s+)?(day|month|year|hour|week)s?\\b`, 'gi'),
    normalize: (m) => `${m[1]} ${m[2] ? m[2].trim().toLowerCase() + ' ' : ''}${m[3].toLowerCase()}${m[1] === '1' ? '' : 's'}`,
  },
  {
    kind: 'money',
    re: /(EUR|USD|GBP|INR|€|\$|£|Rs\.?)\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/gi,
    normalize: (m) => `${m[1].toUpperCase()} ${m[2]}`,
  },
  { kind: 'percent', re: /(\d+(?:\.\d+)?)\s?%/g, normalize: (m) => `${m[1]}%` },
  { kind: 'multiple', re: /\b(\d+)x\b/gi, normalize: (m) => `${m[1]}x` },
  {
    kind: 'date',
    re: new RegExp(`\\b(\\d{1,2}\\s+(?:${MONTHS})\\s+\\d{4}|(?:${MONTHS})\\s+\\d{1,2},\\s*\\d{4})\\b`, 'gi'),
    normalize: (m) => m[1],
  },
];

export function extractValues(text) {
  const values = [];
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.;])\s+/);
  for (const sentence of sentences) {
    for (const { kind, re, normalize } of VALUE_PATTERNS) {
      for (const m of sentence.matchAll(re)) {
        values.push({ kind, value: normalize(m), context: sentence.split(' ').slice(0, 10).join(' ') });
      }
    }
  }
  return values;
}

function subtract(listA, listB) {
  const available = new Map();
  for (const v of listB) available.set(v.value, (available.get(v.value) || 0) + 1);
  return listA.filter((v) => {
    const n = available.get(v.value) || 0;
    if (n > 0) {
      available.set(v.value, n - 1);
      return false;
    }
    return true;
  });
}

export function diffValues(oldText, newText) {
  const oldValues = extractValues(oldText);
  const newValues = extractValues(newText);
  const gone = subtract(oldValues, newValues);
  const fresh = subtract(newValues, oldValues);

  const changes = [];
  const unpairedFresh = [...fresh];
  for (const g of gone) {
    const i = unpairedFresh.findIndex((f) => f.kind === g.kind);
    if (i >= 0) {
      const [f] = unpairedFresh.splice(i, 1);
      changes.push({ kind: g.kind, from: g.value, to: f.value, context: f.context });
    } else {
      changes.push({ kind: g.kind, from: g.value, to: null, context: g.context });
    }
  }
  for (const f of unpairedFresh) changes.push({ kind: f.kind, from: null, to: f.value, context: f.context });
  return changes;
}

function diffPair({ old: o, new: n, matchedBy }) {
  const oldText = stripNumbering(o.body);
  const newText = stripNumbering(n.body);
  const base = {
    title: n.title,
    oldTitle: o.title !== n.title ? o.title : undefined,
    oldSection: o.number,
    newSection: n.number,
    renumbered: o.number !== n.number,
    matchedBy,
    oldPages: [o.pageStart, o.pageEnd],
    newPages: [n.pageStart, n.pageEnd],
    oldChunkIndexes: o.chunkIndexes,
    newChunkIndexes: n.chunkIndexes,
  };

  if (oldText.toLowerCase() === newText.toLowerCase()) return { ...base, status: 'unchanged', valueChanges: [] };

  return {
    ...base,
    status: 'modified',
    similarity: Number(similarity(oldText, newText).toFixed(2)),
    wordDiff: diffWords(oldText, newText).map((p) => ({
      type: p.added ? 'added' : p.removed ? 'removed' : 'same',
      text: p.value,
    })),
    valueChanges: diffValues(oldText, newText),
    oldText,
    newText,
  };
}

export function diffVersions(oldChunks, newChunks) {
  const { pairs, removed, added } = alignClauses(buildClauses(oldChunks), buildClauses(newChunks));

  const changes = [
    ...pairs.map(diffPair),
    ...removed.map((o) => ({
      status: 'removed', title: o.title, oldSection: o.number, oldPages: [o.pageStart, o.pageEnd],
      oldChunkIndexes: o.chunkIndexes, oldText: stripNumbering(o.body), valueChanges: [],
    })),
    ...added.map((n) => ({
      status: 'added', title: n.title, newSection: n.number, newPages: [n.pageStart, n.pageEnd],
      newChunkIndexes: n.chunkIndexes, newText: stripNumbering(n.body), valueChanges: [],
    })),
  ];

  const pos = (c) => c.newChunkIndexes?.[0] ?? c.oldChunkIndexes[0] - 0.5;
  changes.sort((a, b) => pos(a) - pos(b));
  changes.forEach((c, i) => (c.id = `D${i + 1}`));

  const counts = { added: 0, removed: 0, modified: 0, unchanged: 0 };
  for (const c of changes) counts[c.status]++;
  return { counts, changes };
}
