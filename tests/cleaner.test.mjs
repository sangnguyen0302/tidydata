import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanDataset,
  detectFormat,
  escapeSQLValue,
  extractNumericString,
  flattenObject,
  formatOutput,
  normalizeDateString,
  normalizeHeader,
  normalizeText,
  parseCSV,
  parseJSON,
  sanitizeSQLIdentifier,
  toCSV,
  toJSON,
  toMarkdownTable,
  toSQLInserts,
  toTSV,
} from '../src/cleaner.js';
import { SAMPLE_CSV, SAMPLE_JSON } from '../src/samples.js';
import { CONFIG, isCheckoutConfigured } from '../src/config.js';

test('parseCSV handles UTF-8 BOM, embedded commas, newlines, escaped quotes, and CRLF', () => {
  const input =
    '\uFEFFid,name,note\r\n' +
    '1,"Alice, Jr.","Line 1\r\nLine ""2"""\r\n' +
    '2,Bob,"Simple, note"\r\n';

  const rows = parseCSV(input);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], ['id', 'name', 'note']);
  assert.deepEqual(rows[1], ['1', 'Alice, Jr.', 'Line 1\nLine "2"']);
  assert.deepEqual(rows[2], ['2', 'Bob', 'Simple, note']);
});

test('cleanDataset handles whitespace trimming, smart quotes, NBSP, empty rows, and all-column dedupe', () => {
  const csv =
    '\uFEFF  Name , Email \n' +
    '  “Alice”   Smith , alice@example.com \n' +
    ' , \n' +
    '  “Alice”\u00A0Smith , alice@example.com \n' +
    'Bob\u200B Jones,   bob@example.com  \n' +
    '   ,   \n';

  const result = cleanDataset(csv, {
    trimWhitespace: true,
    removeEmptyRows: true,
    deduplicate: true,
    standardizeLineEndings: true,
    headerStyle: 'keep',
  });

  assert.deepEqual(result.headers, ['Name', 'Email']);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(result.rows[0], ['"Alice" Smith', 'alice@example.com']);
  assert.deepEqual(result.rows[1], ['Bob Jones', 'bob@example.com']);
  assert.equal(result.stats.rowsBefore, 5);
  assert.equal(result.stats.rowsAfter, 2);
  assert.equal(result.stats.emptyRowsRemoved, 2);
  assert.equal(result.stats.duplicatesRemoved, 1);
  assert.ok(result.stats.cellsCleaned > 0);
});

test('cleanDataset deduplicates by a single selected key column', () => {
  const csv = [
    'id,name,city',
    '101,Alice,NYC',
    '102,Bob,LA',
    '101,Alice Updated,Boston',
    '103,Cara,Austin',
  ].join('\n');

  const result = cleanDataset(csv, {
    deduplicate: true,
    dedupeKey: 'id',
  });

  assert.equal(result.rows.length, 3);
  assert.deepEqual(
    result.rows.map((r) => r[0]),
    ['101', '102', '103']
  );
  assert.equal(result.rows[0][1], 'Alice');
  assert.equal(result.stats.duplicatesRemoved, 1);
});

test('smart quote at start of CSV field does not break column framing', () => {
  const csv = 'name,note\n“Alice” Smith,ok\n';
  const result = cleanDataset(csv, { standardizeLineEndings: true });
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.rows[0], ['"Alice" Smith', 'ok']);
});

test('header normalization supports snake_case, camelCase, Title Case, and disambiguates duplicates', () => {
  assert.equal(normalizeHeader('  Customer   ID ', 'snake_case'), 'customer_id');
  assert.equal(normalizeHeader('firstName-value', 'snake_case'), 'first_name_value');
  assert.equal(normalizeHeader('user.contact.email', 'snake_case'), 'user_contact_email');

  assert.equal(normalizeHeader('Customer ID', 'camelCase'), 'customerId');
  assert.equal(normalizeHeader('order_total_usd', 'camelCase'), 'orderTotalUsd');

  assert.equal(normalizeHeader('order_total_usd', 'Title Case'), 'Order Total Usd');
  assert.equal(normalizeHeader('firstName', 'Title Case'), 'First Name');

  const dupCsv = 'First Name,first_name\nAlice,Alicia\n';
  const res = cleanDataset(dupCsv, { headerStyle: 'snake_case' });
  assert.deepEqual(res.headers, ['first_name', 'first_name_2']);
});

