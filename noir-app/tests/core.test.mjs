import assert from 'node:assert';
import {
  MAX_MEMBERS, canJoin, checkPin, decryptFrom, encryptFor, hashInviteCode,
  isInviteCodeFormat, makeIdentity, makeInviteCode, makePinRecord,
} from '../src/core.js';

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}

// PIN sahi / galat
const rec = makePinRecord('4321');
t('sahi PIN khulta hai', () => assert.equal(checkPin('4321', rec), true));
t('galat PIN nahi khulta', () => assert.equal(checkPin('1234', rec), false));
t('PIN record mein asal PIN nahi', () => assert.ok(!JSON.stringify(rec).includes('4321')));

// Invite code
const code = makeInviteCode();
t('invite code roop sahi', () => assert.equal(isInviteCodeFormat(code), true));
t('galat roop wala code ruka', () => assert.equal(isInviteCodeFormat('hello'), false));
t('code hash har baar wahi', () => assert.equal(hashInviteCode(code), hashInviteCode(code.toLowerCase())));
t('dusra code alag hash', () => assert.notEqual(hashInviteCode(code), hashInviteCode(makeInviteCode())));

// 10 ki seema
t('9 par 10va jud sakta hai', () => assert.equal(canJoin(9), true));
t('10 par 11va rukta hai', () => assert.equal(canJoin(10), false));
t('MAX_MEMBERS 10 hai', () => assert.equal(MAX_MEMBERS, 10));

// E2EE: dusra account padhe, teesra na padhe, server ko sirf ciphertext dikhe
const boss = makeIdentity();
const dost = makeIdentity();
const bahar = makeIdentity();
const box = encryptFor(boss.privateKey, dost.publicKey, 'Kal milte hain, jagah wahi');
t('dost message padh paya', () =>
  assert.equal(decryptFrom(dost.privateKey, boss.publicKey, box), 'Kal milte hain, jagah wahi'));
t('bhejne wala bhi padh paya', () =>
  assert.equal(decryptFrom(boss.privateKey, dost.publicKey, box), 'Kal milte hain, jagah wahi'));
t('bahar wala nahi padh paya', () =>
  assert.throws(() => decryptFrom(bahar.privateKey, boss.publicKey, box)));
t('ciphertext mein asal baat nahi dikhti', () =>
  assert.ok(!box.ciphertext.includes('Kal') && box.ciphertext.length > 20));
const box2 = encryptFor(boss.privateKey, dost.publicKey, 'Kal milte hain, jagah wahi');
t('wahi message dobara alag ciphertext', () => assert.notEqual(box.ciphertext, box2.ciphertext));
t('Hindi/emoji message sahi gaya', () => {
  const b = encryptFor(dost.privateKey, boss.publicKey, 'ठीक है boss 🌙');
  assert.equal(decryptFrom(boss.privateKey, dost.publicKey, b), 'ठीक है boss 🌙');
});

console.log(`\nKul: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
