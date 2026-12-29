import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  CalendarCheck2,
  ChevronDown,
  ChevronRight,
  Clock,
  HeartPulse,
  Home,
  Mail,
  MapPin,
  MessageSquareHeart,
  PhoneCall,
  ShieldCheck,
  Siren,
  Sparkles,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import type { PublicCatalogResponse, PublicDoctorCard, SlotStatus, UserRole } from '../types/roleHospital';
import { LifePulseLogo } from './LifePulseLogo';
import {
  InsurancePortalSection,
  InteractiveHospitalMap,
  LiveQueueTrackerPanel,
  SmartDoctorFinder,
  TreatmentCostEstimator,
  VerifiedReviewsShowcase,
} from './HospitalSmartModules';
import {
  BeforeYouVisitPortal,
  CaregiverVerificationPortal,
  ContactAndCareersSection,
  EmergencyHelpCenter,
  EventsHealthCampsSection,
  FacilitiesGalleryAndKnowledge,
  PreventiveHealthAssessmentTool,
  TransparencyQualitySection,
} from './HospitalEngagementPortals';

export type PublicPageSection =
  | 'home'
  | 'about'
  | 'services'
  | 'doctors'
  | 'appointments'
  | 'campus'
  | 'community'
  | 'contact';

interface HospitalLandingSectionsProps {
  activeSection: Exclude<PublicPageSection, 'home'>;
  initialDepartmentFilter?: string;
  catalog: PublicCatalogResponse | null;
  catalogLoading: boolean;
  siteSettings?: Record<string, string>;
  selectedDoctorId: string;
  selectedDate: string;
  slotList: SlotStatus[];
  slotsLoading: boolean;
  isDayAvailable: boolean;
  onSelectDoctorForPreview: (doctorId: string) => void;
  onChangePreviewDate: (date: string) => void;
  onBookDoctor: (
    doctorId: string,
    date?: string,
    slot?: string,
    symptomsText?: string,
    mode?: 'Online' | 'Offline'
  ) => void;
  onOpenPortalRole: (role: UserRole, mode?: 'login' | 'register') => void;
  onNavigateSection: (section: PublicPageSection, deptId?: string) => void;
}

const FAQS = [
  {
    q: 'How do I book an appointment with a specialist?',
    a: 'Choose a doctor from Smart Doctor Finder or the quick appointment finder, pick an available date and open time slot (Online or Offline where supported), and sign in or create your patient account to confirm your queue token immediately.',
  },
  {
    q: 'Are doctor profiles and availability updated in real time?',
    a: 'Yes. Every physician listed on LifePulse is verified and managed by the Head-Coordinator, and open time slots reflect scheduled working hours, breaks, and existing bookings in our live database to prevent double booking.',
  },
  {
    q: 'What happens if I have an urgent or emergency symptom?',
    a: 'Use the 24/7 Emergency Help Center (108 / 112) immediately without login, or sign in to submit a priority Emergency Care request routed directly to clinical triage.',
  },
  {
    q: 'Can I view my medical records, queue status, and caregiver access?',
    a: 'Yes. Inside your LifePulse Patient Dashboard, you can track your live consultation stage, submit verified reviews after completed visits, manage caregiver & family consent tokens, and review prescriptions.',
  },
  {
    q: 'How do authorized doctors access the Doctor Portal?',
    a: 'Doctor accounts are provisioned solely by the Head-Coordinator using verified Gmail invitations. Doctors activate their account via their invitation link and sign in through the Doctor Portal.',
  },
];

const PATIENT_STORIES = [
  {
    name: 'Kavya Sharma',
    visit: 'Cardiology Consultation',
    accentBg: 'bg-[#E8F4FC] text-[#075B8E] border-[#CBE6F5]',
    quote:
      'Seeing open time slots, live stage updates, and my estimated waiting time before arriving made the hospital visit calm and predictable.',
  },
  {
    name: 'Arjun Menon',
    visit: 'Orthopedic Follow-up',
    accentBg: 'bg-[#E8F4FC] text-[#0D9488] border-[#CBE6F5]',
    quote:
      'Booking took less than two minutes, and my consultation notes and prescription were ready inside my patient dashboard right after the visit.',
  },
  {
    name: 'Meenakshi Iyer',
    visit: 'Pediatrics Visit',
    accentBg: 'bg-[#EBF5FB] text-[#04395E] border-[#CBE6F5]',
    quote:
      'Interactive floor directions, courteous reception staff, and zero confusion about which floor or waiting zone to visit.',
  },
];

const SECTION_HERO_META: Record<
  Exclude<PublicPageSection, 'home'>,
  {
    breadcrumb: string;
    badge: string;
    title: string;
    subtitle: string;
    image: string;
    imageAlt: string;
  }