test('flattenObject and parseJSON flatten nested JSON objects into dot-notation columns', () => {
  const flat = flattenObject({
    id: 1,
    user: { name: 'Ana', address: { city: 'Denver', zip: '80202' } },
    tags: ['a', 'b'],
    emptyObj: {},
  });

  assert.deepEqual(flat, {
    id: 1,
    'user.name': 'Ana',
    'user.address.city': 'Denver',
    'user.address.zip': '80202',
    tags: 'a; b',
    emptyObj: '',
  });

  const json = JSON.stringify([
    { id: 1, profile: { name: 'Ana', role: 'admin' } },
    { id: 2, profile: { name: 'Ben' }, active: true },
  ]);

  const parsed = parseJSON(json, { flatten: true });
  assert.deepEqual(parsed.headers, ['id', 'profile.name', 'profile.role', 'active']);
  assert.deepEqual(parsed.rows, [
    ['1', 'Ana', 'admin', ''],
    ['2', 'Ben', '', 'true'],
  ]);
});

test('exporters output valid CSV, pretty/minified JSON, TSV, Markdown Table, and escaped SQL INSERT', () => {
  const headers = ['id', 'full_name', 'note'];
  const rows = [
    ['1', "O'Brien, Alice", 'pipe | & line1\nline2'],
    ['2', "'; DROP TABLE users; --", ''],
  ];

  const csv = toCSV(headers, rows);
  assert.equal(
    csv,
    'id,full_name,note\n1,"O\'Brien, Alice","pipe | & line1\nline2"\n2,\'; DROP TABLE users; --,'
  );

  const prettyJson = toJSON(headers, rows, { pretty: true });
  assert.ok(prettyJson.includes('\n  {'));
  assert.deepEqual(JSON.parse(prettyJson), [
    { id: '1', full_name: "O'Brien, Alice", note: 'pipe | & line1\nline2' },
    { id: '2', full_name: "'; DROP TABLE users; --", note: '' },
  ]);

  const minJson = toJSON(headers, rows, { pretty: false });
  assert.ok(!minJson.includes('\n'));

  const tsv = toTSV(headers, rows);
  assert.ok(tsv.startsWith('id\tfull_name\tnote\n'));

  const md = toMarkdownTable(headers, rows);
  assert.equal(
    md,
    [
      '| id | full_name | note |',
      '| --- | --- | --- |',
      "| 1 | O'Brien, Alice | pipe \\| & line1<br>line2 |",
      "| 2 | '; DROP TABLE users; -- |  |",
    ].join('\n')
  );

  const sql = toSQLInserts(headers, rows, { tableName: 'customers; DROP TABLE x' });
  assert.equal(
    sql,
    [
      "INSERT INTO customers_DROP_TABLE_x (id, full_name, note) VALUES ('1', 'O''Brien, Alice', 'pipe | & line1\nline2');",
      "INSERT INTO customers_DROP_TABLE_x (id, full_name, note) VALUES ('2', '''; DROP TABLE users; --', NULL);",
    ].join('\n')
  );
});

test('SQL helpers neutralize quotes, null bytes, and unsafe identifiers', () => {
  assert.equal(escapeSQLValue("it's a 'test'"), "'it''s a ''test'''");
  assert.equal(escapeSQLValue('abc\0def'), "'abcdef'");
  assert.equal(escapeSQLValue(''), 'NULL');
  assert.equal(escapeSQLValue(null), 'NULL');
  assert.equal(sanitizeSQLIdentifier('123 my-table!;'), '_123_my_table');
  assert.equal(sanitizeSQLIdentifier('   '), 'cleaned_data');
});

