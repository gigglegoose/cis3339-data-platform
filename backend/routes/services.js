// This file contains API endpoints for the "services" collection.
// Login and role checks run before these routes (auth/requireRole.js).
// S1: every query is limited to the logged-in user's organization with withOrg.

const express = require('express');
const router = express.Router();

const { services, events } = require('../models/models');
const { withOrg, notFound, escapeRegex, stripProtected } = require('../auth/withOrg');

// GET all services of the user's organization
router.get('/', async (req, res, next) => {
  try {
    res.json(await services.find(withOrg({}, req)).sort({ name: 1 }));
  } catch (err) {
    next(err);
  }
});

// GET one service by ID
router.get('/id/:id', async (req, res, next) => {
  try {
    const service = await services.findOne(withOrg({ _id: req.params.id }, req));
    if (!service) return notFound(res, 'Service');
    res.json(service);
  } catch (err) {
    next(err);
  }
});

// GET services by name or description
router.get('/search', async (req, res, next) => {
  try {
    const filter = {};
    switch (req.query.searchBy) {
      case 'name':
        filter.name = { $regex: escapeRegex(req.query.name), $options: 'i' };
        break;
      case 'description':
        filter.description = { $regex: escapeRegex(req.query.description), $options: 'i' };
        break;
      default:
        return res.status(400).json({ error: 'searchBy must be "name" or "description"' });
    }
    res.json(await services.find(withOrg(filter, req)));
  } catch (err) {
    next(err);
  }
});

// POST create a service in the user's organization
router.post('/', async (req, res, next) => {
  try {
    const newService = stripProtected(req.body, ['org']);
    newService.org = req.user.orgId;
    await services.create(newService);
    res.status(201).send('New service created successfully');
  } catch (err) {
    next(err);
  }
});

// PUT update a service of the user's organization
router.put('/update/:id', async (req, res, next) => {
  try {
    const updated = await services.findOneAndUpdate(
      withOrg({ _id: req.params.id }, req),
      stripProtected(req.body, ['org']),
      { new: true, runValidators: true }
    );
    if (!updated) return notFound(res, 'Service');
    res.send('Service updated successfully');
  } catch (err) {
    next(err);
  }
});

// DELETE a service, only if no event uses it
router.delete('/:id', async (req, res, next) => {
  try {
    const service = await services.findOne(withOrg({ _id: req.params.id }, req));
    if (!service) return notFound(res, 'Service');

    const inUse = await events.exists(withOrg({ services: service._id }, req));
    if (inUse) {
      return res.status(409).json({ error: 'Service can not be deleted since it is being used by events' });
    }

    await services.deleteOne({ _id: service._id });
    res.send('Service deleted successfully');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
