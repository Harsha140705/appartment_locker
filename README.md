# Apartment Secure Locker System

A comprehensive, multi-tenant smart parcel locker management system designed for residential complexes. This system enables secure parcel delivery by guards, robust resident management by admins, and automated hardware integration for locker allocation.

## Key Features

- **Multi-Tenancy Support:** Supports multiple independent organizations/apartments on a single instance with strong data isolation (`org_id` scoping).
- **Guard Management System:** Organization admins can manage guards, assigning them temporary passwords and enforcing single active-shift rules. 
- **Resident and Flat Management:** Easily manage residents, maximum occupancy limits (3 per flat), and register face images used for AI unlock recognition.
- **Secure Parcel Allocation:** Concurrency-safe API endpoint for guards to allocate available lockers without double-booking (`FOR UPDATE SKIP LOCKED`).
- **Security Audit Hardened:** Patched against directory traversal attacks, SQL/Schema injections, and hardened with foreign key protections.

## Project Structure

- **`web-dashboard/backend-node`**: The core API server powered by Node.js, Express, and PostgreSQL. Handles authentication, organization constraints, locker allocation, and resident management.
- **`web-dashboard/frontend`**: A fast, responsive Vite + React dashboard used by Super Admins, Org Admins, and Guards to manage the system.

## Getting Started

### Prerequisites

- Node.js (v18+)
- PostgreSQL (Ensure a database named `locker_msl_auth` or similar is created).

### 1. Backend Setup (Node.js)

1. Navigate to the backend directory:
   ```bash
   cd web-dashboard/backend-node
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure Environment Variables:
   Create a `.env` file in `backend-node` with the following variables:
   ```ini
   PORT=5001
   DB_USER=postgres
   DB_PASSWORD=your_password
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=locker_msl_auth
   JWT_SECRET=your_secure_jwt_secret
   SUPER_ADMIN_USERNAME=superadmin
   SUPER_ADMIN_PASSWORD=superpassword
   ```
4. Start the server (Dev Mode):
   ```bash
   npm run dev
   ```

### 2. Frontend Setup (React)

1. Navigate to the frontend directory:
   ```bash
   cd web-dashboard/frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure Environment Variables:
   Create a `.env` file inside `frontend`:
   ```ini
   VITE_API_URL=http://localhost:5001/api
   ```
4. Start the frontend development server:
   ```bash
   npm run dev
   ```

## Roles and Access

- **Super Admin**: Can create, edit, and delete organizations. They also set the global configuration values (e.g., maximum lockers).
- **Org Admin**: Logs into a specific organization. Can create flats, register residents, manage passwords for guards, and track parcel history.
- **Guard**: Logs into the Guard portal. They allocate parcels to residents picking physical locker sizes (`small`, `medium`, `large`).

## License

All rights reserved.
