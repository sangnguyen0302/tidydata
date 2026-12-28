import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_PIPELINE_LIMIT,
  applyPipeline,
  maskPiiText,
  parseRecipeJson,
} from '../src/pipeline.js';

test('replace rule handles literal, case-insensitive, regex, and invalid regex safely', () => {
  const headers = ['name', 'note'];
  const rows = [
    ['Alice', 'Order #123 from NYC'],
    ['Bob', 'order #456 from LA'],
  ];

  const lit = applyPipeline(headers, rows, [
    { type: 'replace', column: 'note', find: 'order', replace: 'Invoice', caseInsensitive: true },
  ]);
  assert.equal(lit.rows[0][1], 'Invoice #123 from NYC');
  assert.equal(lit.rows[1][1], 'Invoice #456 from LA');

  const reg = applyPipeline(headers, rows, [
    { type: 'replace', column: 'note', find: '#(\\d+)', replace: 'ID-$1', isRegex: true },
  ]);
  assert.equal(reg.rows[0][1], 'Order ID-123 from NYC');

  // Invalid regex must NOT throw — returns warning and preserves data
  const bad = applyPipeline(headers, rows, [
    { type: 'replace', column: 'note', find: '[unclosed', replace: 'X', isRegex: true },
  ]);
  assert.equal(bad.warnings.length, 1);
  assert.match(bad.warnings[0], /Invalid regex/i);
  assert.deepEqual(bad.rows, rows);
});

test('rename, drop, keep, fillDown, split, merge, and filter chain cleanly', () => {
  const headers = ['region', 'full_name', 'status', 'extra'];
  const rows = [
    ['North', 'Alice Smith', 'active', 'x'],
    ['', 'Bob Jones', 'inactive', 'y'],
    ['South', 'Cara Lee West', 'active', 'z'],
  ];

  const res = applyPipeline(headers, rows, [
    { type: 'fillDown', column: 'region' },
    { type: 'split', column: 'full_name', delimiter: ' ', into: ['first', 'last'] },
    { type: 'merge', columns: ['first', 'region'], separator: ' - ', into: 'label' },
    { type: 'drop', columns: ['extra', 'full_name'] },
    { type: 'rename', column: 'status', to: 'state' },
    { type: 'filter', mode: 'keep', column: 'state', op: 'equals', value: 'active' },
    { type: 'keep', columns: ['label', 'last', 'state'] },
  ]);

  assert.deepEqual(res.headers, ['label', 'last', 'state']);
  assert.deepEqual(res.rows, [
    ['Alice - North', 'Smith', 'active'],
    ['Cara - South', 'Lee West', 'active'],
  ]);
  assert.equal(res.appliedCount, 7);
  assert.equal(res.rowsRemoved, 1);
});

test('maskPii redacts emails, phones, and card-like sequences while preserving dates and prose', () => {
  const masked = maskPiiText(
    'Contact alice.smith@example.com or 0901234567 card 4111-1111-1111-4242 on 2026-12-28'
  );
  assert.ok(masked.includes('a***@e***.com'));
  assert.ok(masked.includes('***-***-4567'));
  assert.ok(masked.includes('****-****-****-4242'));
  assert.ok(masked.includes('2026-12-28'));

  const res = applyPipeline(
    ['contact', 'note'],
    [['bob@company.io', 'Call +1 (415) 555-8899 re: order']],
    [{ type: 'maskPii', column: '' }],
    { allowPro: true }
  );
  assert.equal(res.rows[0][0], 'b***@c***.io');
  assert.ok(res.rows[0][1].includes('***-***-8899'));
});

test('free tier limit enforces max 2 pipeline rules and blocks maskPii when allowPro is false', () => {
  const res = applyPipeline(
    ['a'],
    [['hello']],
    [
      { type: 'replace', find: 'h', replace: 'H' },
      { type: 'rename', column: 'a', to: 'b' },
      { type: 'replace', find: 'o', replace: '0' },
    ],
    { allowPro: false }
  );
  assert.equal(FREE_PIPELINE_LIMIT, 2);
  assert.equal(res.appliedCount, 2);
  assert.equal(res.rows[0][0], 'Hello'); // 3rd rule skipped
  assert.ok(res.warnings.some((w) => /Pro/i.test(w)));

  const piiBlocked = applyPipeline(
    ['email'],
    [['a@b.com']],
    [{ type: 'maskPii' }],
    { allowPro: false }
  );
  assert.equal(piiBlocked.rows[0][0], 'a@b.com');
  assert.ok(piiBlocked.warnings.some((w) => /PII masking requires/i.test(w)));
});

test('parseRecipeJson validates imported recipe JSON cleanly', () => {
  const recipe = parseRecipeJson(
    JSON.stringify({
      name: 'Monthly Finance',
      options: { normalizeDates: 'iso-dmy' },
      pipeline: [{ type: 'rename', column: 'a', to: 'b' }],
    })
  );
  assert.equal(recipe.name, 'Monthly Finance');
  assert.equal(recipe.options.normalizeDates, 'iso-dmy');
  assert.equal(recipe.pipeline.length, 1);

  assert.throws(() => parseRecipeJson('{broken'), /Invalid recipe JSON/i);
  assert.throws(() => parseRecipeJson('[]'), /must be an object/i);
});
