# Answers

## 1. Data Access Layer Evolution

**Question:** In the current NestJS backend, orders are stored as an in-memory array in `OrdersService`. If this were evolved into a production QDC system with thousands of orders and concurrent users, what changes would you make to the data access layer and service design, and why?

The current `orders.service.ts` relies on a module-level constant `const ORDERS: Order[]` (line 19) holding two hardcoded orders directly in the service file. This is a demo-only pattern with three critical failure modes in production: all data is lost on every server restart, there is no concurrency safety when multiple requests try to read or write simultaneously, and querying is limited to in-memory JavaScript iteration like the `.find()` call in `findOne()` (line 46) — which would become a full-table scan over thousands of records at runtime.

The right evolution is to introduce a Repository pattern. A dedicated `OrdersRepository` class would own all database interactions — raw queries, ORM methods, connection handling — and expose typed methods like `findById(id: string): Promise<Order>` and `findAllByStatus(status: GarmentStatus): Promise<Order[]>`. `OrdersService` would receive this repository through dependency injection and focus purely on business logic: orchestrating which methods to call, applying domain rules, and deciding what to return. This enforces the single responsibility principle and makes both layers independently testable.

For the database itself, PostgreSQL with TypeORM or Prisma is the natural fit. Orders have structured relationships — an Order contains many Garments, belongs to a Customer, and will eventually link to billing records — which maps cleanly to relational tables with foreign keys. These relationships are impossible to model efficiently in document stores without denormalization. Indexes should be added on `customerId`, `status`, and `createdAt` from day one since the most common queries will filter or sort on these columns. Any operation that touches multiple rows — like updating all garments in an order to `ready` — must be wrapped in a database transaction so partial failures can never leave the data in an inconsistent state.

---

## 2. Error Handling and API Design

**Question:** The `GET /api/orders/:id` endpoint currently returns either an `Order` or an `{ error: string }` object. What are the tradeoffs of this approach, and how would you improve error handling and API design for a real-world POS/ordering API?

The `getOrder()` handler in `orders.controller.ts` (line 21) declares its return type as `Order | { error: string }`. This is a silent API contract violation: a caller expecting an `Order` might receive `{ error: "Order with id X not found" }` with an HTTP 200 status, and nothing in the type system or HTTP layer signals that something went wrong. API consumers — whether they are mobile apps, frontend React code, or third-party integrations — must inspect the response body to decide if the call succeeded, which is fragile and inconsistent.

The immediate fix is to replace the conditional return with a NestJS built-in exception. Replacing lines 23–25 with `throw new NotFoundException(\`Order with id ${id} not found\`)` causes NestJS to automatically return an HTTP 404 with a structured JSON body: `{ statusCode: 404, message: "...", error: "Not Found" }`. This restores correct HTTP semantics, which matters enormously for POS systems — HTTP clients and proxies retry on 5xx errors and surface 4xx errors as user-visible failures without retrying. A mis-coded 200 with an error body bypasses all of this logic.

For a production-grade API, the deeper fix is a consistent response envelope across all endpoints: `{ success: boolean, data: T | null, error: string | null }`. This gives every consumer a single shape to parse regardless of endpoint. NestJS global exception filters make this straightforward to enforce centrally — you write one `AllExceptionsFilter` class, register it globally in `main.ts`, and every unhandled exception is formatted consistently without touching individual controllers. The result is an API that behaves predictably whether it returns a full Order, a 404, or an unexpected 500.

---

## 3. Frontend Structure for a Complex Dashboard

**Question:** The React frontend calls the backend directly with `fetch('http://localhost:3001/api/orders')` inside `useEffect`. If this UI needed to grow into a more complex dashboard (filters, pagination, multiple API calls), how would you structure the frontend code differently?

`App.tsx` currently has `fetch('http://localhost:3001/api/orders')` hardcoded on line 28 inside a `useEffect` with three manually managed state variables: `orders`, `loading`, and `error` (lines 18–20). This pattern works for a single fetch, but it does not scale. Every additional API call would require duplicating this loading/error state boilerplate. The hardcoded URL breaks the moment the app is deployed to any environment other than a developer's local machine, since there is no way to inject a different base URL without modifying source code.

The first structural change is extracting all API calls into a dedicated `client/src/api/orders.ts` module. This file exports typed async functions: `getOrders(): Promise<Order[]>`, `getOrderById(id: string): Promise<Order>`, and `getStatusSummary(): Promise<Record<string, number>>`. All functions read the base URL from `process.env.REACT_APP_API_URL` (or `import.meta.env.VITE_API_URL` in Vite). Components never call `fetch` directly — they call these typed functions, which means the transport layer can be swapped or mocked independently of the UI.

The second structural change is adopting React Query (TanStack Query) for server state management. React Query replaces the manual `useState` for `loading` and `error` entirely. A `useOrders()` custom hook wrapping `useQuery(['orders'], getOrders)` automatically handles caching, deduplication, background refetching, and stale-data invalidation — behaviors that are very hard to get right manually and are already solved in the library. `App.tsx` then becomes a thin composition layer: it reads `selectedStatus` from local state and delegates data fetching and rendering to purpose-built container components, cleanly separating data concerns from presentation concerns in `OrdersList.tsx`.

---

## 4. Domain Model Evolution

**Question:** Orders in QDC involve multiple business workflows (garment processing, delivery, billing, prepaid packages). Given the current `Order` and `Garment` types in `OrdersService`, what potential edge cases or missing fields do you see, and how would you evolve the domain model?

