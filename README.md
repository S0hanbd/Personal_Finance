# Personal Finance Management System

A comprehensive personal finance web application for tracking income, expenses, accounts, recurring bills, budgets, upcoming payments, lending/borrowing, analytics, project finance, and exportable reports.

**Currency:** BDT (৳) | **Timezone:** Asia/Dhaka

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui |
| Charts | Recharts |
| State | Zustand + React Query |
| Backend | Django 5 + Django REST Framework |
| Database | PostgreSQL 16 |
| Containers | Docker + Docker Compose |
| Package Manager | pnpm (frontend) · pip (backend) |

## Features

### Core Financial Ledger
- **Transactions** — Income and expense recording; any past entry can be edited or deleted
- **Transfers** — Money moved between your accounts (one system: `AccountTransfer`)
- **Accounts** — Balances computed from the ledger (opening balance + transactions + transfers)
- **Categories** — Expense categories and income sources
- **Quick Add** — Calculator input, inline category/account creation, keyboard shortcuts

### Bills & Upcoming Payments
- **Recurring Bills** — Monthly/yearly bills with occurrence generation and payment tracking
- **Upcoming** — One-off future payments (fees, planned purchases); pay records the expense, and the actual amount may differ from the estimate

### Budget
- **Monthly Budgets** — Category-based budget allocation with variable vs. fixed spending separation
- **Budget Performance** — Real-time tracking with threshold alerts (Normal/Warning/Exceeded)

### Lending & Borrowing
- **Person Directory** — Contact management for lending relationships
- **Loan Records** — Lend/borrow tracking with settlement workflow
- **Settlement History** — Partial and full settlement recording

### Analytics & Reports
- **6 Chart Types** — Monthly trends, category breakdown, spending trends, balance history, top categories, budget vs. actual
- **CSV Export** — Transaction export with filters
- **PDF Reports** — Monthly financial reports, budget reports, and project reports

### Project Finance
- **Project Management** — Independent project budgeting and item tracking
- **Project Items** — Estimated vs. actual spending per item with progress bars

### User Management
- **Profile** — Personal info, avatar upload, password change
- **Registration** — Open by default; set `ALLOW_REGISTRATION=False` once your account exists

### Security & Production
- JWT authentication with token refresh interceptor
- API rate limiting (anonymous, authenticated, auth endpoints)
- HSTS, CSRF protection, secure headers
- Gunicorn production server with Docker deployment

## Quick Start

### With Docker (recommended)

