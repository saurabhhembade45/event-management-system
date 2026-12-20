# Eventopia – Event Management System

**Frigga Cloud Labs · Software Developer Intern · MERN Assessment**

Branch `frigga-assessment` · Active frontend [event-frontend2](event-frontend2/) · API [event-backend](event-backend/)

## 1. Project overview

Eventopia brings campus clubs, event discovery and paid registration into one application. Students can find an event, check their registration status and download a receipt. Administrators manage the clubs and events that appear in the catalogue.

## 2. Problem statement

When event announcements, registration forms and payment records live in separate places, students have to check multiple sources to confirm a booking. Organizers also need a reliable way to associate each payment with the correct participant and event.

## 3. Project objectives

- Connect events to their organizing clubs so students can browse by club.
- Verify email ownership before completing registration.
- Tie paid participation to the signed-in user and a server-verified order.
- Restrict catalogue changes to administrators.

## 4. Key features

| Area | Implemented functionality |
| --- | --- |
| Accounts | Email OTP registration, code resend, login and session restoration |
| Discovery | Club listings, event search, club filters, event details and participant counts |
| Administration | Create and delete clubs and events, with image uploads via Cloudinary |
| Booking | Razorpay test checkout, payment verification, registration status and personal booking history |
| Receipts | Client-side PDF download from the receipt page |

**AI recommendations have been removed.** The active client has no recommendation UI or API helper. The backend has no Gemini configuration, recommendation controller, mounted route or Gemini dependency.

## 5. Technology stack

| Layer | Technologies |
| --- | --- |
| Browser | React 19, Vite 8, React Router, Axios, Tailwind CSS, Recharts, html2pdf.js |
| API | Node.js, Express 5, Mongoose 9 |
| Storage | MongoDB for application records, Cloudinary for images |
| Authentication and security | bcrypt, JSON Web Tokens, Helmet, Express Rate Limit |
| Integrations | Razorpay, Resend, Brevo, Nodemailer |
| Verification | Node.js test runner, Vite production build, npm audit |

## 6. System architecture

```mermaid
flowchart LR
    UI["React client · event-frontend2"] -->|Axios /api/v1| API["Express API"]
    API -->|Mongoose| DB[(MongoDB)]
    API -->|Image uploads| Media[Cloudinary]
    API -->|OTP delivery| Mail["Resend / Brevo / SMTP"]
    API -->|Orders and verification| Pay[Razorpay]
    UI -->|Checkout| Pay
```

The API calculates the order amount from the stored event fee. After checkout, the client submits payment details to the API, which checks the signature and order metadata before recording participation.

## 7. Project folder structure

```text
.
├── .code0/tasks/             Code0 task records
├── event-backend/
│   ├── config/               Database, mail, media and payment clients
│   ├── controllers/          Request handlers
│   ├── middleware/           Authentication, roles and request checks
│   ├── models/               Mongoose schemas
│   ├── routes/               Express routers
│   ├── test/                 Email and security tests
│   └── index.js              Express entry point
├── event-frontend2/          Active Vite application
│   ├── public/
│   └── src/
│       ├── api/              Axios client and API calls
│       ├── components/       Shared UI and route protection
│       ├── context/          Authentication state
│       ├── pages/            Application screens
│       └── App.jsx           Client routes
├── event-frontend/           Legacy client, excluded from setup
└── README.md
```

## 8. Prerequisites

- Git, Node.js 22.12+ on the 22.x line or a newer supported LTS release, and npm
- A running MongoDB instance or accessible Atlas database
- A configured email provider for registration and a Cloudinary account for image uploads
- A Razorpay test key pair for checkout. The API initializes the SDK on demand and can start without payment credentials.

## 9. Local installation and setup

Run these PowerShell commands from the repository root. Confirm the branch output is `frigga-assessment`. The copy steps preserve existing local configuration.

```powershell
git branch --show-current
Set-Location event-backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }

Set-Location ../event-frontend2
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
Set-Location ..
```

Configure both files using section 10, then start each service in a separate terminal from the repository root.

**Terminal 1 — API**

```powershell
Set-Location event-backend
npm run dev
```

**Terminal 2 — web client**

```powershell
Set-Location event-frontend2
npm run dev
```

