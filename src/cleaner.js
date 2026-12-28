/**
 * TidyData core parsing, cleaning, transformation, and export engine.
 * Pure ES module — zero DOM dependencies, compatible with browsers and Node 18+.
 */

export const DEFAULT_OPTIONS = Object.freeze({
  format: 'auto', // 'auto' | 'csv' | 'tsv' | 'json'
  delimiter: 'auto', // 'auto' | ',' | '\t' | ';'
  hasHeader: true,
  trimWhitespace: true,
  removeEmptyRows: true,
  deduplicate: true,
  dedupeKey: '', // '' = deduplicate across all columns
  headerStyle: 'keep', // 'keep' | 'snake_case' | 'camelCase' | 'Title Case'
  standardizeLineEndings: true, // strip BOM, normalize CRLF/CR, NBSP, smart quotes
  flattenJson: true,
  columnCase: 'keep', // 'keep' | 'lower' | 'upper' | 'title'
  columnCaseTarget: '', // '' = all columns, else exact normalized header name
  cleanNumbers: false, // safely strip currency symbols / thousands separators / (negatives)
  cleanNumbersTarget: '', // '' = all columns, else exact normalized header name
  normalizeDates: false, // safely normalize common date formats to ISO YYYY-MM-DD
  normalizeDatesTarget: '', // '' = all columns, else exact normalized header name
});

const MONTH_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Strips UTF-8 BOM, normalizes line endings, replaces non-breaking spaces,
 * and converts curly/smart quotes to plain ASCII quotes.
 */
export function normalizeText(text, { standardizeLineEndings = true } = {}) {
  if (typeof text !== 'string') return { text: '', changed: 0 };
  let out = text;
  let changed = 0;

  if (out.charCodeAt(0) === 0xfeff) {
    out = out.slice(1);
    changed += 1;
  }

  if (standardizeLineEndings) {
    const crlfNormalized = out.replace(/\r\n?/g, '\n');
    if (crlfNormalized !== out) {
      changed += 1;
      out = crlfNormalized;
    }

    const nbspNormalized = out.replace(/[\u00A0\u2007\u202F]/g, ' ');
    if (nbspNormalized !== out) {
      changed += 1;
      out = nbspNormalized;
    }

    const zeroWidthRemoved = out.replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (zeroWidthRemoved !== out) {
      changed += 1;
      out = zeroWidthRemoved;
    }

    const quotesNormalized = out
      .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
      .replace(/[\u2018\u2019\u201A\u201B]/g, "'");
    if (quotesNormalized !== out) {
      changed += 1;
      out = quotesNormalized;
    }
  }

  return { text: out, changed };
}

/**
 * Strips smart quotes/NBSP inside an individual cell (for JSON strings as well).
 */
function normalizeCellText(value) {
  let out = value;
  out = out.replace(/\r\n?/g, '\n');
  out = out.replace(/[\u00A0\u2007\u202F]/g, ' ');
  out = out.replace(/[\u200B-\u200D\uFEFF]/g, '');
  out = out
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'");
  return out;
}

/**
 * Auto-detects input format from raw text: 'empty' | 'json' | 'tsv' | 'csv'.
 */
export function detectFormat(rawText) {
  const cleaned = normalizeText(rawText, { standardizeLineEndings: false }).text.trim();
  if (!cleaned) return 'empty';

  const first = cleaned[0];
  if (first === '{' || first === '[') {
    try {
      JSON.parse(cleaned);
      return 'json';
    } catch {
      // Looks like JSON even if malformed so we show a clear JSON error instead of parsing as CSV
      return 'json';
    }
  }

  const lines = cleaned.split(/\r\n?|\n/).filter((l) => l.trim().length > 0).slice(0, 5);
  const sample = lines.join('\n');
  const delimiter = detectDelimiter(sample);
  return delimiter === '\t' ? 'tsv' : 'csv';
}

/**
 * Heuristically detects delimiter outside of quoted fields (comma, tab, semicolon).
 */
