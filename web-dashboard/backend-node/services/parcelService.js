/**
 * parcelService.js — DB layer for Apartment Parcel Locker System
 *
 * Tables (all in locker_msl_auth):
 *   flats           — flat_number, owner_name (max 3 users each)
 *   residents       — users belonging to flats (reuses member concept)
 *   guards          — security guards with shift logic
 *   parcel_lockers  — physical lockers with size + status
 *   parcels         — parcel allocation records
 */

const bcrypt    = require('bcryptjs');
const authPool  = require('../db/authPool');

const SALT_ROUNDS = 10;
const DEFAULT_LOCKER_SPLIT = { small: 4, medium: 4, large: 2 };

// ─────────────────────────────────────────────────────────────────────
//  MIGRATIONS  — called once on startup
// ─────────────────────────────────────────────────────────────────────

async function ensureParcelTables() {
  // 1. Flats
  await authPool.query(`
    CREATE TABLE IF NOT EXISTS flats (
      id          SERIAL PRIMARY KEY,
      org_id      INTEGER NOT NULL DEFAULT 1,
      flat_number VARCHAR(20) NOT NULL,
      owner_name  VARCHAR(128),
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (org_id, flat_number)
    )
  `);
  await authPool.query(`ALTER TABLE flats ADD COLUMN IF NOT EXISTS org_id INTEGER`);
  await authPool.query(`UPDATE flats SET org_id = 1 WHERE org_id IS NULL`);
  await authPool.query(`ALTER TABLE flats ALTER COLUMN org_id SET DEFAULT 1`);
  await authPool.query(`ALTER TABLE flats ALTER COLUMN org_id SET NOT NULL`);
  await authPool.query(`CREATE UNIQUE INDEX IF NOT EXISTS flats_org_id_flat_number_idx ON flats(org_id, flat_number)`);

  // 2. Residents (users with flat membership)
  await authPool.query(`
    CREATE TABLE IF NOT EXISTS residents (
      id          SERIAL PRIMARY KEY,
      flat_id     INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
      name        VARCHAR(128) NOT NULL,
      phone       VARCHAR(20),
      face_images JSONB DEFAULT '[]'::jsonb,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await authPool.query(`CREATE INDEX IF NOT EXISTS residents_name_idx ON residents (LOWER(name))`);
  await authPool.query(`CREATE INDEX IF NOT EXISTS residents_phone_idx ON residents (phone)`);
  await authPool.query(`CREATE INDEX IF NOT EXISTS flats_flat_number_idx ON flats (LOWER(flat_number))`);

  // 3. Guards
  await authPool.query(`
    CREATE TABLE IF NOT EXISTS guards (
      id           SERIAL PRIMARY KEY,
      name         VARCHAR(128) NOT NULL,
      phone        VARCHAR(20)  NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      shift_active BOOLEAN NOT NULL DEFAULT FALSE,
      created_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await authPool.query(`ALTER TABLE guards ADD COLUMN IF NOT EXISTS org_id INTEGER NOT NULL DEFAULT 1`);
  await authPool.query(`ALTER TABLE guards ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT TRUE`);
  await authPool.query(`CREATE UNIQUE INDEX IF NOT EXISTS guards_org_id_phone_idx ON guards(org_id, phone)`);
  await authPool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'guards_phone_key'
      ) THEN
        ALTER TABLE guards DROP CONSTRAINT guards_phone_key;
      END IF;
    END $$;
  `);
  await authPool.query(`ALTER TABLE guards ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`);
  await authPool.query(`DROP INDEX IF EXISTS guards_org_id_phone_idx`);
  await authPool.query(`CREATE UNIQUE INDEX IF NOT EXISTS guards_org_id_phone_active_idx ON guards(org_id, phone) WHERE is_active = TRUE`);

  // 4. Parcel Lockers
  await authPool.query(`
    CREATE TABLE IF NOT EXISTS parcel_lockers (
      id     SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL DEFAULT 1,
      number INTEGER NOT NULL,
      size   VARCHAR(10) NOT NULL DEFAULT 'medium'
                CHECK (size IN ('small','medium','large')),
      status VARCHAR(10) NOT NULL DEFAULT 'available'
                CHECK (status IN ('available','occupied')),
      UNIQUE (org_id, number)
    )
  `);
  await authPool.query(`ALTER TABLE parcel_lockers ADD COLUMN IF NOT EXISTS org_id INTEGER`);
  await authPool.query(`UPDATE parcel_lockers SET org_id = 1 WHERE org_id IS NULL`);
  await authPool.query(`ALTER TABLE parcel_lockers ALTER COLUMN org_id SET DEFAULT 1`);
  await authPool.query(`ALTER TABLE parcel_lockers ALTER COLUMN org_id SET NOT NULL`);
  await authPool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'parcel_lockers_number_key'
      ) THEN
        ALTER TABLE parcel_lockers DROP CONSTRAINT parcel_lockers_number_key;
      END IF;
    END $$;
  `);
  await authPool.query(`CREATE UNIQUE INDEX IF NOT EXISTS parcel_lockers_org_id_number_idx ON parcel_lockers(org_id, number)`);

  // Locker config per organization
  await authPool.query(`
    CREATE TABLE IF NOT EXISTS locker_config (
      org_id INTEGER PRIMARY KEY,
      small_count INTEGER NOT NULL DEFAULT 4 CHECK (small_count >= 0),
      medium_count INTEGER NOT NULL DEFAULT 4 CHECK (medium_count >= 0),
      large_count INTEGER NOT NULL DEFAULT 2 CHECK (large_count >= 0),
      total_count INTEGER NOT NULL DEFAULT 10 CHECK (total_count >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Seed default lockers if table is empty
  const { rows: existingLockers } = await authPool.query('SELECT COUNT(*) AS cnt FROM parcel_lockers');
  if (parseInt(existingLockers[0].cnt) === 0) {
    const sizes = ['small', 'small', 'small', 'small', 'medium', 'medium', 'medium', 'medium', 'large', 'large'];
    for (let i = 0; i < sizes.length; i++) {
      await authPool.query(
        `INSERT INTO parcel_lockers (org_id, number, size, status) VALUES (1, $1, $2, 'available') ON CONFLICT DO NOTHING`,
        [i + 1, sizes[i]]
      );
    }
    await authPool.query(
      `INSERT INTO locker_config (org_id, small_count, medium_count, large_count, total_count)
       VALUES (1, 4, 4, 2, 10)
       ON CONFLICT (org_id) DO NOTHING`
    );
    console.log('[DB] Seeded 10 default parcel lockers for org 1');
  }

  // 5. Parcels
  await authPool.query(`
    CREATE TABLE IF NOT EXISTS parcels (
      id         SERIAL PRIMARY KEY,
      resident_id INTEGER NOT NULL REFERENCES residents(id),
      locker_id   INTEGER NOT NULL REFERENCES parcel_lockers(id),
      guard_id    INTEGER NOT NULL REFERENCES guards(id),
      status      VARCHAR(12) NOT NULL DEFAULT 'allocated'
                    CHECK (status IN ('allocated','collected')),
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      collected_at TIMESTAMPTZ
    )
  `);

  console.log('[DB] Parcel system tables verified');
}

function normalizeLockerConfig(config = {}) {
  const small = Math.max(0, parseInt(config.smallCount, 10) || 0);
  const medium = Math.max(0, parseInt(config.mediumCount, 10) || 0);
  const large = Math.max(0, parseInt(config.largeCount, 10) || 0);
  const total = small + medium + large;
  return { small, medium, large, total };
}

async function getLockerConfig(orgId = 1) {
  const { rows } = await authPool.query(
    `SELECT org_id, small_count, medium_count, large_count, total_count, updated_at
     FROM locker_config WHERE org_id = $1`,
    [orgId]
  );
  return rows[0] || null;
}

async function upsertLockerConfig(orgId = 1, { smallCount, mediumCount, largeCount }) {
  const cfg = normalizeLockerConfig({ smallCount, mediumCount, largeCount });
  const { rows } = await authPool.query(
    `INSERT INTO locker_config (org_id, small_count, medium_count, large_count, total_count, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (org_id)
     DO UPDATE SET small_count = EXCLUDED.small_count,
                   medium_count = EXCLUDED.medium_count,
                   large_count = EXCLUDED.large_count,
                   total_count = EXCLUDED.total_count,
                   updated_at = NOW()
     RETURNING *`,
    [orgId, cfg.small, cfg.medium, cfg.large, cfg.total]
  );
  return rows[0];
}

async function ensureOrgLockers(orgId = 1, config = DEFAULT_LOCKER_SPLIT) {
  const cfg = normalizeLockerConfig(config);
  const client = await authPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO locker_config (org_id, small_count, medium_count, large_count, total_count, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (org_id)
       DO UPDATE SET small_count = EXCLUDED.small_count,
                     medium_count = EXCLUDED.medium_count,
                     large_count = EXCLUDED.large_count,
                     total_count = EXCLUDED.total_count,
                     updated_at = NOW()`,
      [orgId, cfg.small, cfg.medium, cfg.large, cfg.total]
    );
    await client.query(`DELETE FROM parcel_lockers WHERE org_id = $1`, [orgId]);

    let number = 1;
    const insertBySize = async (size, count) => {
      for (let i = 0; i < count; i++) {
        await client.query(
          `INSERT INTO parcel_lockers (org_id, number, size, status) VALUES ($1, $2, $3, 'available')`,
          [orgId, number, size]
        );
        number += 1;
      }
    };
    await insertBySize('small', cfg.small);
    await insertBySize('medium', cfg.medium);
    await insertBySize('large', cfg.large);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return getLockerConfig(orgId);
}

async function ensureOrgHasLockers(orgId = 1) {
  const { rows } = await authPool.query('SELECT COUNT(*)::INTEGER AS cnt FROM parcel_lockers WHERE org_id = $1', [orgId]);
  if ((rows[0]?.cnt || 0) > 0) return;
  await ensureOrgLockers(orgId, DEFAULT_LOCKER_SPLIT);
}

// ─────────────────────────────────────────────────────────────────────
//  FLATS
// ─────────────────────────────────────────────────────────────────────

async function listFlats(orgId = 1) {
  const { rows } = await authPool.query(`
    SELECT f.*,
           COUNT(r.id)::INTEGER AS resident_count
    FROM   flats f
    LEFT JOIN residents r ON r.flat_id = f.id
    WHERE f.org_id = $1
    GROUP BY f.id
    ORDER BY f.flat_number
  `, [orgId]);
  return rows;
}

async function getFlat(id) {
  const { rows } = await authPool.query('SELECT * FROM flats WHERE id = $1', [id]);
  return rows[0] || null;
}

async function getFlatByNumber(flatNumber, orgId = 1) {
  const { rows } = await authPool.query('SELECT * FROM flats WHERE flat_number = $1 AND org_id = $2', [flatNumber, orgId]);
  return rows[0] || null;
}

async function createFlat({ flatNumber, ownerName, orgId = 1 }) {
  const { rows } = await authPool.query(
    `INSERT INTO flats (flat_number, owner_name, org_id) VALUES ($1, $2, $3) RETURNING *`,
    [flatNumber, ownerName || null, orgId]
  );
  return rows[0];
}

async function updateFlat(id, { flatNumber, ownerName }) {
  const { rows } = await authPool.query(
    `UPDATE flats SET flat_number = COALESCE($1, flat_number),
                      owner_name  = COALESCE($2, owner_name)
     WHERE id = $3 RETURNING *`,
    [flatNumber || null, ownerName || null, id]
  );
  return rows[0] || null;
}

async function deleteFlat(id) {
  const result = await authPool.query('DELETE FROM flats WHERE id = $1', [id]);
  return result.rowCount > 0;
}

// ─────────────────────────────────────────────────────────────────────
//  RESIDENTS (flat users)
// ─────────────────────────────────────────────────────────────────────

async function listResidents(flatId = null, orgId = 1) {
  let query = `
    SELECT r.*, f.flat_number
    FROM   residents r
    JOIN   flats f ON f.id = r.flat_id
    WHERE  f.org_id = $1
  `;
  const params = [orgId];
  if (flatId) {
    query += ' AND r.flat_id = $2';
    params.push(flatId);
  }
  query += ' ORDER BY r.id';
  const { rows } = await authPool.query(query, params);
  return rows;
}

async function getResident(id) {
  const { rows } = await authPool.query(
    `SELECT r.*, f.flat_number FROM residents r JOIN flats f ON f.id = r.flat_id WHERE r.id = $1`,
    [id]
  );
  return rows[0] || null;
}

async function countResidentsInFlat(flatId) {
  const { rows } = await authPool.query(
    'SELECT COUNT(*)::INTEGER AS cnt FROM residents WHERE flat_id = $1',
    [flatId]
  );
  return rows[0].cnt;
}

async function createResident({ flatId, name, phone }) {
  const count = await countResidentsInFlat(flatId);
  if (count >= 3) {
    throw new Error('Flat already has 3 residents (maximum reached)');
  }
  const { rows } = await authPool.query(
    `INSERT INTO residents (flat_id, name, phone) VALUES ($1, $2, $3) RETURNING *`,
    [flatId, name, phone || null]
  );
  return rows[0];
}

async function countResidentsByFlatNumber(flatNumber, orgId = 1) {
  const { rows } = await authPool.query(
    `SELECT COUNT(r.id)::INTEGER AS cnt
     FROM residents r
     JOIN flats f ON f.id = r.flat_id
     WHERE f.org_id = $1 AND f.flat_number = $2`,
    [orgId, flatNumber]
  );
  return rows[0]?.cnt || 0;
}

async function updateResident(id, { name, phone }) {
  const { rows } = await authPool.query(
    `UPDATE residents SET name = COALESCE($1, name), phone = COALESCE($2, phone)
     WHERE id = $3 RETURNING *`,
    [name || null, phone || null, id]
  );
  return rows[0] || null;
}

async function saveResidentFaceImages(residentId, imagesJsonb) {
  await authPool.query(
    'UPDATE residents SET face_images = $1 WHERE id = $2',
    [JSON.stringify(imagesJsonb), residentId]
  );
}

async function deleteResident(id) {
  const result = await authPool.query('DELETE FROM residents WHERE id = $1', [id]);
  return result.rowCount > 0;
}

async function searchResidents({ q, name, phone, flatNumber, orgId = 1, limit = 20 }) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
  let conditions = [`f.org_id = $1`];
  let params = [orgId];
  let idx = 2;

  if (q && String(q).trim()) {
    const queryText = `%${String(q).trim()}%`;
    conditions.push(`(LOWER(r.name) LIKE LOWER($${idx}) OR r.phone LIKE $${idx} OR LOWER(f.flat_number) LIKE LOWER($${idx}))`);
    params.push(queryText);
    idx += 1;
  } else {
    if (name) {
      conditions.push(`LOWER(r.name) LIKE LOWER($${idx++})`);
      params.push(`%${name}%`);
    }
    if (phone) {
      conditions.push(`r.phone LIKE $${idx++}`);
      params.push(`%${phone}%`);
    }
    if (flatNumber) {
      conditions.push(`LOWER(f.flat_number) LIKE LOWER($${idx++})`);
      params.push(`%${flatNumber}%`);
    }
  }

  params.push(safeLimit);
  const where = 'WHERE ' + conditions.join(' AND ');
  const { rows } = await authPool.query(
    `SELECT r.*, f.flat_number
     FROM residents r
     JOIN flats f ON f.id = r.flat_id
     ${where}
     ORDER BY r.name
     LIMIT $${idx}`,
    params
  );
  return rows;
}

