
const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, forty_five: 45, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

const CITATION_MARKER = /\[S\d+\]/gi;

function normalizeNumber(raw) {
  let n = raw;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n)) n = n.replace(/,/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(n) && n.split('.').length > 2) n = n.replace(/\./g, '');
  if (n.includes('.')) n = n.replace(/0+$/, '').replace(/\.$/, '');
  return n.replace(/^0+(?=\d)/, '');
}

export function extractNumbers(text = '') {
  const plain = text.replace(CITATION_MARKER, ' ');
  return [...new Set([...plain.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => normalizeNumber(m[0].replace(/[.,]$/, ''))))];
}

export function evidenceNumbers(text = '') {
  const found = new Set(extractNumbers(text));
  const words = text.toLowerCase().replace(/forty[\s-]five/g, 'forty_five').match(/[a-z_]+/g) ?? [];
  for (const w of words) if (NUMBER_WORDS[w] != null) found.add(String(NUMBER_WORDS[w]));
  return found;
}

export function unsupportedNumbers(claim, evidenceTexts) {
  const available = evidenceNumbers(evidenceTexts.join('\n'));
  return extractNumbers(claim).filter((n) => !available.has(n));
}

export function splitStatements(answer = '') {
  const out = [];
  answer.split(/\n+/).forEach((line, paragraph) => {
    const body = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    if (!body) return;
    const parts = body.split(/(?<=[.!?](?:\s*\[S\d+\])*)\s+(?=[A-Z("“])/);
    for (const text of parts) if (text.trim()) out.push({ text: text.trim(), paragraph });
  });
  return out;
}

const SAYS_MISSING = /\b(not (stated|specified|mentioned|found|covered|addressed|included)|does not (say|state|specify|mention|contain|include|cover)|do not (say|state|specify|mention|contain|include|cover)|no (information|mention|clause|provision)|could not find|is silent)\b/i;

export function needsCitation(text) {
  const plain = text.replace(CITATION_MARKER, '').trim();
  if (!plain || plain.endsWith(':')) return false;
  if (SAYS_MISSING.test(plain)) return false;
  const words = plain.split(/\s+/).length;
  return words >= 5 || extractNumbers(plain).length > 0;
}

export function sourceEvidence(source) {
  return [
    source.text,
    source.contractTitle,
    source.vendor,
    source.version,
    source.sectionNumber,
    source.sectionTitle,
    source.pageStart != null && `page ${source.pageStart}`,
    source.pageEnd != null && `page ${source.pageEnd}`,
  ].filter(Boolean).join('\n');
}

export function checkStatements(answer, sources) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const statements = splitStatements(answer).map((s) => ({
    ...s,
    ids: [...new Set([...s.text.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]).filter((id) => byId.has(id)))],
  }));

  return statements.map((s, i) => {
    let ids = s.ids;
    let inherited = false;
    if (!ids.length) {
      const later = statements.slice(i + 1).find((x) => x.paragraph === s.paragraph && x.ids.length);
      if (later) {
        ids = later.ids;
        inherited = true;
      }
    }
    const text = s.text.replace(CITATION_MARKER, '').replace(/\s+([.,;:])/g, '$1').trim();
    const required = needsCitation(text);
    return {
      text,
      citations: ids,
      inherited,
      needsCitation: required,
      uncited: required && !ids.length,
      unsupportedValues: ids.length ? unsupportedNumbers(text, ids.map((id) => sourceEvidence(byId.get(id)))) : [],
    };
  });
}
