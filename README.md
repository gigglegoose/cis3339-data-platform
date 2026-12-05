# Data Platform (CIS 3339)

A web app for Community Health Workers to manage clients, events and services, register clients for events, and view attendance on a dashboard.

- **Frontend:** Vue 3, Vite, Vue Router, Pinia, Tailwind CSS (`frontend/`)
- **Backend:** Node.js, Express, Mongoose, JWT login (`backend/`)
- **Database:** MongoDB Atlas (cloud), reachable remotely

Group members: Amna Ahmed, Waqar Khan, Oluwatosin E Onafowokan, Getzy Palacios, and Briana Suarez.

This project builds on the CIS 4339 template by Jeremy Griffith and Edwin Charly (Spring 2023) and Elliot Farmer Garcia, Agatha Molski and Chris Blanco (Fall 2022).

## Demo accounts

| Username | Password | Role | Can do |
|---|---|---|---|
| `admin` | `admin` | editor | View, create, update and delete clients, events and services; register clients for events |
| `user` | `user` | viewer | View and search only |

## How to deploy and run

### 1. Requirements

- Node.js 18 or newer (tested with Node 22) and npm
- Git
- The two `.env` files submitted on Canvas. They are not in this repository because it is public.

### 2. Get the code

```
git clone https://github.com/gigglegoose/cis3339-data-platform.git
cd cis3339-data-platform
```

### 3. Configure and start the backend

1. Put the submitted `backend/.env` in the `backend` folder. It contains:

   | Variable | Purpose |
   |---|---|
   | `MONGO_URL` | MongoDB Atlas connection string (includes the database name `dataplatform`) |
   | `PORT` | Port the API listens on (`3000`) |
   | `ORG_ID` | ID of the organization this app instance serves |
   | `JWT_SECRET` | Secret used to sign login tokens |
   | `CORS_ORIGIN` | Frontend addresses allowed to call the API, separated by commas (`http://localhost:5173,http://localhost:4173`) |

2. Install packages and start the API:

   ```
   cd backend
   npm install
   npm start
   ```

   The terminal should show `Server listening on port 3000` and `Database connection Success!`. Open <http://localhost:3000/health> to check: it returns `{"status":"ok","db":"connected"}`.

3. **Only for a new, empty database:** run `npm run db:init` once (see "Database setup" below). The submitted Atlas database is already initialized.

### 4. Configure and start the frontend

Open a second terminal from the project folder.

1. Put the submitted `frontend/.env` in the `frontend` folder. It contains one variable:

   | Variable | Purpose |
   |---|---|
   | `VITE_ROOT_API` | Address of the backend API (`http://localhost:3000`) |

2. Install packages, then either run the development server or the production build:

   ```
   cd frontend
   npm install
   npm run dev
   ```

   Open <http://localhost:5173> and log in with one of the demo accounts.

   **Production build:**

   ```
   npm run build
   npm run serve
   ```

   Open <http://localhost:4173>. Vite reads `VITE_ROOT_API` when building, so rebuild after changing it.

### 5. Hosting online (optional)

- **Backend:** any Node.js host (for example Render or Railway). Set the same variables as `backend/.env` in the host's settings, use `npm install` as the build command and `npm start` as the start command. Add the deployed frontend address to `CORS_ORIGIN`.
- **Frontend:** any static host (for example Netlify or Vercel). Build command `npm run build`, publish folder `frontend/dist`, and set `VITE_ROOT_API` to the deployed backend address. Add a rewrite rule that serves `index.html` for every path, so refreshing a page such as `/clientdetails/<id>` works.
- **Database:** MongoDB Atlas network access is set to `0.0.0.0/0`, so hosted backends and graders can connect.

## Database setup (`npm run db:init`)

`backend/db-init.js` prepares an empty database. It creates:

- the organization whose `_id` equals `ORG_ID`
- the `admin` (editor) and `user` (viewer) accounts, with bcrypt-hashed passwords
- 16 sample clients, 3 services and 3 events, with clients registered for two events
- a second organization, "Eastside Clinic", with one client, service and event, used to test organization isolation (nobody can log in to it from this app)
- indexes on users, clients, events and services

The script is safe to run more than once: records that already exist are skipped, and it never deletes data. If `MONGO_URL` or `ORG_ID` is missing, it names the missing variable and stops without writing anything.

To use a different database, create a free MongoDB Atlas cluster, allow network access from `0.0.0.0/0`, put its connection string in `MONGO_URL`, choose any 24-character hex value for `ORG_ID`, and run `npm run db:init`.

## Security and API behavior

- Every client, event and service request needs a valid login token. Without one, the API returns `401`.
- **Organization isolation:** the login token carries the user's organization ID (`orgId`). Every client, event and service query adds that organization to its filter through one helper, `withOrg` (`backend/auth/withOrg.js`). Records of another organization are never listed or found by search, and reading, updating or deleting one returns `404`. An organization ID sent in a request body is ignored.
- Viewers can read data. Create, update, delete, register and deregister requests from a viewer return `403`.
- A wrong username and a wrong password both return the same message: "Invalid username or password".
- The API only accepts browser requests from the addresses listed in `CORS_ORIGIN`.
- Errors are returned as `{ "error": "message" }`, with no stack traces or database details.
- `GET /health` is public and reports whether the database is connected.
- Registering a client who is already registered returns `{ "message": "Already registered" }` and does not create a duplicate. Removing a client who never signed up returns `{ "message": "Not registered" }`. A client or event that does not exist, or belongs to another organization, returns `404`.

## Integration test checklist

### Automated API check

With the backend running and the database initialized, run this in the `backend` folder:

```
npm run check:api
```

It checks 25 rules (login, roles, organization isolation, registration and error format) and prints PASS or FAIL for each. It only reads data or tries changes the API must refuse, so it never changes the database.

### Manual checks in the browser

Run these with both servers running:

1. `http://localhost:3000/health` returns `"db":"connected"`.
2. Log in as `admin`/`admin`: the dashboard shows events and charts, and the Client Intake Form, Create Event and Create Service links appear.
3. As admin, create a client, find it with Find Client, update it, and register it for an event.
4. Log out, then try `admin` with a wrong password: "Invalid username or password" appears.
5. Log in as `user`/`user`: only the Find links appear, update and delete buttons are disabled, and typing `/clientform` in the address bar redirects away.
6. Refresh a details page while logged in: you stay logged in.
7. Stop the backend and reload Find Client: "Unable to reach the server" and a Retry button appear.

## More documentation

- `frontend/README.md`: frontend structure and production build notes
- `backend/README.md`: original backend template notes
- `SPRINT2-CHANGELOG.md`: Sprint 2 frontend changes
