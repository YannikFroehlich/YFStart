// node calc.test.js
const assert = require('node:assert');
const calc = require('./calc.js');

const cases = [
  ['17*23', 391], ['1+2*3', 7], ['(1+2)*3', 9], ['2^3^2', 512], ['-2^2', -4], ['10 / 4', 2.5],
  ['1,5 + 1,5', 3], ['7 × 6', 42], ['9:3', 3], ['√16 + 1', 5], ['wurzel(2)*wurzel(2)', 2.0000000000000004],
  ['2*pi', 2 * Math.PI], ['-(3-5)', 2], ['.5*4', 2],
  // Prozentrechnung
  ['20% von 350', 70], ['12,5% von 80', 10], ['50% of 200', 100],
  ['200 + 19%', 238], ['200 - 15%', 170], ['50%', 0.5], ['50% * 80', 40], ['(100 + 20) + 10%', 132],
  // Funktionen & Fakultät
  ['5!', 120], ['0!', 1], ['abs(-7)', 7], ['log(100)', 2], ['ln(1)', 0], ['cos(0)', 1],
];
for (const [input, want] of cases) assert.strictEqual(calc(input), want, input);

for (const input of ['42', '-5', 'hallo', '1+', '(1+2', '1/0', 'youtube.com', 'c++', '2024-11-21', '', '(-1)!', '200!']) {
  assert.strictEqual(calc(input), null, input);
}

// Einheiten-Umrechner
const unitCases = [
  ['100 cm in m', 1, 'm'],
  ['25 c in f', 77, '°F'],
  ['32 °f zu c', 0, '°C'],
  ['0 c in k', 273.15, 'K'],
  ['2,5 kg in g', 2500, 'g'],
  ['1024 kib in mib', 1, 'MiB'],
  ['2 h in min', 120, 'Min.'],
  ['36 km/h in m/s', 10, 'm/s'],
];
for (const [input, wantVal, wantUnit] of unitCases) {
  const res = calc.convert(input);
  assert.ok(res, input);
  assert.ok(Math.abs(res.value - wantVal) < 1e-9, `${input}: got ${res.value}, want ${wantVal}`);
  assert.strictEqual(res.unit, wantUnit, input);
}
for (const input of ['100 km in kg', 'hallo in welt', '100 km', '']) {
  assert.strictEqual(calc.convert(input), null, input);
}

console.log('calc ok');
