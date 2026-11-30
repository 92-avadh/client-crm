import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { useConfirm } from '../../hooks/useConfirm';
import { isDirty } from '../../hooks/isDirty';
import type { Lead, LeadStage } from '../../types';
import {
  Target,
  Plus,
  ArrowRight,
  Sparkles,
  Phone,
  Mail,
  Calendar,
  Building2,
  CheckCircle2,
  XCircle,
  X,
  Edit3,
  Trash2,
  Lock,
  Search,
  MessageCircle,
  FileText,
  Trophy,
  TrendingUp,
  Clock,
  LayoutGrid,
  List,
  GripVertical,
  UserCheck,
} from 'lucide-react';
import DatePicker from '@/components/ui/DatePicker';
import { AnimatedNumber } from '../../hooks/useCountUp';
import { getPlanLimits } from '../../utils/subscriptionPlan';
import { PlanUpgradeModal } from '../common/PlanUpgradeModal';
import { sanitizePersonName, sanitizePhone } from '../../utils/validation';

const inputFieldStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  border: '1px solid var(--border)',
  borderRadius: 10,
  fontSize: 13.5,
  color: 'var(--text-primary)',
  background: 'var(--bg-subtle)',
  outline: 'none',
  boxSizing: 'border-box',
};

const btnPrimary: React.CSSProperties = {
  padding: '10px 18px',
  background: 'var(--solid-btn-bg)',
  color: 'var(--solid-btn-text)',
  border: 'none',
  borderRadius: 10,
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
};

const btnSecondary: React.CSSProperties = {
  padding: '9px 15px',
  background: 'var(--bg-card)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const modalOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'var(--overlay)',
  backdropFilter: 'blur(4px)',
  zIndex: 1000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
};

const LEAD_SOURCES = [
  'Website',
  'Referral',
  'Instagram / Meta',
  'LinkedIn',
  'Cold Outreach',
  'Partner',
  'Other',
];

interface StageTheme {
  label: string;
  subtitle: string;
  nextStage?: LeadStage;
  color: string;
  softBg: string;
  borderTint: string;
  Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  emptyHint: string;
}

const STAGE_META: Record<LeadStage, StageTheme> = {
  New: {
    label: 'New',
    subtitle: 'Fresh inquiries',
    nextStage: 'Contacted',
    color: '#2563eb',
    softBg: 'rgba(37, 99, 235, 0.1)',
    borderTint: 'rgba(37, 99, 235, 0.25)',
    Icon: Sparkles,
    emptyHint: 'Capture new client inquiries here',
  },
  Contacted: {
    label: 'Contacted',
    subtitle: 'Discovery & calls',
    nextStage: 'Proposal',
    color: '#7c3aed',
    softBg: 'rgba(124, 58, 237, 0.1)',
    borderTint: 'rgba(124, 58, 237, 0.25)',
    Icon: MessageCircle,
    emptyHint: 'Move leads here once first contact is made',
  },
  Proposal: {
    label: 'Proposal',
    subtitle: 'Quote & pricing sent',
    nextStage: 'Won',
    color: '#d97706',
    softBg: 'rgba(217, 119, 6, 0.1)',
    borderTint: 'rgba(217, 119, 6, 0.28)',
    Icon: FileText,
    emptyHint: 'Track prospects reviewing your proposal',
  },
  Won: {
    label: 'Won',
    subtitle: 'Closed & ready to onboard',
    color: '#059669',
    softBg: 'rgba(5, 150, 105, 0.1)',
    borderTint: 'rgba(5, 150, 105, 0.28)',
    Icon: Trophy,
    emptyHint: 'Won leads convert to Active Clients in 1 click',
  },
  Lost: {
    label: 'Lost',
    subtitle: 'Archived / declined',
    color: '#dc2626',
    softBg: 'rgba(220, 38, 38, 0.09)',
    borderTint: 'rgba(220, 38, 38, 0.24)',
    Icon: XCircle,
    emptyHint: 'Deals that did not close right now',
  },
};

function getFollowUpStatus(dateStr?: string): {
  label: string;
  tone: 'overdue' | 'today' | 'upcoming' | 'none';
} {
  if (!dateStr) return { label: 'No date set', tone: 'none' };
  const today = new Date().toISOString().split('T')[0];
  if (dateStr < today) return { label: `Overdue (${dateStr})`, tone: 'overdue' };
  if (dateStr === today) return { label: 'Due Today', tone: 'today' };
  return { label: dateStr, tone: 'upcoming' };
}

function getWhatsAppUrl(lead: Lead): string | null {
  const digits = String(lead.phone || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const intl = digits.length === 10 ? `91${digits}` : digits;
  const text = encodeURIComponent(
    `Hi ${lead.name || 'there'}, following up on our discussion for ${lead.company || 'your brand'}. Let me know a good time to connect!`
  );
  return `https://wa.me/${intl}?text=${text}`;
}

function getInitials(label: string): string {
  const words = (label || '?').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || '?').slice(0, 2).toUpperCase();
}