> = {
  about: {
    breadcrumb: 'About & Quality',
    badge: 'Hospital Governance & Care Quality',
    title: 'Compassionate Clinical Care Backed by Verified Transparency',
    subtitle:
      'Explore LifePulse clinical quality policies, patient rights, infection-control protocols, and verified patient feedback.',
    image: '/src/assets/images/lifepulse_atrium_hero_1797424223786.jpg',
    imageAlt: 'Bright modern LifePulse hospital atrium and clinical reception corridor',
  },
  services: {
    breadcrumb: 'Services, Costs & Insurance',
    badge: 'Departments, Estimates & Cashless Help',
    title: 'Specialized Care, Itemized Cost Estimates & Insurance Support',
    subtitle:
      'Review live department flow, estimate non-guaranteed procedural charges transparently, and verify TPA & cashless documentation.',
    image: '/src/assets/images/lifepulse_diagnostic_ambient_1797424223566.jpg',
    imageAlt: 'LifePulse clinical diagnostic operations and patient care suite',
  },
  doctors: {
    breadcrumb: 'Doctors & Live Queue',
    badge: 'Smart Doctor Finder & Queue Tracker',
    title: 'Find Verified LifePulse Physicians & Track Live Consultation Queues',
    subtitle:
      'Filter specialists by department, experience, language, fee, or Online/Offline mode, view full credentials, and inspect live waiting tokens.',
    image: '/src/assets/images/hospital_care_team_1797067686202.jpg',
    imageAlt: 'LifePulse medical physicians and nursing team',
  },
  appointments: {
    breadcrumb: 'Book Appointments',
    badge: 'Real-Time Slot Reservation',
    title: 'Reserve Your Consultation Slot Without Waiting in Line',
    subtitle:
      'Select any verified physician and consultation date to see open slots in real time, with automatic double-booking protection.',
    image: '/src/assets/images/lifepulse_portal_sanctuary_1797424223756.jpg',
    imageAlt: 'Sunlit LifePulse wellness sanctuary and reception lounge',
  },
  campus: {
    breadcrumb: 'Campus Map & Prep',
    badge: 'Indoor Wayfinding, Visit Prep & Wellness',
    title: 'Navigate Every Floor, Prepare for Tests & Manage Family Consent',
    subtitle:
      'Follow accessible indoor walking routes, download test preparation checklists, check preventive wellness risk, or view caregiver-scoped records.',
    image: '/src/assets/images/hospital_triage_reception_1797067687382.jpg',
    imageAlt: 'Modern LifePulse hospital reception and indoor atrium',
  },
  community: {
    breadcrumb: 'Camps, Gallery & Knowledge',
    badge: 'Health Camps, Campus Facilities & Education',
    title: 'Join Preventive Health Camps & Explore Our Clinical Campus',
    subtitle:
      'Reserve seats in upcoming community screening camps, tour our diagnostic and emergency facilities, and read physician-reviewed health articles.',
    image: '/src/assets/images/clinical_command_suite_1797067686325.jpg',
    imageAlt: 'LifePulse clinical care suite and wellness community workspace',
  },
  contact: {
    breadcrumb: 'Emergency, Contact & Careers',
    badge: '24/7 Emergency Help, Enquiries & Recruitment',
    title: 'Immediate Emergency Helplines, Enquiries, Grievances & Careers',
    subtitle:
      'Access 108/112 emergency triage numbers without login, submit department enquiries or grievances, or apply to open clinical roles.',
    image: '/src/assets/images/lifepulse_atrium_hero_1797424223786.jpg',
    imageAlt: 'Sunlit glass atrium at LifePulse Medical Campus',
  },
};

