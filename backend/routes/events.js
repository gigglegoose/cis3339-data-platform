// This file contains API endpoints for the "events" collection.
// Login and role checks run before these routes (auth/requireRole.js).
// S1: every query is limited to the logged-in user's organization with withOrg.

const express = require('express');
const router = express.Router();

const { events, clients } = require('../models/models');
const { withOrg, isId, notFound, escapeRegex, stripProtected } = require('../auth/withOrg');

// GET all events of the user's organization, newest first
router.get('/', async (req, res, next) => {
  try {
    res.json(await events.find(withOrg({}, req)).sort({ date: -1 }));
  } catch (err) {
    next(err);
  }
});

// GET one event by ID
router.get('/id/:id', async (req, res, next) => {
  try {
    const event = await events.findOne(withOrg({ _id: req.params.id }, req));
    if (!event) return notFound(res, 'Event');
    res.json(event);
  } catch (err) {
    next(err);
  }
});

// GET events by name or date
// Ex: '...?name=Food&searchBy=name'
router.get('/search', async (req, res, next) => {
  try {
    const filter = {};
    switch (req.query.searchBy) {
      case 'name':
        filter.name = { $regex: escapeRegex(req.query.name), $options: 'i' };
        break;
      case 'date':
        filter.date = req.query.eventDate;
        break;
      default:
        return res.status(400).json({ error: 'searchBy must be "name" or "date"' });
    }
    res.json(await events.find(withOrg(filter, req)));
  } catch (err) {
    next(err);
  }
});

// GET events a client is registered for
router.get('/client/:id', async (req, res, next) => {
  try {
    res.json(await events.find(withOrg({ attendees: req.params.id }, req)));
  } catch (err) {
    next(err);
  }
});

// GET events a client is not registered for
router.get('/client/:id/not-registered', async (req, res, next) => {
  try {
    res.json(await events.find(withOrg({ attendees: { $nin: [req.params.id] } }, req)));
  } catch (err) {
    next(err);
  }
});

// GET the attendee details of an event
router.get('/attendees/:id', async (req, res, next) => {
  try {
    const event = await events.findOne(withOrg({ _id: req.params.id }, req));
    if (!event) return notFound(res, 'Event');
    res.json(await clients.find(withOrg({ _id: { $in: event.attendees } }, req, 'orgs')));
  } catch (err) {
    next(err);
  }
});

// GET all events that use a given service
router.get('/service/:id', async (req, res, next) => {
  try {
    const data = await events
      .find(withOrg({ services: req.params.id }, req))
      .select({ _id: 1, name: 1, date: 1, address: { line1: 1 } })
      .lean();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET event attendance for the past two months for the dashboard
router.get('/attendance', async (req, res, next) => {
  try {
    const twoMonthsAgo = new Date();
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
    res.json(await events.find(withOrg({ date: { $gte: twoMonthsAgo } }, req)).sort({ date: 1 }));
  } catch (err) {
    next(err);
  }
});

// POST create an event in the user's organization
router.post('/', async (req, res, next) => {
  try {
    const newEvent = stripProtected(req.body, ['org', 'attendees']);
    newEvent.org = req.user.orgId;
    await events.create(newEvent);
    res.status(201).send('New event created successfully');
  } catch (err) {
    next(err);
  }
});

// PUT update an event of the user's organization.
// Attendees change only through /register and /deregister.
router.put('/update/:id', async (req, res, next) => {
  try {
    const updated = await events.findOneAndUpdate(
      withOrg({ _id: req.params.id }, req),
      stripProtected(req.body, ['org', 'attendees']),
      { new: true, runValidators: true }
    );
    if (!updated) return notFound(res, 'Event');
    res.send('Event updated successfully');
  } catch (err) {
    next(err);
  }
});

// Check the event and client IDs of a register/deregister request.
// Both must exist in the user's organization, otherwise the response is 404.
async function findEventAndClient(req, res) {
  const { event: eventId, client: clientId } = req.query;
  if (!isId(eventId) || !isId(clientId)) {
    res.status(400).json({ error: 'A valid event ID and client ID are required' });
    return null;
  }
  const event = await events.findOne(withOrg({ _id: eventId }, req));
  if (!event) {
    notFound(res, 'Event');
    return null;
  }
  const client = await clients.findOne(withOrg({ _id: clientId }, req, 'orgs'));
  if (!client) {
    notFound(res, 'Client');
    return null;
  }
  return { event, client };
}

// PUT register a client for an event (B1)
router.put('/register', async (req, res, next) => {
  try {
    const found = await findEventAndClient(req, res);
    if (!found) return;

    // One atomic update: adds the client only if they are not already registered
    const updated = await events.findOneAndUpdate(
      withOrg({ _id: found.event._id, attendees: { $ne: found.client._id } }, req),
      { $addToSet: { attendees: found.client._id } },
      { new: true }
    );
    if (!updated) return res.status(200).json({ message: 'Already registered' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// PUT remove a client from an event (B1)
router.put('/deregister', async (req, res, next) => {
  try {
    const found = await findEventAndClient(req, res);
    if (!found) return;

    // One atomic update: removes the client only if they are registered
    const updated = await events.findOneAndUpdate(
      withOrg({ _id: found.event._id, attendees: found.client._id }, req),
      { $pull: { attendees: found.client._id } },
      { new: true }
    );
    if (!updated) return res.status(200).json({ message: 'Not registered' });
    res.send('Client removed from event');
  } catch (err) {
    next(err);
  }
});

// DELETE an event, only if no clients are registered
router.delete('/:id', async (req, res, next) => {
  try {
    const event = await events.findOne(withOrg({ _id: req.params.id }, req));
    if (!event) return notFound(res, 'Event');
    if (event.attendees.length > 0) {
      return res.status(409).json({ error: "Event has attendees and can't be deleted" });
    }
    await events.deleteOne({ _id: event._id });
    res.send('Event deleted successfully');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