// ─────────────────────────────────────────────────────────────────────
//  GUARDS
// ─────────────────────────────────────────────────────────────────────

async function listGuards(orgId) {
  if (!orgId) orgId = 1;
  const { rows } = await authPool.query(
    'SELECT id, name, phone, shift_active, created_at, must_change_password FROM guards WHERE org_id = $1 AND is_active = TRUE ORDER BY id',
    [orgId]
  );
  return rows;
}

async function getGuard(id) {
  const { rows } = await authPool.query('SELECT * FROM guards WHERE id = $1', [id]);
  return rows[0] || null;
}

async function getGuardByPhone(phone, orgId) {
  if (!orgId) orgId = 1;
  const { rows } = await authPool.query('SELECT * FROM guards WHERE phone = $1 AND org_id = $2 AND is_active = TRUE', [phone, orgId]);
  return rows[0] || null;
}

async function getGuardByPhoneGlobal(phone) {
  const { rows } = await authPool.query('SELECT * FROM guards WHERE phone = $1', [phone]);
  return rows[0] || null;
}

async function getActiveGuard(orgId) {
  if (!orgId) orgId = 1;
  const { rows } = await authPool.query('SELECT * FROM guards WHERE shift_active = TRUE AND is_active = TRUE AND org_id = $1 LIMIT 1', [orgId]);
  return rows[0] || null;
}

