import React, { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { ROUTES } from '../../routes';
import type { TaskPriority, TaskStatus, ProjectStatus } from '../../types';
import {
  CheckSquare,
  Plus,
  Clock,
  X,
  Loader2,
  ChevronDown,
  Check,
  Edit3,
  Trash2,
  ArrowRightLeft,
  Users,
} from 'lucide-react';
import { useConfirm } from '../../hooks/useConfirm';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/animate-ui/components/radix/dropdown-menu';
import { AnimatedSelect } from '../ui/AnimatedSelect';
import Pagination from '../ui/Pagination';
import DatePicker from '@/components/ui/DatePicker';
import { Avatar } from '../team/teamUi';
import { isDirty } from '../../hooks/isDirty';

const STATUS_CONFIG: Record<TaskStatus, { label: string; color: string; bg: string; border: string }> = {
  'To Do': { label: 'To Do', color: 'var(--text-secondary)', bg: 'var(--bg-subtle)', border: 'var(--border)' },
  'In Progress': { label: 'In Progress', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.3)' },
  'In Review': { label: 'In Review', color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.12)', border: 'rgba(139, 92, 246, 0.3)' },
  'Completed': { label: 'Completed', color: 'var(--success-text)', bg: 'var(--success-bg)', border: 'var(--success-border)' },
};

const TaskStatusDropdown: React.FC<{
  status: TaskStatus;
  onChange: (s: TaskStatus) => void;
  compact?: boolean;
}> = ({ status, onChange, compact }) => {
  const current = STATUS_CONFIG[status] || STATUS_CONFIG['To Do'];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          style={{
            fontSize: compact ? 10.5 : 11.5,
            fontWeight: 700,
            padding: compact ? '2px 8px' : '4px 10px',
            borderRadius: 6,
            background: current.bg,
            color: current.color,
            border: `1px solid ${current.border}`,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            outline: 'none',
          }}
        >
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: current.color, flexShrink: 0 }} />
          <span>{current.label}</span>
          <ChevronDown style={{ width: 11, height: 11, opacity: 0.7 }} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: 4,
          minWidth: 130,
          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3)',
          zIndex: 100,
        }}
      >
        {(['To Do', 'In Progress', 'In Review', 'Completed'] as TaskStatus[]).map((st) => {
          const cfg = STATUS_CONFIG[st];
          const isSelected = st === status;
          return (
            <DropdownMenuItem
              key={st}
              onClick={(e) => {
                e.stopPropagation();
                onChange(st);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 10px',
                fontSize: 12,
                fontWeight: isSelected ? 700 : 500,
                color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                borderRadius: 6,
                cursor: 'pointer',
                background: isSelected ? 'var(--bg-subtle)' : 'transparent',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: cfg.color }} />
                <span>{cfg.label}</span>
              </div>
              {isSelected && <Check style={{ width: 13, height: 13, color: 'var(--success-text)' }} />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const getDefaultDueDate = () => new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
const getTodayDate = () => new Date().toISOString().split('T')[0];

const inputFieldStyle: React.CSSProperties = {
  width: '100%', padding: '10px 14px', border: '1px solid var(--border)',
  borderRadius: 10, fontSize: 14, color: 'var(--text-primary)', background: 'var(--bg-subtle)',
  outline: 'none', boxSizing: 'border-box',
};
const btnPrimary: React.CSSProperties = {
  padding: '9px 16px', background: 'var(--solid-btn-bg)', color: 'var(--solid-btn-text)', border: 'none',
  borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', gap: 6,
};
const btnSecondary: React.CSSProperties = {
  padding: '9px 16px', background: 'var(--bg-raised)', color: 'var(--text-primary)',
  border: '1px solid var(--border)', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', gap: 6,
};
const modalOverlay: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'var(--overlay)', zIndex: 1000,
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
};

export const ProjectsAndTasks: React.FC = () => {
  const {
    currentUser,
    projects,
    tasks,
    brands,
    allUsers,
    addTask,
    updateTaskStatus,
    updateTask,
    deleteTask,
    addProject,
    updateProject,
    deleteProject,
    setActiveTab: setNavTab
  } = useApp();

  const role = currentUser.role;

  // Derive the pane from the URL so /tasks and /projects are real, linkable,
  // refresh-safe routes instead of both defaulting to the Tasks pane.
  const { pathname } = useLocation();
  const activeTab: 'tasks' | 'projects' = pathname === ROUTES.projects ? 'projects' : 'tasks';
  const setActiveTab = (tab: 'tasks' | 'projects') => setNavTab(tab);
  const [taskView, setTaskView] = useState<'kanban' | 'list'>('list');
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [showAddProjectModal, setShowAddProjectModal] = useState(false);

  const [taskForm, setTaskForm] = useState({
    brandId: brands.find(b => b.status === 'Active')?.id || brands[0]?.id || '',
    title: '',
    description: '',
    assigneeId: allUsers.find((u) => u.role === 'team')?.id || currentUser.id,
    dueDate: getDefaultDueDate(),
    priority: 'High' as TaskPriority,
    status: 'To Do' as TaskStatus
  });

  const [projectForm, setProjectForm] = useState({
    brandId: brands.find(b => b.status === 'Active')?.id || brands[0]?.id || '',
    name: '',
    scope: '',
    startDate: getTodayDate(),
    endDate: '',
    status: 'In Progress' as ProjectStatus,
    assignedMemberIds: [] as string[],
    billingAmount: 0
  });

  const [isSubmittingTask, setIsSubmittingTask] = useState(false);
  const [isSubmittingProject, setIsSubmittingProject] = useState(false);

  const { confirm, element: confirmDialog } = useConfirm();

  // Edit task state
  const [showEditTaskModal, setShowEditTaskModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [isSubmittingEditTask, setIsSubmittingEditTask] = useState(false);
  const [editTaskForm, setEditTaskForm] = useState({
    brandId: '',
    projectId: '',
    title: '',
    description: '',
    assigneeId: '',
    dueDate: '',
    priority: 'Medium' as TaskPriority,
    status: 'To Do' as TaskStatus,
    progress: 0,
  });
  const baselineTask = React.useRef<typeof editTaskForm | null>(null);

  // Quick work-handoff modal (shared for Tasks & Projects)
  const [handoffTarget, setHandoffTarget] = useState<{
    kind: 'task' | 'project';
    id: string;
    title: string;
    currentMemberId?: string;
    currentMemberIds?: string[];
    currentProgress: number;
  } | null>(null);
  const [handoffForm, setHandoffForm] = useState({
    completedPercent: 50,
    toMemberId: '',
    fromMemberId: '',
    note: '',
  });
  const [submittingHandoff, setSubmittingHandoff] = useState(false);

  const openTaskHandoff = (task: any) => {
    const activeUsers = (allUsers || []).filter((u) => u && u.role !== 'brand' && u.isActive !== false && u.status !== 'inactive');
    const nextCandidate = activeUsers.find((u) => u.id !== task.assigneeId)?.id || '';
    setHandoffTarget({
      kind: 'task',
      id: task.id,
      title: task.title,
      currentMemberId: task.assigneeId,
      currentProgress: Number(task.progress ?? 0),
    });
    setHandoffForm({
      completedPercent: Number(task.progress ?? 0) > 0 ? Number(task.progress) : 50,
      toMemberId: nextCandidate,
      fromMemberId: task.assigneeId || currentUser.id,
      note: '',
    });
  };

  const openProjectHandoff = (proj: any) => {
    const activeUsers = (allUsers || []).filter((u) => u && u.role !== 'brand' && u.isActive !== false && u.status !== 'inactive');
    const assigned = Array.isArray(proj.assignedMemberIds) ? proj.assignedMemberIds : [];
    const nextCandidate = activeUsers.find((u) => !assigned.includes(u.id))?.id || activeUsers[0]?.id || '';
    setHandoffTarget({
      kind: 'project',
      id: proj.id,
      title: proj.name,
      currentMemberIds: assigned,
      currentProgress: Number(proj.progress ?? 0),
    });
    setHandoffForm({
      completedPercent: Number(proj.progress ?? 0) > 0 ? Number(proj.progress) : 50,
      toMemberId: nextCandidate,
      fromMemberId: assigned[0] || currentUser.id,
      note: '',
    });
  };

  const handleHandoffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoffTarget || !handoffForm.toMemberId) return;
    try {
      setSubmittingHandoff(true);
      const completedPercent = Math.max(0, Math.min(100, Number(handoffForm.completedPercent) || 0));
      if (handoffTarget.kind === 'task') {
        await updateTask(handoffTarget.id, {
          handoffToMemberId: handoffForm.toMemberId,
          handoffNote: handoffForm.note.trim(),
          completedPercent,
        } as any);
      } else {
        await updateProject(handoffTarget.id, {
          handoffToMemberId: handoffForm.toMemberId,
          handoffFromMemberId: handoffForm.fromMemberId || undefined,
          handoffNote: handoffForm.note.trim(),
          completedPercent,
        } as any);
      }
      setHandoffTarget(null);
    } finally {
      setSubmittingHandoff(false);
    }
  };

  const openEditTask = (task: any) => {
    setEditingTaskId(task.id);
    const initial = {
      brandId: task.brandId || '',
      projectId: task.projectId || '',
      title: task.title || '',
      description: task.description || '',
      assigneeId: task.assigneeId || '',
      dueDate: task.dueDate || getDefaultDueDate(),
      priority: (task.priority || 'Medium') as TaskPriority,
      status: (task.status || 'To Do') as TaskStatus,
      progress: Number(task.progress ?? (task.status === 'Completed' ? 100 : 0)),
    };
    setEditTaskForm(initial);
    baselineTask.current = initial;
    setShowEditTaskModal(true);
  };

  const handleEditTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTaskId || !editTaskForm.title) return;
    try {
      setIsSubmittingEditTask(true);
      await updateTask(editingTaskId, editTaskForm);
      setShowEditTaskModal(false);
      setEditingTaskId(null);
    } finally {
      setIsSubmittingEditTask(false);
    }
  };

  const handleDeleteTask = async (task: any) => {
    const ok = await confirm({
      title: `Delete task "${task.title}"?`,
      description: 'This will permanently remove this task from the project and team member queue.',
      confirmText: 'Delete Task',
      icon: 'trash',
    });
    if (ok) {
      await deleteTask(task.id);
    }
  };

  // Edit project state
  const [showEditProjectModal, setShowEditProjectModal] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [isSubmittingEditProject, setIsSubmittingEditProject] = useState(false);
  const [editProjectForm, setEditProjectForm] = useState({
    brandId: '',
    name: '',
    scope: '',
    startDate: '',
    endDate: '',
    status: 'In Progress' as ProjectStatus,
    progress: 0,
    billingAmount: 0,
    assignedMemberIds: [] as string[],
  });
  const baselineProject = React.useRef<typeof editProjectForm | null>(null);

  const openEditProject = (proj: any) => {
    setEditingProjectId(proj.id);
    const initial = {
      brandId: proj.brandId || '',
      name: proj.name || '',
      scope: proj.scope || '',
      startDate: proj.startDate || '',
      endDate: proj.endDate || '',
      status: (proj.status === 'In progress' ? 'In Progress' : proj.status === 'On hold' ? 'On Hold' : (proj.status || 'In Progress')) as ProjectStatus,
      progress: proj.progress || 0,
      billingAmount: proj.billingAmount || 0,
      assignedMemberIds: Array.isArray(proj.assignedMemberIds) ? proj.assignedMemberIds : [],
    };
    setEditProjectForm(initial);
    baselineProject.current = initial;
    setShowEditProjectModal(true);
  };

  const handleEditProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProjectId || !editProjectForm.name) return;
    try {
      setIsSubmittingEditProject(true);
      await updateProject(editingProjectId, {
        ...editProjectForm,
        memberIds: editProjectForm.assignedMemberIds,
        billingAmount: Number(editProjectForm.billingAmount) || 0,
        progress: Number(editProjectForm.progress) || 0,
      } as any);
      setShowEditProjectModal(false);
      setEditingProjectId(null);
    } finally {
      setIsSubmittingEditProject(false);
    }
  };

  const handleDeleteProject = async (proj: any) => {
    const ok = await confirm({
      title: `Delete project "${proj.name}"?`,
      description: 'This will permanently delete this project. Any tasks linked to this project will be preserved.',
      confirmText: 'Delete Project',
      icon: 'trash',
    });
    if (ok) {
      await deleteProject(proj.id);
    }
  };

  const handleAddTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title) return;
    try {
      setIsSubmittingTask(true);
      await addTask(taskForm);
      setTaskPage(0);
      setShowAddTaskModal(false);
      setTaskForm({
        brandId: brands.find(b => b.status === 'Active')?.id || brands[0]?.id || '',
        title: '',
        description: '',
        assigneeId: allUsers.find((u) => u.role === 'team')?.id || currentUser.id,
        dueDate: getDefaultDueDate(),
        priority: 'High' as TaskPriority,
        status: 'To Do' as TaskStatus
      });
    } finally {
      setIsSubmittingTask(false);
    }
  };

  const handleAddProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectForm.name) return;
    try {
      setIsSubmittingProject(true);
      await addProject({ ...projectForm, billingAmount: Number(projectForm.billingAmount) || 0 });
      setProjectPage(0);
      setShowAddProjectModal(false);
      setProjectForm({
        brandId: brands.find(b => b.status === 'Active')?.id || brands[0]?.id || '',
        name: '',
        scope: '',
        startDate: getTodayDate(),
        endDate: '',
        status: 'In Progress' as ProjectStatus,
        assignedMemberIds: [] as string[],
        billingAmount: 0
      });
    } finally {
      setIsSubmittingProject(false);
    }
  };

  const safeTasks = (tasks || []).filter(Boolean);
  const perms = Array.isArray(currentUser?.permissions) ? currentUser.permissions : [];
  const hasAllTasksPerm = role === 'admin' || role === 'hr' || perms.includes('tasks') || perms.includes('projects');
  const relevantTasks = hasAllTasksPerm
    ? safeTasks
    : safeTasks.filter(
        (t) =>
          t &&
          currentUser &&
          (t.assigneeId === currentUser.id ||
            t.ownerId === currentUser.id ||
            (Array.isArray(t.contributions) && t.contributions.some((c) => c.memberId === currentUser.id)))
      );

  /* ── Pagination for the list view (kanban shows every card) ── */
  const [taskPage, setTaskPage] = useState(0);
  const [taskPageSize, setTaskPageSize] = useState(20);
  const taskPageCount = Math.max(1, Math.ceil(relevantTasks.length / taskPageSize));
  useEffect(() => {
    if (taskPage > taskPageCount - 1) setTaskPage(taskPageCount - 1);
  }, [taskPage, taskPageCount]);
  const pagedTasks = useMemo(
    () => relevantTasks.slice(taskPage * taskPageSize, (taskPage + 1) * taskPageSize),
    [relevantTasks, taskPage, taskPageSize]
  );

  /* ── Pagination for the projects grid ── */
  const [projectPage, setProjectPage] = useState(0);
  const [projectPageSize, setProjectPageSize] = useState(12);
  const safeProjects = (projects || []).filter(Boolean);
  const projectPageCount = Math.max(1, Math.ceil(safeProjects.length / projectPageSize));
  useEffect(() => {
    if (projectPage > projectPageCount - 1) setProjectPage(projectPageCount - 1);
  }, [projectPage, projectPageCount]);
  const pagedProjects = useMemo(
    () => safeProjects.slice(projectPage * projectPageSize, (projectPage + 1) * projectPageSize),
    [safeProjects, projectPage, projectPageSize]
  );

  const kanbanColumns: TaskStatus[] = ['To Do', 'In Progress', 'In Review', 'Completed'];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* ── Page Header */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ paddingBottom: 24, borderBottom: '1px solid var(--border)' }}
      >
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
            Projects &amp; Task Deliverables
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            Track client milestones, statutory deadlines, deliverables, and team activities.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap w-fit self-start sm:self-auto">
          {(role === 'admin' || role === 'hr' || perms.includes('projects')) && (
            <button onClick={() => setShowAddProjectModal(true)} style={btnSecondary}>
              <Plus style={{ width: 14, height: 14 }} />
              <span>New Project</span>
            </button>
          )}
          <button onClick={() => setShowAddTaskModal(true)} style={btnPrimary}>
            <Plus style={{ width: 14, height: 14 }} />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10,
          background: 'var(--bg-card)', borderRadius: 12, padding: '6px 10px', border: '1px solid var(--border)',
        }}
      >
        <div className="no-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
          <button
            onClick={() => setActiveTab('tasks')}
            style={{ flexShrink: 0, whiteSpace: 'nowrap', padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', borderRadius: 8, border: 'none', background: activeTab === 'tasks' ? 'var(--solid-btn-bg)' : 'transparent', color: activeTab === 'tasks' ? 'var(--solid-btn-text)' : 'var(--text-secondary)' }}
          >
            Tasks &amp; Deliverables ({relevantTasks.length})
          </button>
          <button
            onClick={() => setActiveTab('projects')}
            style={{ flexShrink: 0, whiteSpace: 'nowrap', padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', borderRadius: 8, border: 'none', background: activeTab === 'projects' ? 'var(--solid-btn-bg)' : 'transparent', color: activeTab === 'projects' ? 'var(--solid-btn-text)' : 'var(--text-secondary)' }}
          >
            Active Projects ({projects.length})
          </button>
        </div>

        {activeTab === 'tasks' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              onClick={() => setTaskView('kanban')}
              style={{ padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none', background: taskView === 'kanban' ? 'var(--bg-raised)' : 'transparent', color: taskView === 'kanban' ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              Kanban Board
            </button>
            <button
              onClick={() => setTaskView('list')}
              style={{ padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none', background: taskView === 'list' ? 'var(--bg-raised)' : 'transparent', color: taskView === 'list' ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              List View
            </button>
          </div>
        )}
      </div>

      {/* Kanban Board View */}
      {activeTab === 'tasks' && taskView === 'kanban' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          {kanbanColumns.map((column) => {
            const colTasks = relevantTasks.filter((t) => t && t.status === column);

            return (
              <div
                key={column}
                style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', minHeight: 560 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12, borderBottom: '1px solid var(--border)', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)' }}>{column}</span>
                    <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--bg-raised)', color: 'var(--text-primary)', fontWeight: 700, fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {colTasks.length}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, overflowY: 'auto' }}>
                  {colTasks.map((task) => {
                    const brand = (brands || []).find((b) => b && b.id === task?.brandId);
                    const assignee = (allUsers || []).find((u) => u && u.id === task?.assigneeId);

                    return (
                      <div
                        key={task.id}
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, transition: 'border-color 0.15s, box-shadow 0.15s' }}
                        onMouseEnter={e => {
                          e.currentTarget.style.borderColor = 'var(--text-primary)';
                          e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.05)';
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.borderColor = 'var(--border)';
                          e.currentTarget.style.boxShadow = 'none';
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: task.priority === 'Urgent' ? 'var(--solid-btn-bg)' : 'var(--bg-raised)', color: task.priority === 'Urgent' ? 'var(--solid-btn-text)' : 'var(--text-primary)' }}>
                            {task.priority}
                          </span>
                          <span style={{ fontSize: 11, color: brand?.status === 'Churned' ? 'var(--danger-text)' : 'var(--text-muted)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>
                            {brand?.name} {brand?.status === 'Churned' ? '(Churned)' : ''}
                          </span>
                        </div>

                        <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.4, margin: 0 }}>
                          {task.title}
                        </h4>

                        {task.description && (
                          <p style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', margin: 0 }}>
                            {task.description}
                          </p>
                        )}

                        {((task.progress ?? 0) > 0 || (task.contributions && task.contributions.length > 0)) && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                              <span>Progress</span>
                              <span>{task.progress ?? 0}%</span>
                            </div>
                            <div style={{ width: '100%', height: 5, borderRadius: 999, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                              <div style={{ width: `${task.progress ?? 0}%`, height: '100%', background: (task.progress ?? 0) >= 100 ? '#10b981' : '#2563eb', borderRadius: 999 }} />
                            </div>
                            {Array.isArray(task.contributions) && task.contributions.length > 0 && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                                {task.contributions.map((c, idx) => (
                                  <span
                                    key={idx}
                                    data-tip={c.note ? `Handoff note: ${c.note}` : undefined}
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 700,
                                      padding: '2px 6px',
                                      borderRadius: 5,
                                      background: 'rgba(37, 99, 235, 0.08)',
                                      color: '#2563eb',
                                      border: '1px solid rgba(37, 99, 235, 0.2)',
                                    }}
                                  >
                                    {c.memberName}: {c.fromProgress}→{c.toProgress}%
                                  </span>
                                ))}
                                {assignee && (task.progress ?? 0) < 100 && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 700,
                                      padding: '2px 6px',
                                      borderRadius: 5,
                                      background: 'rgba(245, 158, 11, 0.1)',
                                      color: '#d97706',
                                      border: '1px solid rgba(245, 158, 11, 0.25)',
                                    }}
                                  >
                                    {assignee.name}: {task.progress ?? 0}→100%
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Clock style={{ width: 12, height: 12, color: 'var(--text-muted)' }} />
                            {task.dueDate}
                          </span>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            {assignee && (
                              <Avatar user={assignee} size={20} />
                            )}
                            {task.status !== 'Completed' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTaskHandoff(task);
                                }}
                                data-tip="Hand off remaining work to another member"
                                style={{
                                  padding: '3px 6px',
                                  borderRadius: 6,
                                  border: '1px solid rgba(37, 99, 235, 0.25)',
                                  background: 'rgba(37, 99, 235, 0.08)',
                                  color: '#2563eb',
                                  fontSize: 10,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                }}
                              >
                                <ArrowRightLeft style={{ width: 10, height: 10 }} />
                                <span>Hand Off</span>
                              </button>
                            )}

                            <TaskStatusDropdown
                              compact
                              status={task?.status || 'To Do'}
                              onChange={(st) => updateTaskStatus(task.id, st)}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* List View */}
      {activeTab === 'tasks' && taskView === 'list' && (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Task Title</th>
                <th>Client</th>
                <th>Priority</th>
                <th>Due Date</th>
                <th>Assignee</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedTasks.map((t) => {
                const brand = brands.find((b) => b.id === t.brandId);
                const assignee = allUsers.find((u) => u.id === t.assigneeId);
                return (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 13 }}>{t.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{t.description}</div>
                      {((t.progress ?? 0) > 0 || (t.contributions && t.contributions.length > 0)) && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#2563eb' }}>{t.progress ?? 0}% done</span>
                          {t.contributions?.map((c, idx) => (
                            <span key={idx} style={{ fontSize: 10, color: 'var(--text-secondary)', background: 'var(--bg-subtle)', padding: '1px 6px', borderRadius: 4, border: '1px solid var(--border)' }}>
                              {c.memberName}: {c.fromProgress}→{c.toProgress}%
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td style={{ color: 'var(--text-primary)', fontSize: 12, fontWeight: 500 }}>{brand?.name}</td>
                    <td>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: t.priority === 'Urgent' ? 'var(--solid-btn-bg)' : 'var(--bg-raised)', color: t.priority === 'Urgent' ? 'var(--solid-btn-text)' : 'var(--text-primary)' }}>
                        {t.priority}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: 12, fontFamily: 'var(--font-mono)' }}>{t.dueDate}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {assignee && (
                          <Avatar user={assignee} size={22} />
                        )}
                        <span style={{ fontSize: 12, color: 'var(--text-primary)' }}>{assignee?.name}</span>
                      </div>
                    </td>
                    <td>
                      <TaskStatusDropdown
                        status={t?.status || 'To Do'}
                        onChange={(st) => updateTaskStatus(t.id, st)}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                        {t.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() => openTaskHandoff(t)}
                            data-tip="Hand off remaining work on this same task"
                            style={{ padding: '5px 8px', borderRadius: 6, background: 'rgba(37, 99, 235, 0.08)', border: '1px solid rgba(37, 99, 235, 0.25)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#2563eb' }}
                          >
                            <ArrowRightLeft style={{ width: 12, height: 12 }} />
                            <span>Hand Off</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditTask(t)}
                          title="Edit Task"
                          style={{ padding: '5px 8px', borderRadius: 6, background: 'var(--bg-raised)', border: '1px solid var(--border)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }}
                        >
                          <Edit3 style={{ width: 12, height: 12 }} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(t)}
                          title="Delete Task"
                          style={{ padding: '5px 8px', borderRadius: 6, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--danger-text, #ef4444)' }}
                        >
                          <Trash2 style={{ width: 12, height: 12 }} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <Pagination
            page={taskPage}
            pageSize={taskPageSize}
            total={relevantTasks.length}
            onPageChange={setTaskPage}
            onPageSizeChange={(n) => {
              setTaskPageSize(n);
              setTaskPage(0);
            }}
          />
        </div>
      )}

      {/* Projects Tab */}
      {activeTab === 'projects' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 16 }}>
          {(pagedProjects || []).map((proj) => {
            const brand = (brands || []).find((b) => b && b.id === proj?.brandId);
            return (
              <div
                key={proj.id}
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 16, transition: 'border-color 0.15s, box-shadow 0.15s' }}
                onMouseEnter={e => {
                  e.currentTarget.style.borderColor = 'var(--text-primary)';
                  e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.06)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>
                      {brand?.name}
                    </span>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', marginTop: 2, marginBottom: 0 }}>{proj.name}</h3>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>
                    {proj?.status || 'In progress'}
                  </span>
                </div>

                <p style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-subtle)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', lineHeight: 1.5, margin: 0 }}>
                  {proj.scope}
                </p>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                    <span>Deliverable Progress</span>
                    <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{proj.progress}%</span>
                  </div>
                  <div style={{ width: '100%', height: 6, background: 'var(--bg-raised)', borderRadius: 9999, overflow: 'hidden' }}>
                    <div style={{ width: `${proj.progress}%`, height: '100%', background: 'var(--solid-btn-bg)', borderRadius: 9999, transition: 'width 0.4s ease' }} />
                  </div>
                  {(Array.isArray(proj.assignedMemberIds) && proj.assignedMemberIds.length > 0) || (Array.isArray(proj.contributions) && proj.contributions.length > 0) ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 10 }}>
                      {proj.contributions?.map((c, idx) => (
                        <span
                          key={idx}
                          data-tip={c.note ? `Handoff note: ${c.note}` : undefined}
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: 'rgba(37, 99, 235, 0.08)',
                            color: '#2563eb',
                            border: '1px solid rgba(37, 99, 235, 0.2)',
                          }}
                        >
                          {c.memberName}: {c.fromProgress}→{c.toProgress}%
                        </span>
                      ))}
                      {proj.assignedMemberIds?.map((mid) => {
                        const m = (allUsers || []).find((u) => u && u.id === mid);
                        if (!m) return null;
                        return (
                          <span
                            key={mid}
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 6,
                              background: 'var(--bg-subtle)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Users size={10} />
                            <span>{m.name}</span>
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)', paddingTop: 12, borderTop: '1px solid var(--border)', flexWrap: 'wrap', gap: 8 }}>
                  <span>Timeline: {proj.startDate} → {proj.endDate}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {(role === 'admin' || role === 'hr' || perms.includes('projects')) && (
                      <>
                        {proj.progress < 100 && (
                          <button
                            type="button"
                            onClick={() => openProjectHandoff(proj)}
                            data-tip="Assign remaining progress to another team member"
                            style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(37, 99, 235, 0.08)', border: '1px solid rgba(37, 99, 235, 0.25)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#2563eb' }}
                          >
                            <ArrowRightLeft style={{ width: 11, height: 11 }} />
                            <span>Hand Off</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditProject(proj)}
                          title="Edit Project"
                          style={{ padding: '4px 8px', borderRadius: 6, background: 'var(--bg-raised)', border: '1px solid var(--border)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }}
                        >
                          <Edit3 style={{ width: 11, height: 11 }} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProject(proj)}
                          title="Delete Project"
                          style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--danger-text, #ef4444)' }}
                        >
                          <Trash2 style={{ width: 11, height: 11 }} />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                    {role !== 'team' && proj.billingAmount && (
                      <span className="font-amount" style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: 13, marginLeft: 4 }}>
                        ₹{proj.billingAmount.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'projects' && safeProjects.length > 0 && (
        <Pagination
          page={projectPage}
          pageSize={projectPageSize}
          total={safeProjects.length}
          onPageChange={setProjectPage}
          onPageSizeChange={(n) => {
            setProjectPageSize(n);
            setProjectPage(0);
          }}
        />
      )}

      {/* Add Task Modal */}
      {showAddTaskModal && (
        <div style={modalOverlay} onClick={() => setShowAddTaskModal(false)}>
          <div
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 18, width: '100%', maxWidth: 480, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Add New Client Task</h3>
                <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 0 }}>Activity will be saved to client history</p>
              </div>
              <button
                onClick={() => setShowAddTaskModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            <form onSubmit={handleAddTaskSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12 }}>
              <AnimatedSelect
                label="Client"
                required
                value={taskForm.brandId}
                onChange={(val) => setTaskForm({ ...taskForm, brandId: val })}
                options={brands.map((b) => ({ value: b.id, label: b.name }))}
              />

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Task Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Verify GSTR-3B monthly return"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  style={inputFieldStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Details / Scope</label>
                <textarea
                  rows={2}
                  placeholder="Specific requirements..."
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  style={inputFieldStyle}
                ></textarea>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <AnimatedSelect
                  label="Priority"
                  value={taskForm.priority}
                  onChange={(val) => setTaskForm({ ...taskForm, priority: val as TaskPriority })}
                  options={[
                    { value: 'Urgent', label: 'Urgent' },
                    { value: 'High', label: 'High' },
                    { value: 'Medium', label: 'Medium' },
                    { value: 'Low', label: 'Low' },
                  ]}
                />

                <div>
                  <DatePicker
                    label="Due Date"
                    required
                    value={taskForm.dueDate}
                    onChange={(date) => setTaskForm({ ...taskForm, dueDate: date })}
                    placeholder="Select due date"
                  />
                </div>
              </div>

              <AnimatedSelect
                label="Assignee"
                value={taskForm.assigneeId}
                onChange={(val) => setTaskForm({ ...taskForm, assigneeId: val })}
                options={allUsers
                  .filter((u) => u.role !== 'brand' && u.isActive !== false && u.status !== 'inactive')
                  .map((u) => ({
                    value: u.id,
                    label: `${u.name} (${u.role})`,
                  }))}
              />

              <div style={{ paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(false)}
                  style={{ ...btnSecondary, height: 32, fontSize: 12 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingTask}
                  style={{ ...btnPrimary, height: 32, fontSize: 12, opacity: isSubmittingTask ? 0.7 : 1, cursor: isSubmittingTask ? 'not-allowed' : 'pointer' }}
                >
                  {isSubmittingTask && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
                  {isSubmittingTask ? 'Creating...' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Project Modal */}
      {showAddProjectModal && (
        <div style={modalOverlay} onClick={() => setShowAddProjectModal(false)}>
          <div
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 18, width: '100%', maxWidth: 480, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Add New Project</h3>
                <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 0 }}>Group client deliverables under a project</p>
              </div>
              <button
                onClick={() => setShowAddProjectModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            <form onSubmit={handleAddProjectSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12 }}>
              <AnimatedSelect
                label="Client"
                required
                value={projectForm.brandId}
                onChange={(val) => setProjectForm({ ...projectForm, brandId: val })}
                options={brands.map((b) => ({ value: b.id, label: b.name }))}
              />

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Project Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q4 Statutory Audit & Compliance"
                  value={projectForm.name}
                  onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
                  style={inputFieldStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Scope &amp; Objectives</label>
                <textarea
                  rows={2}
                  value={projectForm.scope}
                  onChange={(e) => setProjectForm({ ...projectForm, scope: e.target.value })}
                  style={inputFieldStyle}
                ></textarea>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div>
                  <DatePicker
                    label="Start Date"
                    value={projectForm.startDate}
                    onChange={(date) => setProjectForm({ ...projectForm, startDate: date })}
                    placeholder="Select start date"
                  />
                </div>
                <div>
                  <DatePicker
                    label="Target End Date"
                    value={projectForm.endDate}
                    onChange={(date) => setProjectForm({ ...projectForm, endDate: date })}
                    placeholder="Select end date"
                  />
                </div>
              </div>

              <div style={{ paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowAddProjectModal(false)}
                  style={{ ...btnSecondary, height: 32, fontSize: 12 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingProject}
                  style={{ ...btnPrimary, height: 32, fontSize: 12, opacity: isSubmittingProject ? 0.7 : 1, cursor: isSubmittingProject ? 'not-allowed' : 'pointer' }}
                >
                  {isSubmittingProject && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
                  {isSubmittingProject ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {confirmDialog}

      {/* Edit Task Modal */}
      {showEditTaskModal && (
        <div style={modalOverlay} onClick={() => setShowEditTaskModal(false)}>
          <div
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 18, width: '100%', maxWidth: 460, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Edit Task</h3>
                <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 0 }}>Update deliverable details and assignment</p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditTaskModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            <form onSubmit={handleEditTaskSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12 }}>
              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Title *</label>
                <input
                  type="text"
                  required
                  value={editTaskForm.title}
                  onChange={(e) => setEditTaskForm({ ...editTaskForm, title: e.target.value })}
                  style={inputFieldStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Description</label>
                <textarea
                  rows={2}
                  value={editTaskForm.description}
                  onChange={(e) => setEditTaskForm({ ...editTaskForm, description: e.target.value })}
                  style={inputFieldStyle}
                ></textarea>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Priority</label>
                  <select
                    value={editTaskForm.priority}
                    onChange={(e) => setEditTaskForm({ ...editTaskForm, priority: e.target.value as TaskPriority })}
                    style={inputFieldStyle}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Status</label>
                  <select
                    value={editTaskForm.status}
                    onChange={(e) => setEditTaskForm({ ...editTaskForm, status: e.target.value as TaskStatus })}
                    style={inputFieldStyle}
                  >
                    <option value="To Do">To Do</option>
                    <option value="In Progress">In Progress</option>
                    <option value="In Review">In Review</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Assignee</label>
                  <select
                    value={editTaskForm.assigneeId}
                    onChange={(e) => setEditTaskForm({ ...editTaskForm, assigneeId: e.target.value })}
                    style={inputFieldStyle}
                  >
                    <option value="">Unassigned</option>
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <DatePicker
                    label="Due Date"
                    value={editTaskForm.dueDate}
                    onChange={(date) => setEditTaskForm({ ...editTaskForm, dueDate: date })}
                    placeholder="Select due date"
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Progress Completed (%)</label>
                  <span style={{ fontWeight: 800, color: '#2563eb', fontFamily: 'var(--font-mono)' }}>{editTaskForm.progress}%</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={editTaskForm.progress}
                    onChange={(e) => setEditTaskForm({ ...editTaskForm, progress: Number(e.target.value) })}
                    style={{ flex: 1, accentColor: '#2563eb' }}
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editTaskForm.progress}
                    onChange={(e) => setEditTaskForm({ ...editTaskForm, progress: Math.max(0, Math.min(100, Number(e.target.value))) })}
                    style={{ ...inputFieldStyle, width: 70, padding: '6px 8px', textAlign: 'center' }}
                  />
                </div>
                {editingTaskId && editTaskForm.progress < 100 && (
                  <button
                    type="button"
                    onClick={() => {
                      const task = tasks.find((t) => t.id === editingTaskId);
                      setShowEditTaskModal(false);
                      if (task) openTaskHandoff({ ...task, progress: editTaskForm.progress });
                    }}
                    style={{
                      marginTop: 8,
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid rgba(37, 99, 235, 0.25)',
                      background: 'rgba(37, 99, 235, 0.08)',
                      color: '#2563eb',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <ArrowRightLeft size={12} />
                    <span>Hand off remaining {100 - editTaskForm.progress}% to another team member</span>
                  </button>
                )}
              </div>

              <div style={{ paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowEditTaskModal(false)}
                  style={{ ...btnSecondary, height: 32, fontSize: 12 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEditTask || !Boolean(baselineTask.current && isDirty(editTaskForm as any, baselineTask.current as any))}
                  title={!Boolean(baselineTask.current && isDirty(editTaskForm as any, baselineTask.current as any)) ? 'No changes made' : undefined}
                  style={{
                    ...btnPrimary,
                    height: 32,
                    fontSize: 12,
                    opacity: isSubmittingEditTask || !Boolean(baselineTask.current && isDirty(editTaskForm as any, baselineTask.current as any)) ? 0.45 : 1,
                    cursor: isSubmittingEditTask || !Boolean(baselineTask.current && isDirty(editTaskForm as any, baselineTask.current as any)) ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSubmittingEditTask && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
                  {isSubmittingEditTask ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Project Modal */}
      {showEditProjectModal && (
        <div style={modalOverlay} onClick={() => setShowEditProjectModal(false)}>
          <div
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 18, width: '100%', maxWidth: 480, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Edit Project</h3>
                <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 0 }}>Update project parameters and deliverable progress</p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditProjectModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            <form onSubmit={handleEditProjectSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12 }}>
              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Project Name *</label>
                <input
                  type="text"
                  required
                  value={editProjectForm.name}
                  onChange={(e) => setEditProjectForm({ ...editProjectForm, name: e.target.value })}
                  style={inputFieldStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Scope &amp; Objectives</label>
                <textarea
                  rows={2}
                  value={editProjectForm.scope}
                  onChange={(e) => setEditProjectForm({ ...editProjectForm, scope: e.target.value })}
                  style={inputFieldStyle}
                ></textarea>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Status</label>
                  <select
                    value={editProjectForm.status}
                    onChange={(e) => setEditProjectForm({ ...editProjectForm, status: e.target.value as ProjectStatus })}
                    style={inputFieldStyle}
                  >
                    <option value="Not started">Not started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Progress % (0-100)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editProjectForm.progress}
                    onChange={(e) => setEditProjectForm({ ...editProjectForm, progress: Number(e.target.value) })}
                    style={inputFieldStyle}
                  />
                </div>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div>
                  <DatePicker
                    label="Start Date"
                    value={editProjectForm.startDate}
                    onChange={(date) => setEditProjectForm({ ...editProjectForm, startDate: date })}
                    placeholder="Select start date"
                  />
                </div>
                <div>
                  <DatePicker
                    label="Target End Date"
                    value={editProjectForm.endDate}
                    onChange={(date) => setEditProjectForm({ ...editProjectForm, endDate: date })}
                    placeholder="Select end date"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Billing Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={editProjectForm.billingAmount}
                  onChange={(e) => setEditProjectForm({ ...editProjectForm, billingAmount: Number(e.target.value) })}
                  style={inputFieldStyle}
                />
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Assigned Team Members</label>
                  {editingProjectId && editProjectForm.progress < 100 && (
                    <button
                      type="button"
                      onClick={() => {
                        const proj = projects.find((p) => p.id === editingProjectId);
                        setShowEditProjectModal(false);
                        if (proj) openProjectHandoff({ ...proj, progress: editProjectForm.progress, assignedMemberIds: editProjectForm.assignedMemberIds });
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 7,
                        border: '1px solid rgba(37, 99, 235, 0.25)',
                        background: 'rgba(37, 99, 235, 0.08)',
                        color: '#2563eb',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <ArrowRightLeft size={11} />
                      <span>Hand Off Remaining ({100 - editProjectForm.progress}%)</span>
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {allUsers
                    .filter((u) => u.role !== 'brand' && u.isActive !== false && u.status !== 'inactive')
                    .map((u) => {
                      const selected = editProjectForm.assignedMemberIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            const next = selected
                              ? editProjectForm.assignedMemberIds.filter((id) => id !== u.id)
                              : [...editProjectForm.assignedMemberIds, u.id];
                            setEditProjectForm({ ...editProjectForm, assignedMemberIds: next });
                          }}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: selected ? '1.5px solid #2563eb' : '1px solid var(--border)',
                            background: selected ? 'rgba(37, 99, 235, 0.1)' : 'var(--bg-subtle)',
                            color: selected ? '#2563eb' : 'var(--text-secondary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          {selected && <Check size={11} />}
                          <span>{u.name}</span>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div style={{ paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowEditProjectModal(false)}
                  style={{ ...btnSecondary, height: 32, fontSize: 12 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEditProject || !Boolean(baselineProject.current && isDirty(editProjectForm as any, baselineProject.current as any))}
                  title={!Boolean(baselineProject.current && isDirty(editProjectForm as any, baselineProject.current as any)) ? 'No changes made' : undefined}
                  style={{
                    ...btnPrimary,
                    height: 32,
                    fontSize: 12,
                    opacity: isSubmittingEditProject || !Boolean(baselineProject.current && isDirty(editProjectForm as any, baselineProject.current as any)) ? 0.45 : 1,
                    cursor: isSubmittingEditProject || !Boolean(baselineProject.current && isDirty(editProjectForm as any, baselineProject.current as any)) ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSubmittingEditProject && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
                  {isSubmittingEditProject ? 'Saving...' : 'Save Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hand Off Remaining Work Modal (Single Task / Single Project Multi-Contributor Handoff) */}
      {handoffTarget && (
        <div style={modalOverlay} onClick={() => setHandoffTarget(null)}>
          <div
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 18, width: '100%', maxWidth: 460, boxShadow: '0 24px 60px rgba(0,0,0,0.2)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 9, background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ArrowRightLeft size={16} />
                </div>
                <div>
                  <h3 style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Hand Off Remaining Work</h3>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, marginBottom: 0 }}>
                    Keep one registered {handoffTarget.kind} &amp; assign remaining work to a teammate
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHandoffTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleHandoffSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12 }}>
              <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {handoffTarget.kind === 'task' ? 'Task' : 'Project'}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)', marginTop: 2 }}>
                  {handoffTarget.title}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Work Completed So Far</label>
                  <span style={{ fontWeight: 800, color: '#2563eb', fontFamily: 'var(--font-mono)' }}>
                    {handoffForm.completedPercent}% done · {100 - handoffForm.completedPercent}% left
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="range"
                    min="0"
                    max="99"
                    step="5"
                    value={handoffForm.completedPercent}
                    onChange={(e) => setHandoffForm({ ...handoffForm, completedPercent: Number(e.target.value) })}
                    style={{ flex: 1, accentColor: '#2563eb' }}
                  />
                  <input
                    type="number"
                    min="0"
                    max="99"
                    value={handoffForm.completedPercent}
                    onChange={(e) => setHandoffForm({ ...handoffForm, completedPercent: Math.max(0, Math.min(99, Number(e.target.value))) })}
                    style={{ ...inputFieldStyle, width: 70, padding: '6px 8px', textAlign: 'center' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                  Completed By (Current Contributor)
                </label>
                <select
                  value={handoffForm.fromMemberId}
                  onChange={(e) => setHandoffForm({ ...handoffForm, fromMemberId: e.target.value })}
                  style={inputFieldStyle}
                >
                  {allUsers
                    .filter((u) => u.role !== 'brand' && u.isActive !== false && u.status !== 'inactive')
                    .map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                    ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                  Assign Remaining {100 - handoffForm.completedPercent}% To *
                </label>
                <select
                  required
                  value={handoffForm.toMemberId}
                  onChange={(e) => setHandoffForm({ ...handoffForm, toMemberId: e.target.value })}
                  style={inputFieldStyle}
                >
                  <option value="">Select teammate...</option>
                  {allUsers
                    .filter((u) => u.role !== 'brand' && u.isActive !== false && u.status !== 'inactive')
                    .map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                    ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                  Handoff Note (What&apos;s done &amp; what&apos;s left)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. First 50 creatives uploaded; remaining 50 need resizing..."
                  value={handoffForm.note}
                  onChange={(e) => setHandoffForm({ ...handoffForm, note: e.target.value })}
                  style={inputFieldStyle}
                />
              </div>

              <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => setHandoffTarget(null)} style={{ ...btnSecondary, height: 34, fontSize: 12 }}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingHandoff || !handoffForm.toMemberId}
                  style={{ ...btnPrimary, height: 34, fontSize: 12, opacity: submittingHandoff || !handoffForm.toMemberId ? 0.6 : 1 }}
                >
                  {submittingHandoff && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
                  <span>Confirm Handoff</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
