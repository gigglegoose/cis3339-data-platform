// Claude (Anthropic) assistance was used in writing the code for this program.
// This is the main file for the backend

// import functionalities
const express = require('express');
const mongoose = require('mongoose');
const morgan = require('morgan');

const cors = require('cors');
// allow using a .env file
require('dotenv').config(); //require the dotenv

// creates a new instance of express application
const app = express();

// add cors header to the server
// S1: only the configured frontend address may call the API from a browser
// CORS_ORIGIN may list several addresses separated by commas
// (5173 = npm run dev, 4173 = npm run serve for the production build)
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((o) => o.trim());
app.use(
  cors({
    origin: (origin, callback) => callback(null, allowedOrigins.includes(origin))
  })
);

// suppress mongoose warning to prepare for new version
mongoose.set('strictQuery', false);

// sets up mongoose for the mongoDB connection
mongoose
  .connect(process.env.MONGO_URL)
  .then(() => {
    console.log('Database connection Success!');
  })
  .catch((err) => {
    console.error('Mongo Connection Error', err);
  });

// declare port number for the api
const PORT = process.env.PORT || 3000;

// setup and access request body
app.use(express.json());
app.use(morgan('dev'));

// B2: public health check (no login needed)
app.get('/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'error',
    db: connected ? 'connected' : 'disconnected'
  });
});

// S1: every client, event and service request needs a login token,
// and only editors may create, update or delete
const requireRole = require('./auth/requireRole');
app.use(['/clients', '/events', '/services'], requireRole);

// setup middle ware for routes
app.use('/clients', require('./routes/clients'));
app.use('/events', require('./routes/events'));
app.use('/org', require('./routes/org'));
app.use('/services', require('./routes/services'));
app.use('/users', require('./routes/users'));

// B2: unknown addresses return JSON instead of an HTML page
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// B2: one error handler for the whole API. Returns { "error": "message" }
// and never sends stack traces or raw database errors to the browser.
// eslint-disable-next-line no-unused-vars
app.use(function (err, req, res, next) {
  console.error(err);
  let status = err.statusCode || 500;
  let message = 'Something went wrong on the server. Please try again.';
  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid ID';
  } else if (status < 500 && err.message) {
    message = err.message;
  }
  res.status(status).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
