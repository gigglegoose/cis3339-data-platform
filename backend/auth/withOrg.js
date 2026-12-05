// S1: Organization isolation helpers.
// The organization always comes from the logged-in user's token (req.user.orgId),
// never from the request body, the URL, or process.env. Every client, event and
// service query passes its filter through withOrg, so one organization can never
// read or change another organization's records.

const mongoose = require('mongoose');

// Add the user's organization to a query filter.
// Clients store their organizations in an array named "orgs";
// events and services store one organization in "org".
function withOrg(filter, req, field = 'org') {
  return { ...filter, [field]: req.user.orgId };
}

// The user's organization as an ObjectId (needed in aggregation pipelines,
// where Mongoose does not convert strings automatically)
function orgObjectId(req) {
  return new mongoose.Types.ObjectId(req.user.orgId);
}

// True when the value is a valid MongoDB ObjectId
function isId(value) {
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value) && value.length === 24;
}

// Standard 404 response for a record that does not exist in this organization
function notFound(res, what) {
  return res.status(404).json({ error: `${what} not found` });
}

// Escape search text so characters like ( or * are matched literally
// instead of breaking the regular expression
function escapeRegex(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Remove fields that a request must never be allowed to change directly
function stripProtected(body, fields) {
  const copy = { ...body };
  ['_id', '__v', ...fields].forEach((field) => delete copy[field]);
  return copy;
}

module.exports = { withOrg, orgObjectId, isId, notFound, escapeRegex, stripProtected };
