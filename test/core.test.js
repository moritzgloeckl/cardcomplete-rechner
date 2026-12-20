// Unit tests for src/core.js with made-up statement lines (no real customer data).
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseStatement, computeClaim } = require('../src/core.js');

// Lines as itemsToLines() produces them: columns separated by two or more spaces.
function statement({ date, seq = null, card = 'Visa Classic', account = '4548 25xx xxxx 1234', rows = [] }) {
  const header = [
    'card complete Service Bank AG',
    'Umsatznachricht',
    `Kontonummer  ${account}`,
    `Kartentyp  ${card}`,
    ...(seq ? [`Auszugsnummer  ${seq}/1`] : []),
    `Datum  ${date}`,
    'Datum nächste Umsatznachricht  01.01.2099',
  ];
  return parseStatement([header, rows]);
}

test('reads foreign-currency rows, euro rows and cash withdrawals', () => {
  const s = statement({
    date: '15.02.2019', seq: 2, rows: [
      '1  20.01  21.01  TEST HOTEL  Hotel  LONDON  100,00 GBP  0,880000  113,64 -  1,70 -  115,34 -',
      '1  25.01  26.01  TEST SHOP  Handel  TORONTO  20,00 EUR  1,000000  20,00 -  0,30 -  20,30 -',
      '1  28.01  29.01  TEST ATM  Bargeld  NEW YORK  100,00 USD  1,100000  90,91 -  1,36 -  3,64 -  95,91 -',
    ],
  });
  assert.equal(s.error, undefined);
  assert.equal(s.stmtDate, '2019-02-15');
  assert.equal(s.seq, 2);
  assert.equal(s.account, '4548 25•• •••• 1234');
  assert.equal(s.rows.length, 3);
  const [hotel, shop, atm] = s.rows;
  assert.deepEqual([hotel.cur, hotel.eur, hotel.fee, hotel.barb], ['GBP', 11364, 170, 0]);
  assert.equal(hotel.merchant, 'TEST HOTEL');
  assert.equal(hotel.details, 'Hotel · LONDON');
  assert.deepEqual([shop.cur, shop.fee], ['EUR', 30]);
  assert.deepEqual([atm.eur, atm.fee, atm.barb, atm.end], [9091, 136, 364, 9591]);
});

test('puts December purchases on a January statement into the previous year', () => {
  const s = statement({ date: '15.01.2019', rows: ['1  10.12  02.01  TEST SHOP  Handel  TOKYO  1.000,00 JPY  160,000000  6,25 -  0,09 -  6,34 -'] });
  assert.equal(s.rows[0].purchase, '2018-12-10');
  assert.equal(s.rows[0].booking, '2019-01-02');
});

test('reports rows whose amounts do not add up instead of guessing', () => {
  const s = statement({ date: '15.02.2019', rows: ['1  30.01  31.01  TEST  Handel  X  10,00 USD  1,100000  9,09 -  0,14 -  9,99 -'] });
  assert.equal(s.rows.length, 0);
  assert.equal(s.warnings.length, 1);
});

test('rejects files that are not card complete statements', () => {
  assert.ok(parseStatement([['Irgendeine Rechnung', 'Datum  01.01.2020']]).error);
});

test('counts only non-euro fees booked from the cutoff date on', () => {
  const claim = computeClaim([
    { ...statement({ date: '15.08.2018', rows: [
      '1  28.07  30.07  EARLY  Handel  LONDON  10,00 GBP  0,880000  11,36 -  0,17 -  11,53 -',
      '1  01.08  02.08  IN PERIOD  Handel  LONDON  10,00 GBP  0,880000  11,36 -  0,17 -  11,53 -',
      '1  03.08  04.08  EURO ABROAD  Handel  TORONTO  20,00 EUR  1,000000  20,00 -  0,30 -  20,30 -',
    ] }), file: 'a.pdf' },
  ]);
  assert.equal(claim.fee, 17);
  assert.equal(claim.n, 1);
  assert.equal(claim.euroFee, 30);
  assert.equal(claim.earlyFee, 17);
});

test('uses the Diners Club cutoff for Diners cards', () => {
  const s = statement({ date: '15.04.2015', card: 'Diners Club Classic', rows: ['1  10.03  11.03  TEST  Handel  LONDON  10,00 GBP  0,880000  11,36 -  0,17 -  11,53 -'] });
  assert.equal(s.cutoff, '2015-03-01');
  assert.equal(s.rows[0].inPeriod, true);
});

test('ignores duplicate statements', () => {
  const s = statement({ date: '15.02.2019', rows: ['1  20.01  21.01  TEST  Handel  LONDON  100,00 GBP  0,880000  113,64 -  1,70 -  115,34 -'] });
  const claim = computeClaim([{ ...s, file: 'a.pdf' }, { ...s, file: 'a-1.pdf' }]);
  assert.equal(claim.fee, 170);
  assert.deepEqual(claim.dupes, [{ file: 'a-1.pdf', sameAs: 'a.pdf' }]);
});

test('tells months without bookings apart from missing statements', () => {
  const gaps = list => computeClaim(list.map(([date, seq]) => ({ ...statement({ date, seq }), file: date }))).cards[0].gaps;
  assert.deepEqual(gaps([['15.01.2019', 1], ['15.02.2019', 2], ['15.05.2019', 3]]), []);
  assert.deepEqual(gaps([['15.01.2019', 1], ['15.02.2019', 2], ['15.05.2019', 4]]), ['2019-03', '2019-04']);
  assert.deepEqual(gaps([['15.12.2019', 12], ['15.02.2020', 2]]), ['2020-01']);
  assert.deepEqual(gaps([['15.12.2019', 12], ['15.01.2020', 1]]), []);
  assert.deepEqual(gaps([['15.01.2025', null], ['15.03.2025', null]]), ['2025-02']);
});
