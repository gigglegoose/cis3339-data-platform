// S1: Role check for every client, event and service request.
// - Every request needs a valid login token that names the user's organization
//   (401 if missing, invalid or expired).
// - Read requests (GET) are allowed for any logged-in user (viewer or editor).
// - Create, update, delete, register and deregister (POST/PUT/PATCH/DELETE)
//   are allowed only for editors (403 for viewers).

const jwt = require('jsonwebtoken');

module.exports = function requireRole(req, res, next) {
  const header = req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Please log in to continue' });
  }

  let user;
  try {
    user = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Your session has expired. Please log in again' });
  }
  // S1: tokens from before organization isolation have no orgId
  if (!user.orgId) {
    return res.status(401).json({ error: 'Your session has expired. Please log in again' });
  }
  req.user = user;

  if (req.method !== 'GET' && user.role !== 'editor') {
    return res.status(403).json({ error: 'Only editors can make changes' });
  }
  next();
};
