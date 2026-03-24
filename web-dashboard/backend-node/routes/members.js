/**
 * members.js — /api/members/* routes
 * Port of backend/routes/user_routes.py
 *
 * Member image uploads are stored in the daemon-compatible media path.
 * Face processing (embedding generation) is intentionally left to the
 * existing Python backend — face images are simply saved to disk here.
 */
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

const { requireAuth } = require('../middlewares/auth');
const { getOrgFromClaims, getIdColumn } = require('../middlewares/auth');
const daemonDb = require('../services/daemonDb');
const { getImagePath, getIdColumn: getIdCol } = require('../utils/tableNames');

const MEDIA_ROOT = process.env.MEDIA_ROOT
  ? path.resolve(__dirname, '..', process.env.MEDIA_ROOT)
  : path.resolve(__dirname, '../../../../daemon/media');

function getOrg(req) {
  const c = req.jwtClaims || {};
  return { orgId: c.org_id ?? null, orgName: c.org_name ?? null, mode: c.mode ?? false };
}

function memberToDict(member, mode) {
  const idCol    = getIdCol(mode);
  const personId = member[idCol];
  return {
    person_id:          personId,
    id_type:            mode ? 'employee_id' : 'member_id',
    member_id:          member.member_id,
    employee_id:        member.employee_id,
    name:               member.name,
    phone_number:       member.phone_number,
    imagepath:          member.imagepath,
    vault_number:       member.vault_number,
    checkin_timestamp:  member.checkin_timestamp ? String(member.checkin_timestamp) : null,
    checkout_timestamp: member.checkout_timestamp ? String(member.checkout_timestamp) : null,
    recent_update:      member.recent_update,
  };
}

// GET /api/members
router.get('/', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  try {
    const members = await daemonDb.listMembers(orgName, orgId, false, mode);
    return res.json(members.map(m => memberToDict(m, mode)));
  } catch (err) {
    console.error(`[LIST_MEMBERS_ERROR] org=${orgName}_${orgId}:`, err.message);
    return res.status(500).json({ message: `Error listing members: ${err.message}` });
  }
});