The current `Order` interface (lines 11–16 of `orders.service.ts`) carries only four fields: `id`, `customerName`, `createdAt`, and `garments`. The `Garment` type (lines 5–9) stores `id`, `description`, and `status`. This is sufficient for a proof-of-concept demo but is structurally incomplete for a real QDC workflow the moment money, delivery logistics, or disputes enter the picture.

On the `Order` type, the most critical missing field is `customerId` as a proper foreign key rather than an embedded `customerName` string. Without a Customer entity, there is no way to look up a customer's order history, check their prepaid package balance, or associate a phone number for delivery notifications. Orders also need `pickupDate`, `deliveryDate`, `totalAmount`, `paymentStatus` (`paid | unpaid | partial`), `assignedStaffId`, and `specialInstructions`. The absence of `paymentStatus` alone means the system cannot answer the most basic business question: which orders have outstanding balances.

On the `Garment` type, `description` is a free-text field that conflates what the item is with how to process it. A structured model needs `garmentType` (shirt, suit, saree, curtain), `cleaningMethod` (dry-clean, wet-wash, steam-press), `pricePerItem`, and critically `defectsOnReceiving` — a text or structured field documenting pre-existing damage at the time of drop-off, which is the primary evidence in customer disputes. Most importantly, the current single `status: GarmentStatus` field provides no audit trail. It should be supplemented with `statusHistory: { status: GarmentStatus, timestamp: string, updatedBy: string }[]`, making every status transition traceable to a specific staff member and timestamp. Without this, there is no way to investigate how long a garment sat in `in_cleaning` or who marked it `delivered` prematurely.

---

## 5. AI-Generated Code Risks and Review Practices

**Question:** Imagine the `OrdersService` methods were initially generated by an AI tool and then lightly edited. What specific risks do you see in relying on AI-generated code in this backend and frontend, and what review/debugging practices would you apply before shipping?

Several patterns in this codebase are characteristic of AI-generated demo code: the module-level `const ORDERS: Order[]` array instead of a database layer, the mixed `Order | { error: string }` return type on line 21 of `orders.controller.ts` that sidesteps proper HTTP error handling, and the hardcoded `http://localhost:3001/api/orders` URL on line 28 of `App.tsx`. Each of these is a pragmatic shortcut that an AI model learns from tutorial codebases — they produce working demos quickly, but they encode assumptions (single user, single machine, no restarts) that are incompatible with production.

The most dangerous risk is that AI generates plausible-sounding business logic that is subtly wrong for the actual domain. The `getGarmentStatusSummary()` method in `orders.service.ts` (lines 50–59) handles the empty-array edge case correctly because the `for...of` loop simply does not execute, returning `{}`. But an AI might equally generate a version that initializes the summary with all four statuses defaulting to zero — violating the explicit requirement to omit zero-count statuses — and that bug would be invisible to a reviewer who only reads the happy path. Business logic errors in a POS context directly affect billing and inventory accuracy.

The second major risk is security blindness. This codebase has no input validation on the `:id` parameter in `getOrder()`, no authentication middleware, and no rate limiting — all of which an AI will skip unless explicitly prompted. The review and shipping practices that mitigate this are: run every service method against boundary inputs (empty `ORDERS`, `null` garment arrays, non-existent IDs, extremely long ID strings); add unit tests for every public method on `OrdersService` before the PR is opened; enable ESLint with `@typescript-eslint/no-explicit-any` to catch broad types that defeat TypeScript's safety guarantees; and treat every AI-generated line as junior-developer output — correct in structure, unverified in correctness — that requires a human to read and challenge before it merges.

---

## 6. Adding Near Real-Time Updates

**Question:** Suppose the QDC dashboard needs to show a real-time view of garments moving through statuses (e.g., a board that updates when a garment becomes `ready`). With the current REST endpoints and architecture, how would you approach adding near real-time updates, and what tradeoffs would you consider?

The current architecture is stateless REST: the only way a client knows about a status change is by polling `GET /api/orders` repeatedly. Even a 5-second polling interval means 12 requests per minute per connected browser tab, and none of those requests carry new data most of the time. For a QDC operations floor where staff are moving garments through statuses continuously throughout the day, this is both inefficient and laggy — a garment marked `ready` might not appear on the pickup counter display for up to 5 seconds.

The lowest-complexity path to near real-time updates is Server-Sent Events (SSE), which NestJS supports natively via the `@Sse()` decorator. The architecture is: when a future `updateGarmentStatus()` method in `OrdersService` modifies a garment's status, it emits an event through NestJS's built-in `EventEmitter2`. A dedicated `StatusEventsController` exposes a `@Get('stream')` `@Sse()` endpoint that subscribes to these events and pushes them as an `Observable<MessageEvent>` stream. The browser-side uses the native `EventSource` API pointed at this endpoint, and incoming events update React state directly — no polling, no full re-fetch of the orders list, no wasted bandwidth.

WebSockets with Socket.IO are the right choice if the dashboard needs bidirectional communication — for example, if staff on the floor use a tablet to mark garments `ready` from the same dashboard that managers are watching. The operational tradeoff to be aware of for either approach is infrastructure: SSE and WebSockets both require that a browser session stays pinned to the same backend instance behind a load balancer (sticky sessions). In a horizontally scaled deployment, the real-time event bus must be externalised — a Redis pub/sub adapter for Socket.IO, or an event queue like BullMQ — so that an event emitted by one backend instance reaches clients connected to a different instance. For the initial QDC operations board with a small team and a single backend instance, SSE is the right starting point: lower complexity, native browser support, and HTTP/2 multiplexing with no additional dependencies.
