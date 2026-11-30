const pool = require('../db');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { getAgencyId } = require('../utils/agency');
const { resolvePermissions } = require('../utils/permissions');
const { sendOtpEmail } = require('../utils/mailer');

const genId = () => 'usr_' + crypto.randomBytes(8).toString('hex');
const genOtp = () => String(crypto.randomInt(100000, 1000000));
const INVITE_OTP_TTL_MS = 10 * 60 * 1000;
const INVITE_VERIFIED_WINDOW_MS = 30 * 60 * 1000;
const INVITE_OTP_COOLDOWN_S = 60;
const MAX_OTP_ATTEMPTS = 5;

function inviteOtpPurpose(actor) {
  return ('team_invite:' + getAgencyId(actor)).slice(0, 50);
}

const USER_ROLES = ['admin', 'hr', 'team', 'brand'];

async function getAssignedBrandIds(userId) {
  const { rows } = await pool.query(
    'SELECT brand_id FROM brand_assignments WHERE member_id = $1', [userId]
  );
  return rows.map(r => r.brand_id);
}

function mapUser(u, brandIds) {
  const perms = resolvePermissions(u.role, u.permissions);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone,
    role: u.role, avatar: u.avatar, designation: u.designation,
    brandId: u.brand_id, isActive: u.is_active,
    permissions: perms,
    assignedBrandIds: brandIds || [],
    createdBy: u.created_by || null,
    agencyId: u.agency_id || u.created_by || u.id,
    onboardingCompleted: Boolean(u.onboarding_completed),
  };
}

async function listUsers(user, { page = 1, pageSize = 50, includeInactive = false } = {}) {
  const agencyId = getAgencyId(user);
  let where = (user?.role === 'admin' || includeInactive) ? 'WHERE 1=1' : 'WHERE is_active = true';
  const params = [];
  let idx = 1;

  if (user) {
    if (user.role !== 'brand') {
      // Internal agency staff only see users belonging to their agency
      where += ` AND (agency_id = $${idx} OR created_by = $${idx} OR id = $${idx}) AND role != 'brand'`;
      params.push(agencyId);
      idx += 1;
    } else {
      where += ` AND (id = $${idx} OR brand_id = $${idx + 1} OR id IN (SELECT member_id FROM brand_assignments WHERE brand_id = $${idx + 1}))`;
      params.push(user.id, user.brandId || 'none');
      idx += 2;
    }
  }

  // Count total
  const countResult = await pool.query(`SELECT COUNT(*) AS total FROM users ${where}`, params);
  const total = parseInt(countResult.rows[0].total, 10);

  // Paginated query with brand assignments via LEFT JOIN + json_agg
  const offset = (page - 1) * pageSize;
  const dataParams = [...params, pageSize, offset];
  const dataQuery = `
    SELECT u.*,
      COALESCE(
        (SELECT json_agg(DISTINCT ba.brand_id) FROM brand_assignments ba WHERE ba.member_id = u.id),
        '[]'
      ) AS assigned_brand_ids
    FROM users u
    ${where}
    ORDER BY u.created_at DESC, u.id
    LIMIT $${idx} OFFSET $${idx + 1}
  `;

  const { rows } = await pool.query(dataQuery, dataParams);

  const data = rows.map(u => mapUser(u, u.assigned_brand_ids || []));

  return { data, total, page, pageSize };
}

async function getUser(actor, id) {
  // Support both getUser(id) and getUser(actor, id)
  const targetId = id || actor;
  const user = id ? actor : null;

  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [targetId]);
  if (!rows.length) return null;
  const target = rows[0];

  if (user) {
    const userAgencyId = getAgencyId(user);
    const targetAgencyId = target.agency_id || target.created_by || target.id;
    if (user.role === 'brand') {
      const assignedBrands = await getAssignedBrandIds(targetId);
      if (targetId !== user.id && !assignedBrands.includes(user.brandId) && target.role !== 'admin') {
        return null;
      }
    } else {
      if (String(userAgencyId) !== String(targetAgencyId)) {
        return null;
      }
    }
  }

  return mapUser(target, await getAssignedBrandIds(targetId));
}