async function createGuard({ name, phone, password, orgId }) {
  if (!orgId) orgId = 1;
  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  // Phone should technically be unique per org or globally. We'll rely on the existing constraint or check.
  const { rows } = await authPool.query(
    `INSERT INTO guards (name, phone, password_hash, shift_active, org_id, must_change_password) VALUES ($1, $2, $3, FALSE, $4, TRUE) RETURNING *`,
    [name, phone, hash, orgId]
  );
  return rows[0];
}

async function updateGuard(id, { name, phone }, orgId = 1) {
  const { rows } = await authPool.query(
    `UPDATE guards SET name = COALESCE($1, name), phone = COALESCE($2, phone)
     WHERE id = $3 AND org_id = $4 AND is_active = TRUE RETURNING id, name, phone, shift_active, created_at`,
    [name || null, phone || null, id, orgId]
  );
  return rows[0] || null;
}

async function deleteGuard(id, orgId = 1) {
  const result = await authPool.query(
    'UPDATE guards SET is_active = FALSE, shift_active = FALSE WHERE id = $1 AND org_id = $2',
    [id, orgId]
  );
  return result.rowCount > 0;
}

async function guardLogin(phone, password, orgId) {
  const guard = await getGuardByPhone(phone, orgId);
  if (!guard) return null;
  const ok = await bcrypt.compare(password, guard.password_hash);
  if (!ok) return null;

  // Deactivate all guards in same org, activate current
  await authPool.query('UPDATE guards SET shift_active = FALSE WHERE org_id = $1', [guard.org_id || 1]);
  await authPool.query('UPDATE guards SET shift_active = TRUE WHERE id = $1', [guard.id]);

  return getGuard(guard.id);
}