export function detectDelimiter(text) {
  const candidates = [',', '\t', ';'];
  const lines = text.split(/\r\n?|\n/).filter((l) => l.trim().length > 0).slice(0, 8);
  if (lines.length === 0) return ',';

  let best = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => countUnquotedDelimiter(line, delim));
    const total = counts.reduce((a, b) => a + b, 0);
    if (total === 0) continue;

    // Reward consistent positive counts across lines
    const nonZero = counts.filter((c) => c > 0).length;
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    const consistency = max === min ? 1.25 : 1 / (1 + (max - min));
    const score = total * (nonZero / counts.length) * consistency;

    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }

  return best;
}

function countUnquotedDelimiter(line, delim) {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delim) {
      count += 1;
    }
  }
  return count;
}

/**
 * RFC 4180 CSV/TSV parser supporting:
 * - UTF-8 BOM
 * - Quoted fields containing delimiters and embedded newlines
 * - Escaped quotes ("")
 * - CRLF, CR, and LF line endings
 */
export function parseCSV(rawText, delimiter = ',') {
  if (typeof rawText !== 'string') return [];

  let text = rawText;
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  text = text.replace(/\r\n?/g, '\n');

  if (text.length === 0) return [];

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldStartedQuoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          // Allow harmless trailing horizontal whitespace between closing quote and delimiter/newline
          let lookahead = i + 1;
          while (
            lookahead < text.length &&
            (text[lookahead] === ' ' || (delimiter !== '\t' && text[lookahead] === '\t'))
          ) {
            lookahead += 1;
          }
          if (
            lookahead === text.length ||
            text[lookahead] === delimiter ||
            text[lookahead] === '\n'
          ) {
            i = lookahead - 1;
          }
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && (field.length === 0 || (delimiter !== '\t' && /^[ \t]+$/.test(field)) || (delimiter === '\t' && /^ +$/.test(field)))) {
      field = '';
      inQuotes = true;
      fieldStartedQuoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStartedQuoted = false;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      fieldStartedQuoted = false;
    } else {
      // Preserve literal quotes appearing mid-unquoted-field
      field += ch;
    }
  }

  // Push trailing field/row unless we ended cleanly on a trailing newline
  if (field.length > 0 || fieldStartedQuoted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Recursively flattens a nested plain object into dot-notation keys.
 */
export function flattenObject(obj, prefix = '', separator = '.') {
  const result = {};
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) result[prefix] = obj;
    return result;
  }

  const keys = Object.keys(obj);
  if (keys.length === 0) {
    if (prefix) result[prefix] = '';
    return result;
  }

  for (const key of keys) {
    const fullKey = prefix ? `${prefix}${separator}${key}` : key;
    const value = obj[key];

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const nested = flattenObject(value, fullKey, separator);
      Object.assign(result, nested);
    } else if (Array.isArray(value)) {
      const hasComplexItem = value.some(
        (item) => item !== null && typeof item === 'object'
      );
      if (hasComplexItem) {
        result[fullKey] = JSON.stringify(value);
      } else {
        result[fullKey] = value.map((v) => (v === null || v === undefined ? '' : String(v))).join('; ');
      }
    } else {
      result[fullKey] = value;
    }
  }

  return result;
}

function stringifyJsonValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * Parses JSON text into { headers, rows } (2D array of string cell values).
 * Throws a readable Error on invalid JSON.
 */
