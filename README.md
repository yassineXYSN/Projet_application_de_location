# Car rental platform

A full-stack car rental application: customers browse and book, sellers manage their fleet, and a super admin runs the catalogue. Angular 20 on the front, FastAPI and MongoDB behind it.

## Features

**Customers**
- Catalogue, car detail pages, quick booking and full booking
- Email and password accounts with email verification, or Google sign-in
- Reservation history, profile and settings
- AI helper that answers questions about the available cars

**Sellers**
- Fleet management: add, edit, reorder pictures, change availability
- Reservations and customer pages
- Dashboard with revenue trend, reservation status and fleet utilisation charts

**Super admin**
- Seller accounts, brands, models and categories

## Architecture

```mermaid
flowchart LR
    A["Angular 20<br/>route guards per role"] -- REST --> B["FastAPI"]
    B --> C[("MongoDB")]
    B --> D["Google OAuth"]
    B --> E["SMTP<br/>email verification"]
    B -- webhook --> F["AI chat workflow"]
```

```
Backend/
  main.py         application entry point
  routers/        auth, cars, brands, models, categories, reservations, dashboard, super admin, AI helper
  database/       MongoDB connection and models
Frontend/src/app/
  catalogue, car-detail, booking, my-reservations ...   customer pages
  dashboard/      seller area
  super-admin/    platform administration
  services/       API clients and route guards
```

## Run it

Backend, from `Backend/`:

```bash
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

It reads its settings from `Backend/.env`: MongoDB (`DB_USER`, `MONGO_DB`), JWT (`JWT_SECRET`, `JWT_ALGORITHM`, `JWT_EXPIRE_MINUTES`), SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`), and the two public addresses (`BACKEND_BASE_URL`, `FRONTEND_BASE_URL`). Google sign-in is covered in [GOOGLE_OAUTH_SETUP.md](GOOGLE_OAUTH_SETUP.md), and the AI helper needs `CHATBOT_WEBHOOK`.

Frontend, from `Frontend/`:

```bash
npm install
npm start          # http://localhost:4200
```

## Stack

Angular, TypeScript, Tailwind CSS, Chart.js, Python, FastAPI, MongoDB, JWT, Google OAuth
