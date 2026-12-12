
# Smart Inventory & Supplier Network

![CI Status](https://github.com/ankitnish/smart-inventory-supplier-network/actions/workflows/ci.yml/badge.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?logo=next.js)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

**Track → Predict → Recommend → Order**

A full-stack inventory management and supplier procurement platform designed to help retailers manage stock, discover suppliers, forecast product demand and make data-driven purchasing decisions.

## Overview

Small retailers often face inventory shortages, overstocking,
product expiry and inefficient supplier procurement.

This platform integrates inventory management, supplier
discovery, purchase order automation, real-time notifications
and statistical demand forecasting into a unified system.

## Key Features

### Shop Owner Portal

- Inventory and product management
- Sales recording and business analytics
- Batch-level product expiry tracking
- Automated expiry alerts
- Expired inventory write-off
- Supplier discovery and comparison
- Distance-based supplier filtering
- Purchase order management
- Demand forecasting for 7, 14 and 30 days
- Intelligent reorder recommendations
- Real-time notifications

### Supplier Portal

- Product listing and pricing management
- Supplier inventory management
- Incoming purchase order management
- Order acceptance and rejection
- Shipment and delivery tracking
- Real-time order notifications

### Admin Portal

- Shop owner and supplier verification
- Account approval, rejection and suspension
- User management
- Product catalog management
- Platform-wide order monitoring
- Administrative audit logs

## System Architecture

```mermaid
flowchart TD
    U[Shop Owner / Supplier / Admin]
    F[Next.js Frontend]
    B[Express REST API]
    P[PostgreSQL Database]
    R[Redis]
    S[Socket.IO]
    M[FastAPI ML Service]

    U --> F
    F -->|REST API| B
    B -->|Prisma ORM| P
    B -->|Forecast Requests| M
    B --> S
    S <--> R
    S <-->|Real-time Events| F
```

The application follows a modular architecture with separate
frontend, backend, database, real-time communication and
forecasting components.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Visualization | Recharts, Three.js |
| Backend | Node.js, Express.js, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | JWT, bcrypt, HTTP-only cookies |
| Real-time | Socket.IO, Redis |
| Forecasting | Python, FastAPI, NumPy, Pandas, scikit-learn |
| Validation | Zod, Pydantic |
| Testing | Vitest, Playwright, Pytest |
| DevOps | Docker, Docker Compose, GitHub Actions |

## Demand Forecasting

The forecasting service analyzes historical sales data to
estimate future product demand.

Implemented forecasting methods:

- Moving average
- Weighted moving average
- Day-of-week seasonal forecasting
- Mean-based fallback for limited historical data

The system uses historical backtesting and error metrics
including MAE and RMSE to evaluate forecasting methods.

Forecasting outputs include:

- Daily predicted demand
- Total predicted demand
- Average daily demand
- Estimated stockout date
- Forecast method and validation metrics
- Reorder recommendations

Forecasts are advisory and do not automatically modify
inventory or place purchase orders.

## Purchase Order Workflow

```mermaid
flowchart LR
    A[Create Order] --> B[Submit]
    B --> C[Supplier Accepts]
    C --> D[Process Order]
    D --> E[Ship Order]
    E --> F[Deliver Order]
    F --> G[Confirm Receipt]
    G --> H[Update Inventory]
```

Purchase orders use validated status transitions and
transactional inventory updates.

## Security and Data Integrity

- Role-based access control
- Database-backed account status verification
- JWT authentication with session revocation
- Password hashing using bcrypt
- Password reset token hashing and expiry
- Password reset token reuse prevention
- CSRF protection
- Request rate limiting
- Server-side input validation
- Socket.IO authentication and room isolation
- Transactional stock updates
- Idempotent sales operations
- Duplicate order receipt prevention
- Administrative audit logging

## Product Expiry Management

Perishable inventory is tracked using individual batches.

The system supports:

- Batch expiry dates and lot codes
- First Expired, First Out (FEFO) allocation
- Expiring-soon and expired inventory classification
- Scheduled expiry notification scans
- Expired stock write-off
- Inventory movement and audit records

## Project Structure

```text
smart-inventory-supplier-network/
├── .github/
│   └── workflows/
│       └── ci.yml
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   ├── realtime/
│   │   ├── services/
│   │   ├── app.ts
│   │   └── server.ts
│   └── tests/
├── frontend/
│   ├── app/
│   ├── components/
│   ├── lib/
│   ├── e2e/
│   └── playwright.config.ts
├── ml-service/
│   ├── app/
│   ├── tests/
│   └── requirements.txt
├── realtime/
├── docs/
├── docker-compose.yml
├── .env.example
└── README.md
```

## Getting Started

### Prerequisites

- Git
- Docker Desktop with Docker Compose
- Node.js 22 for local development and testing
- Python 3.11 or 3.12 for standalone ML development

### 1. Clone the Repository

```bash
git clone https://github.com/ankitnish/smart-inventory-supplier-network.git
cd smart-inventory-supplier-network
```

### 2. Configure Environment Variables

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux or macOS:

```bash
cp .env.example .env
```

Replace all placeholder credentials in `.env`.

Configure the database password, JWT secret, demo password
and administrator credentials before starting the application.

Never commit the `.env` file.

### 3. Start the Application

```bash
docker compose up -d --build
```

Check container status:

```bash
docker compose ps
```

### 4. Load Optional Demo Data

For a local development database only:

```bash
docker compose exec backend npm run seed
```

The seed script creates fictional demo inventory, sales,
supplier accounts and an optional administrator account.

### 5. Access the Application

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Login | http://localhost:3000/login |
| Backend Health | http://localhost:4000/api/health |
| ML Service | http://localhost:8000 |
| ML API Documentation | http://localhost:8000/docs |

## API Overview

### Backend API

| Module | Base Endpoint |
|---|---|
| Authentication | `/api/auth` |
| Products | `/api/products` |
| Inventory | `/api/inventory` |
| Sales | `/api/sales` |
| Suppliers | `/api/suppliers` |
| Purchase Orders | `/api/purchase-orders` |
| Supplier Portal | `/api/supplier` |
| Analytics | `/api/analytics` |
| Notifications | `/api/notifications` |
| Administration | `/api/admin` |
| Recommendations | `/api/recommendations` |
| Forecasting | `/api/forecasting` |
| Health | `/api/health` |

### ML Service API

| Endpoint | Purpose |
|---|---|
| `/health` | Service health |
| `/ml/forecast` | Demand forecasting |
| `/ml/stockout` | Stockout risk estimation |
| `/ml/reorder` | Reorder quantity recommendation |
| `/ml/supplier-rank` | Supplier ranking |

## Automated Testing

The project includes automated unit, integration and
browser-based testing.

| Test Category | Passing Baseline |
|---|---:|
| Backend Unit Tests | 47 |
| Backend Integration Tests | 94 |
| Public Frontend E2E Tests | 11 |
| Total | 152 |

Python ML tests are maintained separately.

### Backend Unit Tests

```bash
docker compose exec backend npm test
```

### Backend Integration Tests

```bash
docker compose run --rm backend npm run test:integration
```

Integration tests use a separate database with a `_test`
suffix. The test database is reset during test setup.

### Frontend E2E Tests

```bash
cd frontend
npm ci
npx playwright install chromium
npx playwright test e2e/auth.spec.ts
```

Authenticated dashboard tests require dedicated test
account credentials supplied through environment variables.

### ML Service Tests

```bash
cd ml-service
pip install -r requirements.txt
python -m pytest -q tests
```

## Continuous Integration

GitHub Actions automatically validates the application
on pushes and pull requests targeting the main branch.

The CI pipeline contains five jobs:

1. Backend quality checks
2. Frontend quality checks
3. ML service tests
4. PostgreSQL and ML integration tests
5. Playwright browser tests

The pipeline performs dependency installation, type checking,
production builds, automated testing and browser validation.

## Engineering Highlights

- Modular full-stack architecture
- Multi-role authentication and authorization
- Transaction-safe inventory operations
- Real-time event-driven communication
- Statistical forecasting microservice
- Automated PostgreSQL integration testing
- Containerized development environment
- Continuous integration with GitHub Actions

## Development Roadmap

- [x] Multi-role authentication
- [x] Inventory and sales management
- [x] Supplier discovery and comparison
- [x] Purchase order workflow
- [x] Supplier and admin portals
- [x] Real-time notifications
- [x] Product expiry management
- [x] Demand forecasting dashboard
- [x] Session security hardening
- [x] Backend automated testing
- [x] Basic browser automation
- [x] GitHub Actions CI pipeline
- [ ] Authenticated browser test verification
- [ ] Multi-instance Redis testing
- [ ] Production environment configuration
- [ ] Cloud deployment
- [ ] AI Business Assistant

## Current Status

The core application and automated CI pipeline are
implemented. Production deployment and additional
end-to-end verification remain in progress.

## Author

**Ankit Nishad**

B.Tech Computer Science and Engineering
(Artificial Intelligence & Machine Learning)

GitHub: [ankitnish](https://github.com/ankitnish)
