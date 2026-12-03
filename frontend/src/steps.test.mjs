import test from 'node:test';
import assert from 'node:assert';
import { progress } from './steps.ts';
import { errorMessage } from './errors.ts';
import { nextLine } from './trust.ts';
import { readParam, withParam } from './url.ts';

const at = (x) => progress({ total_claims: 0, unverified_claims: 0, disputed_claims: 0, has_script: false, script_lines_open: 0, checklist: [], ...x });

test('next step', () => {
  assert.equal(at({}).current, 'facts');
  assert.match(at({ total_claims: 3, unverified_claims: 1, has_script: true }).next, /Check 1 fact\./);
  assert.equal(at({ total_claims: 3, disputed_claims: 1 }).current, 'facts'); // disputed is not settled
  assert.equal(at({ total_claims: 3 }).next, 'Write the script.');
  const lines = at({ total_claims: 3, has_script: true, script_lines_open: 2 });
  assert.equal(lines.current, 'script');
  assert.ok(!lines.done.includes('script'));
  assert.equal(at({ has_script: true }).current, 'facts'); // script but nothing checked by a person
  assert.match(at({ total_claims: 1, has_script: true, checklist: [{ passed: false }] }).next, /Review 1 warning/);
  assert.equal(at({ total_claims: 1, has_script: true }).next, 'Export your script.');
  assert.match(at({ total_claims: 1, has_script: true, checklist: undefined }).next, /Review any warnings/); // never claims all clear unseen
});

test('error messages never show codes or raw bodies', () => {
  assert.equal(errorMessage(409, '{"detail":"Changed."}'), 'Changed.');
  assert.equal(errorMessage(422, '{"detail":[{"loc":["body","feed_url"],"msg":"invalid"}]}'), 'Check feed url: invalid.');
  assert.equal(errorMessage(502, '<html>Bad gateway</html>'), 'The server had a problem. Try again in a moment.');
  assert.match(errorMessage(404, ''), /no longer exists/);
  assert.match(errorMessage(418, 'null'), /did not work/);
});

test('next line wraps and skips good lines', () => {
  const fact = (verdict) => ({ kind: 'fact', narration: '', citations: ['S1'], support: { verdict } });
  const script = { content: { acts: [{ beats: [fact('partly_supported'), fact('supported')] }, { beats: [fact('contradicted')] }] } };
  assert.equal(nextLine(script, null), '0-0');
  assert.equal(nextLine(script, '0-0'), '1-0');
  assert.equal(nextLine(script, '1-0'), '0-0');
  assert.equal(nextLine(script, '0-0', 'Weak'), null);
  assert.equal(nextLine(script, '0-1', 'Contradicted'), '1-0');
});

test('view state in the link', () => {
  const h = withParam('#/studio/p1', 'line', '0-3');
  assert.equal(h, '#/studio/p1?line=0-3');
  assert.equal(readParam(withParam(h, 'part', 'a b&c'), 'part'), 'a b&c');
  assert.equal(withParam(h, 'line', null), '#/studio/p1');
  assert.equal(readParam('', 'line'), null);
});
