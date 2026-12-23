# FoodFuse

An integrated food delivery platform connecting **Customers**, **Restaurants**, **Delivery Drivers**, and **Administrators** with real-time order synchronization via Socket.IO.

## Folder Structure

```text
/
├── server.ts                  # Express REST API, Socket.IO hub, security middleware, Vite integration
├── server/
│   ├── types.ts               # Domain interfaces matching all database collections
│   ├── auth.ts                # scrypt password hashing, HMAC-SHA256 JWT tokens, RBAC middleware
│   └── store.ts               # Atomic file-backed persistent store with initial catalog seed
├── src/
│   ├── App.tsx                # Unified app shell, Customer storefront, Socket.IO client
│   ├── types.ts               # Shared frontend interfaces
│   ├── index.css              # Tailwind v4 tokens, typography, light/dark variants
│   ├── lib/api.ts             # Fetch client with in-memory JWT refresh handling
│   └── components/
│       ├── AuthModal.tsx      # Sign in, register (all roles), password reset, first-run admin setup
│       ├── CartDrawer.tsx     # Multi-restaurant cart, coupons, address picker, checkout
│       ├── DishDetailModal.tsx# Product details, prep time, quantity stepper
│       ├── FoodImage.tsx      # Resilient imagery with styled fallback
│       ├── OrderTrackingView.tsx # Real-time order stepper, SVG route map, reviews, support
│       ├── ProfileView.tsx    # Profile details and saved delivery addresses
│       ├── RestaurantConsole.tsx # Order queue, menu CRUD, availability, kitchen profile
│       ├── DriverConsole.tsx  # Online toggle, open pickups, live delivery progression, earnings
│       └── AdminConsole.tsx   # Analytics, approvals, commissions, driver dispatch, promos, exports
└── tests/
    └── api.test.ts            # Unit and workflow verification tests

├── backend/                   # Standalone Node.js + Express + MongoDB (Mongoose) API
│   ├── .env.example           # PORT, MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET
│   ├── package.json           # dev, start, seed scripts
│   └── src/
│       ├── config/db.js       # Mongoose connection helper
│       ├── models/index.js    # 16 related Mongoose schemas with indexes
│       ├── seed.js            # Idempotent catalog, restaurant, coupon & settings seed
│       └── server.js          # Express REST API + Socket.IO + JWT/RBAC + static food images
└── flutter_app/               # Standalone Flutter & Dart Material 3 mobile app
    ├── pubspec.yaml           # dio, provider, flutter_secure_storage, socket_io_client
    └── lib/
        ├── main.dart          # App entry, light/dark Material 3 theme
        ├── config/api_config.dart # --dart-define=API_BASE_URL runtime config
        ├── models/models.dart # Typed domain models matching MongoDB backend
        ├── services/api_service.dart # Dio client + secure token refresh interceptor
        ├── providers/app_provider.dart # State management + Socket.IO sync
        └── screens/           # MainShell, HomeScreen, CartSheet, Orders, Favorites, Profile
```

## Environment Variables

Configure via `.env` (or AI Studio **Settings → Secrets**):

- `JWT_SECRET` — Secret used to sign access and refresh JWTs (ephemeral per-boot fallback if unset).
- `ADMIN_INITIAL_PASSWORD` — Optional administrator bootstrap password. When unset and no admin is claimed yet, the first-run setup UI claims admin access once and locks itself.
- `MONGODB_URI` — Optional connection string for external MongoDB Atlas production deployments.
- `PAYMENT_WEBHOOK_SECRET` — Optional HMAC secret for verifying `/api/payments/webhook` signatures.
- `PORT` — HTTP & Socket.IO server port (default `3000`).

## REST API Endpoints

### Authentication
- `GET /api/auth/setup-status`
- `POST /api/auth/claim-admin`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/auth/refresh-token`
- `POST /api/auth/forgot-password`
- `GET /api/auth/me`

### Customer & Catalog
- `GET /api/users/profile`, `PUT /api/users/profile`
- `GET /api/users/orders`
- `GET /api/users/addresses`, `POST /api/users/addresses`, `DELETE /api/users/addresses/:id`
- `POST /api/users/favorites/:restaurantId`
- `GET /api/users/notifications`, `POST /api/users/notifications/read-all`
- `GET /api/categories`, `GET /api/banners`, `GET /api/settings/public`
- `GET /api/coupons/public`, `POST /api/coupons/validate`
- `GET /api/restaurants`, `GET /api/restaurants/:id`, `POST /api/restaurants`, `PUT /api/restaurants/:id`
- `GET /api/products`, `GET /api/products/:id`, `POST /api/products`, `PUT /api/products/:id`, `DELETE /api/products/:id`

### Cart, Orders, Payments & Drivers
- `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:productId`, `DELETE /api/cart/restaurant/:restaurantId`
- `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `PUT /api/orders/:id/status`, `POST /api/orders/:id/cancel`
- `POST /api/payments`, `GET /api/payments/:id`, `POST /api/payments/webhook`
- `GET /api/drivers/me`, `GET /api/drivers/available`, `POST /api/drivers/availability`
- `POST /api/deliveries/:orderId/accept`, `POST /api/deliveries/assign`, `PUT /api/deliveries/:orderId/status`
- `GET /api/reviews`, `POST /api/reviews`
- `GET /api/support`, `POST /api/support`, `PUT /api/support/:id`

