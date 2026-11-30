const pool = require('../db');
const crypto = require('crypto');

const genId = () => 'proj_' + crypto.randomBytes(6).toString('hex');

const PROJECT_STATUSES = ['Not started', 'In Progress', 'On Hold', 'Completed'];

const { formatDateOnly } = require('../utils/dateUtils');

function parseContributions(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapProject(p, memberIds) {
  return {
    id: p.id, brandId: p.brand_id, name: p.name, scope: p.scope,
    startDate: formatDateOnly(p.start_date),
    endDate: formatDateOnly(p.end_date),
    status: p.status,
    billingAmount: parseFloat(p.billing_amount || 0), progress: p.progress,
    contributions: parseContributions(p.contributions),
    createdAt: p.created_at, assignedMemberIds: memberIds || []
  };
}

async function getProject(id) {
  const { rows } = await pool.query('SELECT * FROM projects WHERE id=$1', [id]);
  if (!rows.length) return null;
  const members = await pool.query(
    'SELECT member_id FROM project_assignments WHERE project_id=$1', [id]
  );
  return mapProject(rows[0], members.rows.map(r => r.member_id));
}

const { getAgencyId } = require('../utils/agency');

async function listProjects(user, { brandId, page = 1, pageSize = 50 } = {}) {
  const agencyId = getAgencyId(user);
  let where = 'WHERE 1=1';
  const params = [];
  let idx = 1;

  const userPerms = Array.isArray(user?.permissions) ? user.permissions : [];
  const hasProjectPerm = user.role === 'admin' || user.role === 'hr' || userPerms.includes('projects') || userPerms.includes('*') || userPerms.includes('all');

  if (user.role === 'brand') {
    where += ` AND brand_id = $${idx}`;
    params.push(user.brandId || '');
    idx += 1;
  } else if (hasProjectPerm) {
    where += ` AND (agency_id = $${idx} OR owner_id = $${idx} OR agency_id IS NULL)`;
    params.push(agencyId);
    idx += 1;
  } else {
    where += ` AND (agency_id = $${idx} OR owner_id = $${idx} OR agency_id IS NULL) AND (
      brand_id IN (SELECT brand_id FROM brand_assignments WHERE member_id = $${idx + 1}) 
      OR id IN (SELECT project_id FROM project_assignments WHERE member_id = $${idx + 1})
      OR id IN (SELECT project_id FROM tasks WHERE assignee_id = $${idx + 1} AND project_id IS NOT NULL)
    )`;
    params.push(agencyId, user.id);
    idx += 2;
  }
  if (brandId) {
    where += ` AND brand_id=$${idx}`;
    params.push(brandId);
    idx += 1;
  }

  // Count total
  const countResult = await pool.query(`SELECT COUNT(*) AS total FROM projects ${where}`, params);
  const total = parseInt(countResult.rows[0].total, 10);

  // Paginated query with member IDs via LEFT JOIN + json_agg
  const offset = (page - 1) * pageSize;
  const dataParams = [...params, pageSize, offset];
  const dataQuery = `
    SELECT p.*,
      COALESCE(
        (SELECT json_agg(DISTINCT pa.member_id) FROM project_assignments pa WHERE pa.project_id = p.id),
        '[]'
      ) AS assigned_member_ids
    FROM projects p
    ${where}
    ORDER BY p.created_at DESC, p.id
    LIMIT $${idx} OFFSET $${idx + 1}
  `;

  const { rows } = await pool.query(dataQuery, dataParams);

  const data = rows.map(p => mapProject(p, p.assigned_member_ids || []));

  return { data, total, page, pageSize };
}

async function createProject(user, data) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const id = genId();
    const agencyId = getAgencyId(user);
    await client.query(
      `INSERT INTO projects (id,brand_id,name,scope,start_date,end_date,status,billing_amount,progress,owner_id,agency_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id, data.brandId, data.name, data.scope || null,
        formatDateOnly(data.startDate), formatDateOnly(data.endDate),
        data.status || 'Not started', data.billingAmount || 0,
        data.progress || 0, user.id, agencyId,
      ]
    );
    for (const mid of data.memberIds || []) {
      await client.query(
        'INSERT INTO project_assignments (project_id,member_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [id, mid]
      );
    }

    await client.query('COMMIT');
    return getProject(id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateProject(user, id, data) {
  const agencyId = user ? getAgencyId(user) : null;
  let prevQuery = 'SELECT * FROM projects WHERE id=$1';
  const prevParams = [id];
  if (agencyId) {
    prevQuery += ' AND (agency_id = $2 OR (agency_id IS NULL AND owner_id = $2))';
    prevParams.push(agencyId);
  }
  const prevRes = await pool.query(prevQuery, prevParams);
  if (!prevRes.rows.length) return null;
  const prev = prevRes.rows[0];

  let nextProgress = data.progress ?? prev.progress ?? 0;
  let nextStatus = data.status ?? prev.status;
  let nextContributions = Array.isArray(data.contributions)
    ? data.contributions
    : parseContributions(prev.contributions);

  if (data.handoffToMemberId) {
    const existingMembersRes = await pool.query(
      'SELECT member_id FROM project_assignments WHERE project_id=$1',
      [id]
    );
    const fromMemberId = data.handoffFromMemberId
      || existingMembersRes.rows[0]?.member_id
      || user?.id
      || null;
    let fromMemberName = user?.name || 'Previous Member';
    if (fromMemberId) {
      const uRes = await pool.query('SELECT name FROM users WHERE id=$1 LIMIT 1', [fromMemberId]);
      if (uRes.rows[0]?.name) fromMemberName = uRes.rows[0].name;
    }
    const prevTail = nextContributions.length > 0
      ? Number(nextContributions[nextContributions.length - 1].toProgress || 0)
      : 0;
    const completedSoFar = data.completedPercent !== undefined
      ? Math.max(prevTail, Math.min(100, Number(data.completedPercent)))
      : Math.max(prevTail, Number(nextProgress || 0));

    nextContributions = [
      ...nextContributions,
      {
        memberId: fromMemberId,
        memberName: fromMemberName,
        fromProgress: prevTail,
        toProgress: completedSoFar,
        note: data.handoffNote || '',
        handedOffAt: new Date().toISOString(),
      },
    ];
    nextProgress = completedSoFar;
    if (completedSoFar >= 100) nextStatus = 'Completed';
    else if (nextStatus === 'Not started') nextStatus = 'In Progress';
  }

  let query = `UPDATE projects SET name=COALESCE($1,name), scope=COALESCE($2,scope), start_date=COALESCE($3,start_date),
     end_date=COALESCE($4,end_date), status=COALESCE($5,status), billing_amount=COALESCE($6,billing_amount),
     progress=COALESCE($7,progress), contributions=$8::jsonb WHERE id=$9`;
  const params = [
    data.name ?? null, data.scope ?? null,
    data.startDate !== undefined ? formatDateOnly(data.startDate) : null,
    data.endDate !== undefined ? formatDateOnly(data.endDate) : null,
    nextStatus ?? null,
    data.billingAmount ?? null, nextProgress ?? null,
    JSON.stringify(nextContributions),
    id,
  ];
  if (agencyId) {
    query += ` AND (agency_id = $10 OR (agency_id IS NULL AND owner_id = $10))`;
    params.push(agencyId);
  }
  query += ' RETURNING *';

  const { rows } = await pool.query(query, params);
  if (!rows.length) return null;

  if (data.memberIds !== undefined) {
    await pool.query('DELETE FROM project_assignments WHERE project_id=$1', [id]);
    for (const mid of data.memberIds) {
      await pool.query(
        'INSERT INTO project_assignments (project_id,member_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [id, mid]
      );
    }
  }
  if (data.handoffToMemberId) {
    await pool.query(
      'INSERT INTO project_assignments (project_id,member_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [id, data.handoffToMemberId]
    );
    try {
      const { createNotification } = require('./notifications.service');
      await createNotification({
        type: 'task',
        title: `Project Handed Off (${nextProgress}% done)`,
        message: `"${rows[0].name}" is ${nextProgress}% complete. Remaining ${100 - nextProgress}% is assigned to you.${data.handoffNote ? ` Note: ${data.handoffNote}` : ''}`,
        linkModule: 'projects',
        brandId: rows[0].brand_id,
        targetUserId: data.handoffToMemberId,
        recipientRoles: ['admin', 'hr', 'team'],
        agencyId: rows[0].agency_id || agencyId || null,
      });
    } catch {}
  }
  return getProject(id);
}


async function deleteProject(user, id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const agencyId = user ? getAgencyId(user) : null;
    let checkQuery = 'SELECT id, name FROM projects WHERE id = $1';
    const checkParams = [id];
    if (agencyId) {
      checkQuery += " AND (agency_id = $2 OR (agency_id IS NULL AND owner_id = $2))";
      checkParams.push(agencyId);
    }
    const { rows } = await client.query(checkQuery, checkParams);
    if (!rows.length) {
      await client.query('ROLLBACK');
      return null;
    }
    const projectName = rows[0].name;

    await client.query('UPDATE tasks SET project_id = NULL WHERE project_id = $1', [id]);
    await client.query('DELETE FROM project_assignments WHERE project_id = $1', [id]);
    await client.query('DELETE FROM projects WHERE id = $1', [id]);

    await client.query('COMMIT');
    return { success: true, id, name: projectName };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  PROJECT_STATUSES,
  mapProject, getProject, listProjects, createProject, updateProject, deleteProject,
};