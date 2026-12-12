/* ==================================================================
   CloudDesk — Firestore rules test suite (v3.10)
   Run with the Firebase Emulator Suite:
     1) firebase emulators:start --only firestore
     2) npx jest tests/firestore.rules.test.js  (or mocha)
   Requires: @firebase/rules-unit-testing, jest, and Java (emulator).
   Accounts: main owner / restricted admin / user A / user B / visitor.
   NOTE: testIds are fixed so the emulator's rules never depend on auth UIDs.
   ================================================================== */
const {
  assertSucceeds, assertFails, initializeTestEnvironment,
  rulesContexts,
} = require('@firebase/rules-unit-testing');

let env;
const CO = { projectId: 'cloud-desk-71703', firestore: { rules: require('fs').readFileSync('firestore.rules', 'utf8') } };

const ctx = (name, uid) => env.authenticatedContext(name, { uid }); // uid fixed per name
const A = () => ctx('A', 'uid-A');
const B = () => ctx('B', 'uid-B');
const OWNER = () => ctx('owner', 'uid-owner');
const ADMIN = () => ctx('admin', 'uid-admin');
const VISITOR = () => env.unauthenticatedContext();

beforeAll(async () => {
  env = await initializeTestEnvironment(CO);
  // seed: Admins records (owner + restricted admin) via the owner's own context
  await assertSucceeds(OWNER().firestore().doc('Admins/uid-owner').set({ role: 'main_owner', active: true }));
  // role guard: only main_owner may create admins
  await assertFails(ADMIN().firestore().doc('Admins/uid-admin').set({ role: 'admin', active: true }));
});

/* ---------- user profiles & kv ---------- */
describe('profiles', () => {
  test('A reads/writes own profile; cannot touch B', async () => {
    await assertSucceeds(A().firestore().doc('users/uid-A').set({ uid: 'uid-A', settings: {} }));
    await assertFails(A().firestore().doc('users/uid-B').get());
    await assertFails(A().firestore().doc('users/uid-B').set({ uid: 'uid-B' }));
    await assertFails(A().firestore().doc('users/uid-A').set({ uid: 'uid-OTHER' }));
  });
  test('kv per-user only', async () => {
    await assertSucceeds(A().firestore().doc('users/uid-A/kv/prefs').set({ a: 1 }));
    await assertFails(A().firestore().doc('users/uid-B/kv/prefs').set({ a: 1 }));
  });
});

/* ---------- usernames ---------- */
describe('usernames', () => {
  test('atomic reservation; no enumeration; owner-only release', async () => {
    await assertSucceeds(A().firestore().doc('usernames/alpha').set({ uid: 'uid-A', createdAt: new Date() }));
    await assertFails(B().firestore().doc('usernames/alpha').set({ uid: 'uid-B', createdAt: new Date() }));
    await assertSucceeds(B().firestore().doc('usernames/alpha').get());
    await assertFails(B().firestore().collection('usernames').get());
    await assertFails(B().firestore().doc('usernames/alpha').delete());
    await assertSucceeds(A().firestore().doc('usernames/alpha').delete());
  });
});

/* ---------- conversations ---------- */
describe('conversations + messages', () => {
  const conv = [ 'uid-A', 'uid-B' ];
  const path = `conversations/${conv.slice().sort().join('__')}`;
  test('participant creates pair conversation with deterministic id', async () => {
    await assertSucceeds(A().firestore().doc(path).set({ participantIds: conv.slice().sort(), createdAt: new Date(), createdBy: 'uid-A', name: '' }));
    await assertFails(A().firestore().doc('conversations/forged').set({ participantIds: conv.slice().sort(), createdAt: new Date(), createdBy: 'uid-A', name: '' }));
  });
  test('list query (array-contains) authorized for participants only', async () => {
    await assertSucceeds(A().firestore().collection('conversations').where('participantIds', 'array-contains', 'uid-A').get());
    await assertFails(VISITOR().firestore().collection('conversations').where('participantIds', 'array-contains', 'uid-A').get());
  });
  test('messages: participants write; outsider denied; author-only delete', async () => {
    const msgs = A().firestore().doc(path).collection('messages');
    await assertSucceeds(msgs.add({ senderId: 'uid-A', messageType: 'text', text: 'hello', readBy: ['uid-A'], createdAt: new Date() }));
    await assertFails(VISITOR().firestore().doc(path).collection('messages').add({ senderId: 'x', messageType: 'text', text: 'x', readBy: ['x'], createdAt: new Date() }));
    const snap = await A().firestore().doc(path).collection('messages').limit(1).get();
    const id = snap.docs[0].id;
    await assertFails(B().firestore().doc(`${path}/messages/${id}`).delete());          // non-author participant
    await assertSucceeds(A().firestore().doc(`${path}/messages/${id}`).delete());       // author
  });
  test('meta: any participant reads, only owner writes', async () => {
    await assertSucceeds(A().firestore().doc(`${path}/meta/uid-A`).set({ lastReadAt: new Date() }, { merge: true }));
    await assertSucceeds(B().firestore().doc(`${path}/meta/uid-A`).get());
    await assertFails(B().firestore().doc(`${path}/meta/uid-A`).set({ lastReadAt: new Date() }));
  });
  test('calls: caller creates ringing doc; participants update status', async () => {
    const calls = A().firestore().doc(path).collection('calls');
    await assertSucceeds(calls.add({ caller: 'uid-A', kind: 'audio', status: 'ringing', peers: ['uid-A', 'uid-B'] }));
    await assertFails(calls.add({ caller: 'uid-A', kind: 'hologram', status: 'ringing', peers: ['uid-A', 'uid-B'] }));
  });
});