async function sendInviteOtp(actor, email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const purpose = inviteOtpPurpose(actor);
  const agencyId = getAgencyId(actor);

  const emailCheck = await pool.query(
    'SELECT id FROM users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))',
    [cleanEmail]
  );
  if (emailCheck.rows.length > 0) return { error: 'email_taken' };

  const prev = await pool.query(
    `SELECT created_at FROM otp_verifications WHERE LOWER(email) = LOWER($1) AND purpose = $2 ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail, purpose]
  );
  if (prev.rows.length > 0) {
    const secs = (Date.now() - new Date(prev.rows[0].created_at).getTime()) / 1000;
    if (secs < INVITE_OTP_COOLDOWN_S) {
      return { error: 'cooldown', wait: Math.ceil(INVITE_OTP_COOLDOWN_S - secs) };
    }
  }

  await pool.query(
    'DELETE FROM otp_verifications WHERE LOWER(email) = LOWER($1) AND purpose = $2',
    [cleanEmail, purpose]
  );

  const otp = genOtp();
  const expiresAt = new Date(Date.now() + INVITE_OTP_TTL_MS);
  await pool.query(
    'INSERT INTO otp_verifications (email, otp_code, purpose, expires_at) VALUES ($1, $2, $3, $4)',
    [cleanEmail, otp, purpose, expiresAt]
  );

  const settingsRes = await pool.query(
    'SELECT company_name FROM settings WHERE agency_id = $1 OR id = $2 LIMIT 1',
    [agencyId, `set_${agencyId}`]
  );
  const companyName = settingsRes.rows[0]?.company_name || 'Retentio';
  await sendOtpEmail(cleanEmail, otp, companyName);

  return {
    success: true,
    message: `Verification OTP sent to ${cleanEmail}`,
    cooldownSeconds: INVITE_OTP_COOLDOWN_S,
  };
}

async function verifyInviteOtp(actor, email, otp) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const purpose = inviteOtpPurpose(actor);

  const { rows } = await pool.query(
    `SELECT * FROM otp_verifications
     WHERE LOWER(email) = LOWER($1) AND purpose = $2 AND verified = false
     ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail, purpose]
  );
  const record = rows[0];
  if (!record) return { error: 'not_found' };

  if (new Date() > new Date(record.expires_at)) {
    await pool.query('DELETE FROM otp_verifications WHERE id = $1', [record.id]);
    return { error: 'expired' };
  }

  if (record.otp_code !== String(otp || '').trim()) {
    const attempts = (record.attempts || 0) + 1;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      await pool.query('DELETE FROM otp_verifications WHERE id = $1', [record.id]);
      return { error: 'too_many_attempts' };
    }
    await pool.query('UPDATE otp_verifications SET attempts = $1 WHERE id = $2', [attempts, record.id]);
    return { error: 'invalid_otp' };
  }

  const validUntil = new Date(Date.now() + INVITE_VERIFIED_WINDOW_MS);
  await pool.query(
    'UPDATE otp_verifications SET verified = true, expires_at = $1 WHERE id = $2',
    [validUntil, record.id]
  );
  return { success: true, verified: true };
}