test('extractNumericString and normalizeDateString clean safely without mangling text', () => {
  assert.equal(extractNumericString('$1,250.50'), '1250.50');
  assert.equal(extractNumericString('€890.25'), '890.25');
  assert.equal(extractNumericString('($120.00)'), '-120.00');
  assert.equal(extractNumericString('alice@example.com'), 'alice@example.com');
  assert.equal(extractNumericString('123 Main St'), '123 Main St');

  assert.equal(normalizeDateString('12/05/2025'), '2025-12-05');
  assert.equal(normalizeDateString('2025/12/06'), '2025-12-06');
  assert.equal(normalizeDateString('Dec 7, 2025'), '2025-12-07');
  assert.equal(normalizeDateString('08-Dec-2025'), '2025-12-08');
  assert.equal(normalizeDateString('not a date'), 'not a date');
  assert.equal(normalizeDateString('02/30/2025'), '02/30/2025');
});

test('edge cases: empty input, invalid JSON error message, single-row CSV, auto-detection', () => {
  const empty = cleanDataset('   \n  ');
  assert.equal(empty.detectedFormat, 'empty');
  assert.equal(empty.headers.length, 0);
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.stats.rowsBefore, 0);

  assert.equal(detectFormat(''), 'empty');
  assert.equal(detectFormat('[{"a":1}]'), 'json');
  assert.equal(detectFormat('a\tb\n1\t2'), 'tsv');
  assert.equal(detectFormat('a,b\n1,2'), 'csv');

  assert.throws(
    () => cleanDataset('{bad json}'),
    /Invalid JSON:/
  );

  // Single-row CSV (header only)
  const headerOnly = cleanDataset('col_a,col_b');
  assert.deepEqual(headerOnly.headers, ['col_a', 'col_b']);
  assert.equal(headerOnly.rows.length, 0);
  assert.equal(headerOnly.stats.rowsBefore, 0);
  assert.equal(toSQLInserts(headerOnly.headers, headerOnly.rows, { tableName: 't' }), '-- No rows to insert into t');

  // Single data row without header
  const noHeader = cleanDataset('alpha,beta', { hasHeader: false });
  assert.deepEqual(noHeader.headers, ['column_1', 'column_2']);
  assert.deepEqual(noHeader.rows, [['alpha', 'beta']]);

  // formatOutput dispatcher
  assert.ok(formatOutput(noHeader, 'csv').includes('column_1,column_2'));
  assert.ok(formatOutput(noHeader, 'markdown').includes('| alpha | beta |'));
});

test('built-in samples and Polar.sh checkout config are clean and honest', () => {
  const csvRes = cleanDataset(SAMPLE_CSV, {
    headerStyle: 'snake_case',
    cleanNumbers: true,
    normalizeDates: true,
  });
  assert.equal(csvRes.detectedFormat, 'csv');
  assert.equal(csvRes.stats.columnsCount, 7);
  assert.equal(csvRes.stats.emptyRowsRemoved, 2);
  assert.equal(csvRes.stats.duplicatesRemoved, 1);
  assert.equal(csvRes.rows.length, 7);
  assert.equal(csvRes.rows[0][5], '1250.50');
  assert.equal(csvRes.rows[0][6], 'Priority, leave at\nfront desk');
  assert.equal(csvRes.rows[2][4], '2025-12-07');
  assert.equal(csvRes.rows[2][6], 'Called "twice" re: invoice');

  const jsonRes = cleanDataset(SAMPLE_JSON, {
    flattenJson: true,
    headerStyle: 'snake_case',
    cleanNumbers: true,
    normalizeDates: true,
  });
  assert.equal(jsonRes.detectedFormat, 'json');
  assert.ok(jsonRes.headers.includes('contact_location_city'));
  assert.equal(jsonRes.stats.emptyRowsRemoved, 1);
  assert.equal(jsonRes.stats.duplicatesRemoved, 1);

  assert.equal(CONFIG.PRO_PRICE_LABEL, '$15');
  assert.equal(
    CONFIG.POLAR_CHECKOUT_URL,
    'https://buy.polar.sh/polar_cl_tbIF8KKZIw86kM14m7xs5BdcsrppeLPKhoEfm3AB0Nr'
  );
  assert.equal(isCheckoutConfigured(), true);
  assert.equal(isCheckoutConfigured('#buy-pro'), false);
});