async function resetGuardPassword(guardId, newPassword) {
  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await authPool.query('UPDATE guards SET password_hash = $1, must_change_password = FALSE WHERE id = $2', [hash, guardId]);
}

// ─────────────────────────────────────────────────────────────────────
//  PARCEL LOCKERS
// ─────────────────────────────────────────────────────────────────────

async function listLockers(orgId = 1) {
  const { rows } = await authPool.query('SELECT * FROM parcel_lockers WHERE org_id = $1 ORDER BY number', [orgId]);
  return rows;
}

async function getLocker(id) {
  const { rows } = await authPool.query('SELECT * FROM parcel_lockers WHERE id = $1', [id]);
  return rows[0] || null;
}

async function findAvailableLocker(size, orgId = 1) {
  const { rows } = await authPool.query(
    `SELECT * FROM parcel_lockers WHERE size = $1 AND status = 'available' AND org_id = $2 ORDER BY number LIMIT 1 FOR UPDATE SKIP LOCKED`,
    [size, orgId]
  );
  return rows[0] || null;
}

async function setLockerStatus(lockerId, status) {
  await authPool.query('UPDATE parcel_lockers SET status = $1 WHERE id = $2', [status, lockerId]);
}

async function addLocker({ number, size, orgId = 1 }) {
  const { rows } = await authPool.query(
    `INSERT INTO parcel_lockers (number, size, status, org_id) VALUES ($1, $2, 'available', $3) RETURNING *`,
    [number, size, orgId]
  );
  return rows[0];
}

