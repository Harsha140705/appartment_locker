# 🔐 Secure Locker — Web Dashboard

A full-stack web dashboard for the **Secure Locker** smart parcel management system. Built with a **Node.js + Express** backend and a **React + Vite** frontend, fully integrated with **PostgreSQL**.

---

## 📁 Project Structure

```
web-dashboard/
├── backend-node/           # Node.js API server
│   ├── app.js              # Express application entry point
│   ├── .env                # Environment variables
│   ├── package.json        # Node dependencies
│   ├── routes/             # Express API routers (auth, flat_routes, guard_routes, etc.)
│   ├── services/           # Business logic & Postgres queries (parcelService, daemonDb)
│   ├── utils/              # Shared utilities (password policies, table generation)
│   ├── middlewares/        # JWT Authentication & Role-based guards
│   └── scripts/            # Python inference scripts for face recognition
│
└── frontend/               # React + Vite SPA
    ├── src/
    │   ├── App.jsx          # Root component & routing
    │   ├── main.jsx         # Entry point
    │   ├── pages/           # Page components
    │   ├── components/      # Reusable UI components
    │   └── services/        # API service layer (api.js)
    ├── package.json
    └── vite.config.js
```

---

## ⚙️ Prerequisites

| Tool           | Version     |
|:-------------- |:----------- |
| **Node.js**    | 18+         |
| **npm**        | 9+          |
| **PostgreSQL** | 14+         |

---

## 🗄️ Database Setup

The backend expects two PostgreSQL databases. One for authentication and admins, another for operational data (dynamic tenant schemas).

### Create the databases

```sql
-- Connect to PostgreSQL as a superuser
psql -U postgres

-- Create the database user
CREATE USER locker_msl WITH PASSWORD 'msl_locker_2025';

-- Create both databases
CREATE DATABASE locker_msl OWNER locker_msl;
CREATE DATABASE locker_msl_auth OWNER locker_msl;

-- Grant privileges
GRANT ALL PRIVILEGES ON DATABASE locker_msl TO locker_msl;
GRANT ALL PRIVILEGES ON DATABASE locker_msl_auth TO locker_msl;
```

---

## 🔧 Environment Variables

The backend requires a configuration `.env` file located in `backend-node/.env`. 

```env
PORT=5001
JWT_SECRET=locker-msl-jwt-secret-2026
JWT_EXPIRES_IN=8h

# Auth DB (web-only: admins + audit_logs + parcel_lockers)
AUTH_POSTGRES_DB=locker_msl_auth

# Daemon DB (member data / logs)
POSTGRES_DB=locker_msl

# Shared DB connection
POSTGRES_USER=locker_msl
POSTGRES_PASSWORD=msl_locker_2025
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432

# Super admin seed (created automatically on first startup)
SUPER_ADMIN_USERNAME=superadmin
SUPER_ADMIN_PASSWORD=SuperAdmin@2026!
```

---

## 🚀 Installation & Setup

### 1. Backend Setup

```bash
# Navigate to the Node.js backend directory
cd backend-node

# Install Node dependencies
npm install

# (Optional) If face recognition scripts are used, install python deps
pip install -r requirements.txt
```

### 2. Frontend Setup

```bash
# Navigate to the frontend directory
cd frontend

# Install Node.js dependencies
npm install
```

---

## ▶️ Running the Application

### Start the Backend (Node.js API)

```bash
cd backend-node
npm run dev
```

The server automatically seeds the core tables and the Super Admin account on startup. The API server starts at **`http://localhost:5001`**.

### Start the Frontend (Vite Dev Server)

```bash
cd frontend
npm run dev
```

The frontend dev server starts at **`http://localhost:5173`** and proxies `/api` requests to the Node backend.

### Access the Dashboard

Open **`http://localhost:5173`** in your browser and log in with the seeded credentials:

| Role           | Username                 | Password            |
|:-------------- |:------------------------ |:------------------- |
| Super Admin    | `superadmin`             | `SuperAdmin@2026!`  |

---

## 🏗️ Production Build

To build the frontend for production:

```bash
cd frontend
npm run build
```

This outputs static files to `frontend/dist`. You can configure the `backend-node/app.js` to serve this directly or use NGINX.

---

## 📡 API Endpoints

The system routes are modularly defined in `backend-node/app.js`:

| Method | Endpoint             | Description                |
|:------ |:-------------------- |:-------------------------- |
| GET    | `/api/health`        | Health check               |
| POST   | `/api/admin/login`   | Admin login (JWT)          |
| POST   | `/api/guard/login`   | Guard login (JWT)          |
| *      | `/api/members/*`     | Legacy user management     |
| *      | `/api/super-admin/*` | Super admin operations     |
| *      | `/api/*`             | Flats, residents, lockers  |

> Access the full route list at runtime: **`GET /api/routes`**

---

## 🧰 Tech Stack

| Layer      | Technology                                |
|:---------- |:----------------------------------------- |
| Frontend   | React 18, React Router v6, Vite 5         |
| Backend    | Node.js 18+, Express, node-postgres (pg)  |
| Database   | PostgreSQL 14+                            |
| Auth       | JWT (JSON Web Tokens) with base64 payload |
| Styling    | Vanilla CSS                               |