export function parseJSON(rawText, { flatten = true } = {}) {
  let text = typeof rawText === 'string' ? rawText : '';
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const trimmed = text.trim();

  if (!trimmed) {
    return { headers: [], rows: [] };
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }

  let items;
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed !== null && typeof parsed === 'object') {
    items = [parsed];
  } else {
    return { headers: ['value'], rows: [[stringifyJsonValue(parsed)]] };
  }

  if (items.length === 0) {
    return { headers: [], rows: [] };
  }

  // Handle array of arrays (e.g., spreadsheet JSON export)
  if (items.every((item) => Array.isArray(item))) {
    const maxCols = items.reduce((m, r) => Math.max(m, r.length), 0);
    const headers = items[0].map((h, idx) => {
      const s = stringifyJsonValue(h).trim();
      return s || `column_${idx + 1}`;
    });
    while (headers.length < maxCols) {
      headers.push(`column_${headers.length + 1}`);
    }
    const rows = items.slice(1).map((r) => {
      const out = [];
      for (let i = 0; i < maxCols; i += 1) {
        out.push(stringifyJsonValue(r[i]));
      }
      return out;
    });
    return { headers, rows };
  }

  // Handle array of primitives
  if (items.every((item) => item === null || typeof item !== 'object')) {
    return {
      headers: ['value'],
      rows: items.map((item) => [stringifyJsonValue(item)]),
    };
  }

  const headerSet = new Set();
  const normalizedObjects = items.map((item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      headerSet.add('value');
      return { value: stringifyJsonValue(item) };
    }
    const record = flatten ? flattenObject(item) : item;
    for (const key of Object.keys(record)) {
      headerSet.add(key);
    }
    return record;
  });

  const headers = Array.from(headerSet);
  const rows = normalizedObjects.map((record) =>
    headers.map((h) => stringifyJsonValue(record[h]))
  );

  return { headers, rows };
}

/**
 * Splits a header name into word tokens while preserving meaningful dots for flattened paths.
 */
