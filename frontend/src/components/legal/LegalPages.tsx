import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, FileText, Lock, Mail } from 'lucide-react';

type LegalKind = 'privacy' | 'terms' | 'security';

interface Section {
  title: string;
  body: string[];
}

const LEGAL_CONTENT: Record<
  LegalKind,
  {
    title: string;
    subtitle: string;
    updated: string;
    badge: string;
    Icon: React.ComponentType<{ size?: number }>;
    sections: Section[];
  }
> = {
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Retentio collects, uses, stores, and protects workspace, client, and billing data.',
    updated: 'Last updated: November 30, 2026',
    badge: 'Privacy & Data Protection',
    Icon: Lock,
    sections: [
      {
        title: '1. Information We Collect',
        body: [
          'When you register an agency workspace or use Retentio, we collect account details you provide directly—such as your full name, verified email address, phone number, company name, GST/tax identifiers, and billing settings.',
          'Within your workspace, you store operational records including client/brand profiles, deliverables, tasks, invoices, payment records, expense entries, meeting logs, and prospective lead details. You control all client data added to your workspace.',
        ],
      },
      {
        title: '2. How We Use Information',
        body: [
          'We process your data strictly to operate Retentio: authenticating users via encrypted credentials and OTP verification, generating tax-ready invoices and UPI payment links, delivering transactional email notifications, and powering your client portal.',
          'We do not sell personal or client data, and we never use your private agency or client records to train external machine learning models.',
        ],
      },
      {
        title: '3. Authentication, Verification & Cookies',
        body: [
          'Account sign-up and team member onboarding require email OTP verification so only verified email owners gain workspace access. Passwords are hashed using bcrypt, and API sessions use signed JWT authentication over HTTPS.',
          'Client Portal links use unique cryptographic portal tokens so clients can view only their own deliverables and invoices without exposing any other client or agency information.',
        ],
      },
      {
        title: '4. Data Retention & Deletion',
        body: [
          'Workspace records remain active for as long as your account is active. Administrators may export, update, deactivate, or permanently remove clients, team members, or workspace records directly from the Settings or module interfaces.',
        ],
      },
      {
        title: '5. Contact & Privacy Requests',
        body: [
          'For data access, correction, export, or deletion inquiries, contact our team at hello@retentio.io.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'The terms governing access to and use of the Retentio Client CRM & Operations Platform.',
    updated: 'Last updated: November 30, 2026',
    badge: 'Terms & Conditions',
    Icon: FileText,
    sections: [
      {
        title: '1. Acceptance of Terms',
        body: [
          'By creating an agency workspace, accepting a verified team invitation, or accessing a Retentio client portal, you agree to these Terms of Service and our Privacy Policy.',
        ],
      },
      {
        title: '2. Accounts, Roles & Verified Access',
        body: [
          'Agency administrators are responsible for maintaining accurate company and tax information, assigning appropriate role permissions (Admin, HR, Team Member), and safeguarding login credentials.',
          'Team member accounts require valid email OTP verification prior to creation. Unauthorized sharing of credentials or attempts to access another agency workspace are strictly prohibited.',
        ],
      },
      {
        title: '3. Billing, Invoices & Payment Gateways',
        body: [
          'Retentio provides invoicing, GST calculation helpers, UPI QR generation, and optional Razorpay checkout integrations. You remain solely responsible for verifying tax rates, bank account details, GSTIN/PAN accuracy, and statutory compliance on invoices issued to your clients.',
        ],
      },
      {
        title: '4. Subscription Plans & Availability',
        body: [
          'Paid workspace tiers (Growth, Scale) unlock expanded team seats, CRM pipelines, and automation features according to your active plan. We reserve the right to update service features, limits, or maintenance windows with reasonable notice.',
        ],
      },
      {
        title: '5. Acceptable Use & Limitation of Liability',
        body: [
          'You agree not to use Retentio to transmit spam, malicious payloads, or unlawful content. To the maximum extent permitted by applicable law, Retentio is provided "as is" and is not liable for indirect, incidental, or consequential damages arising from third-party payment or email provider outages.',
        ],
      },
    ],
  },
  security: {
    title: 'Security Architecture',
    subtitle: 'How Retentio protects multi-tenant agency workspaces, client portals, and payment workflows.',
    updated: 'Last updated: November 30, 2026',
    badge: 'Infrastructure & Controls',
    Icon: ShieldCheck,
    sections: [
      {
        title: '1. Multi-Tenant Workspace Isolation',
        body: [
          'Every API query for clients, projects, tasks, invoices, payments, expenses, meetings, leads, and team members is scoped to the authenticated user\'s verified agency workspace ID.',
        ],
      },
      {
        title: '2. Verified Identity & Access Control',
        body: [
          'Agency registration and team member invitations require 6-digit OTP email verification with attempt throttling and expiry enforcement. Fine-grained RBAC permissions restrict access to financial metrics, invoicing, and administrative settings.',
        ],
      },
      {
        title: '3. Transport, Cryptographic & Payment Safety',
        body: [
          'All traffic runs over HTTPS/TLS. Passwords use bcrypt hashing, Razorpay webhook events are verified with constant-time HMAC-SHA256 signatures, and client portal access uses non-guessable cryptographic tokens.',
        ],
      },
      {
        title: '4. Audit Trails & Responsible Disclosure',
        body: [
          'Sensitive workspace actions—such as permanent deletion, billing updates, and permission changes—are logged in the admin Audit Trail. To report a security issue, email hello@retentio.io.',
        ],
      },
    ],
  },
};

export const LegalPage: React.FC<{ kind: LegalKind }> = ({ kind }) => {
  const doc = LEGAL_CONTENT[kind];
  const Icon = doc.Icon;

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${doc.title} — Retentio`;
  }, [doc.title, kind]);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f8fafc',
        color: '#0f172a',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {/* Top Navigation */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          background: 'rgba(255, 255, 255, 0.94)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <div
          style={{
            maxWidth: 960,
            margin: '0 auto',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              textDecoration: 'none',
              color: '#0f172a',
              fontWeight: 800,
            }}
          >
            <img src="/retentio-logo-horizontal.png" alt="Retentio" style={{ height: 24, width: 'auto' }} />
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Link
              to="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 9,
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#334155',
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={13} />
              <span>Back to Home</span>
            </Link>
            <Link
              to="/login"
              style={{
                padding: '7px 14px',
                borderRadius: 9,
                background: '#059639',
                color: '#ffffff',
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Main Legal Content */}
      <main style={{ maxWidth: 820, margin: '0 auto', padding: '40px 20px 72px' }}>
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 20,
            padding: '32px 28px',
            boxShadow: '0 8px 30px rgba(15, 23, 42, 0.04)',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              background: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
              fontSize: 11.5,
              fontWeight: 800,
              marginBottom: 14,
            }}
          >
            <Icon size={13} />
            <span>{doc.badge}</span>
          </div>

          <h1 style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.02em', margin: '0 0 8px', color: '#0f172a' }}>
            {doc.title}
          </h1>
          <p style={{ fontSize: 15, color: '#475569', lineHeight: 1.6, margin: '0 0 8px' }}>{doc.subtitle}</p>
          <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', paddingBottom: 22, borderBottom: '1px solid #e2e8f0' }}>
            {doc.updated}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, marginTop: 26 }}>
            {doc.sections.map((section) => (
              <section key={section.title}>
                <h2 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 8px' }}>
                  {section.title}
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {section.body.map((p, i) => (
                    <p key={i} style={{ fontSize: 14, color: '#334155', lineHeight: 1.7, margin: 0 }}>
                      {p}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* Footer switcher */}
          <div
            style={{
              marginTop: 34,
              paddingTop: 20,
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              fontSize: 12.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <Link to="/privacy-policy" style={{ color: kind === 'privacy' ? '#059639' : '#475569', fontWeight: kind === 'privacy' ? 800 : 600, textDecoration: 'none' }}>
                Privacy Policy
              </Link>
              <Link to="/terms" style={{ color: kind === 'terms' ? '#059639' : '#475569', fontWeight: kind === 'terms' ? 800 : 600, textDecoration: 'none' }}>
                Terms of Service
              </Link>
              <Link to="/security" style={{ color: kind === 'security' ? '#059639' : '#475569', fontWeight: kind === 'security' ? 800 : 600, textDecoration: 'none' }}>
                Security Architecture
              </Link>
            </div>
            <a
              href="mailto:hello@retentio.io"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#475569', textDecoration: 'none', fontWeight: 600 }}
            >
              <Mail size={13} />
              <span>hello@retentio.io</span>
            </a>
          </div>
        </div>
      </main>
    </div>
  );
};

export default LegalPage;