Wait for MongoDB to connect and confirm Vite is listening on port 5173. Open [http://localhost:5173](http://localhost:5173). The public [event list](http://localhost:3000/api/v1/events/getAllEvents) is a quick way to check API and database connectivity.

## 10. Environment variable configuration

Use local values in the two `.env` files. Keep credentials out of Git. Vite exposes `VITE_*` values to the browser.

**`event-backend/.env`**

```dotenv
NODE_ENV=development
PORT=3000
MONGO_URL=mongodb://127.0.0.1:27017/eventopia
JWT_SECRET=<generate-a-long-random-secret>
ADMIN_EMAIL=admin@example.com
CORS_ORIGINS=http://localhost:5173

CLOUD_NAME=<cloudinary-cloud-name>
API_KEY=<cloudinary-api-key>
API_SECRET=<cloudinary-api-secret>

RAZORPAY_KEY_ID=rzp_test_<key-id-suffix>
RAZORPAY_KEY_SECRET=<test-key-secret>

RESEND_API_KEY=<resend-api-key>
RESEND_FROM=events@example.com
BREVO_API_KEY=<brevo-api-key>
BREVO_FROM=events@example.com
MAIL_HOST=smtp.example.com
MAIL_PORT=587
MAIL_USER=<smtp-user>
MAIL_PASS=<smtp-password>
MAIL_FROM=events@example.com
```

Set `ADMIN_EMAIL` to an address you control before registering the administrator. Leave it blank for student-only registration. Changing this value does not update existing accounts. Additional allowed origins are comma-separated. For email, configure at least one provider with a valid sender and leave unused provider settings blank. Delivery tries Resend, then Brevo, then SMTP.

**`event-frontend2/.env`**

```dotenv
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

Use the same hostname for both services so cookie handling is consistent. Restart the development servers after changing configuration.

## 11. Backend API endpoints

All paths are relative to `/api/v1`. Access levels describe the Express routes. The React client also protects its application pages.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/register` | Public | Start email verification |
| POST | `/verify-otp` | Public | Verify code and start a session |
| POST | `/resend-otp` | Public | Request a replacement code |
| POST | `/login` | Public | Authenticate an account |
| GET | `/dashboard` | Signed in | Read session identity |
| POST | `/logout` | Conditional¹ | Clear session cookie |
| GET | `/clubs/getClubs` | Public | List clubs |
| POST | `/clubs/createClub` | Admin | Create club |
| DELETE | `/clubs/deleteClub/:id` | Admin | Delete club |
| GET | `/events/getAllEvents` | Public | List events |
| GET | `/events/club/:clubId` | Public | List events for a club |
| GET | `/events/:eventId` | Public | Read event details |
| POST | `/events/createEvent` | Admin | Create event |
| DELETE | `/events/deleteEvent/:id` | Admin | Delete event |
| GET | `/participants/count/:eventId` | Public | Count participants |
| GET | `/participants/my` | Signed in | List personal bookings |
| GET | `/participants/check/:eventId` | Signed in | Check participation |
| POST | `/payment/createOrder` | Signed in | Create Razorpay order |
| POST | `/payment/verify-payment` | Signed in | Verify payment and record participation |

¹ The logout route is registered inside the authenticated dashboard handler. See section 18.

## 12. Authentication and authorization workflow

1. Registration hashes the password and creates a pending OTP record. The server assigns `Admin` when the email matches `ADMIN_EMAIL` and `Student` otherwise.
2. The user submits the emailed code within five minutes. Successful verification completes registration and signs the user in.
3. Login and verification issue a two-hour HS256 JWT in the HTTP-only `eventopia_session` cookie.
4. Axios sends credentials and adds `X-Eventopia-Request: 1` to mutations. The client calls `GET /dashboard` to restore session state.
5. The API verifies the cookie or a bearer JWT. Admin middleware checks the signed role before allowing club or event changes.

## 13. Database models and relationships

| Model | Data and relationships |
| --- | --- |
| User | Account identity, password hash, college and role. One administrator can create multiple clubs. |
| OTP | Pending registration data and hashed code keyed by email, with a five-minute TTL index. |
| Club | Club information and a reference to its creator in User. |
| Event | Event details and fee, with a reference to one Club. |
| Participant | Links one User to one Event and stores participant and payment details. A unique user/event index prevents duplicate registrations. |

The Participant collection implements the many-to-many relationship between users and events.

## 14. Security features

- bcrypt hashes passwords and OTPs. The OTP attempt guard locks verification after five failed attempts.
- Helmet sets HTTP headers. The API checks mutation origins and requires the request marker for cookie-authenticated writes.
- Authentication and payment endpoints have rate limits. Middleware rejects MongoDB operators and checks route identifiers.
- JSON and URL-encoded bodies are limited to 1 MB. File uploads are limited to one file of up to 5 MB.
- Payment verification checks the signature and binds the order to the authenticated user and event.

## 15. Testing and verification results

The assessment checks ran on `frigga-assessment` with Node.js 26.14.0 and npm 11.21.3.

| Check | Verified result |
| --- | --- |
| Backend · `npm test` | **16/16 passed**, 0 failed, 0 skipped |
| Frontend production build | **Passed** with Vite 8.4.4. The in-memory build transformed 3,092 modules in 4.03 seconds. |
| Frontend · `npm run lint` | **Failed** with 38 problems (37 errors and 1 warning) |
| Frontend · npm registry audit | 0 reported vulnerabilities |
| Backend · npm registry audit | **12 vulnerabilities** (10 high and 2 moderate) |

The build used Vite’s production API with `write: false`. The reproduction command below writes the normal `dist/` output. Both registry audits included development dependencies. Advisory counts can change over time.

### Automated coverage

The suite includes four [email tests](event-backend/test/email.test.js), eight [security tests](event-backend/test/security.test.js) and four [Razorpay order creation tests](event-backend/test/paymentOrder.test.js). The security tests include session checks, OTP lockout, signature verification, order ownership and duplicate registration rejection.

| Razorpay order creation test | What it verifies |
| --- | --- |
| Test credentials | Missing, malformed or live key IDs and a missing secret prevent client initialization. Unavailable configuration returns HTTP 503. |
| Order ownership and price | Checkout receives the SDK’s public key ID. The server uses the authenticated user and converts the stored ₹12.34 fee to 1,234 paise despite conflicting client input. |
| Invalid requests | Invalid IDs, missing events, fees below ₹1, fractional paise and unsafe amounts are rejected before checkout. |
| Safe diagnostics | A simulated SDK rejection produces a classified log entry with the provider status. Raw sensitive details stay out of logs and responses. |

### Installation and startup checks

Both projects passed `npm ci --dry-run --ignore-scripts --no-audit --no-fund --offline`. This checks dependency resolution without performing a clean install. In isolated startup checks, Vite served the application HTML (HTTP 200) and Express rejected an unauthenticated dashboard request (HTTP 401). The API check stubbed MongoDB connection and index operations.

### Manual testing

No additional developer-confirmed manual results were supplied for this review. The screenshots illustrate the interface. End-to-end browser flows, live email delivery, Cloudinary uploads and Razorpay transactions remain unverified. Payment tests used simulated SDK responses.

### Reproduce the checks

Run from the repository root after installation. Run each command independently so the audit and lint findings do not prevent the other checks.

```powershell
Set-Location event-backend
npm test
npm audit --prefer-online --include=dev
Set-Location ../event-frontend2
npm run build
npm run lint
npm audit --prefer-online --include=dev
```

## 16. Code0 development activities

The [Code0 task records](.code0/tasks/) describe the assisted work. The checks below were performed separately against the resulting code.

| Activity | How Code0 helped | Independent verification and outcome |
| --- | --- | --- |
| Local setup | Moved the active client’s API URL into environment configuration and updated CORS handling. | Checked both environment templates, Axios configuration and allowed origins. Both installation dry runs and isolated startup checks passed. |
| OTP delivery | Added provider fallback, SMTP retries and safer diagnostics. | All four email tests passed with simulated provider responses. Delivery to a real inbox remains unverified. |
| AI feature removal | Removed recommendation UI, client requests, server routes and Gemini dependencies. | Searched both active projects for remaining integration references and rebuilt the frontend. No references were found and the build passed. |
| Security hardening | Added request checks, OTP attempt limits and payment verification safeguards. | All eight security tests passed. The registry audit still reports 12 backend vulnerabilities. |
| Code quality cleanup | Identified lint and dependency cleanup tasks before a Code0 Copilot connection issue interrupted the work. | A separate ESLint run reported 37 errors and 1 warning. Cleanup remains incomplete. |

## 17. Application screenshots

### Sign in

Returning users sign in with their email address and password.

![Sign in](screenshots/login.png)

### Create an account

New users enter their name, email and password, then select their college.

![Create an account](screenshots/register.png)

### Dashboard overview

The dashboard shows event and club totals alongside upcoming events.

![Dashboard overview](screenshots/dashboard.png)

### Club directory

Club cards introduce campus communities and their areas of interest.

![Club directory](screenshots/clubs.png)

### Explore events

Compare event dates, venues and registration fees before opening an event.

![Explore events](screenshots/events.png)

### Event details

The HACK-A-BIT 2.0 page shows the schedule, venue, ticket price and booking button.

![Event details](screenshots/event-details.png)

### My bookings

The calendar shows bookings for the selected date and distinguishes upcoming events from completed ones.

![My bookings](screenshots/bookings.png)

### Admin analytics

The admin view shows booking trends and category distribution. User and booking totals are sample figures.

![Admin analytics](screenshots/analytics.png)

### Account settings

The account panel displays the signed-in user’s role and logout option.

![Account settings](screenshots/settings.png)

## 18. Known limitations

- [User.js](event-backend/routes/User.js) registers logout inside the authenticated dashboard handler. Logout can return HTTP 404 before the first successful dashboard request.
- Checkout requires a matching Razorpay test key pair. The server accepts fees of at least ₹1 in whole paise. Free events have no registration path through this endpoint.
- [Analytics.jsx](event-frontend2/src/pages/Analytics.jsx) uses sample user and booking totals. Only the event count is fetched from the event list.
- Frontend lint still fails. Reported issues include unused imports and an unnecessary regular expression escape.
- The backend audit reports 10 high and 2 moderate vulnerabilities. One affected dependency path includes Puppeteer, `chromium-bidi` and Zod. npm proposes a breaking Puppeteer upgrade, which requires compatibility testing.

## 19. Future improvements

1. Register logout at router initialization and test it immediately after login.
2. Verify the complete checkout flow with Razorpay test credentials and add a free-event registration path with duplicate checks.
3. Review affected dependencies, remove unused packages and retest after upgrades.
4. Replace sample analytics with server-side aggregates protected by administrator authorization.
5. Resolve lint findings and add browser tests for registration, administration and booking history.

## 20. Author

**Saurabh Hembade**

Software Developer Intern assessment · Frigga Cloud Labs