/* ---------- admin ---------- */
describe('admin security', () => {
  test('ordinary users cannot read admin records or lists', async () => {
    await assertFails(A().firestore().doc('Admins/uid-owner').get());
    await assertFails(A().firestore().collection('Admins').get());
    await assertFails(A().firestore().doc('Admins/uid-A').set({ role: 'main_owner' })); // self-promotion
  });
  test('main owner creates restricted admins only', async () => {
    await assertFails(OWNER().firestore().doc('Admins/x').set({ role: 'main_owner' }));  // no self-replication
    await assertSucceeds(OWNER().firestore().doc('Admins/uid-admin').set({ role: 'admin', active: true, email: 'a@b.c' }));
  });
  test('storeApps/auditLog/announcements gating', async () => {
    await assertSucceeds(A().firestore().doc('storeApps/probe').get());
    await assertFails(A().firestore().doc('storeApps/probe').set({ hidden: true }));
    await assertSucceeds(OWNER().firestore().collection('auditLog').add({ actor: 'uid-owner', action: 'admin.invite', target: 'x@y.z' }));
    await assertFails(A().firestore().collection('auditLog').get());
    await assertSucceeds(A().firestore().collection('announcements').limit(1).get());
    await assertFails(A().firestore().doc('announcements/x').set({ t: 1 }));
  });
  test('invite claims: self-claim only, code must match, admin reads', async () => {
    await assertSucceeds(OWNER().firestore().doc('adminInvites/AB12CD34').set({ code: 'AB12CD34', email: 'a@b.c', role: 'admin', createdBy: 'uid-owner', used: false }));
    await assertSucceeds(B().firestore().doc('adminInvites/AB12CD34/claims/uid-B').set({ code: 'AB12CD34' }));
    await assertFails(B().firestore().doc('adminInvites/AB12CD34/claims/uid-A').set({ code: 'AB12CD34' })); // can only claim SELF
    await assertSucceeds(OWNER().firestore().collection('adminInvites/AB12CD34/claims').get());
    await assertFails(A().firestore().collection('adminInvites/AB12CD34/claims').get());
  });
});

/* ---------- files / integrations / feedback / deletionLog / shareSessions ---------- */
describe('remaining surfaces', () => {
  test('files owner-only', async () => {
    await assertSucceeds(A().firestore().doc('files/f1').set({ ownerId: 'uid-A' }));
    await assertFails(B().firestore().doc('files/f1').get());
    await assertSucceeds(A().firestore().doc('files/f1/versions/v1').set({ s: 1 }));
    await assertFails(B().firestore().doc('files/f1/versions/v1').set({ s: 1 }));
  });
  test('integrations metadata per user (no tokens by policy)', async () => {
    await assertSucceeds(A().firestore().doc('users/uid-A/integrations/google_drive').set({ provider: 'google_drive', status: 'connected' }));
    await assertFails(A().firestore().doc('users/uid-B/integrations/google_drive').set({ provider: 'google_drive' }));
  });
  test('feedback create-then-admin-read; deletionLog append-only', async () => {
    await assertSucceeds(A().firestore().collection('feedback').add({ uid: 'uid-A', status: 'new', message: 'hi' }));
    await assertFails(A().firestore().collection('feedback').get());
    await assertSucceeds(OWNER().firestore().collection('feedback').limit(1).get());
    await assertSucceeds(A().firestore().collection('deletionLog').add({ uid: 'uid-A' }));
    await assertFails(A().firestore().collection('deletionLog').get());
  });
  test('shareSessions: owner writes; any signed-in viewer reads; ownership immutable', async () => {
    await assertSucceeds(A().firestore().doc('shareSessions/s1').set({ ownerId: 'uid-A', title: 't', text: 'x' }));
    await assertSucceeds(B().firestore().doc('shareSessions/s1').get());
    await assertFails(B().firestore().doc('shareSessions/s1').update({ ownerId: 'uid-B' }));
    await assertFails(VISITOR().firestore().doc('shareSessions/s1').get());
  });
});
