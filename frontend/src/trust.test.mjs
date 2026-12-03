// Node strips the types on import.
import test from 'node:test';
import assert from 'node:assert';
import { lineTrust } from './trust.ts';

const label = (beat) => lineTrust({ narration: '', citations: ['S1'], kind: 'fact', ...beat })?.label;

test('line trust', () => {
  assert.equal(label({}), 'Not checked'); // cited is not the same as supported
  assert.equal(label({ citations: [] }), 'Needs source');
  assert.equal(label({ support: { verdict: 'supported' } }), 'Supported');
  assert.equal(label({ support: { verdict: 'partly_supported' } }), 'Weak');
  assert.equal(label({ support: { verdict: 'unverifiable' } }), 'Needs source');
  assert.equal(label({ support: { verdict: 'supported' }, issues: ['bad id'] }), 'Needs source');
  assert.equal(label({ support: { verdict: 'contradicted' }, issues: ['x'] }), 'Contradicted');
  assert.equal(label({ kind: 'analysis', citations: [] }), undefined);
  assert.equal(label({ kind: 'analysis', issues: ['x'] }), 'Needs source');
  assert.equal(label({ support: { verdict: 'new_value' } }), 'Not checked');
});