async function deleteLocker(id) {
  const result = await authPool.query('DELETE FROM parcel_lockers WHERE id = $1', [id]);
  return result.rowCount > 0;
}

// ─────────────────────────────────────────────────────────────────────
//  PARCELS
// ─────────────────────────────────────────────────────────────────────

async function listParcels({ status, orgId = 1 } = {}) {
  let query = `
    SELECT p.*,
           r.name    AS resident_name,
           r.phone   AS resident_phone,
           f.flat_number,
           pl.number AS locker_number,
           pl.size   AS locker_size,
           g.name    AS guard_name
    FROM parcels p
    JOIN residents r ON r.id = p.resident_id
    JOIN flats f     ON f.id = r.flat_id
    JOIN parcel_lockers pl ON pl.id = p.locker_id
    JOIN guards g    ON g.id = p.guard_id
    WHERE pl.org_id = $1
  `;
  const params = [orgId];
  if (status) {
    query += ` AND p.status = $2`;
    params.push(status);
  }
  query += ' ORDER BY p.created_at DESC';
  const { rows } = await authPool.query(query, params);
  return rows;
}

async function getActiveParcelsForResident(residentId) {
  const { rows } = await authPool.query(
    `SELECT p.*, pl.number AS locker_number, pl.size AS locker_size
     FROM parcels p
     JOIN parcel_lockers pl ON pl.id = p.locker_id
     WHERE p.resident_id = $1 AND p.status = 'allocated'
     ORDER BY p.created_at DESC`,
    [residentId]
  );
  return rows;
}

