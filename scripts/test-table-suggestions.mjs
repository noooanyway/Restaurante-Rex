// node --experimental-strip-types scripts/test-table-suggestions.mjs
import assert from 'node:assert/strict';
import { positions, suggestTables, together } from '../src/components/tableSuggestion.ts';
import { defaultHours, validTimes } from '../src/data/serviceHours.ts';

const tables = Array.from({length:12}, (_,i) => ({id:i+1, seats:4}));
const ids = tables.map(t => t.id);
assert.deepEqual(validTimes(defaultHours,'2026-12-28'), []); // Monday
for (const [duration, lastLunch, lastDinner] of [[60,'14:00','21:00'],[90,'13:30','20:30']]) {
  const slots = validTimes({...defaultHours,duration}, '2026-12-29');
  assert.equal(slots.filter(t=>t<'16:00').at(-1), lastLunch);
  assert.equal(slots.at(-1), lastDinner);
}

// Each subset represents tables free for the entire visit, including preparation.
for (let mask=0; mask<2**tables.length; mask++) {
  const free = ids.filter(id => mask & (1 << (id-1)));
  const connected = together(tables,free);
  for (const size of [1,6,7,8,9,12,15,32,48]) {
    const result = suggestTables(tables,free,size);
    assert.equal(result.length, free.length*4<size ? 0 : Math.ceil(size/4));
    assert.equal(new Set(result).size, result.length);
    assert(result.every(id=>free.includes(id)));
    if (connected) assert(together(tables,result));
  }
}

const moved = tables.map(t => t.id===2 ? {...t,x:10,y:11} : t);
assert.equal(positions(moved).size, tables.length);
assert.deepEqual(suggestTables(moved,[1,2,5],7), [1,5]);
assert.equal(together(tables,[1,6]), false); // Diagonal only
const alternative = suggestTables(tables,ids,8,[1,2],true);
assert.equal(alternative.length,2);
assert.notDeepEqual(alternative,[1,2]);
assert(together(tables,alternative));
const mixed = [2,6,4].map((seats,index)=>({id:index+1,seats}));
assert.deepEqual(suggestTables(mixed,[1,2,3],6),[2]);
assert.deepEqual(suggestTables(mixed,[1,2,3],9),[2,3]);
assert.deepEqual(suggestTables(mixed,[1,3],7),[]);
console.log('PASS: horários, capacidade, proximidade e alternativas nas 4096 combinações de mesas livres.');
