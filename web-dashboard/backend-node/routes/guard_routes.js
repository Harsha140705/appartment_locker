/**
 * guard_routes.js — /api/guard/* routes
 *
 * Guard login, shift management, user search, parcel allocation.
 * Guards CANNOT unlock lockers (unlock is handled by face recognition).
 */
const express = require('express');
const jwt     = require('jsonwebtoken');
const router  = express.Router();

const parcelService = require('../services/parcelService');
const daemonDb = require('../services/daemonDb');
const { requireAuth } = require('../middlewares/auth');

const JWT_SECRET     = process.env.JWT_SECRET     || 'locker-msl-jwt-secret-2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

// ── Helper: restrict to guard role ───────────────────────────────────
function requireGuard(req, res, next) {
  requireAuth(req, res, () => {
    if (req.jwtClaims?.role !== 'guard') {
      return res.status(403).json({ message: 'Guard access required' });
    }
    next();
  });
}

// ── POST /api/guard/login ─────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { organization = '', phone = '', password = '' } = req.body || {};
    if (!organization.trim() || !phone.trim() || !password) {
      return res.status(400).json({ message: 'organization, phone and password are required' });
    }

    const orgInfo = await daemonDb.getOrgInfoByName(organization.trim());
    if (!orgInfo) {
      return res.status(401).json({ message: 'Invalid organization or credentials' });
    }

    const guard = await parcelService.guardLogin(phone.trim(), password, orgInfo.organization_id);
    if (!guard) {
      return res.status(401).json({ message: 'Invalid organization or credentials' });
    }

    const token = jwt.sign(
      { sub: String(guard.id), role: 'guard', guard_id: guard.id, guard_name: guard.name, org_id: guard.org_id },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.json({
      access_token: token,
      must_change_password: guard.must_change_password,
      guard: { id: guard.id, name: guard.name, phone: guard.phone, shift_active: guard.shift_active, must_change_password: guard.must_change_password },
    });
  } catch (err) {
    console.error('[GUARD_LOGIN_ERROR]', err.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ── GET /api/guard/me ─────────────────────────────────────────────────
router.get('/me', requireGuard, async (req, res) => {
  try {
    const guardId = req.jwtClaims.guard_id;
    const guard   = await parcelService.getGuard(guardId);
    if (!guard) return res.status(404).json({ message: 'Guard not found' });
    return res.json({ id: guard.id, name: guard.name, phone: guard.phone, shift_active: guard.shift_active, must_change_password: guard.must_change_password });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ── POST /api/guard/change-password ───────────────────────────────────
router.post('/change-password', requireGuard, async (req, res) => {
  try {
    const guardId = req.jwtClaims.guard_id;
    const { new_password } = req.body || {};
    if (!new_password) {
      return res.status(400).json({ message: 'new_password is required' });
    }
    await parcelService.resetGuardPassword(guardId, new_password);
    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    console.error('[GUARD_CHANGE_PWD_ERROR]', err.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ── GET /api/guard/search-users ───────────────────────────────────────
// Query: name | phone | flat_number
router.get('/search-users', requireGuard, async (req, res) => {
  try {
    const { q, name, phone, flat_number, limit } = req.query;
    if (!q && !name && !phone && !flat_number) {
      return res.status(400).json({ message: 'Provide a search query' });
    }
    const guard = await parcelService.getGuard(req.jwtClaims.guard_id);
    const residents = await parcelService.searchResidents({
      q,
      name,
      phone,
      flatNumber: flat_number,
      orgId: guard.org_id || 1,
      limit,
    });
    return res.json({ residents });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ── POST /api/guard/allocate-locker ──────────────────────────────────
router.post('/allocate-locker', requireGuard, async (req, res) => {
  try {
    const guardId = req.jwtClaims.guard_id;

    // 1. Verify guard is active
    const guard = await parcelService.getGuard(guardId);
    if (!guard || !guard.shift_active) {
      return res.status(403).json({ message: 'Guard shift is not active. Cannot allocate lockers.' });
    }
    await parcelService.ensureOrgHasLockers(guard.org_id || 1);

    const { resident_id, locker_size = 'medium' } = req.body || {};
    if (!resident_id) {
      return res.status(400).json({ message: 'resident_id is required' });
    }

    // 2. Validate locker_size
    if (!['small', 'medium', 'large'].includes(locker_size)) {
      return res.status(400).json({ message: "locker_size must be 'small', 'medium', or 'large'" });
    }

    // 3. Find resident
    const resident = await parcelService.getResident(parseInt(resident_id, 10));
    if (!resident) {
      return res.status(404).json({ message: 'Resident not found' });
    }

    // 4. Check if resident already has an allocated parcel
    const existingParcels = await parcelService.getActiveParcelsForResident(resident.id);
    if (existingParcels.length > 0) {
      return res.status(409).json({
        message: `Resident already has ${existingParcels.length} uncolected parcel(s). Cannot allocate another.`,
      });
    }

    // 5. Find available locker
    const locker = await parcelService.findAvailableLocker(locker_size, guard.org_id || 1);
    if (!locker) {
      return res.status(404).json({ message: 'No available locker found' });
    }

    // 6. Create parcel record
    const parcel = await parcelService.allocateLocker({
      residentId: resident.id,
      lockerId:   locker.id,
      guardId,
    });

    // 7. SMS notification (placeholder)
    parcelService.sendSmsNotification({
      phone:         resident.phone,
      residentName:  resident.name,
      lockerNumber:  locker.number,
    });

    return res.status(201).json({
      message:      'Locker allocated successfully',
      parcel,
      locker_number: locker.number,
      locker_size:   locker.size,
      resident_name: resident.name,
      flat_number:   resident.flat_number,
    });
  } catch (err) {
    console.error('[ALLOCATE_LOCKER_ERROR]', err.message);
    return res.status(500).json({ message: err.message });
  }
});

// ── GET /api/guard/active-parcels ─────────────────────────────────────
router.get('/active-parcels', requireGuard, async (req, res) => {
  try {
    const guard = await parcelService.getGuard(req.jwtClaims.guard_id);
    const parcels = await parcelService.listParcels({ status: 'allocated', orgId: guard.org_id || 1 });
    return res.json({ parcels });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

module.exports = router;
