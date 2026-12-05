// This file stores all the API endpoints for the "clients" collection.
// Login and role checks run before these routes (auth/requireRole.js).
// S1: every query is limited to the logged-in user's organization with withOrg.

const express = require('express');
const router = express.Router();

const { clients, events } = require('../models/models');
const { withOrg, orgObjectId, notFound, escapeRegex, stripProtected } = require('../auth/withOrg');

// Clients keep their organizations in an array field named "orgs"
const ORG_FIELD = 'orgs';

// GET all clients of the user's organization
router.get('/', async (req, res, next) => {
  try {
    res.json(await clients.find(withOrg({}, req, ORG_FIELD)));
  } catch (err) {
    next(err);
  }
});

// GET one client by ID
router.get('/id/:id', async (req, res, next) => {
  try {
    const client = await clients.findOne(withOrg({ _id: req.params.id }, req, ORG_FIELD));
    if (!client) return notFound(res, 'Client');
    res.json(client);
  } catch (err) {
    next(err);
  }
});

// GET clients by name or phone number
// Ex: '...?firstName=Bob&lastName=&searchBy=name'
router.get('/search', async (req, res, next) => {
  try {
    const conditions = [];
    switch (req.query.searchBy) {
      case 'name':
        if (req.query.firstName) {
          conditions.push({ firstName: { $regex: escapeRegex(req.query.firstName), $options: 'i' } });
        }
        if (req.query.lastName) {
          conditions.push({ lastName: { $regex: escapeRegex(req.query.lastName), $options: 'i' } });
        }
        break;
      case 'number':
        if (req.query.phoneNumber) {
          conditions.push({ 'phoneNumber.primary': { $regex: escapeRegex(req.query.phoneNumber), $options: 'i' } });
        }
        break;
      default:
        return res.status(400).json({ error: 'searchBy must be "name" or "number"' });
    }
    const filter = conditions.length ? { $and: conditions } : {};
    res.json(await clients.find(withOrg(filter, req, ORG_FIELD)));
  } catch (err) {
    next(err);
  }
});

// POST create a client in the user's organization
router.post('/', async (req, res, next) => {
  try {
    const newClient = stripProtected(req.body, [ORG_FIELD]);
    newClient.orgs = [req.user.orgId];
    await clients.create(newClient);
    res.status(201).send('New client created successfully');
  } catch (err) {
    next(err);
  }
});

// PUT update a client of the user's organization
router.put('/update/:id', async (req, res, next) => {
  try {
    const updated = await clients.findOneAndUpdate(
      withOrg({ _id: req.params.id }, req, ORG_FIELD),
      stripProtected(req.body, [ORG_FIELD]),
      { new: true, runValidators: true }
    );
    if (!updated) return notFound(res, 'Client');
    res.send('Client updated successfully');
  } catch (err) {
    next(err);
  }
});

// DELETE a client, only if they are not registered for any event
router.delete('/:id', async (req, res, next) => {
  try {
    const client = await clients.findOne(withOrg({ _id: req.params.id }, req, ORG_FIELD));
    if (!client) return notFound(res, 'Client');

    const registered = await events.exists(withOrg({ attendees: client._id }, req));
    if (registered) {
      return res.status(409).json({ error: "Client is signed up for events and can't be deleted" });
    }

    await clients.deleteOne({ _id: client._id });
    res.send('Client deleted successfully');
  } catch (err) {
    next(err);
  }
});

// GET number of clients per zip code for the dashboard
router.get('/byzip', async (req, res, next) => {
  try {
    const data = await clients.aggregate([
      { $match: { orgs: orgObjectId(req), 'address.zip': { $exists: true, $ne: '' } } },
      { $group: { _id: '$address.zip', count: { $sum: 1 } } }
    ]);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