### Restaurant & Admin
- `GET /api/restaurant/dashboard`
- `GET /api/admin/dashboard`
- `GET /api/admin/users`, `PUT /api/admin/users/:id`
- `GET /api/admin/drivers`, `PUT /api/admin/drivers/:id`
- `GET /api/admin/orders`
- `GET /api/admin/restaurants`, `PUT /api/admin/restaurants/:id/status`
- `GET /api/admin/coupons`, `POST /api/admin/coupons`, `PATCH /api/admin/coupons/:id`, `DELETE /api/admin/coupons/:id`
- `POST /api/admin/categories`, `DELETE /api/admin/categories/:id`
- `GET /api/admin/banners`, `POST /api/admin/banners`, `DELETE /api/admin/banners/:id`
- `GET /api/admin/settings`, `PUT /api/admin/settings`
- `GET /api/admin/reviews`, `DELETE /api/admin/reviews/:id`
- `GET /api/admin/support`, `GET /api/admin/audit-logs`
- `GET /api/admin/reports?format=csv|json`

## Real-Time Socket.IO Events
- `order:created` — Broadcast to customer, restaurant, drivers, and admin rooms when an order is placed.
- `order:updated` — Broadcast whenever an order transitions status, is cancelled, or gets a driver assigned.
- `catalog:updated` / `restaurant:updated` — Broadcast when menus, banners, or kitchen profiles change.

## Scripts & Testing

```bash
npm run dev       # Start Express + Socket.IO + Vite dev server on port 3000
npm run build     # Build frontend bundle into dist/
npm run lint      # Type-check with tsc --noEmit
npx tsx tests/api.test.ts  # Run auth, RBAC, and workflow unit checks
```

## Running the Standalone Node.js + MongoDB Backend (`/backend`)

> Note: This AI Studio preview runs the React/TypeScript web version backed by Express + file storage so you can interact with it immediately in the browser. Use `/backend` and `/flutter_app` locally or in CI with MongoDB and the Flutter SDK.

```bash
cd backend
cp .env.example .env      # Set MONGODB_URI (local or MongoDB Atlas) and strong JWT secrets
npm install
npm run seed              # Seeds categories, restaurants, dishes, coupons & settings idempotently
npm run dev               # Starts Express + Mongoose + Socket.IO on port 3000
```

Or start **MongoDB 7 + the Node.js API** together with Docker Compose from the repo root:

```bash
export JWT_SECRET="replace-with-strong-random-secret"
export JWT_REFRESH_SECRET="replace-with-another-strong-random-secret"
docker compose up --build
```

The standalone `/backend` API now includes Restaurant Owner (`dashboard`, `restaurants`, `products`), Delivery Driver (`me`, `availability`, `available`, `accept`, `status`, payout transactions), and Admin (`dashboard`, `users`, `restaurants`, `drivers`, `orders`, `coupons`, `categories`, `settings`, `reviews`, `support`, `reports?format=csv|json`) routes in `backend/src/routes/partnerAdminRoutes.js`, matching the new Flutter screens (`RestaurantConsoleScreen`, `DriverConsoleScreen`, `AdminConsoleScreen`, plus order ratings, address creation, and support tickets).

## Running the Standalone Flutter & Dart App (`/flutter_app`)

```bash
cd flutter_app
flutter pub get

# Android Emulator (uses default http://10.0.2.2:3000)
flutter run

# iOS Simulator / Web / Physical Device
flutter run --dart-define=API_BASE_URL=http://localhost:3000
flutter run --dart-define=API_BASE_URL=https://your-api-domain.com

# Production builds
flutter build apk --release --dart-define=API_BASE_URL=https://your-api-domain.com
flutter build appbundle --release --dart-define=API_BASE_URL=https://your-api-domain.com
flutter build web --release --dart-define=API_BASE_URL=https://your-api-domain.com
```

## Production & Backup Notes
- In production hosting (Render, Railway, Cloud Run), enable HTTPS, set strong `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_INITIAL_PASSWORD`, and `PAYMENT_WEBHOOK_SECRET` secrets, and point `MONGODB_URI` to MongoDB Atlas with automated daily snapshots.
- Back up `data/foodfuse-db.json` (when using local file persistence) via scheduled encrypted object storage snapshots.
