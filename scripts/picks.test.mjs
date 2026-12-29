import assert from 'node:assert/strict';
import { test } from 'node:test';
import { upgradePick } from './picks.mjs';


test('a pick keeps what is needed to word its time in another language', () => {
  const pick = upgradePick({ id: 'a', title: 'A', dateStr: '2027-01-05', start: '09:00', end: '10:30', unclearTimes: true });
  assert.deepEqual([pick.start, pick.end, pick.unclearTimes], ['09:00', '10:30', true]);
  assert.equal('end' in upgradePick({ id: 'a', title: 'A', dateStr: '2027-01-05', end: 'late' }), false);
});
