
export const MAX_CHUNK_CHARS = 2400;

const HEADING_PATTERNS = [
  { re: /^(?:section|clause)\s+(\d+(?:\.\d+)*)[.:)]?\s+(.+)$/i },
  { re: /^article\s+([ivxlcdm]+|\d+)\s*[.:\-–—)]?\s*(.+)$/i },
  { re: /^(\d{1,3})[.)]\s+([A-Z].*)$/, numbered: true },
  { re: /^()([A-Z][A-Z0-9 &,'’\-\/]{3,})$/ },
];

const SUBCLAUSE_START = /^(\d+\.\d+(?:\.\d+)*\.?\s|\([a-z0-9]{1,4}\)\s)/i;

function matchHeading(line, lastNumber) {
  if (line.length > 80 || line.split(/\s+/).length > 10 || /[.;:,]$/.test(line)) return null;

  for (const { re, numbered } of HEADING_PATTERNS) {
    const m = line.match(re);
    if (!m) continue;
    const [, number, title] = m;
    if (numbered) {
      if (Number(number) <= lastNumber) return null;
      if (title.includes('. ')) return null;
    }
    return { number: number || null, title: title.trim() };
  }
  return null;
}

function toLines(pages) {
  const lines = [];
  for (const p of pages) {
    for (const raw of p.text.split('\n')) {
      const text = raw.trim();
      lines.push({ text, page: p.pageNumber });
    }
  }
  return lines;
}

function splitIntoSections(lines) {
  const sections = [];
  let current = { number: null, title: 'Preamble', lines: [] };
  let lastNumber = 0;

  for (const line of lines) {
    const heading = line.text && matchHeading(line.text, lastNumber);
    if (heading) {
      if (current.lines.some((l) => l.text)) sections.push(current);
      current = { ...heading, headingLine: line, lines: [] };
      if (/^\d+$/.test(heading.number || '')) lastNumber = Number(heading.number);
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.some((l) => l.text)) sections.push(current);

  if (sections.length === 1 && !sections[0].headingLine) sections[0].title = 'Full text';
  return sections;
}

function toUnits(lines) {
  const units = [];
  let current = [];
  for (const line of lines) {
    const startsNew = !line.text || SUBCLAUSE_START.test(line.text);
    if (startsNew && current.length) {
      units.push(current);
      current = [];
    }
    if (line.text) current.push(line);
  }
  if (current.length) units.push(current);
  return units;
}

function splitLongUnit(unit) {
  const pieces = [];
  let piece = [];
  let size = 0;
  for (const line of unit) {
    if (size + line.text.length > MAX_CHUNK_CHARS && piece.length) {
      pieces.push(piece);
      piece = [];
      size = 0;
    }
    piece.push(line);
    size += line.text.length + 1;
  }
  if (piece.length) pieces.push(piece);
  return pieces;
}

function packUnits(units) {
  const groups = [];
  let group = [];
  let size = 0;
  for (const unit of units.flatMap((u) => (unitLength(u) > MAX_CHUNK_CHARS ? splitLongUnit(u) : [u]))) {
    const len = unitLength(unit);
    if (size + len > MAX_CHUNK_CHARS && group.length) {
      groups.push(group);
      group = [];
      size = 0;
    }
    group.push(...unit);
    size += len;
  }
  if (group.length) groups.push(group);
  return groups;
}

const unitLength = (unit) => unit.reduce((n, l) => n + l.text.length + 1, 0);

function headingText(section) {
  if (section.number) return `${section.number}. ${section.title}`;
  return section.title;
}

export function chunkPages(pages) {
  const sections = splitIntoSections(toLines(pages));
  const chunks = [];

  for (const section of sections) {
    const groups = packUnits(toUnits(section.lines));
    groups.forEach((groupLines, part) => {
      const heading = headingText(section) + (groups.length > 1 ? ` (part ${part + 1} of ${groups.length})` : '');
      const body = groupLines.map((l) => l.text).join('\n');
      const pagesInChunk = groupLines.map((l) => l.page);
      if (part === 0 && section.headingLine) pagesInChunk.unshift(section.headingLine.page);

      chunks.push({
        chunkIndex: chunks.length,
        sectionNumber: section.number,
        sectionTitle: section.title,
        text: `${heading}\n${body}`,
        pageStart: Math.min(...pagesInChunk),
        pageEnd: Math.max(...pagesInChunk),
      });
    });
  }
  return chunks;
}
