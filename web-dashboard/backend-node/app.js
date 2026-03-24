/**
 * app.js — Express entry point for Secure Locker Node backend
 *
 * Mirrors the structure of Flask's create_app() in backend/app.py:
 *  - CORS on all /api/* routes
 *  - JWT via Authorization header or ?jwt= query param
 *  - All route blueprints registered
 *  - Super admin seeded on startup
 *  - Static file serving for React build (optional)
 */

require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');

const app  = express();
const PORT = parseInt(process.env.PORT || '5001', 10);
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);

// ─── Middleware ──────────────────────────────────────────────────
app.use(cors({
  origin: allowedOrigins.length ? allowedOrigins : true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: allowedOrigins.length > 0,
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ─── Routes ─────────────────────────────────────────────────────
const authRouter       = require('./routes/auth');
const passwordRouter   = require('./routes/password');
const membersRouter    = require('./routes/members');
const liveRouter       = require('./routes/live');
const superAdminRouter = require('./routes/superAdmin');
const syncRouter       = require('./routes/sync');
const guardRouter      = require('./routes/guard_routes');
const flatRouter       = require('./routes/flat_routes');

app.use('/api/admin',        authRouter);
app.use('/api/admin',        passwordRouter);
app.use('/api/members',      membersRouter);
app.use('/api',              liveRouter);          // /api/live-lockers, /api/check-in, /api/check-out
app.use('/api/super-admin',  superAdminRouter);
app.use('/api/v1/org',       syncRouter);
app.use('/api/guard',        guardRouter);         // guard login + allocation
app.use('/api',              flatRouter);          // flats, residents, guards, parcels, locker/unlock

// ─── Health ─────────────────────────────────────────────────────
app.get('/api/health', (req, res) => res.json({ status: 'ok', engine: 'node' }));

// ─── Route list (dev helper) ─────────────────────────────────────
app.get('/api/routes', (req, res) => {
  const routes = [];
  app._router.stack.forEach(layer => {
    if (layer.handle && layer.handle.stack) {
      layer.handle.stack.forEach(sublayer => {
        if (sublayer.route) {
          const methods = Object.keys(sublayer.route.methods).map(m => m.toUpperCase());
          routes.push({ path: sublayer.route.path, methods });
        }
      });
    }
  });
  res.json(routes);
});

// ─── Serve React frontend build (optional) ───────────────────────
const staticDir = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
  app.get(/^(?!\/api).*/, (req, res) => {
    res.sendFile(path.join(staticDir, 'index.html'));
  });
}

// ─── Global error handler ────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[UNHANDLED_ERROR]', err.message);
  res.status(500).json({ message: 'Internal server error' });
});

// Catch unhandled socket errors (e.g. write EOF when client disconnects or PG connection drops)
process.on('uncaughtException', (err) => {
  if (err.code === 'EOF' || err.code === 'ECONNRESET') {
    console.warn('[UNCAUGHT_EXCEPTION] Intercepted socket disconnect:', err.message);
    return; // Don't crash the server
  }
  console.error('[UNCAUGHT_EXCEPTION] Fatal error:', err);
  process.exit(1);
});

// ─── Startup ────────────────────────────────────────────────────
async function startup() {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/84f4833d-c880-4fed-9242-870c9809e295',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runId:'initial',hypothesisId:'H1',location:'app.js:startup',message:'Startup entered',data:{port:PORT},timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  const adminService  = require('./services/adminService');
  const daemonDb      = require('./services/daemonDb');
  const parcelService = require('./services/parcelService');
  
  // Ensure tables exist in auth DB
  await adminService.ensureAdminsTable();
  await daemonDb.ensureOrganisationInfoTable();
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/84f4833d-c880-4fed-9242-870c9809e295',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runId:'initial',hypothesisId:'H1',location:'app.js:ensureCoreTables',message:'Core table checks completed',data:{ok:true},timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  console.log('[DB] Core tables verified (admins, audit_logs, organisation_info)');

  // Ensure parcel system tables
  await parcelService.ensureParcelTables();

  // Seed super admin
  await seedSuperAdmin(adminService);

  function listenWithFallback(primaryPort) {
    const host = '0.0.0.0';
    const server = app.listen(primaryPort, host, () => {
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/84f4833d-c880-4fed-9242-870c9809e295',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runId:'post-fix',hypothesisId:'H1',location:'app.js:listen.primary',message:'Server listening on primary port',data:{port:primaryPort},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      console.log(`[SERVER] Node backend running on http://${host}:${primaryPort}`);
    });

    server.on('error', (err) => {
      if (err.code !== 'EADDRINUSE') {
        throw err;
      }
      const fallbackPort = parseInt(process.env.PORT_FALLBACK || String(primaryPort + 1), 10);
      console.warn(`[SERVER] Port ${primaryPort} busy, retrying on ${fallbackPort}`);
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/84f4833d-c880-4fed-9242-870c9809e295',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runId:'post-fix',hypothesisId:'H1',location:'app.js:listen.fallback',message:'Primary port busy, attempting fallback',data:{primaryPort,fallbackPort},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      app.listen(fallbackPort, host, () => {
        // #region agent log
        fetch('http://127.0.0.1:7242/ingest/84f4833d-c880-4fed-9242-870c9809e295',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runId:'post-fix',hypothesisId:'H1',location:'app.js:listen.fallbackSuccess',message:'Server listening on fallback port',data:{port:fallbackPort},timestamp:Date.now()})}).catch(()=>{});
        // #endregion
        console.log(`[SERVER] Node backend running on http://${host}:${fallbackPort}`);
      });
    });
  }

  listenWithFallback(PORT);
}

async function seedSuperAdmin(adminService) {
  const username = process.env.SUPER_ADMIN_USERNAME;
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const orgName  = process.env.SUPER_ADMIN_ORG_NAME || 'MicroSysLogic';

  if (!username || !password) {
    console.warn('[SEED] SUPER_ADMIN_USERNAME/PASSWORD not set — skipping seed.');
    return;
  }

  const existing = await adminService.findSuperAdmin(username);
  if (existing) {
    console.log(`[SEED] Super admin '${username}' already exists.`);
    return;
  }

  const hash = await adminService.hashPassword(password);
  await adminService.createAdmin({
    orgId:             null,
    organizationName:  orgName,
    username,
    passwordHash:      hash,
    role:              'super_admin',
    mustChangePassword: false,
  });
  console.log(`[SEED] Super admin '${username}' created.`);
}

startup().catch(err => {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/84f4833d-c880-4fed-9242-870c9809e295',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runId:'initial',hypothesisId:'H1',location:'app.js:startup.catch',message:'Startup failed',data:{message:err.message,code:err.code||null},timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  console.error('[STARTUP_FAILED]', err.message);
  process.exit(1);
});
