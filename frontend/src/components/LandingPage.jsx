import React, { useState, useEffect, useRef } from 'react';
import {
  HardHat,
  MapPin,
  ShieldCheck,
  Zap,
  WifiOff,
  Layers,
  ChevronDown,
  ArrowRight,
  CheckCircle2,
  XCircle,
  FileText,
  Clock,
  Eye,
  Lock
} from 'lucide-react';
import './LandingPage.css';

/**
 * Mandatory Tagline Reveal Component (Skill Part B11)
 * Minimum two lines of text. Each word activates from subtle opacity (28%)
 * to 100% full color sequentially as it crosses the viewport trigger line.
 */
function TaglineReveal() {
  const containerRef = useRef(null);
  const [activeCount, setActiveCount] = useState(0);

  const textLines = [
    "Every defect anchored to the exact architectural coordinate.",
    "Verified in the field and closed with executive authority."
  ];

  const words = textLines.join(" ").split(" ");

  useEffect(() => {
    // Check for prefers-reduced-motion
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setActiveCount(words.length);
      return;
    }

    const handleScroll = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const windowHeight = window.innerHeight;

      // Calculate progress between entering from bottom and reaching upper third
      const start = windowHeight * 0.9;
      const end = windowHeight * 0.35;
      const progress = Math.min(Math.max((start - rect.top) / (start - end), 0), 1);

      const targetCount = Math.floor(progress * words.length);
      setActiveCount(targetCount);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, [words.length]);

  return (
    <section className="lp-section lp-tagline-section" ref={containerRef}>
      <div className="lp-container">
        <div className="lp-tagline-box">
          <p className="heading-3">
            {words.map((word, i) => (
              <span
                key={i}
                className={`lp-tagline-word ${i <= activeCount ? 'is-active' : ''}`}
              >
                {word}
              </span>
            ))}
          </p>
        </div>
      </div>
    </section>
  );
}

/**
 * Interactive Architectural Drawing Preview Card
 * Displays an SVG blueprint with coordinate grid and live trade pins.
 */