function splitHeaderWords(header) {
  return String(header ?? '')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Normalizes a single header according to the chosen style.
 */
export function normalizeHeader(header, style = 'keep') {
  const cleaned = String(header ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (style === 'keep' || !cleaned) return cleaned;

  if (style === 'snake_case') {
    const words = splitHeaderWords(cleaned);
    return words.length ? words.map((w) => w.toLowerCase()).join('_') : cleaned.toLowerCase();
  }

  if (style === 'camelCase') {
    const words = splitHeaderWords(cleaned);
    if (!words.length) return cleaned;
    return words
      .map((w, idx) => {
        const lower = w.toLowerCase();
        return idx === 0 ? lower : lower[0].toUpperCase() + lower.slice(1);
      })
      .join('');
  }

  if (style === 'Title Case') {
    const words = splitHeaderWords(cleaned);
    return words.length
      ? words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : cleaned;
  }

  return cleaned;
}

/**
 * Ensures every header is non-empty and unique (e.g., name, name_2).
 */
export function deduplicateHeaders(headers) {
  const seen = new Map();
  return headers.map((raw, idx) => {
    const base = raw && raw.length > 0 ? raw : `column_${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function toTitleCase(value) {
  return value.replace(/\S+/g, (word) => {
    if (!word) return word;
    return word[0].toUpperCase() + word.slice(1).toLowerCase();
  });
}

/**
 * Safely strips currency symbols, thousands separators, and accounting parentheses
 * from values that actually represent numbers. Leaves emails, dates, and text untouched.
 */
export function extractNumericString(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return trimmed;

  // Accounting negative notation e.g. ($1,234.56) or (120.00)
  const isParenNegative = /^\([^()]+\)$/.test(trimmed);
  const inner = isParenNegative ? trimmed.slice(1, -1).trim() : trimmed;

  // Allow optional sign, common currency symbols/codes, digits, commas, and decimal point
  const match = inner.match(
    /^([+-])?\s*(?:[$€£¥₹]|USD|EUR|GBP|CAD|AUD|JPY)?\s*([+-])?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(?:[$€£¥₹]|USD|EUR|GBP|CAD|AUD|JPY)?$/i
  );
  if (!match) return value;

  // Avoid double signs
  if (match[1] && match[2]) return value;
  const sign = isParenNegative ? '-' : match[1] || match[2] || '';
  const intPart = match[3].replace(/,/g, '');
  const decPart = match[4] || '';

  return `${sign}${intPart}${decPart}`;
}

/**
 * Safely normalizes common date formats to ISO YYYY-MM-DD.
 * Supports:
 * - YYYY-MM-DD, YYYY/MM/DD
 * - MM/DD/YYYY (US order default)
 * - Dec 7, 2025 / December 7 2025
 * - 08-Dec-2025 / 8 Dec 2025
 * Leaves unrecognized values untouched.
 */
export function normalizeDateString(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return trimmed;

  const pad = (n) => String(n).padStart(2, '0');
  const isValidDate = (y, m, d) => {
    if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  };

  // YYYY-MM-DD or YYYY/MM/DD
  let m = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : value;
  }

  // MM/DD/YYYY or MM-DD-YYYY
  m = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : value;
  }

  // Mon DD, YYYY
  m = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const mo = MONTH_MAP[m[1].toLowerCase()];
    const d = Number(m[2]);
    const y = Number(m[3]);
    if (mo && isValidDate(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }

  // DD-Mon-YYYY or DD Mon YYYY
  m = trimmed.match(/^(\d{1,2})[-\s]+([A-Za-z]+)[-\s,]+(\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_MAP[m[2].toLowerCase()];
    const y = Number(m[3]);
    if (mo && isValidDate(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }

  return value;
}

/**
 * Cleans a raw CSV/TSV/JSON string using the provided options.
 * Returns structured dataset + accurate live statistics.
 */
export function cleanDataset(rawInput, userOptions = {}) {
  const options = { ...DEFAULT_OPTIONS, ...userOptions };
  const inputText = typeof rawInput === 'string' ? rawInput : '';
  const warnings = [];

  if (!inputText.trim()) {
    return {
      headers: [],
      rawHeaders: [],
      rows: [],
      detectedFormat: 'empty',
      delimiter: ',',
      warnings,
      stats: {
        rowsBefore: 0,
        rowsAfter: 0,
        duplicatesRemoved: 0,
        emptyRowsRemoved: 0,
        cellsCleaned: 0,
        columnsCount: 0,
        inputBytes: 0,
      },
    };
  }

  const inputBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(inputText).length
      : inputText.length;

  const detectedFormat =
    options.format && options.format !== 'auto'
      ? options.format
      : detectFormat(inputText);

  let rawHeaders = [];
  let dataRows = [];
  let usedDelimiter = ',';
  let cellsCleaned = 0;

  // Strip BOM and normalize line endings before parsing so CSV/TSV/JSON framing stays intact.
  // Smart quotes, NBSP, and zero-width characters are normalized per-cell AFTER parsing
  // so structural quotes in CSV or JSON are never broken.
  if (detectedFormat === 'json') {
    let jsonText = inputText;
    if (jsonText.charCodeAt(0) === 0xfeff) {
      jsonText = jsonText.slice(1);
      cellsCleaned += 1;
    }
    if (options.standardizeLineEndings) {
      jsonText = jsonText.replace(/\r\n?/g, '\n');
    }
    const parsed = parseJSON(jsonText, { flatten: options.flattenJson });
    rawHeaders = parsed.headers;
    dataRows = parsed.rows;
  } else {
    let csvText = inputText;
    if (csvText.charCodeAt(0) === 0xfeff) {
      csvText = csvText.slice(1);
      cellsCleaned += 1;
    }
    if (options.standardizeLineEndings) {
      csvText = csvText.replace(/\r\n?/g, '\n');
    }
    usedDelimiter =
      options.delimiter && options.delimiter !== 'auto'
        ? options.delimiter
        : detectedFormat === 'tsv'
          ? '\t'
          : detectDelimiter(csvText);

    const matrix = parseCSV(csvText, usedDelimiter);
    if (matrix.length === 0) {
      rawHeaders = [];
      dataRows = [];
    } else if (options.hasHeader) {
      rawHeaders = matrix[0];
      dataRows = matrix.slice(1);
    } else {
      const colCount = matrix.reduce((m, r) => Math.max(m, r.length), 0);
      rawHeaders = Array.from({ length: colCount }, (_, i) => `column_${i + 1}`);
      dataRows = matrix;
    }
  }

  // Ensure consistent column count across headers and all rows
  const maxCols = Math.max(
    rawHeaders.length,
    dataRows.reduce((m, r) => Math.max(m, r.length), 0)
  );
  const paddedRawHeaders = Array.from({ length: maxCols }, (_, i) =>
    rawHeaders[i] !== undefined ? String(rawHeaders[i]) : `column_${i + 1}`
  );

  // Normalize headers
  const normalizedHeaders = paddedRawHeaders.map((h) => {
    const next = normalizeHeader(h, options.headerStyle);
    if (next !== h) cellsCleaned += 1;
    return next;
  });
  const headers = deduplicateHeaders(normalizedHeaders);

  const rowsBefore = dataRows.length;
  let emptyRowsRemoved = 0;
  let duplicatesRemoved = 0;

  // Normalize row lengths & clean cells
  const cleanedRows = [];
  for (const rawRow of dataRows) {
    const row = Array.from({ length: maxCols }, (_, i) =>
      rawRow[i] !== undefined && rawRow[i] !== null ? String(rawRow[i]) : ''
    );

    const processedRow = row.map((original, colIdx) => {
      let val = original;
      const colName = headers[colIdx];

      if (options.standardizeLineEndings) {
        val = normalizeCellText(val);
      }

      if (options.trimWhitespace) {
        // Trim edges and collapse runs of spaces/tabs per line (preserve intentional embedded newlines)
        val = val
          .split('\n')
          .map((line) => line.replace(/[ \t]+/g, ' ').trim())
          .join('\n')
          .trim();
      }

      if (
        options.cleanNumbers &&
        (!options.cleanNumbersTarget || options.cleanNumbersTarget === colName)
      ) {
        val = extractNumericString(val);
      }

      if (
        options.normalizeDates &&
        (!options.normalizeDatesTarget || options.normalizeDatesTarget === colName)
      ) {
        val = normalizeDateString(val);
      }

      if (
        options.columnCase &&
        options.columnCase !== 'keep' &&
        (!options.columnCaseTarget || options.columnCaseTarget === colName)
      ) {
        if (options.columnCase === 'lower') val = val.toLowerCase();
        else if (options.columnCase === 'upper') val = val.toUpperCase();
        else if (options.columnCase === 'title') val = toTitleCase(val);
      }

      if (val !== original) {
        cellsCleaned += 1;
      }
      return val;
    });

    const isEmpty = processedRow.every((cell) => cell.trim() === '');
    if (options.removeEmptyRows && isEmpty) {
      emptyRowsRemoved += 1;
      continue;
    }

    cleanedRows.push(processedRow);
  }

  // Deduplicate rows (all columns or selected key column)
  let finalRows = cleanedRows;
  if (options.deduplicate && cleanedRows.length > 0) {
    const keyIndex = options.dedupeKey ? headers.indexOf(options.dedupeKey) : -1;
    if (options.dedupeKey && keyIndex === -1) {
      warnings.push(
        `Deduplication key column "${options.dedupeKey}" was not found; skipped dedupe by key.`
      );
    } else {
      const seen = new Set();
      finalRows = [];
      for (const row of cleanedRows) {
        const signature =
          keyIndex >= 0 ? row[keyIndex] : JSON.stringify(row);
        if (seen.has(signature)) {
          duplicatesRemoved += 1;
        } else {
          seen.add(signature);
          finalRows.push(row);
        }
      }
    }
  }

  return {
    headers,
    rawHeaders: paddedRawHeaders,
    rows: finalRows,
    detectedFormat,
    delimiter: usedDelimiter,
    warnings,
    stats: {
      rowsBefore,
      rowsAfter: finalRows.length,
      duplicatesRemoved,
      emptyRowsRemoved,
      cellsCleaned,
      columnsCount: headers.length,
      inputBytes,
    },
  };
}

/**
 * Escapes a single cell for RFC 4180 CSV/TSV output.
 */
function escapeDelimitedField(value, delimiter) {
  const str = value === null || value === undefined ? '' : String(value);
  const needsQuote =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');
  if (!needsQuote) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Exports cleaned data as RFC 4180 CSV.
 */
export function toCSV(headers, rows, { delimiter = ',' } = {}) {
  if (!headers.length && !rows.length) return '';
  const lines = [headers.map((h) => escapeDelimitedField(h, delimiter)).join(delimiter)];
  for (const row of rows) {
    lines.push(
      headers.map((_, i) => escapeDelimitedField(row[i] ?? '', delimiter)).join(delimiter)
    );
  }
  return lines.join('\n');
}

/**
 * Exports cleaned data as TSV (tab-separated values).
 */
export function toTSV(headers, rows) {
  return toCSV(headers, rows, { delimiter: '\t' });
}

/**
 * Exports cleaned data as a JSON array of objects.
 */
export function toJSON(headers, rows, { pretty = true } = {}) {
  const objects = rows.map((row) => {
    const obj = {};
    headers.forEach((header, idx) => {
      obj[header] = row[idx] ?? '';
    });
    return obj;
  });
  return JSON.stringify(objects, null, pretty ? 2 : 0);
}

/**
 * Escapes a value for a GitHub-Flavored Markdown table cell.
 */
function escapeMarkdownCell(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '<br>')
    .replace(/\|/g, '\\|');
}

/**
 * Exports cleaned data as a Markdown table.
 */
export function toMarkdownTable(headers, rows) {
  if (!headers.length) return '';
  const headerLine = `| ${headers.map(escapeMarkdownCell).join(' | ')} |`;
  const dividerLine = `| ${headers.map(() => '---').join(' | ')} |`;
  const bodyLines = rows.map(
    (row) =>
      `| ${headers.map((_, i) => escapeMarkdownCell(row[i] ?? '')).join(' | ')} |`
  );
  return [headerLine, dividerLine, ...bodyLines].join('\n');
}

/**
 * Sanitizes a SQL identifier (table or column name) to prevent SQL injection.
 */
export function sanitizeSQLIdentifier(name, fallback = 'cleaned_data') {
  const cleaned = String(name ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

/**
 * Escapes a value as a SQL literal.
 * Empty/null/undefined values become NULL; strings double single quotes (' -> '').
 */
export function escapeSQLValue(value) {
  if (value === null || value === undefined) return 'NULL';
  const str = String(value);
  if (str === '') return 'NULL';
  // Strip null bytes which can break SQL parsers
  const safe = str.replace(/\0/g, '').replace(/'/g, "''");
  return `'${safe}'`;
}

/**
 * Exports cleaned data as safe SQL INSERT statements.
 */
export function toSQLInserts(headers, rows, { tableName = 'cleaned_data' } = {}) {
  if (!headers.length) return '';
  const safeTable = sanitizeSQLIdentifier(tableName, 'cleaned_data');
  const safeCols = deduplicateHeaders(
    headers.map((h, idx) => sanitizeSQLIdentifier(h, `column_${idx + 1}`))
  );

  if (rows.length === 0) {
    return `-- No rows to insert into ${safeTable}`;
  }

  const colList = safeCols.join(', ');
  return rows
    .map((row) => {
      const vals = safeCols.map((_, idx) => escapeSQLValue(row[idx])).join(', ');
      return `INSERT INTO ${safeTable} (${colList}) VALUES (${vals});`;
    })
    .join('\n');
}

/**
 * Convenience dispatcher to format a cleaned dataset into any supported output format.
 */
export function formatOutput(dataset, outputFormat = 'csv', options = {}) {
  const headers = dataset?.headers ?? [];
  const rows = dataset?.rows ?? [];

  switch (outputFormat) {
    case 'json':
      return toJSON(headers, rows, { pretty: options.jsonPretty !== false });
    case 'tsv':
      return toTSV(headers, rows);
    case 'markdown':
      return toMarkdownTable(headers, rows);
    case 'sql':
      return toSQLInserts(headers, rows, {
        tableName: options.sqlTableName || 'cleaned_data',
      });
    case 'csv':
    default:
      return toCSV(headers, rows);
  }
}
