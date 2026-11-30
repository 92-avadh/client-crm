const pool = require('../db');
const crypto = require('crypto');

const genId = () => 'task_' + crypto.randomBytes(6).toString('hex');

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const STATUSES = ['To Do', 'In Progress', 'In Review', 'Review', 'Completed'];

const { formatDateOnly } = require('../utils/dateUtils');
const { getAgencyId } = require('../utils/agency');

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

/** Row → API shape. */
function mapTask(t) {
  const status = t.status || 'To Do';
  const rawProgress = t.progress != null ? Number(t.progress) : (status === 'Completed' ? 100 : 0);
  return {
    id: t.id,
    projectId: t.project_id,
    brandId: t.brand_id,
    title: t.title,
    description: t.description,
    assigneeId: t.assignee_id,
    dueDate: formatDateOnly(t.due_date),
    priority: t.priority,
    status,
    progress: Math.max(0, Math.min(100, rawProgress)),
    contributions: parseContributions(t.contributions),
    createdAt: t.created_at,
  };
}

/**
 * Build the visibility clause for a caller's role.
 * Business rule lives here (not in the controller) so it can be reused by
 * cron jobs, reports, or any other caller.
 */
function scopeForUser(user) {
  if (user.role === 'brand') {
    return { sql: ' AND brand_id = $1', params: [user.brandId || ''] };
  }
  const agencyId = getAgencyId(user);
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const hasGlobalTaskAccess = user.role === 'admin' || user.role === 'hr' || perms.includes('tasks') || perms.includes('projects');

  if (hasGlobalTaskAccess) {
    // Admins, HR, or staff with tasks/projects permission see tasks across their agency workspace
    return {
      sql: ' AND (agency_id = $1 OR owner_id = $1 OR (agency_id IS NULL AND brand_id IN (SELECT id FROM brands WHERE agency_id = $1 OR owner_id = $1)) OR assignee_id = $2 OR owner_id = $2)',
      params: [agencyId, user.id],
    };
  }
  // Internal team members: see tasks assigned to them, created by them, previously worked on by them, or for assigned brands
  return {
    sql: ` AND (assignee_id = $2 OR owner_id = $2 OR (contributions IS NOT NULL AND contributions @> jsonb_build_array(jsonb_build_object('memberId', $2::text))) OR ( (agency_id = $1 OR owner_id = $1) AND brand_id IN (SELECT brand_id FROM brand_assignments WHERE member_id = $2) ))`,
    params: [agencyId, user.id],
  };
}

async function listTasks(user, filters = {}) {
  const scope = scopeForUser(user);
  let query = 'SELECT * FROM tasks WHERE 1=1' + scope.sql;
  const params = [...scope.params];
  let idx = params.length + 1;

  const filterMap = {
    brandId: 'brand_id',
    projectId: 'project_id',
    assigneeId: 'assignee_id',
    status: 'status',
  };
  for (const [key, column] of Object.entries(filterMap)) {
    if (filters[key]) {
      query += ` AND ${column}=$${idx}`;
      params.push(filters[key]);
      idx += 1;
    }
  }

  query += ' ORDER BY created_at DESC';
  const { rows } = await pool.query(query, params);
  return rows.map(mapTask);
}

async function createTask(user, data) {
  const agencyId = getAgencyId(user);
  const id = genId();
  const initialStatus = data.status || 'To Do';
  const initialProgress = data.progress != null
    ? Math.max(0, Math.min(100, Number(data.progress)))
    : (initialStatus === 'Completed' ? 100 : 0);
  const { rows } = await pool.query(
    `INSERT INTO tasks (id,project_id,brand_id,title,description,assignee_id,due_date,priority,status,progress,contributions,owner_id,agency_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'[]'::jsonb,$11,$12) RETURNING *`,
    [
      id,
      data.projectId || null,
      data.brandId,
      data.title,
      data.description || null,
      data.assigneeId || null,
      formatDateOnly(data.dueDate),
      data.priority || 'Medium',
      initialStatus,
      initialProgress,
      user.id,
      agencyId,
    ]
  );
  const task = mapTask(rows[0]);
  try {
    const { createNotification } = require('./notifications.service');
    await createNotification({
      type: 'task',
      title: 'New Task Assigned',
      message: `Task "${task.title}" was assigned. Due: ${task.dueDate || 'No due date'}`,
      linkModule: 'projects',
      brandId: task.brandId,
      targetUserId: task.assigneeId || null,
      recipientRoles: ['admin', 'manager', 'team'],
      agencyId,
    });
  } catch (err) {
    console.warn('Failed to dispatch task notification:', err.message);
  }
  return task;
}

async function updateTaskStatus(id, status) {
  const nextProgress = status === 'Completed' ? 100 : null;
  const { rows } = await pool.query(
    'UPDATE tasks SET status=$1, progress=COALESCE($2, progress) WHERE id=$3 RETURNING *',
    [status, nextProgress, id]
  );
  const task = rows[0] ? mapTask(rows[0]) : null;
  if (task && status === 'Completed') {
    try {
      const { createNotification } = require('./notifications.service');
      await createNotification({
        type: 'task',
        title: 'Task Completed',
        message: `Task "${task.title}" has been marked completed.`,
        linkModule: 'projects',
        brandId: task.brandId,
        recipientRoles: ['admin', 'manager'],
        agencyId: rows[0].agency_id || null,
      });
    } catch {}
  }
  return task;
}