async function allocateLocker({ residentId, lockerId, guardId }) {
  const { rows } = await authPool.query(
    `INSERT INTO parcels (resident_id, locker_id, guard_id, status)
     VALUES ($1, $2, $3, 'allocated') RETURNING *`,
    [residentId, lockerId, guardId]
  );
  await setLockerStatus(lockerId, 'occupied');
  return rows[0];
}

async function collectParcel(parcelId) {
  const { rows } = await authPool.query(
    `UPDATE parcels SET status = 'collected', collected_at = NOW()
     WHERE id = $1 AND status = 'allocated' RETURNING *`,
    [parcelId]
  );
  return rows[0] || null;
}

// ─────────────────────────────────────────────────────────────────────
//  SMS PLACEHOLDER
// ─────────────────────────────────────────────────────────────────────

function sendSmsNotification({ phone, residentName, lockerNumber }) {
  const msg = `Dear ${residentName}, your parcel has been placed in Locker #${lockerNumber}. Please use face recognition to collect it.`;
  console.log(`[SMS] → ${phone}: ${msg}`);
  // TODO: integrate real SMS gateway (e.g. Twilio) here
  return msg;
}

module.exports = {
  ensureParcelTables,
  // flats
  listFlats, getFlat, getFlatByNumber, createFlat, updateFlat, deleteFlat,
  // residents
  listResidents, getResident, countResidentsInFlat, createResident,
  countResidentsByFlatNumber, updateResident, saveResidentFaceImages, deleteResident, searchResidents,
  // guards
  listGuards, getGuard, getGuardByPhone, getActiveGuard,
  createGuard, updateGuard, deleteGuard, guardLogin, resetGuardPassword,
  // lockers
  listLockers, getLocker, findAvailableLocker, setLockerStatus, addLocker, deleteLocker,
  getLockerConfig, upsertLockerConfig, ensureOrgLockers, ensureOrgHasLockers,
  // parcels
  listParcels, getActiveParcelsForResident, allocateLocker, collectParcel,
  // sms
  sendSmsNotification,
};
