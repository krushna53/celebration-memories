const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports, Intl });
  return exports;
}
const { coupleThumbDetails } = load('features/weddings/thumb-details.ts');
const { weddingPreviewSample } = load('features/weddings/preview-samples.ts');
const details = (fields) => ({ ...coupleThumbDetails(fields) });
const demo = { bride: 'Simran Kaur', groom: 'Arjun Singh', startAt: '2027-11-28T10:30', venueAddress: 'Patiala, Punjab, India' };

test('the demo draft, or none, leaves each design its sample names', () => {
  assert.deepEqual(details(undefined), {});
  assert.deepEqual(details(demo), {});
  assert.deepEqual(details({ ...demo, bride: ' ' }), {});
});
test('a couple sees their first names, date and city', () => {
  assert.deepEqual(details({ bride: 'Priya Sahu', groom: 'Rahul Verma', startAt: '2027-02-12T19:00', venueAddress: 'Taj Lawns, Civil Lines, Raipur, Chhattisgarh 492001, India' }),
    { bride: 'Priya', groom: 'Rahul', date: '12 · 02 · 2027', city: 'Raipur' });
  assert.deepEqual(details({ ...demo, bride: 'Priya' }), { bride: 'Priya', groom: 'Arjun', date: '28 · 11 · 2027' });
});
test('the city is read off the address, or left out', () => {
  const city = (venueAddress) => details({ ...demo, bride: 'Priya', venueAddress }).city;
  assert.equal(city('Southern Avenue, Kolkata 700029'), 'Kolkata');
  assert.equal(city('Ashram Road, Ahmedabad, Gujarat'), 'Ahmedabad');
  assert.equal(city('Jaipur'), 'Jaipur');
  assert.equal(city('Koregaon Park, Pune - 411001, Maharashtra, India'), 'Pune');
  assert.equal(city('Hall 4, Sector 21'), '');
});
test('the regional cards show the couple inside each design', () => {
  const card = (slug) => Object.values(details(weddingPreviewSample(slug))).join(', ');
  assert.equal(card('gujarati-elegance'), 'Khushi, Dhruv, 13 · 02 · 2027, Ahmedabad');
  assert.equal(card('bengali-heritage'), 'Moumita, Arnab, 21 · 01 · 2027, Kolkata');
  assert.equal(card('telugu-tradition'), 'Sravani, Karthik, 04 · 03 · 2027, Hyderabad');
  assert.equal(card('banarasi-royal'), 'Shreya, Aditya, 10 · 02 · 2027, Varanasi');
  assert.equal(card('vedic-minimal'), 'Meera, Ishaan, 18 · 04 · 2027, Pune');
  assert.equal(card('kerala-kasavu'), 'Anjali, Vishnu, 25 · 04 · 2027, Kottayam');
  assert.equal(card('emerald-nikah'), 'Zoya, Ayaan, 20 · 02 · 2027, Lucknow');
  assert.equal(card('kashmiri-chinar'), 'Aarohi, Rohan, 24 · 10 · 2027, Srinagar');
  assert.equal(card('odia-konark'), 'Subhashree, Soumya, 24 · 02 · 2027, Bhubaneswar');
  assert.equal(card('seaside-sunset'), 'Tara, Neil, 11 · 12 · 2027, Varkala');
});
