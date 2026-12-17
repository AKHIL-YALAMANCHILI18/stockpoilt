# StockPilot

**Smarter stock. Faster dispatch. Less waste.**

StockPilot is a production-oriented dark-store inventory, FEFO batch allocation, order fulfillment, restocking, and wastage reporting web application built with React, TypeScript, Tailwind CSS, and Supabase (PostgreSQL, Auth, Realtime, Edge Functions).

---

## 1. Problem Statement

Quick-commerce dark stores frequently suffer from two simultaneous failures: popular SKUs go out of stock while perishable items expire unnoticed on shelves. StockPilot solves both by tracking inventory at the **batch level**, allocating orders using **First Expired, First Out (FEFO)**, separating **physical**, **reserved**, and **available** quantities, automating **low-stock alerts**, and tying **daily sales and wastage** to verified operational events.

---

## 2. Core Features

1. **Store Stock & Batch Dashboard**: Batch-level physical, reserved, and eligible available quantities with nearest expiry dates, status filtering, and movement audit trails.
2. **Incoming Orders & FEFO Fulfillment**: Kanban board and accessible table view with validated transitions (`Incoming -> Packing -> Packed -> Out for Delivery -> Delivered`), dedicated picking checklist, and stock-issue handling.
3. **Dispatch Management**: Rider assignment, atomic single-deduction dispatch, and delivery confirmation.
4. **Low-Stock Alerts & Restocking**: Automatic alert generation/resolution, demand-driven reorder recommendations, purchase order lifecycle (`Requested -> Ordered -> Partially Received -> Received`), and partial/full goods receiving.
5. **Expiry & Wastage Management**: Configurable expiry windows, batch quarantine, and transactional waste recording (`Expired`, `Damaged`, `Spoiled`, `Packaging damage`, `Inventory discrepancy`, `Other`) with unit-cost valuation.
6. **Daily Reports & Exports**: Actual delivered sales and recorded wastage in `Asia/Kolkata`, CSV exports with spreadsheet formula-injection protection, and printable daily operations summary.
7. **Role-Based Access Control**: Enforced via PostgreSQL Row Level Security (RLS) and `SECURITY DEFINER` RPCs for `store_manager`, `warehouse_staff`, and `dispatch_staff`.

---

## 3. Technology Stack

- **Frontend**: React 19, TypeScript (strict mode), Vite 6, Tailwind CSS v4, Radix UI primitives, Lucide React, React Router, TanStack Query, Recharts, Sonner
- **Backend & Database**: Supabase PostgreSQL, Supabase Auth, Supabase Realtime, Supabase Edge Functions (`incoming-order`)
- **Testing**: Vitest, React Testing Library, Playwright, Supabase Integration Tests

---

## 4. Architecture & Lifecycle

```mermaid
flowchart LR
  UI["React + TanStack Query UI"] -->|Auth + RLS| SupaAuth["Supabase Auth"]
  UI -->|Read Queries| PG["Supabase PostgreSQL (RLS)"]
  UI -->|Atomic Mutations| RPC["PostgreSQL RPCs (FOR UPDATE)"]
  Ext["External Order API"] -->|CORS + Rate Limit| Edge["Edge Function: incoming-order"]
  Edge --> RPC
  PG -->|Changes| RT["Supabase Realtime"]
  RT -->|Invalidate Queries| UI
```

### Order Lifecycle

```mermaid
stateDiagram-v2
  [*] --> incoming: create_order (FEFO Reserve)
  [*] --> stock_issue: Insufficient Stock (Optional)
  stock_issue --> incoming: reallocate_order_stock
  incoming --> packing: start_packing
  packing --> packed: complete_packing (All Picked)
  packed --> out_for_delivery: dispatch_order (Deduct Physical Once)
  out_for_delivery --> delivered: complete_delivery (Record Sale)
  incoming --> cancelled: cancel_order (Release Reservation)
  packing --> cancelled: cancel_order (Release Reservation)
  packed --> cancelled: cancel_order (Release Reservation)
```

---

