// Database initializer (D1): run with `npm run db:init`
// Creates the organization, the two demo accounts (admin/admin = editor,
// user/user = viewer), sample clients, services and events, and indexes.
// Also creates a second organization ("Eastside Clinic") with one record of
// each kind, so organization isolation can be tested.
// Safe to run more than once: records that already exist are skipped, never
// overwritten or deleted.

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { orgs, users, clients, services, events } = require('./models/models');

// Fixed IDs so a second run finds the same records instead of making copies
const ids = {
  admin: '6b1300000000000000000001',
  user: '6b1300000000000000000002',
  services: ['6b1300000000000000000101', '6b1300000000000000000102', '6b1300000000000000000103'],
  events: ['6b1300000000000000000201', '6b1300000000000000000202', '6b1300000000000000000203'],
  clientPrefix: '6b13000000000000000003', // + two digits per client
  // A second organization, used only to prove organization isolation (S1).
  // No one can log in to it from this app instance.
  otherOrg: '6b1300000000000000000900',
  otherClient: '6b1300000000000000000901',
  otherService: '6b1300000000000000000902',
  otherEvent: '6b1300000000000000000903'
};

const firstNames = ['Ana', 'Luis', 'Maria', 'James', 'Priya', 'Omar', 'Grace', 'Diego', 'Fatima', 'Kevin', 'Sofia', 'Daniel', 'Aisha', 'Carlos', 'Linda', 'Hassan'];
const lastNames = ['Garcia', 'Nguyen', 'Lopez', 'Smith', 'Patel', 'Khan', 'Johnson', 'Hernandez', 'Ali', 'Brown', 'Martinez', 'Lee', 'Ahmed', 'Rodriguez', 'Davis', 'Okafor'];
const cities = [
  { city: 'Houston', zip: '77004' },
  { city: 'Houston', zip: '77002' },
  { city: 'Pasadena', zip: '77506' },
  { city: 'Sugar Land', zip: '77478' }
];

function checkConfig() {
  const missing = ['MONGO_URL', 'ORG_ID'].filter((name) => !process.env[name]);
  if (missing.length) {
    console.error(`Missing required variable(s) in backend/.env: ${missing.join(', ')}`);
    console.error('Nothing was written to the database.');
    process.exit(1);
  }
  if (!mongoose.Types.ObjectId.isValid(process.env.ORG_ID) || process.env.ORG_ID.length !== 24) {
    console.error('ORG_ID must be a 24-character hex ObjectId. Nothing was written to the database.');
    process.exit(1);
  }
}

const summary = [];

// Insert the document only if no document matches the filter
async function ensure(model, label, filter, doc) {
  const result = await model.updateOne(filter, { $setOnInsert: doc }, { upsert: true });
  summary.push(`${result.upsertedCount ? 'created' : 'skipped (exists)'}  ${label}`);
}