async function updateTask(id, data, actor = null) {
  const prevRes = await pool.query('SELECT * FROM tasks WHERE id=$1', [id]);
  if (!prevRes.rows.length) return null;
  const prev = prevRes.rows[0];

  let nextAssigneeId = data.assigneeId !== undefined ? (data.assigneeId || null) : prev.assignee_id;
  let nextStatus = data.status ?? prev.status;
  let nextProgress = data.progress !== undefined
    ? Math.max(0, Math.min(100, Number(data.progress)))
    : (nextStatus === 'Completed' ? 100 : Number(prev.progress || 0));
  let nextContributions = Array.isArray(data.contributions)
    ? data.contributions
    : parseContributions(prev.contributions);

  if (data.handoffToMemberId) {
    const fromMemberId = prev.assignee_id || actor?.id || null;
    let fromMemberName = actor?.name || 'Previous Member';
    if (fromMemberId) {
      const uRes = await pool.query('SELECT name FROM users WHERE id=$1 LIMIT 1', [fromMemberId]);
      if (uRes.rows[0]?.name) fromMemberName = uRes.rows[0].name;
    }
    const prevTail = nextContributions.length > 0
      ? Number(nextContributions[nextContributions.length - 1].toProgress || 0)
      : 0;
    const completedSoFar = data.completedPercent !== undefined
      ? Math.max(prevTail, Math.min(100, Number(data.completedPercent)))
      : Math.max(prevTail, nextProgress);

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
    nextAssigneeId = data.handoffToMemberId;
    nextProgress = completedSoFar;
    if (completedSoFar >= 100) {
      nextStatus = 'Completed';
    } else if (nextStatus === 'To Do') {
      nextStatus = 'In Progress';
    }
  } else if (nextStatus === 'Completed' && nextProgress < 100) {
    nextProgress = 100;
  }

  const { rows } = await pool.query(
    `UPDATE tasks SET title=COALESCE($1,title), description=COALESCE($2,description),
     assignee_id=$3, due_date=COALESCE($4,due_date), priority=COALESCE($5,priority),
     status=$6, project_id=COALESCE($7,project_id), progress=$8, contributions=$9::jsonb
     WHERE id=$10 RETURNING *`,
    [
      data.title ?? null,
      data.description ?? null,
      nextAssigneeId,
      data.dueDate !== undefined ? formatDateOnly(data.dueDate) : null,
      data.priority ?? null,
      nextStatus,
      data.projectId ?? null,
      nextProgress,
      JSON.stringify(nextContributions),
      id,
    ]
  );
  const task = rows[0] ? mapTask(rows[0]) : null;
  if (task && data.handoffToMemberId) {
    try {
      const { createNotification } = require('./notifications.service');
      await createNotification({
        type: 'task',
        title: `Task Handed Off (${nextProgress}% done)`,
        message: `"${task.title}" is ${nextProgress}% complete. Remaining ${100 - nextProgress}% is assigned to you.${data.handoffNote ? ` Note: ${data.handoffNote}` : ''}`,
        linkModule: 'tasks',
        brandId: task.brandId,
        targetUserId: data.handoffToMemberId,
        recipientRoles: ['admin', 'hr', 'team'],
        agencyId: rows[0].agency_id || null,
      });
    } catch {}
  } else if (task && nextStatus === 'Completed') {
    try {
      const { createNotification } = require('./notifications.service');
      await createNotification({
        type: 'task',
        title: 'Task Completed',
        message: `Task "${task.title}" has been completed.`,
        linkModule: 'projects',
        brandId: task.brandId,
        recipientRoles: ['admin', 'manager'],
        agencyId: rows[0].agency_id || null,
      });
    } catch {}
  }
  return task;
}

async function verifyTaskAccess(user, id) {
  if (!user) return false;
  const { rows } = await pool.query(
    `SELECT t.brand_id, t.assignee_id, t.owner_id, t.agency_id, b.agency_id AS brand_agency_id, b.owner_id AS brand_owner_id
     FROM tasks t
     LEFT JOIN brands b ON b.id = t.brand_id
     WHERE t.id = $1`,
    [id]
  );
  if (!rows.length) return false;
  const task = rows[0];

  if (user.role === 'brand') return user.brandId === task.brand_id;

  const agencyId = getAgencyId(user);
  const taskAgencyId = task.agency_id || task.brand_agency_id || task.brand_owner_id || task.owner_id;
  if (!taskAgencyId || String(taskAgencyId) !== String(agencyId)) {
    return false;
  }

  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (['admin', 'hr', 'manager'].includes(user.role) || perms.includes('tasks') || perms.includes('projects')) return true;
  if (user.id === task.assignee_id || user.id === task.owner_id) return true;
  const contRes = await pool.query(
    `SELECT 1 FROM tasks WHERE id = $1 AND contributions @> jsonb_build_array(jsonb_build_object('memberId', $2::text))`,
    [id, user.id]
  );
  if (contRes.rows.length > 0) return true;
  const assignCheck = await pool.query(
    'SELECT 1 FROM brand_assignments WHERE brand_id = $1 AND member_id = $2',
    [task.brand_id, user.id]
  );
  return assignCheck.rows.length > 0;
}


async function deleteTask(user, id) {
  if (!await verifyTaskAccess(user, id)) return false;
  const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1', [id]);
  return rowCount > 0;
}

module.exports = {
  PRIORITIES,
  STATUSES,
  mapTask,
  scopeForUser,
  listTasks,
  createTask,
  updateTaskStatus,
  updateTask,
  verifyTaskAccess, deleteTask,
};
