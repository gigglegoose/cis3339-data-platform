// Integration check for security and data rules: run with `npm run check:api`
// while the backend is running and after `npm run db:init`.
// It only reads data or tries changes that the API must refuse, so it never
// changes the database. Each line prints PASS or FAIL.

require('dotenv').config();

const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 3000}`;

// Records created by db-init.js
const ANA = '6b1300000000000000000300'; // registered for Community Health Fair
const LINDA = '6b1300000000000000000314'; // not registered for any event
const HEALTH_FAIR = '6b1300000000000000000201';
const FLU_DAY = '6b1300000000000000000203';
const OTHER_ORG_CLIENT = '6b1300000000000000000901'; // belongs to Eastside Clinic
const OTHER_ORG_EVENT = '6b1300000000000000000903';
const OTHER_ORG_SERVICE = '6b1300000000000000000902';
const MISSING_ID = '6b13000000000000000fffff'; // well-formed, does not exist

let passed = 0;
let failed = 0;

async function call(method, path, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch (e) {
    // plain text response
  }
  return { status: res.status, data };
}

function check(label, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  (got ${detail})`}`);
}

async function login(username, password) {
  const res = await call('POST', '/users/login', null, { username, password });
  return res.data && res.data.token;
}

async function run() {
  console.log(`Checking ${BASE}\n`);

  // B2: health check
  const health = await call('GET', '/health');
  check('GET /health reports the database is connected', health.status === 200 && health.data.db === 'connected', JSON.stringify(health.data));

  // S1: login
  const wrongPass = await call('POST', '/users/login', null, { username: 'admin', password: 'nope' });
  const unknownUser = await call('POST', '/users/login', null, { username: 'nobody', password: 'nope' });
  check(
    'Wrong password and unknown user get the same message',
    wrongPass.status === unknownUser.status && wrongPass.data.error === 'Invalid username or password' && unknownUser.data.error === wrongPass.data.error,
    `${wrongPass.status} ${JSON.stringify(wrongPass.data)} / ${unknownUser.status} ${JSON.stringify(unknownUser.data)}`
  );

  const admin = await login('admin', 'admin');
  const viewer = await login('user', 'user');
  check('admin/admin and user/user can log in', Boolean(admin && viewer), 'no token');
  if (!admin || !viewer) return;

  const claims = JSON.parse(Buffer.from(admin.split('.')[1], 'base64url').toString());
  check('Login token includes role and orgId', claims.role === 'editor' && Boolean(claims.orgId), JSON.stringify(claims));

  // S1: authentication and roles
  const noToken = await call('GET', '/clients');
  check('No token: GET /clients returns 401', noToken.status === 401, noToken.status);

  const badToken = await call('GET', '/clients', 'not-a-real-token');
  check('Invalid token: GET /clients returns 401', badToken.status === 401, badToken.status);

  const viewerRead = await call('GET', '/clients', viewer);
  check('Viewer can read clients (200)', viewerRead.status === 200, viewerRead.status);

  const viewerDelete = await call('DELETE', `/clients/${LINDA}`, viewer);
  check('Viewer cannot delete a client (403)', viewerDelete.status === 403, viewerDelete.status);

  const viewerCreate = await call('POST', '/clients', viewer, { firstName: 'X', lastName: 'Y', phoneNumber: { primary: '1' }, address: { city: 'Z' } });
  check('Viewer cannot create a client (403)', viewerCreate.status === 403, viewerCreate.status);

  const viewerRegister = await call('PUT', `/events/register?event=${FLU_DAY}&client=${LINDA}`, viewer);
  check('Viewer cannot register a client (403)', viewerRegister.status === 403, viewerRegister.status);

  // S1: organization isolation
  const list = await call('GET', '/clients', admin);
  check(
    "Client list does not include another organization's client",
    list.status === 200 && Array.isArray(list.data) && !list.data.some((c) => c._id === OTHER_ORG_CLIENT),
    `${list.status}`
  );

  const otherClient = await call('GET', `/clients/id/${OTHER_ORG_CLIENT}`, admin);
  check("Reading another organization's client returns 404", otherClient.status === 404, otherClient.status);

  const otherUpdate = await call('PUT', `/clients/update/${OTHER_ORG_CLIENT}`, admin, { firstName: 'Changed' });
  check("Updating another organization's client returns 404", otherUpdate.status === 404, otherUpdate.status);

  const otherDelete = await call('DELETE', `/clients/${OTHER_ORG_CLIENT}`, admin);
  check("Deleting another organization's client returns 404", otherDelete.status === 404, otherDelete.status);

  const otherEvent = await call('GET', `/events/id/${OTHER_ORG_EVENT}`, admin);
  check("Reading another organization's event returns 404", otherEvent.status === 404, otherEvent.status);

  const otherService = await call('GET', `/services/id/${OTHER_ORG_SERVICE}`, admin);
  check("Reading another organization's service returns 404", otherService.status === 404, otherService.status);

  const search = await call('GET', '/clients/search?searchBy=name&firstName=Olivia&lastName=', admin);
  check("Search does not find another organization's client", search.status === 200 && search.data.length === 0, JSON.stringify(search.data));

  // B1: registration
  const missingEvent = await call('PUT', `/events/register?event=${MISSING_ID}&client=${LINDA}`, admin);
  check('Registering for an event that does not exist returns 404', missingEvent.status === 404, missingEvent.status);

  const foreignEvent = await call('PUT', `/events/register?event=${OTHER_ORG_EVENT}&client=${LINDA}`, admin);
  check("Registering for another organization's event returns 404", foreignEvent.status === 404, foreignEvent.status);

  const foreignClient = await call('PUT', `/events/register?event=${FLU_DAY}&client=${OTHER_ORG_CLIENT}`, admin);
  check("Registering another organization's client returns 404", foreignClient.status === 404, foreignClient.status);

  const twice = await call('PUT', `/events/register?event=${HEALTH_FAIR}&client=${ANA}`, admin);
  check('Registering someone already registered returns "Already registered"', twice.status === 200 && twice.data.message === 'Already registered', JSON.stringify(twice.data));

  const notRegistered = await call('PUT', `/events/deregister?event=${FLU_DAY}&client=${LINDA}`, admin);
  check('Removing someone who never signed up returns "Not registered"', notRegistered.status === 200 && notRegistered.data.message === 'Not registered', JSON.stringify(notRegistered.data));

  // B2: error format
  const invalid = await call('POST', '/clients', admin, { lastName: 'NoFirstName', phoneNumber: { primary: '1' }, address: { city: 'Houston' } });
  check('Creating a client without firstName returns 400 { error }', invalid.status === 400 && typeof invalid.data.error === 'string', `${invalid.status} ${JSON.stringify(invalid.data)}`);

  const missing = await call('GET', `/clients/id/${MISSING_ID}`, admin);
  check('A client ID that does not exist returns 404 { error }', missing.status === 404 && typeof missing.data.error === 'string', `${missing.status} ${JSON.stringify(missing.data)}`);

  const leaks = [invalid, missing, otherClient].some((r) => /MongoServerError|CastError|stack/i.test(JSON.stringify(r.data)));
  check('Error responses contain no stack traces or raw database errors', !leaks, 'leak found');

  console.log(`\n${passed} passed, ${failed} failed`);
}

run()
  .catch((err) => {
    console.error(`Could not reach the API at ${BASE}. Is the backend running?`, err.message);
    failed++;
  })
  .finally(() => process.exit(failed ? 1 : 0));