async function run() {
  checkConfig();
  const orgId = new mongoose.Types.ObjectId(process.env.ORG_ID);

  mongoose.set('strictQuery', false);
  await mongoose.connect(process.env.MONGO_URL);
  console.log('Connected to MongoDB');

  // Organization
  await ensure(orgs, 'organization "Community Health Center"', { _id: orgId }, { _id: orgId, name: 'Community Health Center' });

  // Demo accounts. Passwords are stored as bcrypt hashes, never as plain text.
  const accounts = [
    { _id: ids.admin, username: 'admin', password: 'admin', role: 'editor' },
    { _id: ids.user, username: 'user', password: 'user', role: 'viewer' }
  ];
  for (const account of accounts) {
    const hash = await bcrypt.hash(account.password, 10);
    await ensure(users, `user "${account.username}" (${account.role})`, { username: account.username, org: orgId }, {
      _id: new mongoose.Types.ObjectId(account._id),
      username: account.username,
      password: hash,
      role: account.role,
      org: orgId
    });
  }

  // Services
  const serviceData = [
    { name: 'Health Screening', description: 'Blood pressure and glucose checks', status: 'Active' },
    { name: 'Food Pantry', description: 'Weekly groceries for families', status: 'Active' },
    { name: 'Vaccination Clinic', description: 'Flu and COVID-19 vaccines', status: 'Inactive' }
  ];
  for (let i = 0; i < serviceData.length; i++) {
    const _id = new mongoose.Types.ObjectId(ids.services[i]);
    await ensure(services, `service "${serviceData[i].name}"`, { _id }, { _id, ...serviceData[i], org: orgId });
  }

  // 16 clients, so list pages have more than 10 rows to page through
  const clientIds = [];
  for (let i = 0; i < firstNames.length; i++) {
    const _id = new mongoose.Types.ObjectId(ids.clientPrefix + String(i).padStart(2, '0'));
    clientIds.push(_id);
    const place = cities[i % cities.length];
    await ensure(clients, `client "${firstNames[i]} ${lastNames[i]}"`, { _id }, {
      _id,
      firstName: firstNames[i],
      lastName: lastNames[i],
      email: `${firstNames[i].toLowerCase()}.${lastNames[i].toLowerCase()}@example.com`,
      phoneNumber: { primary: `713555${String(1000 + i)}` },
      address: { line1: `${100 + i} Main St`, city: place.city, county: 'Harris', zip: place.zip },
      orgs: [orgId]
    });
  }

  // Events (the first one has registered clients)
  const eventData = [
    { name: 'Community Health Fair', date: new Date('2026-12-12T10:00:00Z'), services: [0, 1], attendees: clientIds.slice(0, 5) },
    { name: 'Winter Food Drive', date: new Date('2026-12-19T09:00:00Z'), services: [1], attendees: clientIds.slice(5, 8) },
    { name: 'Flu Shot Day', date: new Date('2027-01-09T13:00:00Z'), services: [2], attendees: [] }
  ];
  for (let i = 0; i < eventData.length; i++) {
    const _id = new mongoose.Types.ObjectId(ids.events[i]);
    const e = eventData[i];
    await ensure(events, `event "${e.name}" (${e.attendees.length} registered)`, { _id }, {
      _id,
      org: orgId,
      name: e.name,
      date: e.date,
      description: `${e.name} for local residents`,
      address: { line1: '4800 Calhoun Rd', city: 'Houston', county: 'Harris', zip: '77004' },
      services: e.services.map((s) => new mongoose.Types.ObjectId(ids.services[s])),
      attendees: e.attendees
    });
  }

  // Second organization with one client, service and event (S1 isolation test data)
  const otherOrg = new mongoose.Types.ObjectId(ids.otherOrg);
  if (otherOrg.equals(orgId)) {
    throw new Error('ORG_ID must not be 6b1300000000000000000900; that ID is reserved for the test organization');
  }
  await ensure(orgs, 'organization "Eastside Clinic" (isolation test)', { _id: otherOrg }, { _id: otherOrg, name: 'Eastside Clinic' });
  const otherClient = new mongoose.Types.ObjectId(ids.otherClient);
  await ensure(clients, 'client "Olivia Other" (Eastside Clinic)', { _id: otherClient }, {
    _id: otherClient,
    firstName: 'Olivia',
    lastName: 'Other',
    phoneNumber: { primary: '7135559999' },
    address: { line1: '9 East St', city: 'Houston', county: 'Harris', zip: '77011' },
    orgs: [otherOrg]
  });
  const otherService = new mongoose.Types.ObjectId(ids.otherService);
  await ensure(services, 'service "Dental Checkup" (Eastside Clinic)', { _id: otherService }, {
    _id: otherService, name: 'Dental Checkup', description: 'Free dental exams', status: 'Active', org: otherOrg
  });
  const otherEvent = new mongoose.Types.ObjectId(ids.otherEvent);
  await ensure(events, 'event "Eastside Dental Day" (Eastside Clinic)', { _id: otherEvent }, {
    _id: otherEvent,
    org: otherOrg,
    name: 'Eastside Dental Day',
    date: new Date('2026-12-15T10:00:00Z'),
    address: { line1: '9 East St', city: 'Houston', county: 'Harris', zip: '77011' },
    services: [otherService],
    attendees: [otherClient]
  });

  // Indexes for common lookups (creating an existing index is a no-op)
  await users.collection.createIndex({ username: 1, org: 1 }, { unique: true });
  await clients.collection.createIndex({ orgs: 1, lastName: 1, firstName: 1 });
  await events.collection.createIndex({ org: 1, date: -1 });
  await services.collection.createIndex({ org: 1, name: 1 });
  summary.push('ensured     indexes on users, clients, events, services');

  console.log('\nSummary:');
  summary.forEach((line) => console.log('  ' + line));
  console.log('\nDone. Log in with admin/admin (editor) or user/user (viewer).');
}

run()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Database initialization failed:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