export const HospitalLandingSections: React.FC<HospitalLandingSectionsProps> = ({
  activeSection,
  initialDepartmentFilter,
  catalog,
  catalogLoading,
  siteSettings = {},
  selectedDoctorId,
  selectedDate,
  slotList,
  slotsLoading,
  isDayAvailable,
  onSelectDoctorForPreview,
  onChangePreviewDate,
  onBookDoctor,
  onOpenPortalRole,
  onNavigateSection,
}) => {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [bookingMode, setBookingMode] = useState<'Offline' | 'Online'>('Offline');

  useEffect(() => {
    setOpenFaqIndex(0);
  }, [activeSection]);

  const departments = catalog?.departments ?? [];
  const doctors = catalog?.doctors ?? [];

  const previewDoctor: PublicDoctorCard | undefined = useMemo(
    () => doctors.find((d) => d.doctor_id === selectedDoctorId) ?? doctors[0],
    [doctors, selectedDoctorId]
  );

  const heroMeta = SECTION_HERO_META[activeSection];

  return (
    <div className="flex-1 bg-gradient-to-b from-[#EBF5FB] via-white to-[#EBF5FB] transition-colors dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      {/* Compact Breadcrumb Navigation Bar */}
      <nav
        aria-label="Breadcrumb"
        className="border-b border-[#CBE6F5] bg-white/95 px-6 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <ol className="flex items-center gap-1.5 text-[#4E6980] dark:text-slate-300">
            <li>
              <button
                type="button"
                onClick={() => onNavigateSection('home')}
                className="inline-flex items-center gap-1 font-semibold text-[#075B8E] hover:text-[#075B8E] dark:text-sky-300"
              >
                <Home className="h-3.5 w-3.5" />
                Home
              </button>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            </li>
            <li className="font-semibold text-[#04395E] dark:text-white">{heroMeta.breadcrumb}</li>
          </ol>

          <button
            type="button"
            onClick={() => onNavigateSection('home')}
            className="inline-flex items-center gap-1.5 font-semibold text-[#0D9488] hover:text-[#075B8E] dark:text-sky-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </button>
        </div>
      </nav>

      {/* Section Photographic Hero Banner (Dark Green Overlay) */}
      <section className="relative overflow-hidden bg-[#04395E] text-white">
        <img
          src={heroMeta.image}
          alt={heroMeta.imageAlt}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#04395E]/95 via-[#075B8E]/88 to-[#0D9488]/78"
        />

        <div className="relative mx-auto max-w-7xl px-6 py-10 lg:py-12">
          <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#CBE6F5]">
            <span className="h-px w-5 bg-[#F87171]" aria-hidden="true" />
            {heroMeta.badge}
          </span>
          <div className="mt-3 max-w-3xl space-y-2.5">
            <h1 className="font-display text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
              {heroMeta.title}
            </h1>
            <p className="text-sm leading-relaxed text-[#D5ECF7] sm:text-base">{heroMeta.subtitle}</p>
          </div>
        </div>
      </section>

      {/* ABOUT & TRANSPARENCY SECTION */}
      {activeSection === 'about' && (
        <>
          <section className="py-12 lg:py-14">
            <div className="mx-auto max-w-7xl px-6">
              <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <div className="relative overflow-hidden rounded-3xl border-4 border-white bg-[#E8F4FC] p-1.5 shadow-lg dark:border-slate-800">
                    <img
                      src="/src/assets/images/hospital_care_team_1797067686202.jpg"
                      alt="LifePulse physicians and nursing care team in sunlit hospital corridor"
                      referrerPolicy="no-referrer"
                      className="aspect-16/10 w-full rounded-[20px] object-cover"
                    />
                  </div>
                </div>

                <div className="space-y-5 lg:col-span-6">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                    Our Mission &amp; Care Standard
                  </div>
                  <h2 className="font-display text-balance text-3xl font-bold tracking-tight text-[#04395E] dark:text-white">
                    {siteSettings.hospital_name ? `${siteSettings.hospital_name}` : 'Smart Patient Flow With Warm Clinical Attention'}
                  </h2>
                  <p className="text-sm leading-relaxed text-[#4E6980] sm:text-base dark:text-slate-300">
                    {siteSettings.tagline ||
                      'LifePulse connects experienced medical specialists, transparent appointment scheduling, indoor floor navigation, and responsive clinical triage in one calm environment—helping patients spend less time waiting and more time focused on recovery.'}
                  </p>

                  <div className="grid grid-cols-3 gap-3 pt-2">
                    <div className="rounded-2xl border border-[#CBE6F5] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                      <div className="font-mono text-2xl font-bold text-[#075B8E] tabular-nums dark:text-sky-300">
                        {siteSettings.stat_1_value || (catalog?.stats.active_doctors ?? 0)}
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#4E6980] dark:text-slate-400">
                        {siteSettings.stat_1_label || 'Verified Doctors'}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#CBE6F5] bg-[#E8F4FC] p-4 shadow-xs dark:border-sky-800/60 dark:bg-sky-950/35">
                      <div className="font-mono text-2xl font-bold text-[#0D9488] tabular-nums dark:text-teal-300">
                        {siteSettings.stat_2_value || (catalog?.stats.departments_count ?? 0)}
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#04395E] dark:text-sky-200">
                        {siteSettings.stat_2_label || 'Specialties'}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#CBE6F5] bg-white p-4 shadow-xs dark:border-sky-900/60 dark:bg-sky-950/30">
                      <div className="font-mono text-2xl font-bold text-[#04395E] tabular-nums dark:text-sky-300">
                        {siteSettings.stat_3_value || (catalog?.stats.open_slots_today ?? 0)}
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#0D9488] dark:text-sky-200">
                        {siteSettings.stat_3_label || 'Open Slots Today'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Transparency & Quality Policies (Feature 9) */}
          <section className="border-y border-[#CBE6F5] bg-white/58 py-12 backdrop-blur-[2px] dark:border-slate-800 dark:bg-slate-900/50">
            <div className="mx-auto max-w-7xl px-6">
              <TransparencyQualitySection />
            </div>
          </section>

          {/* Verified Reviews Showcase (Feature 6) */}
          <section className="bg-[#E8F4FC]/48 py-12 backdrop-blur-[1px] dark:bg-slate-950/58">
            <div className="mx-auto max-w-7xl px-6">
              <VerifiedReviewsShowcase />
            </div>
          </section>

          {/* Patient Stories */}
          <section className="bg-[#EBF5FB]/52 py-12 backdrop-blur-[1px] dark:bg-slate-950/62">
            <div className="mx-auto max-w-7xl px-6">
              <div className="mx-auto max-w-2xl text-center">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                  Patient Experience Highlights
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#04395E] dark:text-white">
                  What Families Appreciate About LifePulse
                </h2>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
                {PATIENT_STORIES.map((story) => (
                  <div
                    key={story.name}
                    className="flex flex-col justify-between rounded-2xl border border-[#CBE6F5] bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div
                        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${story.accentBg}`}
                      >
                        <MessageSquareHeart className="h-5 w-5" />
                      </div>
                      <p className="mt-4 text-sm leading-relaxed text-[#4E6980] dark:text-slate-300">
                        &ldquo;{story.quote}&rdquo;
                      </p>
                    </div>
                    <div className="mt-5 border-t border-[#D5ECF7] pt-3 dark:border-slate-800">
                      <div className="text-sm font-semibold text-[#04395E] dark:text-white">{story.name}</div>
                      <div className="text-xs font-medium text-[#0D9488] dark:text-sky-300">{story.visit}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* FAQs */}
          <section className="bg-white/58 py-12 backdrop-blur-[2px] dark:border-slate-800 dark:bg-slate-900/55">
            <div className="mx-auto max-w-4xl px-6">
              <div className="text-center">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-sky-400">
                  Frequently Asked Questions
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#04395E] dark:text-white">
                  Helpful Answers Before Your Visit
                </h2>
              </div>

              <div className="mt-8 space-y-3">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div
                      key={item.q}
                      className="overflow-hidden rounded-2xl border border-[#CBE6F5] bg-[#EBF5FB]/60 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                      >
                        <span className="text-sm font-semibold text-[#04395E] dark:text-white">{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#0D9488] transition-transform duration-200 dark:text-sky-400 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="border-t border-[#D5ECF7] bg-white px-5 py-4 text-xs leading-relaxed text-[#4E6980] dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {/* SERVICES, TREATMENT COST ESTIMATOR & INSURANCE SECTION */}
      {activeSection === 'services' && (
        <>
          <section className="py-12 lg:py-14">
            <div className="mx-auto max-w-7xl px-6">
              <div className="mx-auto max-w-2xl text-center">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                  Clinical Departments &amp; Live Flow
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#04395E] dark:text-white">
                  Specialty Care Across Every Floor
                </h2>
                <p className="mt-2 text-sm text-[#4E6980] dark:text-slate-400">
                  Live department wait estimates and physician availability help you plan your LifePulse visit comfortably.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {catalogLoading && departments.length === 0 ? (
                  <div className="col-span-full rounded-2xl border border-[#CBE6F5] bg-white p-8 text-center text-sm text-[#4E6980] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    Loading active hospital departments...
                  </div>
                ) : (
                  departments.map((dept, index) => (
                    <div
                      key={dept.department_id}
                      className="group rounded-2xl border border-[#CBE6F5] bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0D9488] hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                            index % 2 === 0
                              ? 'border-[#CBE6F5] bg-[#E8F4FC] text-[#075B8E]'
                              : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                          }`}
                        >
                          <HeartPulse className="h-5 w-5" />
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            dept.crowd_level === 'High'
                              ? 'text-[#DC2626] dark:text-red-400'
                              : dept.crowd_level === 'Moderate'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[#0D9488] dark:text-sky-400'
                          }`}
                        >
                          {dept.crowd_level} Flow
                        </span>
                      </div>

                      <h3 className="mt-4 font-display text-lg font-semibold text-[#04395E] dark:text-white">
                        {dept.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#4E6980] tabular-nums dark:text-slate-400">
                        Floor {dept.floor} · {dept.available_doctors} physician(s) on schedule
                      </p>

                      <div className="mt-4 flex items-center justify-between border-t border-[#D5ECF7] pt-3.5 text-xs dark:border-slate-800">
                        <span className="font-medium text-[#4E6980] tabular-nums dark:text-slate-300">
                          Est. Wait:{' '}
                          <strong className="text-[#075B8E] dark:text-sky-300">
                            {dept.estimated_wait_minutes} min
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigateSection('doctors', dept.department_id)}
                          className="font-semibold text-[#0D9488] whitespace-nowrap shrink-0 transition-colors hover:text-[#075B8E] dark:text-sky-400"
                        >
                          View Doctors →
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Feature 4: Treatment Cost Estimator */}
          <section className="border-y border-[#CBE6F5]/80 bg-white/58 py-12 backdrop-blur-[2px] dark:border-slate-800 dark:bg-slate-900/45">
            <div className="mx-auto max-w-7xl px-6">
              <TreatmentCostEstimator />
            </div>
          </section>

          {/* Feature 5: Insurance & Cashless Help */}
          <section className="bg-[#E8F4FC]/48 py-12 backdrop-blur-[1px] dark:bg-slate-950/58">
            <div className="mx-auto max-w-7xl px-6">
              <InsurancePortalSection />
            </div>
          </section>

          {/* Integrated Care Banner */}
          <section className="bg-white/58 py-12 backdrop-blur-[2px] dark:bg-slate-900/45">
            <div className="mx-auto max-w-7xl px-6">
              <div className="grid grid-cols-1 items-center gap-8 rounded-3xl bg-[#04395E] p-6 text-white shadow-lg sm:p-10 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-6">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#7EF0DF]">
                    Our Healthcare Services
                  </div>
                  <h2 className="font-display text-balance text-2xl font-bold text-white sm:text-3xl">
                    Integrated Care From Check-In to Follow-Up
                  </h2>
                  <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                    {[
                      { icon: Stethoscope, label: 'Specialist Consultations' },
                      { icon: Activity, label: 'Smart Crowd Balancing' },
                      { icon: Siren, label: '24/7 Emergency Triage' },
                      { icon: Sparkles, label: 'AI Care Navigation' },
                      { icon: Award, label: 'Digital Prescriptions' },
                      { icon: UserCheck, label: 'Caregiver & Family Access' },
                    ].map((svc) => {
                      const Icon = svc.icon;
                      return (
                        <div
                          key={svc.label}
                          className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-semibold text-white"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D9488] text-[#D5ECF7]">
                            <Icon className="h-4 w-4" />
                          </div>
                          <span>{svc.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
                  <div className="overflow-hidden rounded-2xl border-2 border-white/25 shadow-md">
                    <img
                      src="/src/assets/images/hospital_triage_reception_1797067687382.jpg"
                      alt="Modern LifePulse reception and patient triage desk"
                      referrerPolicy="no-referrer"
                      className="aspect-4/3 h-full w-full object-cover"
                    />
                  </div>
                  <div className="overflow-hidden rounded-2xl border-2 border-white/25 shadow-md">
                    <img
                      src="/src/assets/images/clinical_command_suite_1797067686325.jpg"
                      alt="LifePulse operations and patient flow monitoring center"
                      referrerPolicy="no-referrer"
                      className="aspect-4/3 h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* SMART DOCTOR FINDER & LIVE QUEUE TRACKER SECTION */}
      {activeSection === 'doctors' && (
        <section className="py-12 lg:py-14">
          <div className="mx-auto max-w-7xl space-y-10 px-6">
            {/* Feature 1: Smart Doctor Finder + Profile Modal */}
            <SmartDoctorFinder
              doctors={doctors}
              departments={departments}
              initialDepartmentFilter={initialDepartmentFilter || 'ALL'}
              onBookDoctor={(docId, dt, slot, mode) => onBookDoctor(docId, dt, slot, '', mode)}
            />

            {/* Highlighted Verified Doctors & Live Open Slots Table (Preserved & Restyled) */}
            {doctors.length > 0 && (
              <div className="overflow-hidden rounded-2xl border-2 border-[#0D9488]/35 bg-white shadow-md dark:border-sky-700/60 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#04395E] px-5 py-3.5 text-white">
                  <div className="flex items-center gap-2.5">
                    <Stethoscope className="h-4 w-4 text-[#7EF0DF]" />
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        Verified Hospital Physicians &amp; Live Consultation Slots
                      </h3>
                      <p className="text-[11px] text-[#D5ECF7]">
                        Compare specialties, live availability, consultation modes, fees, and book an open time slot
                      </p>
                    </div>
                  </div>
                  <span className="rounded-lg bg-white/15 px-3 py-1 font-mono text-xs font-semibold tabular-nums text-white">
                    {doctors.length} Active Physician{doctors.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#CBE6F5] bg-[#E8F4FC] text-[11px] font-bold uppercase tracking-wide text-[#04395E] dark:border-slate-800 dark:bg-slate-800/90 dark:text-sky-300">
                        <th className="px-4 py-3">Doctor &amp; Credentials</th>
                        <th className="px-4 py-3">Specialty &amp; Dept</th>
                        <th className="px-4 py-3">Status &amp; Modes</th>
                        <th className="px-4 py-3 text-right">Experience</th>
                        <th className="px-4 py-3 text-right">Fee</th>
                        <th className="px-4 py-3">Open Slots ({doctors[0]?.available_date || 'Next'})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5ECF7] dark:divide-slate-800">
                      {doctors.map((doc) => (
                        <tr
                          key={`table-${doc.doctor_id}`}
                          className="transition-colors hover:bg-[#EBF5FB] dark:hover:bg-slate-800/50"
                        >
                          <td className="px-4 py-3.5 align-middle">
                            <div className="flex items-center gap-3">
                              <img
                                src={doc.photo_url}
                                alt={doc.full_name}
                                referrerPolicy="no-referrer"
                                className="h-10 w-10 shrink-0 rounded-xl border border-[#CBE6F5] object-cover object-top shadow-xs dark:border-slate-700"
                              />
                              <div>
                                <div className="font-display text-sm font-bold text-[#04395E] dark:text-white whitespace-nowrap">
                                  {doc.full_name}
                                </div>
                                <div className="text-[11px] text-[#4E6980] dark:text-slate-400">
                                  {doc.qualifications || 'MD'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            <div className="font-semibold text-[#075B8E] dark:text-sky-400">{doc.specialty}</div>
                            <div className="text-[11px] text-[#4E6980] dark:text-slate-400">{doc.department_name}</div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            <div
                              className={`whitespace-nowrap text-xs font-semibold ${
                                doc.status === 'Available'
                                  ? 'text-[#0D9488] dark:text-sky-400'
                                  : doc.status === 'Off Shift'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-[#DC2626] dark:text-red-400'
                              }`}
                            >
                              {doc.status}
                            </div>
                            <div className="text-[11px] text-[#4E6980] dark:text-slate-400">
                              {doc.consultation_modes || 'Online, Offline'}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right align-middle font-mono font-semibold text-[#04395E] tabular-nums dark:text-slate-200 whitespace-nowrap">
                            {doc.experience_years} yrs
                          </td>
                          <td className="px-4 py-3.5 text-right align-middle font-mono font-bold text-[#075B8E] tabular-nums dark:text-sky-300">
                            ${doc.consultation_fee}
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            {doc.available_slots.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {doc.available_slots.slice(0, 4).map((slot) => (
                                  <button
                                    key={slot}
                                    type="button"
                                    onClick={() => onBookDoctor(doc.doctor_id, doc.available_date, slot)}
                                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-2.5 py-1 font-mono text-[11px] font-bold text-[#04395E] tabular-nums transition-colors hover:bg-[#075B8E] hover:text-white dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                                  >
                                    {slot}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onBookDoctor(doc.doctor_id, doc.available_date)}
                                className="rounded-lg bg-[#075B8E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#04395E]"
                              >
                                Check Dates
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Feature 3: Live Appointment & Queue Tracker */}
            <LiveQueueTrackerPanel />
          </div>
        </section>
      )}

      {/* APPOINTMENTS SECTION */}
      {activeSection === 'appointments' && (
        <section className="py-12 lg:py-14">
          <div className="mx-auto max-w-7xl px-6 space-y-10">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                  Easy Appointment Booking
                </div>
                <h2 className="font-display text-balance text-3xl font-bold tracking-tight text-[#04395E] dark:text-white">
                  Check Open Time Slots Before You Sign In
                </h2>
                <p className="text-sm leading-relaxed text-[#4E6980] dark:text-slate-400">
                  Pick any verified LifePulse physician, preferred date, and consultation mode (In-Clinic or Online Video) to view real-time availability. Click an open slot to reserve it right inside the Patient Portal.
                </p>

                <div className="space-y-3 pt-1">
                  {[
                    'Select specialist, consultation date & mode (Offline or Online)',
                    'Pick an open slot (breaks & booked slots stay locked automatically)',
                    'Receive an instant queue token & live stage wait tracking',
                  ].map((step, index) => (
                    <div
                      key={step}
                      className="flex items-center gap-3 rounded-xl border border-[#CBE6F5] bg-white px-4 py-3 text-xs font-semibold text-[#04395E] shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white ${
                          index === 1 ? 'bg-[#0D9488]' : 'bg-[#075B8E]'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-[#CBE6F5] bg-white p-6 shadow-md lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                      Select Doctor
                    </label>
                    <select
                      value={previewDoctor?.doctor_id || ''}
                      onChange={(e) => onSelectDoctorForPreview(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-2.5 text-sm font-medium text-[#04395E] focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {doctors.map((d) => (
                        <option key={d.doctor_id} value={d.doctor_id}>
                          {d.full_name} — {d.department_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                      Consultation Mode
                    </label>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-[#E8F4FC] p-1 dark:bg-slate-800">
                      {(['Offline', 'Online'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setBookingMode(m)}
                          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                            bookingMode === m
                              ? 'bg-[#075B8E] text-white'
                              : 'text-[#4E6980] hover:text-[#04395E] dark:text-slate-300'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                    Preferred Date
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    min={(() => {
                      const now = new Date();
                      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    })()}
                    onChange={(e) => onChangePreviewDate(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-2.5 text-sm font-medium text-[#04395E] tabular-nums focus:border-[#0D9488] focus:outline-none sm:w-64 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-white">
                      Live Slot Schedule {previewDoctor ? `· ${previewDoctor.full_name}` : ''}
                    </span>
                    {slotsLoading && (
                      <span className="text-[#0D9488] dark:text-sky-400">Checking live availability...</span>
                    )}
                  </div>

                  {!isDayAvailable ? (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                      The selected physician is not scheduled on {selectedDate}. Please try another day.
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                      {slotList.map((slot) => (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available || !previewDoctor}
                          onClick={() =>
                            previewDoctor &&
                            onBookDoctor(previewDoctor.doctor_id, selectedDate, slot.time, '', bookingMode)
                          }
                          className={`rounded-xl border px-2 py-2.5 text-center font-mono text-xs font-semibold tabular-nums transition-all ${
                            slot.available
                              ? 'border-[#CBE6F5] bg-[#E8F4FC] text-[#04395E] hover:bg-[#075B8E] hover:text-white dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                              : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-600'
                          }`}
                        >
                          <div>{slot.time}</div>
                          <div className="mt-0.5 font-sans text-[10px] font-normal">
                            {slot.available ? 'Open' : slot.reason || 'Booked'}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <LiveQueueTrackerPanel />
          </div>
        </section>
      )}

      {/* CAMPUS MAP, BEFORE YOU VISIT, WELLNESS RISK & CAREGIVER PORTAL SECTION */}
      {activeSection === 'campus' && (
        <div className="space-y-12 py-12 lg:py-14">
          <section className="mx-auto max-w-7xl px-6">
            <InteractiveHospitalMap />
          </section>

          <section className="border-y border-[#CBE6F5]/80 bg-white/58 py-12 backdrop-blur-[2px] dark:border-slate-800 dark:bg-slate-900/45">
            <div className="mx-auto max-w-7xl px-6">
              <BeforeYouVisitPortal />
            </div>
          </section>

          <section className="mx-auto max-w-7xl px-6">
            <PreventiveHealthAssessmentTool />
          </section>

          <section className="border-t border-[#CBE6F5]/80 bg-[#E8F4FC]/48 py-12 backdrop-blur-[1px] dark:border-slate-800 dark:bg-slate-950">
            <div className="mx-auto max-w-7xl px-6">
              <CaregiverVerificationPortal />
            </div>
          </section>
        </div>
      )}

      {/* EVENTS, FACILITIES GALLERY & KNOWLEDGE CENTER SECTION */}
      {activeSection === 'community' && (
        <div className="space-y-12 py-12 lg:py-14">
          <section className="mx-auto max-w-7xl px-6">
            <EventsHealthCampsSection />
          </section>

          <section className="border-t border-[#CBE6F5]/80 bg-white/58 py-12 backdrop-blur-[2px] dark:border-slate-800 dark:bg-slate-900/40">
            <div className="mx-auto max-w-7xl px-6">
              <FacilitiesGalleryAndKnowledge />
            </div>
          </section>
        </div>
      )}

      {/* CONTACT, EMERGENCY HELP CENTER, GRIEVANCE & CAREERS SECTION */}
      {activeSection === 'contact' && (
        <section className="py-12 lg:py-14">
          <div className="mx-auto max-w-7xl space-y-10 px-6">
            <EmergencyHelpCenter
              onOpenMap={() => onNavigateSection('campus')}
              siteSettings={siteSettings}
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl border-2 border-red-400/60 bg-red-700 p-8 text-white shadow-md lg:col-span-6">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-red-100">
                    <Siren className="h-4 w-4 text-white" />
                    <span>24/7 Emergency Triage &amp; Trauma Desk</span>
                  </div>
                  <h2 className="mt-4 font-display text-balance text-2xl font-bold sm:text-3xl">
                    Immediate Clinical Assistance When Every Minute Matters
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-red-50">
                    {siteSettings.emergency_note ||
                      'Patients with urgent symptoms should call the emergency helpline immediately or submit a priority emergency request directly from the Patient Portal.'}
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/25 bg-red-900/45 p-4">
                    <div className="text-xs text-red-100">Emergency Helpline</div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-lg font-bold tabular-nums">
                      <PhoneCall className="h-4 w-4 text-white" />
                      {siteSettings.emergency_phone || 'Not configured yet'}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/25 bg-red-900/45 p-4">
                    <div className="text-xs text-red-100">Emergency Desk Location</div>
                    <div className="mt-1 text-sm font-semibold">
                      {siteSettings.emergency_location || 'Set in Admin Portal → Site Info'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl border border-[#CBE6F5] bg-white p-8 shadow-xs lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                    Campus &amp; Reception
                  </div>
                  <h2 className="mt-2 font-display text-balance text-2xl font-bold text-[#04395E] dark:text-white">
                    {siteSettings.hospital_name || 'LifePulse Medical Campus'}
                  </h2>
                  <div className="mt-5 space-y-4 text-sm text-[#4E6980] dark:text-slate-300">
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
                      <span>{siteSettings.contact_address || 'Address can be added in Admin Portal → Site Info & Stats.'}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <PhoneCall className="h-4 w-4 shrink-0 text-[#075B8E]" />
                      <span className="font-mono">{siteSettings.ambulance_phone || siteSettings.emergency_phone || 'Phone can be added in Admin Portal.'}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Mail className="h-4 w-4 shrink-0 text-[#0D9488]" />
                      <span>{siteSettings.contact_email || 'care@lifepulse-hospital.org'}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap gap-3 border-t border-[#D5ECF7] pt-5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenPortalRole('patient', 'login')}
                    className="rounded-xl bg-[#075B8E] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#04395E]"
                  >
                    Open Patient Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortalRole('doctor')}
                    className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-4 py-2.5 text-xs font-semibold text-[#04395E] transition-colors hover:bg-[#D5ECF7] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                  >
                    Doctor Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortalRole('admin')}
                    className="rounded-xl border border-[#CBE6F5] bg-white px-4 py-2.5 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F4FC] dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-300"
                  >
                    Head-Coordinator
                  </button>
                </div>
              </div>
            </div>

            <ContactAndCareersSection departments={departments} />
          </div>
        </section>
      )}
    </div>
  );
};

interface LifePulseFooterProps {
  siteSettings?: Record<string, string>;
  onNavigateSection: (section: PublicPageSection) => void;
  onOpenPortalRole: (role: UserRole, mode?: 'login' | 'register') => void;
}

export const LifePulseFooter: React.FC<LifePulseFooterProps> = ({
  siteSettings = {},
  onNavigateSection,
  onOpenPortalRole,
}) => {
  return (
    <footer className="border-t border-[#CBE6F5] bg-[#04395E] py-10 text-white">
      <div className="mx-auto max-w-7xl space-y-6 px-6 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <LifePulseLogo size="sm" inverted />
            <span className="hidden text-[#D5ECF7] sm:inline">
              · {siteSettings.tagline || 'Coordinated Specialist Care, Live Queues & Indoor Wayfinding'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[#D5ECF7]">
            {[
              { id: 'home', label: 'Home' },
              { id: 'doctors', label: 'Doctors & Queue' },
              { id: 'services', label: 'Costs & Insurance' },
              { id: 'campus', label: 'Map & Prep' },
              { id: 'community', label: 'Camps & Gallery' },
              { id: 'about', label: 'Quality & Reviews' },
              { id: 'contact', label: 'Emergency & Careers' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateSection(item.id as PublicPageSection)}
                className="whitespace-nowrap transition-colors hover:text-[#7EF0DF]"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onOpenPortalRole('patient', 'login')}
              className="rounded-lg bg-[#0D9488] px-3 py-1.5 font-semibold text-white transition-colors hover:bg-[#0A6B61] whitespace-nowrap"
            >
              Portal Login
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-5 text-xs text-[#CBE6F5]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 font-bold text-white">
              <Siren className="h-3.5 w-3.5" />
              EMERGENCY
            </span>
            <span>
              Helpline: <strong className="font-mono text-white">{siteSettings.emergency_phone || 'Not configured'}</strong>
              {siteSettings.ambulance_phone && (
                <>
                  {' · '}Ambulance: <strong className="font-mono text-white">{siteSettings.ambulance_phone}</strong>
                </>
              )}
              {siteSettings.emergency_location && (
                <>
                  {' · '}
                  {siteSettings.emergency_location}
                </>
              )}
            </span>
          </div>
          <div>
            {siteSettings.footer_copyright || `© ${new Date().getFullYear()} ${siteSettings.hospital_name || 'LifePulse Smart Hospital'}.`}
          </div>
        </div>
      </div>
    </footer>
  );
};