export const LeadsPipeline: React.FC = () => {
  const {
    leads,
    addLead,
    updateLeadStage,
    updateLead,
    deleteLead,
    convertLeadToBrand,
    currencySymbol,
    settings,
  } = useApp();

  const planLimits = useMemo(() => getPlanLimits(settings), [settings]);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('All');
  const [dueOnlyFilter, setDueOnlyFilter] = useState(false);
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);

  const [showAddLeadModal, setShowAddLeadModal] = useState(false);
  const [leadForm, setLeadForm] = useState({
    name: '',
    company: '',
    contact: '',
    email: '',
    phone: '',
    source: 'Website',
    stage: 'New' as LeadStage,
    value: 0,
    followUpDate: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const { confirm, element: confirmDialog } = useConfirm();

  const [showEditLeadModal, setShowEditLeadModal] = useState(false);
  const [editingLeadId, setEditingLeadId] = useState<string | null>(null);
  const [editLeadForm, setEditLeadForm] = useState({
    name: '',
    company: '',
    contact: '',
    email: '',
    phone: '',
    source: 'Website',
    stage: 'New' as LeadStage,
    value: 0,
    followUpDate: '',
    notes: '',
  });
  const baselineLead = useRef<typeof editLeadForm | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showAddLeadModal) setShowAddLeadModal(false);
        if (showEditLeadModal) setShowEditLeadModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddLeadModal, showEditLeadModal]);

  const stages: LeadStage[] = ['New', 'Contacted', 'Proposal', 'Won', 'Lost'];

  const openAddModalForStage = (stage: LeadStage = 'New') => {
    setLeadForm({
      name: '',
      company: '',
      contact: '',
      email: '',
      phone: '',
      source: 'Website',
      stage,
      value: 0,
      followUpDate: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setShowAddLeadModal(true);
  };

  const openEditLead = (lead: Lead) => {
    setEditingLeadId(lead.id);
    const initial = {
      name: lead.name || '',
      company: lead.company || '',
      contact: lead.contact || '',
      email: lead.email || '',
      phone: lead.phone || '',
      source: lead.source || 'Website',
      stage: (lead.stage || 'New') as LeadStage,
      value: lead.value || 0,
      followUpDate: lead.followUpDate || '',
      notes: lead.notes || '',
    };
    setEditLeadForm(initial);
    baselineLead.current = initial;
    setShowEditLeadModal(true);
  };

  const handleEditLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLeadId || !editLeadForm.name) return;
    try {
      await updateLead(editingLeadId, {
        ...editLeadForm,
        value: Number(editLeadForm.value) || 0,
      });
      setShowEditLeadModal(false);
      setEditingLeadId(null);
    } catch {
      // Error surfaced by updateLead
    }
  };

  const handleDeleteLead = async (lead: Lead) => {
    const ok = await confirm({
      title: `Delete lead "${lead.company || lead.name}"?`,
      description: `This will permanently remove ${lead.name} (${lead.company || 'Direct'}) from your sales pipeline.`,
      confirmText: 'Delete Lead',
      icon: 'trash',
    });
    if (ok) {
      await deleteLead(lead.id);
    }
  };

  const handleAddLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadForm.company || !leadForm.name) return;
    try {
      await addLead({ ...leadForm, value: Number(leadForm.value) || 0 });
      setShowAddLeadModal(false);
    } catch {
      // Error toast surfaced by addLead
    }
  };

  const stats = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    const openLeads = leads.filter((l) => l.stage === 'New' || l.stage === 'Contacted' || l.stage === 'Proposal');
    const wonLeads = leads.filter((l) => l.stage === 'Won');
    const lostLeads = leads.filter((l) => l.stage === 'Lost');
    const openValue = openLeads.reduce((s, l) => s + (Number(l.value) || 0), 0);
    const wonValue = wonLeads.reduce((s, l) => s + (Number(l.value) || 0), 0);
    const closedCount = wonLeads.length + lostLeads.length;
    const winRate = closedCount > 0 ? Math.round((wonLeads.length / closedCount) * 100) : 0;
    const dueCount = openLeads.filter((l) => l.followUpDate && l.followUpDate <= today).length;
    return {
      totalCount: leads.length,
      openCount: openLeads.length,
      openValue,
      wonCount: wonLeads.length,
      wonValue,
      winRate,
      closedCount,
      dueCount,
    };
  }, [leads]);

  const availableSources = useMemo(() => {
    const set = new Set<string>(LEAD_SOURCES);
    leads.forEach((l) => {
      if (l.source) set.add(l.source);
    });
    return ['All', ...Array.from(set)];
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const today = new Date().toISOString().split('T')[0];
    return leads.filter((lead) => {
      if (sourceFilter !== 'All' && (lead.source || 'Website') !== sourceFilter) return false;
      if (dueOnlyFilter) {
        const isOpen = lead.stage !== 'Won' && lead.stage !== 'Lost';
        if (!isOpen || !lead.followUpDate || lead.followUpDate > today) return false;
      }
      if (!q) return true;
      return (
        (lead.company || '').toLowerCase().includes(q) ||
        (lead.name || '').toLowerCase().includes(q) ||
        (lead.email || '').toLowerCase().includes(q) ||
        (lead.phone || '').toLowerCase().includes(q) ||
        (lead.notes || '').toLowerCase().includes(q)
      );
    });
  }, [leads, searchQuery, sourceFilter, dueOnlyFilter]);

  const handleDropOnStage = async (targetStage: LeadStage) => {
    setDragOverStage(null);
    if (!draggedLeadId) return;
    const dragged = leads.find((l) => l.id === draggedLeadId);
    setDraggedLeadId(null);
    if (!dragged || dragged.stage === targetStage) return;
    await updateLeadStage(dragged.id, targetStage);
  };

  // Plan Lock Check for Free Starter Plan
  if (!planLimits.canAccessLeads) {
    return (
      <div className="animate-fade-in" style={{ padding: '60px 20px', maxWidth: 680, margin: '0 auto', textAlign: 'center' }}>
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 24,
            background: 'rgba(5, 150, 57, 0.1)',
            color: '#059639',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 24px',
            border: '1px solid rgba(5, 150, 57, 0.25)',
          }}
        >
          <Target size={36} />
        </div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 12px',
            borderRadius: 9999,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            fontSize: 11,
            fontWeight: 800,
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            marginBottom: 16,
          }}
        >
          <Lock size={12} />
          <span>Growth Plan Feature</span>
        </div>
        <h2 style={{ fontSize: 26, fontWeight: 900, color: 'var(--text-primary)', marginBottom: 12, letterSpacing: '-0.02em' }}>
          Leads CRM Pipeline is Locked
        </h2>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 auto 28px' }}>
          Track prospective client leads, manage deal progression across Kanban stages, and convert "Won" leads to active retainer clients in 1 click. Upgrade to Growth (₹3,999/mo) to unlock the full pipeline.
        </p>
        <button
          type="button"
          onClick={() => setShowUpgradeModal(true)}
          style={{
            padding: '12px 28px',
            background: 'var(--solid-btn-bg, #059639)',
            color: 'var(--solid-btn-text, #ffffff)',
            border: 'none',
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            boxShadow: '0 4px 14px rgba(5, 150, 57, 0.3)',
          }}
        >
          <span>Upgrade to Growth (₹3,999/mo)</span>
          <ArrowRight size={16} />
        </button>

        <PlanUpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
          title="Unlock Leads CRM Pipeline"
          description="Upgrade to the Growth Plan to track prospective clients, manage pipeline stages, and grow recurring retainers."
        />
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ── Page Header */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ paddingBottom: 18, borderBottom: '1px solid var(--border)' }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(37, 99, 235, 0.1)',
              border: '1px solid rgba(37, 99, 235, 0.24)',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Target size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 24, fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '-0.02em', lineHeight: 1.2, margin: 0 }}>
                Client Acquisition &amp; Leads Pipeline
              </h1>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(5, 150, 105, 0.1)',
                  color: 'var(--success-text, #059669)',
                  border: '1px solid rgba(5, 150, 105, 0.24)',
                }}
              >
                {stats.totalCount} {stats.totalCount === 1 ? 'Lead' : 'Leads'}
              </span>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, marginBottom: 0 }}>
              Drag cards between stages as deals progress. Any <strong>Won</strong> lead converts into an active Client in 1 click.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap w-fit self-start sm:self-auto">
          <button
            type="button"
            onClick={() => openAddModalForStage('New')}
            style={btnPrimary}
            data-tip="Add a new prospective client deal to your pipeline"
          >
            <Plus size={15} />
            <span>Add Prospective Lead</span>
          </button>
        </div>
      </div>

      {/* ── Top KPI Summary Strip */}
      <div className="rg-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
        {/* Active Pipeline */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderTop: '3px solid #2563eb',
            borderRadius: 14,
            padding: '16px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              Open Pipeline Value
            </div>
            <div className="font-amount" style={{ fontSize: 24, fontWeight: 900, color: 'var(--text-primary)', marginTop: 6 }}>
              {currencySymbol}<AnimatedNumber value={stats.openValue} />
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              Across {stats.openCount} active {stats.openCount === 1 ? 'deal' : 'deals'}
            </div>
          </div>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <TrendingUp size={17} />
          </div>
        </div>

        {/* Won Revenue */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderTop: '3px solid #059669',
            borderRadius: 14,
            padding: '16px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              Won Monthly Retainers
            </div>
            <div className="font-amount" style={{ fontSize: 24, fontWeight: 900, color: 'var(--success-text, #059669)', marginTop: 6 }}>
              {currencySymbol}<AnimatedNumber value={stats.wonValue} />
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              {stats.wonCount} {stats.wonCount === 1 ? 'deal closed won' : 'deals closed won'}
            </div>
          </div>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(5, 150, 105, 0.1)', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Trophy size={17} />
          </div>
        </div>

        {/* Win Rate */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderTop: '3px solid #7c3aed',
            borderRadius: 14,
            padding: '16px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              Close Win Rate
            </div>
            <div className="font-amount" style={{ fontSize: 24, fontWeight: 900, color: 'var(--text-primary)', marginTop: 6 }}>
              {stats.closedCount > 0 ? `${stats.winRate}%` : '—'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              {stats.closedCount > 0 ? `${stats.wonCount} won of ${stats.closedCount} closed` : 'Close deals to track rate'}
            </div>
          </div>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(124, 58, 237, 0.1)', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <UserCheck size={17} />
          </div>
        </div>

        {/* Follow-ups Due */}
        <button
          type="button"
          onClick={() => setDueOnlyFilter((v) => !v)}
          data-tip={dueOnlyFilter ? 'Show all leads' : 'Click to filter leads with follow-ups due today or overdue'}
          style={{
            textAlign: 'left',
            background: dueOnlyFilter ? 'rgba(217, 119, 6, 0.08)' : 'var(--bg-card)',
            border: dueOnlyFilter ? '1.5px solid #d97706' : '1px solid var(--border)',
            borderTop: '3px solid #d97706',
            borderRadius: 14,
            padding: '16px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              Follow-ups Due
            </div>
            <div className="font-amount" style={{ fontSize: 24, fontWeight: 900, color: stats.dueCount > 0 ? '#d97706' : 'var(--text-primary)', marginTop: 6 }}>
              {stats.dueCount}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              {dueOnlyFilter ? 'Showing due only · Click to reset' : 'Click to filter due today/overdue'}
            </div>
          </div>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(217, 119, 6, 0.1)', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Clock size={17} />
          </div>
        </button>
      </div>

      {/* ── Visual Stage Funnel Flow Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 10,
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          padding: 12,
        }}
      >
        {stages.map((st, idx) => {
          const meta = STAGE_META[st];
          const StageIcon = meta.Icon;
          const count = leads.filter((l) => l.stage === st).length;
          const val = leads.filter((l) => l.stage === st).reduce((s, l) => s + (Number(l.value) || 0), 0);
          const sharePct = stats.totalCount > 0 ? Math.round((count / stats.totalCount) * 100) : 0;
          return (
            <button
              key={st}
              type="button"
              onClick={() => openAddModalForStage(st)}
              data-tip={`Add a new lead directly in ${meta.label}`}
              style={{
                textAlign: 'left',
                padding: '10px 12px',
                borderRadius: 10,
                background: count > 0 ? meta.softBg : 'var(--bg-subtle)',
                border: `1px solid ${count > 0 ? meta.borderTint : 'var(--border)'}`,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                transition: 'transform 0.12s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, color: count > 0 ? meta.color : 'var(--text-secondary)' }}>
                  <StageIcon size={12} />
                  <span>{idx + 1}. {meta.label}</span>
                </span>
                <span style={{ fontSize: 11, fontWeight: 800, color: count > 0 ? meta.color : 'var(--text-muted)' }}>
                  {count}
                </span>
              </div>
              <div style={{ height: 4, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
                <div style={{ width: `${sharePct}%`, height: '100%', background: meta.color, borderRadius: 999, transition: 'width 0.3s ease' }} />
              </div>
              <div className="font-amount" style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                {currencySymbol}{val.toLocaleString('en-IN')}/mo
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Filter & View Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: '10px 14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1, minWidth: 240 }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
            <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company, contact, phone, notes..."
              aria-label="Search leads"
              style={{
                width: '100%',
                padding: '8px 30px 8px 32px',
                borderRadius: 9,
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
                fontSize: 13,
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by lead source"
            data-tip="Filter leads by acquisition source"
            style={{
              padding: '8px 12px',
              borderRadius: 9,
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
              fontSize: 12.5,
              fontWeight: 600,
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            {availableSources.map((src) => (
              <option key={src} value={src}>
                {src === 'All' ? 'All Sources' : `Source: ${src}`}
              </option>
            ))}
          </select>

          {(searchQuery || sourceFilter !== 'All' || dueOnlyFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSourceFilter('All');
                setDueOnlyFilter(false);
              }}
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'transparent',
                color: 'var(--text-secondary)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reset Filters
            </button>
          )}
        </div>

        {/* Board vs List toggle */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'var(--bg-subtle)',
            padding: 3,
            borderRadius: 10,
            border: '1px solid var(--border)',
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode('board')}
            data-tip="Kanban stage columns view"
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              border: 'none',
              background: viewMode === 'board' ? 'var(--solid-btn-bg)' : 'transparent',
              color: viewMode === 'board' ? 'var(--solid-btn-text)' : 'var(--text-secondary)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <LayoutGrid size={13} />
            <span>Board</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            data-tip="Compact table list view"
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              border: 'none',
              background: viewMode === 'list' ? 'var(--solid-btn-bg)' : 'transparent',
              color: viewMode === 'list' ? 'var(--solid-btn-text)' : 'var(--text-secondary)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <List size={13} />
            <span>List</span>
          </button>
        </div>
      </div>

      {/* ── Kanban Board View */}
      {viewMode === 'board' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(245px, 1fr))', gap: 14, alignItems: 'start' }}>
          {stages.map((st) => {
            const meta = STAGE_META[st];
            const StageIcon = meta.Icon;
            const stageLeads = filteredLeads.filter((l) => l.stage === st);
            const stageTotal = stageLeads.reduce((acc, l) => acc + (Number(l.value) || 0), 0);
            const isDropActive = dragOverStage === st;

            return (
              <div
                key={st}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== st) setDragOverStage(st);
                }}
                onDragLeave={() => {
                  if (dragOverStage === st) setDragOverStage(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnStage(st);
                }}
                style={{
                  background: isDropActive ? meta.softBg : 'var(--bg-subtle)',
                  border: isDropActive ? `2px dashed ${meta.color}` : '1px solid var(--border)',
                  borderTop: `3px solid ${meta.color}`,
                  borderRadius: 14,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: 190,
                  maxHeight: 680,
                  transition: 'background 0.15s ease, border-color 0.15s ease',
                }}
              >
                {/* Stage Header */}
                <div style={{ paddingBottom: 10, borderBottom: '1px solid var(--border)', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 8,
                          background: meta.softBg,
                          border: `1px solid ${meta.borderTint}`,
                          color: meta.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <StageIcon size={13} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.15 }}>
                          {meta.label}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 1 }}>
                          {meta.subtitle}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          minWidth: 22,
                          height: 22,
                          padding: '0 6px',
                          borderRadius: 999,
                          background: stageLeads.length > 0 ? meta.softBg : 'var(--bg-card)',
                          border: `1px solid ${stageLeads.length > 0 ? meta.borderTint : 'var(--border)'}`,
                          color: stageLeads.length > 0 ? meta.color : 'var(--text-muted)',
                          fontWeight: 800,
                          fontSize: 11,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {stageLeads.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => openAddModalForStage(st)}
                        aria-label={`Add lead to ${st}`}
                        data-tip={`Quick add lead to ${st}`}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 7,
                          border: '1px solid var(--border)',
                          background: 'var(--bg-card)',
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  <div
                    className="font-amount"
                    style={{
                      fontSize: 11.5,
                      fontWeight: 800,
                      color: stageTotal > 0 ? meta.color : 'var(--text-muted)',
                      marginTop: 8,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>Stage Value</span>
                    <span>
                      {currencySymbol}<AnimatedNumber value={stageTotal} />/mo
                    </span>
                  </div>
                </div>

                {/* Cards Container */}
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {stageLeads.length === 0 ? (
                    <div
                      style={{
                        flex: 1,
                        minHeight: 105,
                        border: '1.5px dashed var(--border)',
                        borderRadius: 12,
                        background: 'var(--bg-card)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        padding: '14px 12px',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 10,
                          background: meta.softBg,
                          color: meta.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <StageIcon size={16} />
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                        No {st.toLowerCase()} leads yet
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4, maxWidth: 185 }}>
                        {meta.emptyHint}
                      </div>
                      <button
                        type="button"
                        onClick={() => openAddModalForStage(st)}
                        style={{
                          marginTop: 4,
                          padding: '5px 10px',
                          borderRadius: 8,
                          border: `1px solid ${meta.borderTint}`,
                          background: meta.softBg,
                          color: meta.color,
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Plus size={11} />
                        <span>Add to {st}</span>
                      </button>
                    </div>
                  ) : (
                    stageLeads.map((lead) => {
                      const followUp = getFollowUpStatus(lead.followUpDate);
                      const waUrl = getWhatsAppUrl(lead);
                      const isDragging = draggedLeadId === lead.id;

                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={() => setDraggedLeadId(lead.id)}
                          onDragEnd={() => {
                            setDraggedLeadId(null);
                            setDragOverStage(null);
                          }}
                          style={{
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border)',
                            borderRadius: 12,
                            padding: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 9,
                            opacity: isDragging ? 0.5 : 1,
                            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
                            cursor: 'grab',
                            transition: 'transform 0.12s ease, box-shadow 0.12s ease',
                          }}
                        >
                          {/* Top Row: Avatar + Company + Value */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <GripVertical size={13} style={{ color: 'var(--text-muted)', flexShrink: 0, opacity: 0.6 }} />
                              <div
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: 9,
                                  background: meta.softBg,
                                  border: `1px solid ${meta.borderTint}`,
                                  color: meta.color,
                                  fontWeight: 800,
                                  fontSize: 11,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {getInitials(lead.company || lead.name)}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontWeight: 800,
                                    fontSize: 13,
                                    color: 'var(--text-primary)',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {lead.company || lead.name}
                                </div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <Building2 size={11} style={{ flexShrink: 0 }} />
                                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {lead.name}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <span
                              className="font-amount"
                              style={{
                                fontWeight: 800,
                                fontSize: 12,
                                color: lead.value > 0 ? 'var(--success-text, #059669)' : 'var(--text-muted)',
                                background: lead.value > 0 ? 'rgba(5, 150, 105, 0.08)' : 'var(--bg-subtle)',
                                padding: '3px 7px',
                                borderRadius: 7,
                                flexShrink: 0,
                              }}
                            >
                              {currencySymbol}{Number(lead.value || 0).toLocaleString('en-IN')}
                            </span>
                          </div>

                          {/* Tags: Source + Follow-up urgency */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {lead.source && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: 'var(--bg-subtle)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {lead.source}
                              </span>
                            )}
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 6,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                background:
                                  followUp.tone === 'overdue'
                                    ? 'rgba(239, 68, 68, 0.1)'
                                    : followUp.tone === 'today'
                                    ? 'rgba(245, 158, 11, 0.12)'
                                    : 'var(--bg-subtle)',
                                color:
                                  followUp.tone === 'overdue'
                                    ? '#dc2626'
                                    : followUp.tone === 'today'
                                    ? '#d97706'
                                    : 'var(--text-muted)',
                                border:
                                  followUp.tone === 'overdue'
                                    ? '1px solid rgba(239, 68, 68, 0.28)'
                                    : followUp.tone === 'today'
                                    ? '1px solid rgba(245, 158, 11, 0.3)'
                                    : '1px solid var(--border)',
                              }}
                            >
                              <Calendar size={10} />
                              <span>{followUp.label}</span>
                            </span>
                          </div>

                          {/* Lead Notes */}
                          {lead.notes && (
                            <div
                              style={{
                                fontSize: 11.5,
                                color: 'var(--text-secondary)',
                                background: 'var(--bg-subtle)',
                                borderLeft: `2.5px solid ${meta.color}`,
                                padding: '6px 8px',
                                borderRadius: '0 6px 6px 0',
                                lineHeight: 1.4,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {lead.notes}
                            </div>
                          )}

                          {/* Quick Contact Links (WhatsApp / Call / Email) */}
                          {(waUrl || lead.phone || lead.email) && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-tip="Message prospect on WhatsApp"
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    padding: '3px 8px',
                                    borderRadius: 6,
                                    background: 'rgba(16, 185, 129, 0.1)',
                                    color: '#059669',
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                  }}
                                >
                                  <MessageCircle size={11} />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              {lead.phone && (
                                <a
                                  href={`tel:${lead.phone}`}
                                  data-tip={`Call ${lead.phone}`}
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 600,
                                    padding: '3px 7px',
                                    borderRadius: 6,
                                    background: 'var(--bg-subtle)',
                                    color: 'var(--text-secondary)',
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                  }}
                                >
                                  <Phone size={10} />
                                  <span>{lead.phone}</span>
                                </a>
                              )}
                              {lead.email && (
                                <a
                                  href={`mailto:${lead.email}`}
                                  data-tip={`Email ${lead.email}`}
                                  aria-label={`Email ${lead.email}`}
                                  style={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: 6,
                                    background: 'var(--bg-subtle)',
                                    color: 'var(--text-secondary)',
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <Mail size={11} />
                                </a>
                              )}
                            </div>
                          )}

                          {/* Stage Transition & Actions Footer */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              borderTop: '1px solid var(--border)',
                              paddingTop: 8,
                              marginTop: 2,
                            }}
                          >
                            <select
                              value={lead.stage}
                              onChange={(e) => updateLeadStage(lead.id, e.target.value as LeadStage)}
                              aria-label="Change lead stage"
                              data-tip="Move lead to another pipeline stage"
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                background: 'var(--bg-subtle)',
                                border: '1px solid var(--border)',
                                borderRadius: 7,
                                padding: '4px 6px',
                                color: 'var(--text-primary)',
                                outline: 'none',
                                cursor: 'pointer',
                              }}
                            >
                              {stages.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              {lead.stage === 'Won' ? (
                                <button
                                  type="button"
                                  onClick={() => convertLeadToBrand(lead.id)}
                                  data-tip="Convert this Won deal into an active Client"
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 800,
                                    background: '#059669',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: 7,
                                    padding: '4px 8px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                  }}
                                >
                                  <CheckCircle2 size={11} />
                                  <span>Convert</span>
                                </button>
                              ) : (
                                meta.nextStage && (
                                  <button
                                    type="button"
                                    onClick={() => updateLeadStage(lead.id, meta.nextStage!)}
                                    data-tip={`Advance directly to ${meta.nextStage}`}
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      background: meta.softBg,
                                      color: meta.color,
                                      border: `1px solid ${meta.borderTint}`,
                                      borderRadius: 7,
                                      padding: '4px 7px',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                    }}
                                  >
                                    <span>{meta.nextStage}</span>
                                    <ArrowRight size={10} />
                                  </button>
                                )
                              )}
                              <button
                                type="button"
                                onClick={() => openEditLead(lead)}
                                aria-label="Edit Lead Details"
                                data-tip="Edit lead details"
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: 7,
                                  background: 'var(--bg-subtle)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text-primary)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Edit3 size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLead(lead)}
                                aria-label="Delete Lead"
                                data-tip="Delete lead"
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: 7,
                                  background: 'rgba(239, 68, 68, 0.08)',
                                  border: '1px solid rgba(239, 68, 68, 0.25)',
                                  color: 'var(--danger-text, #ef4444)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ── Compact Table List View */
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            overflow: 'hidden',
          }}
        >
          {filteredLeads.length === 0 ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No leads match your current filter.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>Company / Contact</th>
                    <th style={{ textAlign: 'left' }}>Stage</th>
                    <th style={{ textAlign: 'left' }}>Source</th>
                    <th style={{ textAlign: 'right' }}>Est. Retainer</th>
                    <th style={{ textAlign: 'left' }}>Follow-up</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLeads.map((lead) => {
                    const meta = STAGE_META[lead.stage] || STAGE_META.New;
                    const followUp = getFollowUpStatus(lead.followUpDate);
                    return (
                      <tr key={lead.id}>
                        <td>
                          <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--text-primary)' }}>{lead.company || lead.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {lead.name}{lead.phone ? ` · ${lead.phone}` : ''}
                          </div>
                        </td>
                        <td>
                          <select
                            value={lead.stage}
                            onChange={(e) => updateLeadStage(lead.id, e.target.value as LeadStage)}
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              padding: '4px 8px',
                              borderRadius: 8,
                              border: `1px solid ${meta.borderTint}`,
                              background: meta.softBg,
                              color: meta.color,
                              outline: 'none',
                              cursor: 'pointer',
                            }}
                          >
                            {stages.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{lead.source || 'Website'}</td>
                        <td className="font-amount" style={{ textAlign: 'right', fontWeight: 800, fontSize: 13, color: 'var(--success-text, #059669)' }}>
                          {currencySymbol}{Number(lead.value || 0).toLocaleString('en-IN')}
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              color:
                                followUp.tone === 'overdue'
                                  ? '#dc2626'
                                  : followUp.tone === 'today'
                                  ? '#d97706'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            {followUp.label}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {lead.stage === 'Won' && (
                              <button
                                type="button"
                                onClick={() => convertLeadToBrand(lead.id)}
                                style={{
                                  padding: '5px 10px',
                                  borderRadius: 7,
                                  border: 'none',
                                  background: '#059669',
                                  color: '#ffffff',
                                  fontSize: 11,
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                Convert to Client
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditLead(lead)}
                              aria-label="Edit Lead"
                              data-tip="Edit lead"
                              style={{ padding: 6, borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg-subtle)', color: 'var(--text-primary)', cursor: 'pointer', display: 'inline-flex' }}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLead(lead)}
                              aria-label="Delete Lead"
                              data-tip="Delete lead"
                              style={{ padding: 6, borderRadius: 7, border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.08)', color: 'var(--danger-text, #ef4444)', cursor: 'pointer', display: 'inline-flex' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add Lead Modal */}
      {showAddLeadModal &&
        createPortal(
          <div style={modalOverlay} onClick={() => setShowAddLeadModal(false)}>
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'var(--bg-card)',
                borderRadius: 16,
                border: '1px solid var(--border)',
                width: '100%',
                maxWidth: 460,
                maxHeight: '90vh',
                overflowY: 'auto',
                padding: 24,
                boxShadow: '0 24px 48px rgba(0, 0, 0, 0.25)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Target size={18} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Add Prospective Lead</h3>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Track a new potential monthly retainer</div>
                  </div>
                </div>
                <button type="button" onClick={() => setShowAddLeadModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAddLeadSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Company / Brand *</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    placeholder="e.g. Acme Studio"
                    value={leadForm.company}
                    onChange={(e) => setLeadForm({ ...leadForm, company: e.target.value })}
                    style={inputFieldStyle}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Primary Contact Person *</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g. Aarav Patel"
                    value={leadForm.name}
                    onChange={(e) => setLeadForm({ ...leadForm, name: sanitizePersonName(e.target.value) })}
                    style={inputFieldStyle}
                  />
                </div>

                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Email</label>
                    <input
                      type="email"
                      maxLength={120}
                      placeholder="aarav@acme.in"
                      value={leadForm.email}
                      onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value.trimStart() })}
                      style={inputFieldStyle}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Phone</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      placeholder="+91 9876543210"
                      value={leadForm.phone}
                      onChange={(e) => {
                        const raw = sanitizePhone(e.target.value);
                        const hasPlus = raw.startsWith('+');
                        const digits = raw.replace(/\D/g, '').slice(0, hasPlus ? 12 : 10);
                        setLeadForm({ ...leadForm, phone: hasPlus ? `+${digits}` : digits });
                      }}
                      style={inputFieldStyle}
                    />
                  </div>
                </div>

                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Pipeline Stage</label>
                    <select
                      value={leadForm.stage}
                      onChange={(e) => setLeadForm({ ...leadForm, stage: e.target.value as LeadStage })}
                      style={inputFieldStyle}
                    >
                      {stages.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Lead Source</label>
                    <select
                      value={leadForm.source}
                      onChange={(e) => setLeadForm({ ...leadForm, source: e.target.value })}
                      style={inputFieldStyle}
                    >
                      {LEAD_SOURCES.map((src) => (
                        <option key={src} value={src}>{src}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Expected Monthly Fee ({currencySymbol})</label>
                    <input
                      type="number"
                      min="0"
                      value={leadForm.value}
                      onChange={(e) => setLeadForm({ ...leadForm, value: Math.max(0, Number(e.target.value)) })}
                      className="font-amount"
                      style={{ ...inputFieldStyle, fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <DatePicker
                      value={leadForm.followUpDate}
                      onChange={(date) => setLeadForm({ ...leadForm, followUpDate: date })}
                      label="Follow-up Date"
                      placeholder="Select follow-up date"
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 4 }}>Lead Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Service scope, budget expectations, next action..."
                    value={leadForm.notes}
                    onChange={(e) => setLeadForm({ ...leadForm, notes: e.target.value })}
                    style={{ ...inputFieldStyle, resize: 'vertical', fontFamily: 'inherit' }}
                  />
                </div>

                <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" onClick={() => setShowAddLeadModal(false)} style={btnSecondary}>
                    Cancel
                  </button>
                  <button type="submit" style={btnPrimary}>
                    Add to Pipeline
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      <PlanUpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        title="Unlock Leads CRM Pipeline"
        description="Upgrade to the Growth Plan to track prospective clients, manage pipeline stages, and grow recurring retainers."
      />
      {confirmDialog}

      {/* Edit Lead Modal */}
      {showEditLeadModal &&
        createPortal(
          <div style={modalOverlay} onClick={() => setShowEditLeadModal(false)}>
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'var(--bg-card)',
                borderRadius: 16,
                border: '1px solid var(--border)',
                width: '100%',
                maxWidth: 460,
                maxHeight: '90vh',
                overflowY: 'auto',
                padding: 24,
                boxShadow: '0 24px 48px rgba(0, 0, 0, 0.25)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Target size={18} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Edit Prospective Lead</h3>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Update deal details or move stage</div>
                  </div>
                </div>
                <button type="button" onClick={() => setShowEditLeadModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleEditLeadSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Company / Brand</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={editLeadForm.company}
                      onChange={(e) => setEditLeadForm({ ...editLeadForm, company: e.target.value })}
                      style={inputFieldStyle}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Primary Contact *</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={editLeadForm.name}
                      onChange={(e) => setEditLeadForm({ ...editLeadForm, name: sanitizePersonName(e.target.value) })}
                      style={inputFieldStyle}
                    />
                  </div>
                </div>

                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Email</label>
                    <input
                      type="email"
                      maxLength={120}
                      value={editLeadForm.email}
                      onChange={(e) => setEditLeadForm({ ...editLeadForm, email: e.target.value.trimStart() })}
                      style={inputFieldStyle}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Phone</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      value={editLeadForm.phone}
                      onChange={(e) => {
                        const raw = sanitizePhone(e.target.value);
                        const hasPlus = raw.startsWith('+');
                        const digits = raw.replace(/\D/g, '').slice(0, hasPlus ? 12 : 10);
                        setEditLeadForm({ ...editLeadForm, phone: hasPlus ? `+${digits}` : digits });
                      }}
                      style={inputFieldStyle}
                    />
                  </div>
                </div>

                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Stage</label>
                    <select
                      value={editLeadForm.stage}
                      onChange={(e) => setEditLeadForm({ ...editLeadForm, stage: e.target.value as LeadStage })}
                      style={inputFieldStyle}
                    >
                      {stages.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Source</label>
                    <select
                      value={editLeadForm.source}
                      onChange={(e) => setEditLeadForm({ ...editLeadForm, source: e.target.value })}
                      style={inputFieldStyle}
                    >
                      {LEAD_SOURCES.map((src) => (
                        <option key={src} value={src}>{src}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Est. Retainer ({currencySymbol})</label>
                    <input
                      type="number"
                      min="0"
                      value={editLeadForm.value}
                      onChange={(e) => setEditLeadForm({ ...editLeadForm, value: Math.max(0, Number(e.target.value)) })}
                      className="font-amount"
                      style={{ ...inputFieldStyle, fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <DatePicker
                      value={editLeadForm.followUpDate}
                      onChange={(date) => setEditLeadForm({ ...editLeadForm, followUpDate: date })}
                      label="Follow-up Date"
                      placeholder="Select follow-up date"
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Notes</label>
                  <textarea
                    rows={2}
                    value={editLeadForm.notes}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, notes: e.target.value })}
                    style={{ ...inputFieldStyle, resize: 'vertical', fontFamily: 'inherit' }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <button type="button" onClick={() => setShowEditLeadModal(false)} style={btnSecondary}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!Boolean(baselineLead.current && isDirty(editLeadForm as any, baselineLead.current as any))}
                    title={!Boolean(baselineLead.current && isDirty(editLeadForm as any, baselineLead.current as any)) ? 'No changes made' : undefined}
                    style={{
                      ...btnPrimary,
                      cursor: !Boolean(baselineLead.current && isDirty(editLeadForm as any, baselineLead.current as any)) ? 'not-allowed' : 'pointer',
                      opacity: !Boolean(baselineLead.current && isDirty(editLeadForm as any, baselineLead.current as any)) ? 0.45 : 1,
                    }}
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
