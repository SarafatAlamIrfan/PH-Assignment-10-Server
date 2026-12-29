# StartupForge Server

REST API for **StartupForge**, a startup team builder platform where founders build teams and collaborators apply to join them.

**Live API:** https://ph-assignment-10-server-ruby.vercel.app
**Live site:** https://ph-assignment-10-client-delta.vercel.app
**Client:** https://github.com/SarafatAlamIrfan/PH-Assignment-10-Client

## Features

- JWT authentication: token created from the Better Auth session and stored in an **httpOnly cookie**
- `verifyToken` middleware loads the latest user from the database (role, blocked, premium)
- Role based access with `verifyRole("founder" | "collaborator" | "admin")`
- Opportunity search by role title or skills with MongoDB `$regex`
- Filter by work type and industry with MongoDB `$in`
- Server-side pagination for startups, opportunities and admin lists
- Free founders can post 3 opportunities, premium founders unlimited
- Stripe Checkout for the Premium Founder package, payments saved once per transaction
- Notifications for new applications, application decisions and startup approval
- Admin moderation: approve or remove startups, block users (blocked users are logged out)

## Project structure

```
config/db.js              MongoDB client and collections
middleware/verifyToken.js JWT check from the httpOnly cookie
middleware/verifyRole.js  role based access
routes/auth.js            /jwt, /logout, /me
routes/startups.js        startups CRUD and public listing
routes/opportunities.js   opportunities CRUD, search, filter, pagination
routes/applications.js    apply, withdraw, accept or reject
routes/stats.js           home, founder and collaborator statistics
routes/admin.js           users, startups and transactions for admins
routes/payments.js        Stripe Checkout
routes/bookmarks.js       saved startups
routes/notifications.js   user notifications
```

## API

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/jwt` | Logged in (Better Auth session) |
| POST | `/logout` | Public |
| GET | `/me` | Private |
| GET | `/startups?search=&industry=&page=&limit=` | Public |
| GET | `/startups/:id` | Public |
| GET | `/my-startup` | Founder |
| POST / PATCH / DELETE | `/startups`, `/startups/:id` | Founder (owner) |
| GET | `/opportunities?search=&workType=&industry=&sort=&page=&limit=` | Public |
| GET | `/opportunities/:id` | Public |
| GET | `/my-opportunities` | Founder |
| POST / PATCH / DELETE | `/opportunities`, `/opportunities/:id` | Founder (owner) |
| POST | `/applications` | Collaborator |
| GET | `/my-applications` | Collaborator |
| DELETE | `/applications/:id` | Collaborator (pending only) |
| GET | `/founder/applications` | Founder |
| PATCH | `/applications/:id/status` | Founder (owner) |
| GET | `/stats/public`, `/founder/stats`, `/collaborator/stats` | Public / Founder / Collaborator |
| GET | `/admin/stats`, `/admin/users`, `/admin/startups`, `/admin/payments` | Admin |
| PATCH | `/admin/users/:id/block`, `/admin/startups/:id/status` | Admin |
| DELETE | `/admin/startups/:id` | Admin |
| POST | `/payments/create-checkout-session`, `/payments/confirm` | Founder / Private |
| GET | `/bookmarks`, `/bookmarks/ids`; POST `/bookmarks/toggle` | Private |
| GET | `/notifications`; PATCH `/notifications/read-all` | Private |

## Database collections

`users`, `startups`, `opportunities`, `applications`, `payments`, `bookmarks`, `notifications` (plus `session` and `account` from Better Auth)

## Run locally

```bash
npm install
npm run dev
```

`.env` (see `.env.example`):

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
DB_NAME=startupforge
JWT_SECRET=your_jwt_secret
CLIENT_URL=http://localhost:3000
STRIPE_SECRET_KEY=your_stripe_secret_key
PREMIUM_PRICE=29
```

## Tech stack

Node.js, Express 5, MongoDB driver, jsonwebtoken, cookie-parser, Stripe