function BlueprintHeroMockup({ onLaunch }) {
  const [activePin, setActivePin] = useState('pin-1');

  const pins = [
    { id: 'pin-1', code: 'EL', num: '#102', x: 24, y: 34, trade: 'Electrical', title: 'Conduit junction unsealed', grid: 'A1 · Elec. Room 102', status: 'Pending Review', color: '#D97706' },
    { id: 'pin-2', code: 'MP', num: '#204', x: 60, y: 56, trade: 'Mechanical', title: 'HVAC damper missing actuator', grid: 'B2 · Elevator Core', status: 'In Progress', color: '#0284C7' },
    { id: 'pin-3', code: 'AC', num: '#109', x: 78, y: 28, trade: 'Architectural', title: 'Fire door closer clearance', grid: 'C1 · Office Suite A', status: 'Open', color: '#4F46E5' },
    { id: 'pin-4', code: 'FP', num: '#088', x: 38, y: 74, trade: 'Fire Protection', title: 'Sprinkler head obstruction', grid: 'A2 · Mech. Shaft', status: 'Resolved', color: '#16A34A' }
  ];

  const selectedPin = pins.find((p) => p.id === activePin) || pins[0];

  return (
    <div className="lp-hero__card">
      <div className="lp-hero__card-topbar">
        <div className="lp-hero__sheet-meta">
          <span className="lp-hero__sheet-badge">SHEET A-101</span>
          <span className="lp-hero__sheet-title caption-1">
            Level 01 Architectural Floor Plan · Rev 2
          </span>
        </div>
        <button
          type="button"
          onClick={onLaunch}
          className="btn-secondary button-sm"
          style={{ height: '30px', padding: '0 12px' }}
        >
          Open in Canvas
        </button>
      </div>

      <div className="lp-hero__card-viewport">
        {/* CAD Blueprint SVG Layout */}
        <svg
          className="lp-blueprint-svg"
          viewBox="0 0 1000 500"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Exterior Structural Walls */}
          <rect x="60" y="40" width="880" height="420" stroke="#8C8270" strokeWidth="4" />

          {/* Interior Partitions */}
          <line x1="360" y1="40" x2="360" y2="460" stroke="#A89E8C" strokeWidth="2.5" />
          <line x1="680" y1="40" x2="680" y2="460" stroke="#A89E8C" strokeWidth="2.5" />
          <line x1="60" y1="250" x2="360" y2="250" stroke="#A89E8C" strokeWidth="2" strokeDasharray="6 4" />
          <line x1="680" y1="220" x2="940" y2="220" stroke="#A89E8C" strokeWidth="2.5" />

          {/* Core Elevator & Mechanical Shafts */}
          <rect x="420" y="160" width="200" height="180" stroke="#78716C" strokeWidth="3" fill="#E2DCCF" fillOpacity="0.4" />
          <line x1="420" y1="160" x2="620" y2="340" stroke="#78716C" strokeWidth="1" strokeDasharray="4 4" />
          <line x1="620" y1="160" x2="420" y2="340" stroke="#78716C" strokeWidth="1" strokeDasharray="4 4" />

          {/* Architectural Room Identification Labels */}
          <text x="210" y="150" fill="#71717A" fontSize="13" fontWeight="600" textAnchor="middle" fontFamily="sans-serif">
            ELECTRICAL ROOM 102
          </text>
          <text x="210" y="360" fill="#71717A" fontSize="13" fontWeight="600" textAnchor="middle" fontFamily="sans-serif">
            MECHANICAL SHAFT
          </text>
          <text x="520" y="255" fill="#71717A" fontSize="14" fontWeight="700" textAnchor="middle" fontFamily="sans-serif">
            ELEVATOR CORE
          </text>
          <text x="810" y="140" fill="#71717A" fontSize="13" fontWeight="600" textAnchor="middle" fontFamily="sans-serif">
            OFFICE SUITE A
          </text>
          <text x="810" y="340" fill="#71717A" fontSize="13" fontWeight="600" textAnchor="middle" fontFamily="sans-serif">
            MAIN CONCOURSE
          </text>

          {/* Coordinate Column Callouts */}
          <circle cx="60" cy="40" r="12" fill="#FFFFFF" stroke="#8C8270" strokeWidth="1.5" />
          <text x="60" y="44" fill="#18181B" fontSize="10" fontWeight="700" textAnchor="middle">A1</text>
          <circle cx="360" cy="40" r="12" fill="#FFFFFF" stroke="#8C8270" strokeWidth="1.5" />
          <text x="360" y="44" fill="#18181B" fontSize="10" fontWeight="700" textAnchor="middle">B1</text>
          <circle cx="680" cy="40" r="12" fill="#FFFFFF" stroke="#8C8270" strokeWidth="1.5" />
          <text x="680" y="44" fill="#18181B" fontSize="10" fontWeight="700" textAnchor="middle">C1</text>
          <circle cx="940" cy="40" r="12" fill="#FFFFFF" stroke="#8C8270" strokeWidth="1.5" />
          <text x="940" y="44" fill="#18181B" fontSize="10" fontWeight="700" textAnchor="middle">D1</text>
        </svg>

        {/* Live Vector Pins */}
        {pins.map((pin) => {
          const isSelected = activePin === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onClick={() => setActivePin(pin.id)}
              className={`lp-pin${isSelected ? ' is-selected' : ''}`}
              style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
              aria-label={`Inspect ${pin.trade} pin ${pin.num}: ${pin.title}`}
              aria-pressed={isSelected}
            >
              <span
                className="lp-pin__badge"
                style={{
                  backgroundColor: pin.color,
                  boxShadow: isSelected ? '0 0 0 4px rgba(217, 119, 6, 0.28)' : '0 2px 6px rgba(24, 24, 27, 0.22)'
                }}
              >
                {pin.code}
              </span>
              <span className="lp-pin__needle" style={{ backgroundColor: pin.color }} />
            </button>
          );
        })}

        {/* Active Inspection Detail Card (anchored inside viewport, never clips on mobile) */}
        <div className="lp-pin-inspector" role="status" aria-live="polite">
          <div className="lp-pin-inspector__head">
            <span className="lp-pin-inspector__trade" style={{ color: selectedPin.color }}>
              {selectedPin.trade} · {selectedPin.num}
            </span>
            <span className="lp-pin-inspector__status">{selectedPin.status}</span>
          </div>
          <p className="lp-pin-inspector__title">{selectedPin.title}</p>
          <span className="lp-pin-inspector__grid">{selectedPin.grid}</span>
        </div>
      </div>

      {/* Quick Pin Strip for Touch / Keyboard Inspection */}
      <div className="lp-hero__card-foot">
        {pins.map((pin) => {
          const isSelected = activePin === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onClick={() => setActivePin(pin.id)}
              className={`lp-pin-chip${isSelected ? ' is-active' : ''}`}
            >
              <span className="lp-pin-chip__dot" style={{ backgroundColor: pin.color }} />
              <span className="lp-pin-chip__code">{pin.code} {pin.num}</span>
              <span className="lp-pin-chip__label">{pin.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Main LandingPage Component
 */
export default function LandingPage({ onLaunchWorkspace, onOpenLogin, onLegalPage }) {
  const [openFaq, setOpenFaq] = useState(0);

  const faqs = [
    {
      q: "How does PunchList Pro handle offline work inside concrete or underground cores?",
      a: "The platform caches drawing sheets and active defect records locally in IndexedDB. Field superintendents can drop pins, attach photo records, and review architectural plans completely offline. When cellular signal is regained, queued edits synchronize automatically with verified conflict resolution."
    },
    {
      q: "What prevents subcontractors from prematurely closing defect items?",
      a: "The platform enforces strict role based state transitions. Specialty subcontractors can only mark defects as In Progress or submit remediation evidence for Contractor Review. Only General Contractors and Facility Administrators have permission to approve remediation and close pins."
    },
    {
      q: "Which architectural drawing and blueprint file formats are supported?",
      a: "PunchList Pro natively renders multi page vector and raster PDFs, CAD sheet exports, and standard drawing imagery (PNG, JPEG, WebP) with canvas level hardware acceleration for fast panning and zooming."
    },
    {
      q: "Can field teams operate on tablets under bright sunlight?",
      a: "Yes. The UI uses high contrast warm drafting surfaces, heavy touch targets (minimum 38px/44px), distinct trade color tags, and tabular numerals designed specifically for outdoor tablet legibility on active job sites."
    },
    {
      q: "How are new subcontractors and field inspectors provisioned?",
      a: "Authorized administrators generate cryptographically secure, single use invitation links. Subcontractors set their credentials through an onboarding flow and land directly inside their assigned project scope without open public registration."
    },
    {
      q: "Can audit reports and punch logs be exported for owner handoff?",
      a: "Yes. Every defect change, timestamp, field photo, and comment is immutably logged in the database and can be exported as structured PDF turnover packages for facility owners."
    },
    {
      q: "Does the platform require specialized hardware or mobile app store installations?",
      a: "No. PunchList Pro is built as a responsive progressive web application running in any modern browser on iPad, Android tablets, and desktop workstations without MDM barriers."
    },
    {
      q: "How does vector coordinate anchoring differ from standard image pin dropping?",
      a: "Standard tools place pins using container pixel offsets that drift whenever screens resize or zoom levels change. PunchList Pro calculates normalized coordinate percentages against the architectural drawing canvas, permanently locking pins to structural columns."
    }
  ];

  return (
    <div className="lp-page">
      {/* ── Floating Navigation Bar (B7) ───────────────────────────── */}
      <header className="lp-nav-wrap">
        <nav className="lp-nav">
          <a href="#" className="lp-nav__brand">
            <span className="lp-nav__logo">
              <HardHat size={16} />
            </span>
            <span className="lp-nav__title">PunchList Pro</span>
          </a>

          <ul className="lp-nav__links">
            <li><a href="#features" className="lp-nav__link title-4">Features</a></li>
            <li><a href="#how-it-works" className="lp-nav__link title-4">How It Works</a></li>
            <li><a href="#governance" className="lp-nav__link title-4">Governance</a></li>
            <li><a href="#faq" className="lp-nav__link title-4">FAQ</a></li>
          </ul>

          <div className="lp-nav__actions">
            <button
              onClick={onOpenLogin}
              className="btn-secondary button-sm"
            >
              Sign In
            </button>
            <button
              onClick={onLaunchWorkspace}
              className="btn-primary button-sm"
            >
              Launch Demo
            </button>
          </div>
        </nav>
      </header>

      <main>
        {/* ── Section 1: Hero Section ───────────────────────────────── */}
        <section className="lp-hero">
          <div className="lp-container">
            <h1 className="heading-1 lp-hero__title">
              Defect tracking anchored to architectural drawings for construction teams
            </h1>

            <p className="body-1 lp-hero__subtitle">
              Replace coordinate drift, lost emails, and unverified fixes with vector pin annotations, instant field synchronization, and strict multi-tier closeout governance.
            </p>

            <div className="lp-hero__actions">
              <button
                type="button"
                onClick={onLaunchWorkspace}
                className="btn-primary button-md"
              >
                Launch Field Workspace
                <ArrowRight size={18} />
              </button>
              <button
                type="button"
                onClick={onOpenLogin}
                className="btn-secondary button-md"
              >
                Sign In to Project
              </button>
            </div>

            <p className="caption-1 lp-hero__proof-line">
              <ShieldCheck size={16} style={{ color: '#16A34A', flexShrink: 0 }} />
              <span>Pin-to-blueprint defect tracking, photo verification, and role-based closeout.</span>
            </p>

            {/* Interactive Drawing Stage Mockup */}
            <BlueprintHeroMockup onLaunch={onLaunchWorkspace} />
          </div>
        </section>

        {/* ── Section 3: Mandatory Tagline Reveal (B11) ───────────────── */}
        <TaglineReveal />

        {/* ── Section 4: Problem to Solution ─────────────────────────── */}
        <section className="lp-section" id="features">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2 className="heading-2" style={{ color: '#18181B' }}>
                Engineered for active jobsites, not generic spreadsheets
              </h2>
            </div>

            <div className="lp-matrix-grid">
              {/* Legacy Workflow */}
              <div className="lp-matrix-card lp-matrix-card--negative">
                <div className="lp-matrix-head">
                  <XCircle size={18} style={{ color: '#DC2626', flexShrink: 0 }} />
                  <span className="title-2" style={{ color: '#18181B', fontWeight: 600 }}>
                    Paper plans &amp; email threads
                  </span>
                </div>
                <ul className="lp-matrix-list">
                  <li className="lp-matrix-item">
                    <XCircle size={15} className="lp-matrix-item__icon" style={{ color: '#DC2626' }} />
                    <span>Markup pins shift whenever drawings are zoomed or re-exported</span>
                  </li>
                  <li className="lp-matrix-item">
                    <XCircle size={15} className="lp-matrix-item__icon" style={{ color: '#DC2626' }} />
                    <span>Subcontractors mark work complete without GC inspection</span>
                  </li>
                  <li className="lp-matrix-item">
                    <XCircle size={15} className="lp-matrix-item__icon" style={{ color: '#DC2626' }} />
                    <span>Spotty basement signal drops field notes and photos</span>
                  </li>
                  <li className="lp-matrix-item">
                    <XCircle size={15} className="lp-matrix-item__icon" style={{ color: '#DC2626' }} />
                    <span>Fragmented spreadsheets stall closeout and owner handoff</span>
                  </li>
                </ul>
              </div>

              {/* PunchList Pro Standard */}
              <div className="lp-matrix-card lp-matrix-card--positive">
                <div className="lp-matrix-head">
                  <CheckCircle2 size={18} style={{ color: '#B45309', flexShrink: 0 }} />
                  <span className="title-2" style={{ color: '#18181B', fontWeight: 600 }}>
                    The PunchList Pro standard
                  </span>
                </div>
                <ul className="lp-matrix-list">
                  <li className="lp-matrix-item">
                    <CheckCircle2 size={15} className="lp-matrix-item__icon" style={{ color: '#16A34A' }} />
                    <span>Pins stay locked to exact building &amp; floor coordinates at any zoom</span>
                  </li>
                  <li className="lp-matrix-item">
                    <CheckCircle2 size={15} className="lp-matrix-item__icon" style={{ color: '#16A34A' }} />
                    <span>Four-tier approval flow separates trade repair from final sign-off</span>
                  </li>
                  <li className="lp-matrix-item">
                    <CheckCircle2 size={15} className="lp-matrix-item__icon" style={{ color: '#16A34A' }} />
                    <span>Offline IndexedDB cache queues edits until signal returns</span>
                  </li>
                  <li className="lp-matrix-item">
                    <CheckCircle2 size={15} className="lp-matrix-item__icon" style={{ color: '#16A34A' }} />
                    <span>Every status change, photo, and PDF export is sealed in the audit log</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 5: Outcome-Driven Benefits ──────────────────────── */}
        <section className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2 className="heading-2" style={{ color: '#18181B' }}>
                Every capability built for verifiable turnover
              </h2>
            </div>

            <div className="lp-spec-sheet">
              <div className="lp-spec-cell">
                <div className="lp-spec-cell__head">
                  <div className="lp-benefit-card__icon">
                    <MapPin size={18} />
                  </div>
                  <h3 className="title-1" style={{ fontWeight: 600 }}>Zero coordinate drift</h3>
                </div>
                <p className="lp-spec-cell__body">
                  Pins anchor to normalized blueprint coordinates rather than screen pixels, staying exact across every zoom level and device.
                </p>
              </div>

              <div className="lp-spec-cell">
                <div className="lp-spec-cell__head">
                  <div className="lp-benefit-card__icon">
                    <ShieldCheck size={18} />
                  </div>
                  <h3 className="title-1" style={{ fontWeight: 600 }}>Enforced closeout authority</h3>
                </div>
                <p className="lp-spec-cell__body">
                  Trade subcontractors submit repair proof while only general contractors and facility admins hold final sign-off authority.
                </p>
              </div>

              <div className="lp-spec-cell">
                <div className="lp-spec-cell__head">
                  <div className="lp-benefit-card__icon">
                    <Zap size={18} />
                  </div>
                  <h3 className="title-1" style={{ fontWeight: 600 }}>Live project synchronization</h3>
                </div>
                <p className="lp-spec-cell__body">
                  Shared drawing packages, pin statuses, and inspection photos stay consistent across field tablets and facility offices.
                </p>
              </div>

              <div className="lp-spec-cell">
                <div className="lp-spec-cell__head">
                  <div className="lp-benefit-card__icon">
                    <WifiOff size={18} />
                  </div>
                  <h3 className="title-1" style={{ fontWeight: 600 }}>Offline core resilience</h3>
                </div>
                <p className="lp-spec-cell__body">
                  IndexedDB caches active sheets locally and queues field edits inside concrete cores until connectivity resumes.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 6: How It Works (3 Steps) ──────────────────────── */}
        <section className="lp-section" id="how-it-works">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2 className="heading-2" style={{ color: '#18181B' }}>
                From blueprint upload to executive turnover
              </h2>
            </div>

            <div className="lp-steps-grid">
              <div className="lp-step-card">
                <span className="lp-step-card__num">01</span>
                <h3 className="title-1" style={{ fontWeight: 600 }}>Upload &amp; classify drawings</h3>
                <p className="lp-step-card__body">
                  Import PDF or image floor plans mapped directly to your campus buildings and floor levels.
                </p>
              </div>

              <div className="lp-step-card">
                <span className="lp-step-card__num">02</span>
                <h3 className="title-1" style={{ fontWeight: 600 }}>Drop coordinate-locked pins</h3>
                <p className="lp-step-card__body">
                  Zoom into any room, place a trade-stamped pin, set priority and deadline, and assign the subcontractor.
                </p>
              </div>

              <div className="lp-step-card">
                <span className="lp-step-card__num">03</span>
                <h3 className="title-1" style={{ fontWeight: 600 }}>Verify &amp; export closeout</h3>
                <p className="lp-step-card__body">
                  Review repair photos, seal the audit trail, and export annotated blueprint PDFs or CSV logs.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 7: Governance State Machine ────────────────────── */}
        <section className="lp-section" id="governance">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2 className="heading-2" style={{ color: '#18181B' }}>
                Rigorous four-tier lifecycle protection
              </h2>
              <p className="body-2" style={{ color: '#52525B', marginTop: '10px' }}>
                Subcontractors cannot close their own punch items. Every transition requires formal field verification.
              </p>
            </div>

            <div className="lp-governance-box">
              <div className="lp-state-flow">
                <div className="lp-state-step">
                  <span className="lp-state-step__badge" style={{ color: '#0284C7', backgroundColor: '#E0F2FE' }}>01 · Open</span>
                  <p className="title-3" style={{ margin: '8px 0 4px', color: '#18181B' }}>Inspector / GC drops pin</p>
                  <span className="caption-5" style={{ color: '#52525B' }}>Anchored to sheet coordinate</span>
                </div>

                <div className="lp-state-step">
                  <span className="lp-state-step__badge" style={{ color: '#B45309', backgroundColor: '#FEF3C7' }}>02 · In Progress</span>
                  <p className="title-3" style={{ margin: '8px 0 4px', color: '#18181B' }}>Trade initiates repair</p>
                  <span className="caption-5" style={{ color: '#52525B' }}>Subcontractor uploads proof</span>
                </div>

                <div className="lp-state-step">
                  <span className="lp-state-step__badge" style={{ color: '#6D28D9', backgroundColor: '#EDE9FE' }}>03 · GC Review</span>
                  <p className="title-3" style={{ margin: '8px 0 4px', color: '#18181B' }}>Superintendent verifies fix</p>
                  <span className="caption-5" style={{ color: '#52525B' }}>Approves or returns item</span>
                </div>

                <div className="lp-state-step">
                  <span className="lp-state-step__badge" style={{ color: '#15803D', backgroundColor: '#DCFCE7' }}>04 · Closed</span>
                  <p className="title-3" style={{ margin: '8px 0 4px', color: '#18181B' }}>Admin seals audit log</p>
                  <span className="caption-5" style={{ color: '#52525B' }}>Locked for owner handoff</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 8: FAQ Accordion ───────────────────────────────── */}
        <section className="lp-section" id="faq">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2 className="heading-2" style={{ color: '#18181B' }}>
                Answers for superintendents and project administrators
              </h2>
            </div>

            <div className="lp-faq-list">
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={idx} className={`lp-faq-item${isOpen ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="lp-faq-trigger"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                    >
                      <span className="title-2">{faq.q}</span>
                      <ChevronDown
                        size={18}
                        style={{
                          flexShrink: 0,
                          transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                        }}
                      />
                    </button>
                    {isOpen && (
                      <div className="lp-faq-content">
                        <p className="body-3">{faq.a}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── Section 9: Final CTA ───────────────────────────────────── */}
        <section className="lp-section">
          <div className="lp-container">
            <div className="lp-final-cta">
              <h2 className="heading-2" style={{ color: '#18181B' }}>
                Ready to inspect your next jobsite with vector precision?
              </h2>
              <p className="body-1" style={{ color: '#52525B', maxWidth: '560px' }}>
                Explore the interactive overview immediately or sign in with your project credentials.
              </p>
              <div className="lp-final-cta__actions">
                <button
                  type="button"
                  onClick={onLaunchWorkspace}
                  className="btn-primary button-md"
                >
                  Launch Field Workspace
                  <ArrowRight size={18} />
                </button>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-secondary button-md"
                >
                  Sign In to Project
                </button>
              </div>
              <p className="caption-1" style={{ color: '#71717A' }}>
                Instant browser access. Zero installation required.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* ── Section 10: Semantic Site Footer (B10) ─────────────────── */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer__inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="lp-nav__logo" style={{ width: '24px', height: '24px' }}>
                <HardHat size={14} />
              </span>
              <span className="title-3" style={{ fontWeight: 700 }}>PunchList Pro</span>
              <span className="caption-2" style={{ color: '#71717A', marginLeft: '8px' }}>
                © 2026 Enterprise Construction Field Management
              </span>
            </div>

            <ul className="lp-footer__links">
              <li>
                <button
                  onClick={() => onLegalPage('privacy')}
                  className="lp-footer__link caption-1"
                  style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  onClick={() => onLegalPage('terms')}
                  className="lp-footer__link caption-1"
                  style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Terms and Conditions
                </button>
              </li>
              <li>
                <a
                  href="https://github.com/SdThakur/CMSC-447-Project"
                  target="_blank"
                  rel="noreferrer"
                  className="lp-footer__link caption-1"
                >
                  Repository
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