// GET /api/members/next-id
router.get('/next-id', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  try {
    const nextId = await daemonDb.getNextId(orgName, orgId, mode);
    return res.json({ next_id: nextId, id_type: mode ? 'employee_id' : 'member_id' });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/members/pending-sync
router.get('/pending-sync', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  try {
    const pending = await daemonDb.getPendingSync(orgName, orgId, mode);
    return res.json({ pending: pending.map(m => memberToDict(m, mode)), count: pending.length });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/members/logs
router.get('/logs', requireAuth, async (req, res) => {
  const { orgId, orgName } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  const page    = Math.max(1, parseInt(req.query.page    || '1', 10));
  const perPage = Math.min(parseInt(req.query.per_page || '50', 10), 100);
  const offset  = (page - 1) * perPage;
  try {
    const logs = await daemonDb.fetchLogs(orgName, orgId, perPage, offset);
    logs.forEach(log => {
      ['checkin_timestamp', 'checkout_timestamp'].forEach(k => {
        if (log[k]) log[k] = String(log[k]);
      });
    });
    return res.json({ logs, page, per_page: perPage });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/members
router.post('/', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });

  const { name = '', phone_number = '', person_id } = req.body || {};
  if (!name.trim()) return res.status(400).json({ message: 'name is required' });

  try {
    let personId;
    if (person_id !== undefined && person_id !== null && person_id !== '') {
      personId = parseInt(person_id, 10);
      if (!personId || personId <= 0) return res.status(400).json({ message: 'person_id must be a positive integer' });
      const existing = await daemonDb.getMember(orgName, orgId, mode, personId);
      if (existing) return res.status(409).json({ message: `ID ${personId} is already taken` });
    } else {
      personId = await daemonDb.getNextId(orgName, orgId, mode);
    }

    const relPath = getImagePath(orgName, orgId, personId);
    const member  = await daemonDb.addMember(orgName, orgId, mode, personId, name.trim(), phone_number.trim() || null, relPath);
    return res.status(201).json(memberToDict(member, mode));
  } catch (err) {
    console.error(`[MEMBER_CREATE_ERROR] org=${orgName}_${orgId}:`, err.message);
    return res.status(500).json({ message: `Error creating member: ${err.message}` });
  }
});

// PUT /api/members/:id
router.put('/:id', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  const personId = parseInt(req.params.id, 10);
  const { name, phone_number } = req.body || {};
  try {
    const member = await daemonDb.updateMember(orgName, orgId, mode, personId, {
      name:        name !== undefined ? name.trim() : undefined,
      phoneNumber: phone_number !== undefined ? phone_number.trim() : undefined,
    });
    if (!member) return res.status(404).json({ message: 'Member not found' });
    return res.json(memberToDict(member, mode));
  } catch (err) {
    return res.status(500).json({ message: `Error updating member: ${err.message}` });
  }
});

// DELETE /api/members/:id
router.delete('/:id', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  const personId = parseInt(req.params.id, 10);
  try {
    const member = await daemonDb.getMember(orgName, orgId, mode, personId);
    if (!member) return res.status(404).json({ message: 'Member not found' });

    const success = await daemonDb.deleteMember(orgName, orgId, mode, personId);
    if (!success) return res.status(404).json({ message: 'Member not found' });

    // Delete image folder from disk
    const relPath  = member.imagepath || getImagePath(orgName, orgId, personId);
    const imgFolder = path.join(MEDIA_ROOT, relPath);
    if (fs.existsSync(imgFolder) && fs.statSync(imgFolder).isDirectory()) {
      fs.rmSync(imgFolder, { recursive: true, force: true });
    }

    return res.json({ message: 'Member marked for deletion', person_id: personId, recent_update: 'D' });
  } catch (err) {
    return res.status(500).json({ message: `Error deleting member: ${err.message}` });
  }
});

// POST /api/members/:id/images — save base64 images to disk (embedding stays in Python)
router.post('/:id/images', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  const personId = parseInt(req.params.id, 10);

  const member = await daemonDb.getMember(orgName, orgId, mode, personId);
  if (!member) return res.status(404).json({ message: 'Member not found' });

  const { images = [] } = req.body || {};
  if (!images.length) return res.status(400).json({ message: 'No images provided' });

  try {
    const { spawn } = require('child_process');
    const path = require('path');
    const scriptPath = path.join(__dirname, '../scripts/run_face_pipeline.py');
    
    // We send payload over stdin
    const payload = JSON.stringify({
      person_id: personId,
      org_name: orgName,
      org_id: orgId,
      mode: mode,
      images: images
    });

    const runPython = () => new Promise((resolve, reject) => {
      const pyEnv = { ...process.env, PYTHONPATH: path.resolve(__dirname, '../scripts') };
      
      const fs = require('fs');
      const venvWin = path.resolve(__dirname, '../pyenv/Scripts/python.exe');
      const venvLin = path.resolve(__dirname, '../pyenv/bin/python');
      
      let pythonExecutable = 'python';
      if (fs.existsSync(venvWin)) pythonExecutable = venvWin;
      else if (fs.existsSync(venvLin)) pythonExecutable = venvLin;

      const py = spawn(pythonExecutable, [scriptPath], { env: pyEnv });
      let output = '';
      let errorOutput = '';
      
      py.stdout.on('data', data => output += data.toString());
      py.stderr.on('data', data => errorOutput += data.toString());
      
      py.on('close', code => {
        try {
          const result = JSON.parse(output);
          if (code === 0 && result.success) resolve(result);
          else reject(new Error(result.error || errorOutput || 'Python script failed'));
        } catch (err) {
          reject(new Error(`Failed to parse python output: ${output} | stderr: ${errorOutput}`));
        }
      });
      
      py.stdin.write(payload);
      py.stdin.end();
    });

    const result = await runPython();

    const relPath = getImagePath(orgName, orgId, personId);

    // Update DB with rel path and mark images updated
    await daemonDb.updateMember(orgName, orgId, mode, personId, { imagepath: relPath });
    await daemonDb.markImagesUpdated(orgName, orgId, mode, personId);

    return res.json({
      message:      `${result.image_count} images saved`,
      imagepath:    result.folder,
      face_metrics: result.metrics,
      has_embedding: result.has_embedding,
    });
  } catch (err) {
    console.error(`[FACE_PIPELINE_ERROR] org=${orgName}_${orgId} id=${personId}:`, err.message);
    return res.status(500).json({ message: `Error processing face images: ${err.message}` });
  }
});

// GET /api/members/:id/images
router.get('/:id/images', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  const personId = parseInt(req.params.id, 10);

  const member  = await daemonDb.getMember(orgName, orgId, mode, personId);
  const relPath = (member && member.imagepath) || getImagePath(orgName, orgId, personId);
  const folder  = path.join(MEDIA_ROOT, relPath);

  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    return res.json({ images: [], face_metrics: null });
  }

  const preview = `${personId}-1.jpg`;
  const filenames = fs.existsSync(path.join(folder, preview)) ? [preview] : [];

  // Read metrics from metadata.json
  let faceMetrics = null;
  const metaFile = path.join(folder, `${personId}-metadata.json`);
  const embFile  = path.join(folder, `${personId}-embedding.json`);
  if (fs.existsSync(metaFile)) {
    try { faceMetrics = JSON.parse(fs.readFileSync(metaFile, 'utf8')).metrics; } catch (_) {}
  } else if (fs.existsSync(embFile)) {
    try { faceMetrics = JSON.parse(fs.readFileSync(embFile, 'utf8')).metrics; } catch (_) {}
  }

  return res.json({ images: filenames, face_metrics: faceMetrics });
});

// GET /api/members/:id/images/:filename — serve image file
router.get('/:id/images/:filename', requireAuth, async (req, res) => {
  const { orgId, orgName, mode } = getOrg(req);
  if (!orgId || !orgName) return res.status(400).json({ message: 'Missing organisation in token' });
  const personId = parseInt(req.params.id, 10);
  const { filename } = req.params;

  const member  = await daemonDb.getMember(orgName, orgId, mode, personId);
  const relPath = (member && member.imagepath) || getImagePath(orgName, orgId, personId);
  const folder  = path.join(MEDIA_ROOT, relPath);

  if (!fs.existsSync(folder)) return res.status(404).json({ message: 'Not found' });

  const safeFilename = path.basename(filename);
  const filePath = path.join(folder, safeFilename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ message: 'Image not found' });

  return res.sendFile(filePath);
});

module.exports = router;