## 5. Inventory Definitions & FEFO Logic

| Metric | Definition |
|---|---|
| **Physical Stock** | Total units physically present on store shelves across all batches (`quantity_on_hand`), including expired or quarantined batches awaiting disposal. |
| **Reserved Stock** | Units committed to accepted, pre-dispatch orders (`quantity_reserved`). |
| **Available Stock** | Sum of `(quantity_on_hand - quantity_reserved)` across **active, non-expired, non-quarantined** batches. |
| **Dispatched Stock** | Deducted from both `quantity_on_hand` and `quantity_reserved` **exactly once** when an order transitions to `out_for_delivery`. |
| **Sold Stock** | Counted when an order transitions to `delivered`, using historical `order_items.unit_price` snapshots. |
| **Wasted Stock** | Deducted from unreserved `quantity_on_hand` via `record_waste` with `waste_cost = quantity * batch.unit_cost`. |

### FEFO / FIFO Allocation Policy
- **Perishable products (`tracks_expiry = true`)**: Batches are locked deterministically (`FOR UPDATE`) and allocated in ascending order of `expiry_date`, then `received_at`, then `id`.
- **Non-perishable products (`tracks_expiry = false`)**: Allocated via FIFO (`received_at ASC, id ASC`).
- **Demo Expiry Policy**: Batches on or after their `expiry_date` in the store timezone (`Asia/Kolkata`) are blocked from allocation and excluded from `Available Stock`. *(Note: This is a conservative demonstration rule, not a universal food-safety regulatory standard.)*

---

## 6. Setup & Configuration

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and populate your Supabase project credentials:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-anon-or-publishable-key
VITE_APP_URL=http://localhost:5173
```

### 3. Apply Database Migrations & Seed Data
Run the SQL files in order via the Supabase SQL Editor or Supabase CLI (`supabase db push`):
1. `supabase/migrations/202612170001_schema.sql`
2. `supabase/migrations/202612170002_rls.sql`
3. `supabase/migrations/202612170003_functions.sql`
4. `supabase/migrations/202612170004_realtime.sql`
5. `supabase/seed.sql` *(Development demo data: Indiranagar dark store, 3 employee roles, 30 SKUs, multi-batch milk, low/out-of-stock SKUs, expired batch, historical orders & waste)*

### 4. Seeded Demo Accounts
- **Store Manager**: `manager@stockpilot.demo` / `StockPilot@2026`
- **Warehouse Staff / Packer**: `packer@stockpilot.demo` / `StockPilot@2026`
- **Dispatch Staff**: `dispatch@stockpilot.demo` / `StockPilot@2026`

### 5. Deploy Edge Function (Optional External Order Intake)
```bash
supabase functions deploy incoming-order
```

---

## 7. Running & Testing

```bash
# Start development server
npm run dev

# Type check & production build
npm run build

# Lint
npm run lint

# Unit & component tests (Vitest)
npm test

# End-to-end & responsive viewport tests (Playwright)
npm run test:e2e

# PostgreSQL / RLS integration tests (requires .env Supabase keys)
npm run test:integration
```

---

## 8. GitHub & Vercel Deployment

- **GitHub Repository**: https://github.com/AKHIL-YALAMANCHILI18/stockpoilt
- **Live Vercel URL**: https://stockpilot-five-beta.vercel.app

1. Push repository to GitHub (`main` branch).
2. Import project in Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
3. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_APP_URL` in Vercel Environment Variables.
4. Add your Vercel deployment URL to Supabase Auth Redirect URLs.

---

## 9. Known Limitations

- **Supabase CLI**: Local Docker-based Supabase emulation is not bundled; connect a Supabase cloud project or local CLI instance via `.env`.
- **Single-Store Demo Seed**: `supabase/seed.sql` seeds one Bengaluru dark store (`StockPilot Indiranagar Hub`); multi-store switching is supported in the UI when a user has multiple `store_memberships`.
- **Returns After Dispatch**: Post-dispatch returns are treated as a separate physical receipt workflow and are not included in initial cancellation.