```bash
cp backend/.env.example backend/.env
# Edit backend/.env with your values
docker-compose up --build
# First time only:
docker-compose exec backend python manage.py migrate
docker-compose exec backend python manage.py createsuperuser
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000/api |
| Django Admin | http://localhost:8000/admin |

### Local Development

**Backend:**
```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py runserver
```

**Frontend:**
```bash
cd frontend
pnpm install
cp .env.example .env
pnpm dev
```

## Project Structure

```
├── backend/
│   ├── config/            # Django settings & WSGI
│   └── apps/
│       ├── core/          # Base models & utilities
│       ├── authentication/ # JWT auth, profile
│       ├── accounts/      # Financial accounts
│       ├── transactions/  # Core ledger (transactions + account transfers)
│       ├── budgets/       # Monthly budgets
│       ├── bills/         # Recurring expenses & occurrences
│       ├── obligations/   # Upcoming one-off payments (/api/upcoming/)
│       ├── lending/       # Lending, borrowing & person management
│       ├── analytics/     # Aggregation services for charts
│       ├── projects/      # Independent project finance
│       └── reports/       # CSV/PDF export services
├── frontend/
│   └── src/
│       ├── components/    # Reusable UI (layout, shared, settings)
│       ├── pages/         # Route pages (13 pages)
│       ├── hooks/         # React Query hooks (10 domain hooks)
│       ├── store/         # Zustand store (auth)
│       ├── lib/           # api client, decimal.js money utils
│       ├── types/         # TypeScript interfaces (money as string)
│       └── router/        # React Router config
├── docker-compose.yml
├── AGENTS.md
└── README.md
```

## API Endpoints

| Domain | Endpoints |
|--------|-----------|
| **Auth** | `POST /api/auth/register/`, `POST /api/auth/login/`, `POST /api/auth/logout/`, `GET /api/auth/me/` |
| **Profile** | `GET/PATCH /api/auth/profile/`, `POST /api/auth/change_password/` |
| **Accounts** | `GET/POST /api/accounts/`, `GET/PUT/PATCH/DELETE /api/accounts/{id}/` (`current_balance` is computed, read-only) |
| **Transactions** | `GET/POST /api/transactions/`, `GET/PUT/PATCH/DELETE /api/transactions/{id}/`, `GET/POST/DELETE /api/transactions/transfers/` |
| **Bills** | `GET/POST /api/bills/rules/`, `GET /api/bills/occurrences/current-month/`, `POST /api/bills/occurrences/{id}/pay/` |
| **Budgets** | `GET/POST /api/budgets/monthly/`, `GET /api/budgets/monthly/performance/` |
| **Upcoming** | `GET/POST /api/upcoming/`, `GET/PATCH/DELETE /api/upcoming/{id}/`, `GET /api/upcoming/summary/`, `POST /api/upcoming/{id}/pay/` (`account_id`, optional `payment_date`, `amount`) |
| **Lending** | `GET/POST /api/lending/people/`, `GET/POST /api/lending/loans/`, `POST /api/lending/loans/{id}/settle/` |
| **Analytics** | `GET /api/analytics/monthly_trend/`, `GET /api/analytics/category_breakdown/`, `GET /api/analytics/spending_trends/`, `GET /api/analytics/balance_history/`, `GET /api/analytics/top_categories/`, `GET /api/analytics/budget_vs_actual/` |
| **Projects** | `GET/POST /api/projects/`, `GET/PUT/DELETE /api/projects/{id}/`, `GET/POST /api/projects/{id}/items/` |
| **Reports** | `GET /api/reports/export_csv/`, `GET /api/reports/monthly_report/`, `GET /api/reports/budget_report/`, `GET /api/reports/project_report/` |

## Development Phases

| Phase | Focus | Status |
|---|---|---|
| 1 | Environment & Scaffold | ✅ Completed |
| 2 | Core Financial Ledger | ✅ Completed |
| 2.5 | Transaction Modal Redesign (UI/UX) | ✅ Completed |
| 3 | Recurring Bills & Obligations | ✅ Completed |
| 4 | Budget & Planned Purchases | ✅ Completed |
| 5 | Lending & Borrowing | ✅ Completed |
| 6 | Analytics & Charts | ✅ Completed |
| 7 | Project Finance | ✅ Completed |
| 8 | Production Hardening & Security | ✅ Completed |
| 9 | Export & Reporting (CSV/PDF) | ✅ Completed |
| 10 | Transaction Editing, Profile & Settings | 🔄 In Progress |

## Verification Commands

```bash
# Frontend
cd frontend
pnpm typecheck      # TypeScript type checking
pnpm lint           # ESLint
pnpm test -- --run  # Vitest

# Backend
cd backend
.\venv\Scripts\python.exe manage.py check    # Django system check
.\venv\Scripts\python.exe -m ruff check .    # Linting
.\venv\Scripts\python.exe -m pytest
```

## Financial Integrity Rules

- **No floating-point for money** — `DECIMAL(15,2)` in the database; `decimal.js` in the frontend
- **Balances are computed, never cached** — `accounts/services.py::with_balances` is the single definition: opening balance + income/loan inflows − expenses/loan outflows + transfers in − transfers out. People's `total_lent` / `total_borrowed` are likewise summed from active loans.
- **Multi-row writes are atomic** — pay/settle/lend services run in `@transaction.atomic`
- **Transfers** are `AccountTransfer` rows, never income or expense
- **Unpaid bills and upcoming payments** do NOT reduce balances until paid; "overdue" is derived from the due date on read
- **Project finances** are completely separate from personal finances
- **Ownership isolation** — All queries filtered by `user`

## Desktop app (Windows)

Double-click the **FinanceTracer** desktop shortcut. It runs `desktop/app.pyw` with
`backend/venv/Scripts/pythonw.exe`, serves the app on `127.0.0.1:8765` and opens it in an Edge
window. Closing the window stops it. Log: `%LOCALAPPDATA%\FinanceTracer\app.log`.

After changing the frontend, rebuild it:

```
cd frontend
pnpm build:desktop
```