async function createUser(actor, data) {
  // A password must be supplied by the caller. Previously a hardcoded default
  // ('Change@1234') was issued when none was given, which left a known
  // credential on every account created without one.
  if (!data.password || String(data.password).trim().length === 0) {
    return { error: 'password_required' };
  }

  const cleanEmail = String(data.email || '').trim().toLowerCase();

  // Email must be unique across all accounts
  const emailCheck = await pool.query(
    'SELECT id FROM users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))',
    [cleanEmail]
  );
  if (emailCheck.rows.length > 0) return { error: 'email_taken' };

  // Enforce email OTP verification before creating the team member
  const purpose = inviteOtpPurpose(actor);
  const verifiedOtp = await pool.query(
    `SELECT id FROM otp_verifications
     WHERE LOWER(email) = LOWER($1) AND purpose = $2 AND verified = true AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail, purpose]
  );
  if (!verifiedOtp.rows.length) {
    return { error: 'email_not_verified' };
  }

  const hash = await bcrypt.hash(String(data.password).trim(), 10);
  const id = genId();
  const permissionsJson = JSON.stringify(Array.isArray(data.permissions) ? data.permissions : []);
  const actorId = actor ? actor.id : null;
  const agencyId = getAgencyId(actor);

  const { rows } = await pool.query(
    `INSERT INTO users (id,name,email,phone,password_hash,role,designation,avatar,brand_id,permissions,created_by,agency_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12) RETURNING *`,
    [
      id, data.name, cleanEmail, data.phone || null, hash,
      data.role || 'team', data.designation || null, data.avatar || null,
      data.brandId || null, permissionsJson, actorId, agencyId
    ]
  );
  await pool.query('DELETE FROM otp_verifications WHERE id = $1', [verifiedOtp.rows[0].id]);
  return mapUser(rows[0], []);
}

async function updateUser(actor, userId, data) {
  const existing = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
  if (!existing.rows.length) return { error: 'not_found' };
  const prev = existing.rows[0];

  const actorAgencyId = actor ? getAgencyId(actor) : null;
  const targetAgencyId = prev.agency_id || prev.created_by || prev.id;
  if (actor && actorAgencyId && String(actorAgencyId) !== String(targetAgencyId)) {
    return { error: 'forbidden' };
  }

  // Email must stay unique across team members.
  if (data.email && data.email.trim().toLowerCase() !== (prev.email || '').toLowerCase()) {
    const emailCheck = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2',
      [data.email.trim(), userId]
    );
    if (emailCheck.rows.length > 0) return { error: 'email_taken' };
  }

  let passwordHash = prev.password_hash;
  if (data.password && data.password.trim().length > 0) {
    passwordHash = await bcrypt.hash(data.password.trim(), 10);
  }

  const prevPerms = Array.isArray(prev.permissions)
    ? prev.permissions
    : (typeof prev.permissions === 'string' ? JSON.parse(prev.permissions || '[]') : []);

  // Privilege Escalation Defense: Admins or HR (for non-admin targets & non-admin new roles) may change roles/permissions
  const isSelf = actor && actor.id === userId;
  const canManageRoles = actor && !isSelf && (actor.role === 'admin' || (actor.role === 'hr' && prev.role !== 'admin' && data.role !== 'admin'));
  const nextRole = (canManageRoles && data.role !== undefined) ? data.role : prev.role;
  const permissionsJson = (canManageRoles && data.permissions !== undefined)
    ? JSON.stringify(Array.isArray(data.permissions) ? data.permissions : [])
    : JSON.stringify(prevPerms);
  const nextOnboarding = data.onboardingCompleted !== undefined ? Boolean(data.onboardingCompleted) : Boolean(prev.onboarding_completed);

  const { rows } = await pool.query(
    `UPDATE users
     SET name = $1, email = $2, phone = $3, designation = $4, avatar = $5, role = $6, password_hash = $7, permissions = $8::jsonb, onboarding_completed = $9
     WHERE id = $10 RETURNING *`,
    [
      data.name !== undefined ? data.name : prev.name,
      data.email !== undefined ? data.email.trim().toLowerCase() : prev.email,
      data.phone !== undefined ? data.phone : prev.phone,
      data.designation !== undefined ? data.designation : prev.designation,
      data.avatar !== undefined ? (data.avatar || null) : prev.avatar,
      nextRole,
      passwordHash,
      permissionsJson,
      nextOnboarding,
      userId,
    ]
  );

  return { user: mapUser(rows[0], await getAssignedBrandIds(userId)) };
}

async function deactivateUser(actor, id) {
  const targetId = id || actor;
  const user = id ? actor : null;

  if (user) {
    if (user.id === targetId) {
      const err = new Error('You cannot deactivate your own account.');
      err.status = 400;
      throw err;
    }
    const actorAgencyId = getAgencyId(user);
    const { rows: targetRows } = await pool.query('SELECT * FROM users WHERE id = $1', [targetId]);
    if (!targetRows.length) return null;
    const target = targetRows[0];
    const targetAgencyId = target.agency_id || target.created_by || target.id;
    if (String(actorAgencyId) !== String(targetAgencyId)) {
      const err = new Error('Access denied. User belongs to another workspace.');
      err.status = 403;
      throw err;
    }
    if (target.role === 'admin') {
      if (user.role !== 'admin') {
        const err = new Error('Only administrators can deactivate administrator accounts.');
        err.status = 403;
        throw err;
      }
      const { rows: adminCountRows } = await pool.query(
        "SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND is_active = true AND (agency_id = $1 OR created_by = $1 OR id = $1)",
        [actorAgencyId]
      );
      if (adminCountRows[0].n <= 1) {
        const err = new Error('You cannot deactivate the last active admin account.');
        err.status = 400;
        throw err;
      }
    }
  }

  const { rows } = await pool.query(
    'UPDATE users SET is_active=false WHERE id=$1 RETURNING *', [targetId]
  );
  return rows[0] ? mapUser(rows[0], []) : null;
}


async function deleteUser(actor, id) {
  const targetId = id || actor;
  const user = id ? actor : null;

  if (user && user.id === targetId) {
    const err = new Error('You cannot delete your own account.');
    err.status = 400;
    throw err;
  }

  const actorAgencyId = user ? getAgencyId(user) : null;
  const { rows: targetRows } = await pool.query('SELECT * FROM users WHERE id = $1', [targetId]);
  if (!targetRows.length) return null;
  const target = targetRows[0];
  const targetAgencyId = target.agency_id || target.created_by || target.id;

  if (actorAgencyId && String(actorAgencyId) !== String(targetAgencyId)) {
    const err = new Error('Access denied. User belongs to another workspace.');
    err.status = 403;
    throw err;
  }

  if (target.role === 'admin') {
    if (user && user.role !== 'admin') {
      const err = new Error('Only administrators can delete administrator accounts.');
      err.status = 403;
      throw err;
    }
    const { rows: adminCountRows } = await pool.query(
      "SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND is_active = true AND (agency_id = $1 OR created_by = $1 OR id = $1)",
      [actorAgencyId]
    );
    if (adminCountRows[0].n <= 1) {
      const err = new Error('You cannot delete the last active admin account.');
      err.status = 400;
      throw err;
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query('DELETE FROM user_brand_assignments WHERE user_id = $1', [targetId]);
    await client.query('DELETE FROM brand_assignments WHERE member_id = $1', [targetId]);
    await client.query('DELETE FROM project_assignments WHERE member_id = $1', [targetId]);
    await client.query('DELETE FROM meeting_attendees WHERE user_id = $1', [targetId]);
    await client.query('SAVEPOINT sp_legacy_chat_user');
    try {
      await client.query('DELETE FROM conversation_participants WHERE user_id = $1', [targetId]);
      await client.query('DELETE FROM message_read_by WHERE user_id = $1', [targetId]);
      await client.query('RELEASE SAVEPOINT sp_legacy_chat_user');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_legacy_chat_user');
    }
    await client.query('DELETE FROM push_subscriptions WHERE user_id = $1', [targetId]);

    await client.query('UPDATE tasks SET assignee_id = NULL WHERE assignee_id = $1', [targetId]);
    await client.query('UPDATE expenses SET employee_id = NULL WHERE employee_id = $1', [targetId]);
    await client.query('UPDATE meetings SET owner_id = NULL WHERE owner_id = $1', [targetId]);

    await client.query('DELETE FROM users WHERE id = $1', [targetId]);

    const auditId = 'aud_' + crypto.randomBytes(6).toString('hex');
    await client.query(
      `INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action, details, agency_id)
       VALUES ($1, NOW(), $2, $3, $4, $5, $6)`,
      [
        auditId,
        user ? (user.name || 'Admin') : 'Admin',
        user ? (user.role || 'admin') : 'admin',
        'Permanently deleted team member',
        `Team member "${target.name}" (${target.email}, ID: ${targetId}) was permanently removed.`,
        actorAgencyId || null
      ]
    );

    await client.query('COMMIT');
    return { success: true, id: targetId, name: target.name };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  USER_ROLES,
  mapUser, getAssignedBrandIds, listUsers, getUser, sendInviteOtp, verifyInviteOtp, createUser, updateUser, deactivateUser, deleteUser,
};