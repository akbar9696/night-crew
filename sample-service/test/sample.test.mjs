import test from 'node:test';
import assert from 'node:assert';
import { greet } from '../src/index.mjs';

test('greet crew', () => {
  assert.strictEqual(greet('crew'), 'hello crew');
});
