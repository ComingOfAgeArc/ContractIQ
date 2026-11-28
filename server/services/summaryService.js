import { generateJson } from './geminiService.js';
import { CHAT_MODEL } from '../config/gemini.js';

const summarySchema = {
  type: 'object',
  properties: {
    overview: { type: 'string', description: '2-3 sentences: who the parties are, what the contract is for, how long it runs.' },
    keyTerms: {
      type: 'array',
      description: 'The most important concrete terms, e.g. {label:"Annual fee", value:"EUR 120,000"}',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, value: { type: 'string' } },
        required: ['label', 'value'],
      },
    },
    worthReading: {
      type: 'array',
      description: 'Up to 5 short points about terms a reader should look at closely, based on the clauses.',
      items: { type: 'string' },
    },
    notFound: {
      type: 'array',
      description: 'Clause types that were not found in the contract.',
      items: { type: 'string' },
    },
  },
  required: ['overview', 'keyTerms', 'worthReading', 'notFound'],
};

const SYSTEM_PROMPT = `You write a short executive summary of a contract for a busy reader.
Use ONLY the structured data provided (parties, dates, extracted clauses).
- Never guess or add facts that are not in the data. Copy numbers, periods and amounts exactly as written.
- keyTerms: 5 to 8 of the most decision-relevant concrete terms (term, renewal, fees, notice periods, liability cap, SLA).
- worthReading: up to 5 short points drawn from the clauses and their key values. Neutral wording: say what the contract says,
  not whether it is good or bad. No legal advice, no risk ratings, no recommendations.
- notFound: the labels of clause types marked as not found.
- Plain text only, no markdown.`;

export function buildSummaryInput(contract) {
  const a = contract.analysis;
  if (!a) throw new Error('Contract has not been analysed yet');

  return {
    title: contract.title,
    vendor: contract.vendor,
    version: contract.version,
    parties: a.parties ?? [],
    effectiveDate: a.effectiveDate ?? null,
    endDate: a.endDate ?? null,
    overview: a.summary ?? '',
    clauses: Object.values(a.clauses ?? {}).map((c) => ({
      label: c.label,
      found: Boolean(c.found),
      summary: c.found ? c.summary : '',
      keyValues: c.found ? (c.keyValues ?? []) : [],
    })),
  };
}

export async function generateSummary(contract) {
  const input = buildSummaryInput(contract);
  const raw = await generateJson({
    system: SYSTEM_PROMPT,
    prompt: `Contract data:\n\n${JSON.stringify(input, null, 2)}`,
    schema: summarySchema,
  });

  return {
    overview: raw.overview ?? '',
    keyTerms: raw.keyTerms ?? [],
    worthReading: raw.worthReading ?? [],
    notFound: raw.notFound ?? [],
    model: CHAT_MODEL,
    generatedAt: new Date(),
  };
}
