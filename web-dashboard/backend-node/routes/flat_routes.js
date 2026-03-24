/**
 * flat_routes.js — /api/flats & /api/residents & /api/parcel-lockers & /api/parcels
 *
 * Admin-only (org_admin or super_admin role).
 * Guards are BLOCKED from these endpoints.
 */
const express = require('express');
const router  = express.Router();

const parcelService = require('../services/parcelService');
const { requireAuth } = require('../middlewares/auth');

// Helper: admin only (guard cannot access)
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    const role = req.jwtClaims?.role;
    if (role === 'guard') {
      return res.status(403).json({ message: 'Admin access required' });
    }
    if (!['org_admin', 'super_admin'].includes(role)) {
      return res.status(403).json({ message: 'Admin access required' });
    }
    next();
  });
}

// ═══════════════════════════════════════════════════════════════
//  FLATS
// ═══════════════════════════════════════════════════════════════

// GET /api/flats
router.get('/flats', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const flats = await parcelService.listFlats(orgId);
    return res.json({ flats });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/flats/:id
router.put('/flats/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { flat_number, owner_name } = req.body || {};
    const flat = await parcelService.updateFlat(id, { flatNumber: flat_number, ownerName: owner_name });
    if (!flat) return res.status(404).json({ message: 'Flat not found' });
    return res.json({ flat });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// DELETE /api/flats/:id
router.delete('/flats/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const ok = await parcelService.deleteFlat(id);
    if (!ok) return res.status(404).json({ message: 'Flat not found' });
    return res.json({ message: 'Flat deleted' });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
//  RESIDENTS
// ═══════════════════════════════════════════════════════════════

// GET /api/residents  (optionally ?flat_id=)
router.get('/residents', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const flatId = req.query.flat_id ? parseInt(req.query.flat_id, 10) : null;
    const residents = await parcelService.listResidents(flatId, orgId);
    return res.json({ residents });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/residents
router.post('/residents', requireAdmin, async (req, res) => {
  try {
    const { flat_number, name, phone } = req.body || {};
    if (!flat_number || !name?.trim() || !phone?.trim()) {
      return res.status(400).json({ message: 'flat_number, name and phone are required' });
    }
    const flatNum = String(flat_number).trim();
    if (!flatNum) {
      return res.status(400).json({ message: 'flat_number is required' });
    }
    const phoneNum = String(phone).trim();
    if (!/^\d{10}$/.test(phoneNum)) {
      return res.status(400).json({ message: 'phone must be exactly 10 digits' });
    }
    
    const orgId = req.jwtClaims?.org_id || 1;
    
    // Find or create flat
    let flat = await parcelService.getFlatByNumber(flatNum, orgId);
    if (!flat) {
      flat = await parcelService.createFlat({ flatNumber: flatNum, orgId });
    }
    const residentCount = await parcelService.countResidentsInFlat(flat.id);
    if (residentCount >= 3) {
      return res.status(400).json({ message: `Flat "${flatNum}" already has 3 residents (maximum allowed)` });
    }

    const resident = await parcelService.createResident({
      flatId: flat.id,
      name:   name.trim(),
      phone:  phoneNum,
    });
    return res.status(201).json({ resident });
  } catch (err) {
    console.error('[CREATE_RESIDENT_ERROR]', err.message);
    return res.status(400).json({ message: err.message });
  }
});

// PUT /api/residents/:id
router.put('/residents/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, phone } = req.body || {};
    const resident = await parcelService.updateResident(id, { name, phone });
    if (!resident) return res.status(404).json({ message: 'Resident not found' });
    return res.json({ resident });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/residents/:id/face-images
router.post('/residents/:id/face-images', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { images } = req.body || {};
    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ message: 'images array is required' });
    }
    if (images.length !== 3) {
      return res.status(400).json({ message: 'Exactly 3 face images are required' });
    }
    const resident = await parcelService.getResident(id);
    if (!resident) return res.status(404).json({ message: 'Resident not found' });

    await parcelService.saveResidentFaceImages(id, images);
    return res.json({ message: '3 face images saved', resident_id: id });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// DELETE /api/residents/:id
router.delete('/residents/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const ok = await parcelService.deleteResident(id);
    if (!ok) return res.status(404).json({ message: 'Resident not found' });
    return res.json({ message: 'Resident deleted' });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
//  GUARDS (admin manages guards)
// ═══════════════════════════════════════════════════════════════

// GET /api/guards
router.get('/guards', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const guards = await parcelService.listGuards(orgId);
    return res.json({ guards });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/guards
router.post('/guards', requireAdmin, async (req, res) => {
  try {
    let { name, phone } = req.body || {};
    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ message: 'name and phone are required' });
    }
    const orgId = req.jwtClaims?.org_id || 1;
    
    // Always auto-generate temporary password on guard creation
    const password = Math.random().toString(36).slice(-8);

    const existing = await parcelService.getGuardByPhone(phone.trim(), orgId);
    if (existing) {
      return res.status(409).json({ message: `Guard with phone "${phone}" already exists in this organization` });
    }
    const guard = await parcelService.createGuard({ name: name.trim(), phone: phone.trim(), password, orgId });
    
    const responseData = { guard: { id: guard.id, name: guard.name, phone: guard.phone, shift_active: guard.shift_active } };
    responseData.generated_password = password;

    return res.status(201).json(responseData);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/guards/:id
router.put('/guards/:id', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const id = parseInt(req.params.id, 10);
    const { name, phone, password } = req.body || {};
    const guard = await parcelService.updateGuard(id, { name, phone }, orgId);
    if (!guard) return res.status(404).json({ message: 'Guard not found' });
    if (password) {
      await parcelService.resetGuardPassword(id, password);
    }
    return res.json({ guard });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// DELETE /api/guards/:id
router.delete('/guards/:id', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const id = parseInt(req.params.id, 10);
    const ok = await parcelService.deleteGuard(id, orgId);
    if (!ok) return res.status(404).json({ message: 'Guard not found' });
    return res.json({ message: 'Guard deleted' });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
//  PARCEL LOCKERS (admin view/manage)
// ═══════════════════════════════════════════════════════════════

// GET /api/parcel-lockers
router.get('/parcel-lockers', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const lockers = await parcelService.listLockers(orgId);
    return res.json({ lockers });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/locker-config
router.get('/locker-config', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    let config = await parcelService.getLockerConfig(orgId);
    if (!config) {
      await parcelService.ensureOrgHasLockers(orgId);
      config = await parcelService.getLockerConfig(orgId);
    }
    return res.json({ config });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/locker-config
router.put('/locker-config', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const { small_count, medium_count, large_count } = req.body || {};
    const small = Math.max(0, parseInt(small_count, 10) || 0);
    const medium = Math.max(0, parseInt(medium_count, 10) || 0);
    const large = Math.max(0, parseInt(large_count, 10) || 0);
    if (small + medium + large <= 0) {
      return res.status(400).json({ message: 'Total number of lockers must be greater than 0' });
    }

    await parcelService.ensureOrgLockers(orgId, {
      smallCount: small,
      mediumCount: medium,
      largeCount: large,
    });
    const config = await parcelService.getLockerConfig(orgId);
    return res.json({ message: 'Locker configuration updated', config });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

// POST /api/parcel-lockers
router.post('/parcel-lockers', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const { number, size } = req.body || {};
    if (!number || !size) {
      return res.status(400).json({ message: 'number and size are required' });
    }
    if (!['small', 'medium', 'large'].includes(size)) {
      return res.status(400).json({ message: "size must be 'small', 'medium', or 'large'" });
    }
    const locker = await parcelService.addLocker({ number: parseInt(number, 10), size, orgId });
    return res.status(201).json({ locker });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

// DELETE /api/parcel-lockers/:id
router.delete('/parcel-lockers/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const ok = await parcelService.deleteLocker(id);
    if (!ok) return res.status(404).json({ message: 'Locker not found' });
    return res.json({ message: 'Locker deleted' });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
//  PARCELS (admin view + face-unlock)
// ═══════════════════════════════════════════════════════════════

// GET /api/parcels  ?status=allocated|collected
router.get('/parcels', requireAdmin, async (req, res) => {
  try {
    const orgId = req.jwtClaims?.org_id || 1;
    const { status } = req.query;
    const parcels = await parcelService.listParcels({ status, orgId });
    return res.json({ parcels });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/locker/unlock — Face-based collection
// Called after face recognition succeeds; marks parcel as collected
router.post('/locker/unlock', requireAuth, async (req, res) => {
  try {
    // Do NOT restrict to guards — this is called by the locker terminal
    const { resident_id } = req.body || {};
    if (!resident_id) {
      return res.status(400).json({ message: 'resident_id is required' });
    }

    const parcels = await parcelService.getActiveParcelsForResident(parseInt(resident_id, 10));
    if (!parcels.length) {
      return res.status(404).json({ message: 'No allocated parcel found for this resident' });
    }

    // Collect the most recent allocated parcel
    const parcel = parcels[0];
    const updated = await parcelService.collectParcel(parcel.id);
    if (!updated) {
      return res.status(500).json({ message: 'Failed to collect parcel' });
    }

    // Free the locker
    await parcelService.setLockerStatus(parcel.locker_id, 'available');

    return res.json({
      message:       'Parcel collected. Locker is now available.',
      parcel:         updated,
      locker_number:  parcel.locker_number,
    });
  } catch (err) {
    console.error('[UNLOCK_ERROR]', err.message);
    return res.status(500).json({ message: err.message });
  }
});

module.exports = router;
