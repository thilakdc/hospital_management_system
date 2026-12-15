import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  CalendarCheck2,
  CalendarPlus,
  ChevronDown,
  Clock,
  HeartPulse,
  Mail,
  MapPin,
  MessageSquareHeart,
  PhoneCall,
  Search,
  ShieldCheck,
  Siren,
  Sparkles,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import type { PublicCatalogResponse, PublicDoctorCard, SlotStatus, UserRole } from '../types/roleHospital';

export type PublicPageSection =
  | 'home'
  | 'about'
  | 'services'
  | 'doctors'
  | 'appointments'
  | 'contact';

interface HospitalLandingSectionsProps {
  activeSection: Exclude<PublicPageSection, 'home'>;
  initialDepartmentFilter?: string;
  catalog: PublicCatalogResponse | null;
  catalogLoading: boolean;
  selectedDoctorId: string;
  selectedDate: string;
  slotList: SlotStatus[];
  slotsLoading: boolean;
  isDayAvailable: boolean;
  onSelectDoctorForPreview: (doctorId: string) => void;
  onChangePreviewDate: (date: string) => void;
  onBookDoctor: (doctorId: string, date?: string, slot?: string) => void;
  onOpenPortalRole: (role: UserRole, mode?: 'login' | 'register') => void;
  onNavigateSection: (section: PublicPageSection, deptId?: string) => void;
}

const FAQS = [
  {
    q: 'How do I book an appointment with a specialist?',
    a: 'Choose a doctor from our directory or use the quick appointment finder on the home screen, pick an available date and open time slot, and sign in or create your patient account to confirm your queue token immediately.',
  },
  {
    q: 'Are doctor profiles and availability updated in real time?',
    a: 'Yes. Every physician listed on LifePulse is verified and managed by the Head-Coordinator, and open time slots reflect scheduled working hours, breaks, and existing bookings to prevent double booking.',
  },
  {
    q: 'What happens if I have an urgent or emergency symptom?',
    a: 'Use the 24/7 Emergency Contact details or sign in to submit an Emergency Care request. Emergency cases bypass standard queues and are routed directly to clinical triage.',
  },
  {
    q: 'Can I view my medical records and cancel or reschedule a visit?',
    a: 'Yes. Inside your LifePulse Patient Dashboard, you can inspect upcoming appointments, review past visit notes and prescriptions, cancel reserved slots, and update your personal health profile.',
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
    accent: 'from-rose-500 to-orange-400',
    quote:
      'Seeing open time slots and my estimated waiting time before arriving made the hospital visit calm and predictable.',
  },
  {
    name: 'Arjun Menon',
    visit: 'Orthopedic Follow-up',
    accent: 'from-[#075B8E] to-[#12B8A6]',
    quote:
      'Booking took less than two minutes, and my consultation notes and prescription were ready inside my patient dashboard right after the visit.',
  },
  {
    name: 'Meenakshi Iyer',
    visit: 'Pediatrics Visit',
    accent: 'from-indigo-500 to-cyan-500',
    quote:
      'Clean layout, courteous staff at reception, and zero confusion about which floor or doctor to visit.',
  },
];

const DEPT_ACCENTS = [
  'from-rose-500 to-pink-500',
  'from-[#075B8E] to-[#0EA5E9]',
  'from-emerald-500 to-[#12B8A6]',
  'from-indigo-500 to-blue-500',
  'from-amber-500 to-orange-500',
  'from-cyan-500 to-teal-500',
];

const SECTION_HERO_META: Record<
  Exclude<PublicPageSection, 'home'>,
  {
    badge: string;
    title: string;
    subtitle: string;
    image: string;
    imageAlt: string;
    gradientScrim: string;
  }
> = {
  about: {
    badge: 'About LifePulse Hospital',
    title: 'Compassionate Clinical Care Backed by Smart Queue Coordination',
    subtitle:
      'LifePulse unites experienced medical specialists, transparent scheduling, and responsive triage in one vibrant, patient-first campus.',
    image: '/src/assets/images/lifepulse_care_backdrop_1797069765671.jpg',
    imageAlt: 'Bright modern LifePulse hospital reception and clinical corridor',
    gradientScrim: 'from-[#053D63]/92 via-[#075B8E]/80 to-[#0F766E]/75',
  },
  services: {
    badge: 'LifePulse Clinical Services',
    title: 'Specialized Departments & Integrated Care Across Every Floor',
    subtitle:
      'Explore live department wait estimates, specialized medical units, diagnostic support, and AI-guided care navigation.',
    image: '/src/assets/images/clinical_command_suite_1797067686325.jpg',
    imageAlt: 'LifePulse smart operations and clinical coordination suite',
    gradientScrim: 'from-[#075B8E]/92 via-[#0E7490]/82 to-[#059669]/75',
  },
  doctors: {
    badge: 'Verified Medical Faculty',
    title: 'Meet Our Expert LifePulse Physicians',
    subtitle:
      'Browse active, admin-verified specialists, inspect live consultation openings, and book your preferred time slot in seconds.',
    image: '/src/assets/images/hospital_care_team_1797067686202.jpg',
    imageAlt: 'LifePulse medical physicians and nursing team',
    gradientScrim: 'from-[#064E7A]/92 via-[#075B8E]/80 to-[#12B8A6]/75',
  },
  appointments: {
    badge: 'Real-Time Slot Reservation',
    title: 'Book Your LifePulse Appointment Without Waiting in Line',
    subtitle:
      'Select any verified physician and consultation date to see open slots in real time, then reserve your queue token immediately.',
    image: '/src/assets/images/hospital_triage_reception_1797067687382.jpg',
    imageAlt: 'Modern LifePulse hospital check-in and reception lounge',
    gradientScrim: 'from-[#075B8E]/92 via-[#0284C7]/80 to-[#0D9488]/75',
  },
  contact: {
    badge: '24/7 Care & Campus Support',
    title: 'Reach LifePulse Emergency Triage, OPD Reception & Role Portals',
    subtitle:
      'Immediate emergency helpline response alongside campus directions, reception hours, and direct portal access.',
    image: '/src/assets/images/hospital_login_atrium_1797067065354.jpg',
    imageAlt: 'Sunlit glass atrium at LifePulse Medical Campus',
    gradientScrim: 'from-[#053D63]/92 via-[#075B8E]/82 to-[#0F766E]/78',
  },
};

export const HospitalLandingSections: React.FC<HospitalLandingSectionsProps> = ({
  activeSection,
  initialDepartmentFilter,
  catalog,
  catalogLoading,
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
  const [specialtyFilter, setSpecialtyFilter] = useState(initialDepartmentFilter || 'ALL');
  const [doctorSearch, setDoctorSearch] = useState('');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    if (initialDepartmentFilter) {
      setSpecialtyFilter(initialDepartmentFilter);
    } else if (activeSection === 'doctors') {
      setSpecialtyFilter('ALL');
    }
  }, [initialDepartmentFilter, activeSection]);

  const departments = catalog?.departments ?? [];
  const doctors = catalog?.doctors ?? [];

  const filteredDoctors = useMemo(() => {
    const q = doctorSearch.trim().toLowerCase();
    return doctors.filter((d) => {
      if (specialtyFilter !== 'ALL' && d.department_id !== specialtyFilter) return false;
      if (!q) return true;
      return (
        d.full_name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        d.department_name.toLowerCase().includes(q) ||
        (d.qualifications || '').toLowerCase().includes(q)
      );
    });
  }, [doctors, specialtyFilter, doctorSearch]);

  const previewDoctor: PublicDoctorCard | undefined = useMemo(
    () => doctors.find((d) => d.doctor_id === selectedDoctorId) ?? doctors[0],
    [doctors, selectedDoctorId]
  );

  const heroMeta = SECTION_HERO_META[activeSection];

  return (
    <div className="flex-1 bg-gradient-to-b from-[#F4FAFD] via-white to-[#F4FAFD] transition-colors dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      {/* Section Photographic Hero Banner */}
      <section className="relative overflow-hidden bg-[#075B8E] text-white">
        <img
          src={heroMeta.image}
          alt={heroMeta.imageAlt}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className={`absolute inset-0 bg-gradient-to-r ${heroMeta.gradientScrim}`}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#38BDF8]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-[#12B8A6]/25 blur-3xl"
        />

        <div className="relative mx-auto max-w-7xl px-6 py-14 lg:py-16">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onNavigateSection('home')}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </button>
            <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#A7F3D0]">
              <span className="h-px w-5 bg-[#5EEAD4]" aria-hidden="true" />
              {heroMeta.badge}
            </span>
          </div>

          <div className="mt-6 max-w-3xl space-y-3">
            <h1 className="font-display text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
              {heroMeta.title}
            </h1>
            <p className="text-sm leading-relaxed text-[#E8F6FC]/95 sm:text-base">
              {heroMeta.subtitle}
            </p>
          </div>
        </div>
      </section>

      {/* ABOUT SECTION */}
      {activeSection === 'about' && (
        <>
          <section className="py-14 lg:py-16">
            <div className="mx-auto max-w-7xl px-6">
              <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <div className="relative overflow-hidden rounded-3xl border-4 border-white bg-gradient-to-br from-[#075B8E] to-[#12B8A6] p-1.5 shadow-xl dark:border-slate-800">
                    <img
                      src="/src/assets/images/hospital_care_team_1797067686202.jpg"
                      alt="LifePulse physicians and nursing care team in sunlit hospital corridor"
                      referrerPolicy="no-referrer"
                      className="aspect-16/10 w-full rounded-[20px] object-cover"
                    />
                  </div>
                </div>

                <div className="space-y-5 lg:col-span-6">
                  <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                    Our Mission &amp; Care Standard
                  </div>
                  <h2 className="font-display text-balance text-3xl font-bold tracking-tight text-[#183247] sm:text-4xl dark:text-white">
                    Smart Patient Flow With Warm Clinical Attention
                  </h2>
                  <p className="text-sm leading-relaxed text-[#183247]/80 sm:text-base dark:text-slate-300">
                    LifePulse connects experienced medical specialists, transparent appointment scheduling, and responsive clinical triage in one calm environment—helping patients spend less time waiting and more time focused on recovery.
                  </p>

                  <div className="grid grid-cols-3 gap-3 pt-2">
                    <div className="rounded-2xl bg-gradient-to-br from-[#075B8E] to-[#0284C7] p-4 text-white shadow-md">
                      <div className="font-mono text-2xl font-bold tabular-nums">
                        {catalog?.stats.active_doctors ?? '—'}
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#E8F6FC]">
                        Verified Doctors
                      </div>
                    </div>
                    <div className="rounded-2xl bg-gradient-to-br from-[#0D9488] to-[#12B8A6] p-4 text-white shadow-md">
                      <div className="font-mono text-2xl font-bold tabular-nums">
                        {catalog?.stats.departments_count ?? '—'}
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#DDF7EF]">
                        Specialties
                      </div>
                    </div>
                    <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-600 p-4 text-white shadow-md">
                      <div className="font-mono text-2xl font-bold tabular-nums">
                        {catalog?.stats.open_slots_today ?? '—'}
                      </div>
                      <div className="mt-1 text-xs font-medium text-sky-100">
                        Open Slots Today
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Why Choose Us */}
          <section className="bg-white py-14 dark:bg-slate-900/50">
            <div className="mx-auto max-w-7xl px-6">
              <div className="mx-auto max-w-2xl text-center">
                <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                  Why Choose LifePulse
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#183247] dark:text-white">
                  Designed Around Patient Comfort &amp; Trust
                </h2>
              </div>

              <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    icon: Clock,
                    title: 'Live Queue Visibility',
                    desc: 'View estimated wait times and queue numbers before stepping into the waiting room.',
                    gradient: 'from-[#075B8E] to-[#0EA5E9]',
                    cardTint: 'from-[#F0F9FF] to-white dark:from-slate-900 dark:to-slate-900',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Verified Specialists',
                    desc: 'Every physician account is authorized directly by hospital administration.',
                    gradient: 'from-emerald-500 to-[#12B8A6]',
                    cardTint: 'from-[#ECFDF5] to-white dark:from-slate-900 dark:to-slate-900',
                  },
                  {
                    icon: CalendarCheck2,
                    title: 'Zero Double Booking',
                    desc: 'Booked slots, doctor breaks, and off-duty hours lock automatically in real time.',
                    gradient: 'from-indigo-500 to-sky-500',
                    cardTint: 'from-indigo-50/70 to-white dark:from-slate-900 dark:to-slate-900',
                  },
                  {
                    icon: Siren,
                    title: 'Priority Clinical Triage',
                    desc: 'Urgent requests receive immediate medical review ahead of standard queues.',
                    gradient: 'from-rose-500 to-orange-500',
                    cardTint: 'from-rose-50/70 to-white dark:from-slate-900 dark:to-slate-900',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className={`rounded-2xl border border-[#E8F6FC] bg-gradient-to-br ${item.cardTint} p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800`}
                    >
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${item.gradient} text-white shadow-sm`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 font-display text-base font-semibold text-[#183247] dark:text-white">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#183247]/75 dark:text-slate-400">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Patient Stories */}
          <section className="bg-[#F4FAFD] py-14 dark:bg-slate-950">
            <div className="mx-auto max-w-7xl px-6">
              <div className="mx-auto max-w-2xl text-center">
                <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                  Patient Experience
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#183247] dark:text-white">
                  What Patients Appreciate About LifePulse
                </h2>
              </div>

              <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
                {PATIENT_STORIES.map((story) => (
                  <div
                    key={story.name}
                    className="flex flex-col justify-between rounded-2xl border border-[#E8F6FC] bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div
                        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${story.accent} text-white shadow-xs`}
                      >
                        <MessageSquareHeart className="h-5 w-5" />
                      </div>
                      <p className="mt-4 text-sm leading-relaxed text-[#183247]/85 dark:text-slate-300">
                        &ldquo;{story.quote}&rdquo;
                      </p>
                    </div>
                    <div className="mt-5 border-t border-[#E8F6FC] pt-3 dark:border-slate-800">
                      <div className="text-sm font-semibold text-[#183247] dark:text-white">{story.name}</div>
                      <div className="text-xs font-medium text-[#075B8E] dark:text-sky-400">{story.visit}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* FAQs */}
          <section className="bg-white py-14 dark:bg-slate-900/50">
            <div className="mx-auto max-w-4xl px-6">
              <div className="text-center">
                <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                  Frequently Asked Questions
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#183247] dark:text-white">
                  Helpful Answers Before Your Visit
                </h2>
              </div>

              <div className="mt-8 space-y-3">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div
                      key={item.q}
                      className="overflow-hidden rounded-2xl border border-[#E8F6FC] bg-[#F4FAFD]/50 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                      >
                        <span className="text-sm font-semibold text-[#183247] dark:text-white">{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#075B8E] transition-transform duration-200 dark:text-sky-400 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="border-t border-[#E8F6FC] bg-white px-5 py-4 text-xs leading-relaxed text-[#183247]/80 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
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

      {/* SERVICES SECTION */}
      {activeSection === 'services' && (
        <>
          <section className="py-14 lg:py-16">
            <div className="mx-auto max-w-7xl px-6">
              <div className="mx-auto max-w-2xl text-center">
                <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                  Our Medical Specialties
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#183247] dark:text-white">
                  Specialty Care Across Every Floor
                </h2>
                <p className="mt-2.5 text-sm text-[#183247]/75 dark:text-slate-400">
                  Live department wait estimates and physician availability help you plan your LifePulse visit comfortably.
                </p>
              </div>

              <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {catalogLoading && departments.length === 0 ? (
                  <div className="col-span-full rounded-2xl border border-[#E8F6FC] bg-white p-8 text-center text-sm text-[#183247]/70 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    Loading active hospital departments...
                  </div>
                ) : (
                  departments.map((dept, index) => {
                    const iconGradient = DEPT_ACCENTS[index % DEPT_ACCENTS.length];
                    return (
                      <div
                        key={dept.department_id}
                        className="group rounded-2xl border border-[#E8F6FC] bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#12B8A6]/50 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div
                            className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${iconGradient} text-white shadow-sm`}
                          >
                            <HeartPulse className="h-5 w-5" />
                          </div>
                          <span
                            className={`text-xs font-semibold ${
                              dept.crowd_level === 'High'
                                ? 'text-rose-700 dark:text-rose-400'
                                : dept.crowd_level === 'Moderate'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#0D9488] dark:text-teal-400'
                            }`}
                          >
                            {dept.crowd_level} Flow
                          </span>
                        </div>

                        <h3 className="mt-4 font-display text-lg font-semibold text-[#183247] dark:text-white">
                          {dept.name}
                        </h3>
                        <p className="mt-1 text-xs text-[#183247]/70 tabular-nums dark:text-slate-400">
                          Floor {dept.floor} · {dept.available_doctors} physician(s) on schedule
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-[#E8F6FC] pt-3.5 text-xs dark:border-slate-800">
                          <span className="font-medium text-[#183247]/75 tabular-nums dark:text-slate-300">
                            Est. Wait: <strong className="text-[#075B8E] dark:text-sky-400">{dept.estimated_wait_minutes} min</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => onNavigateSection('doctors', dept.department_id)}
                            className="font-semibold text-[#075B8E] whitespace-nowrap shrink-0 transition-colors hover:text-[#12B8A6] dark:text-sky-400 dark:hover:text-teal-300"
                          >
                            View Doctors →
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          {/* Integrated Care Showcase */}
          <section className="bg-white py-14 dark:bg-slate-900/40">
            <div className="mx-auto max-w-7xl px-6">
              <div className="grid grid-cols-1 items-center gap-8 rounded-3xl bg-gradient-to-br from-[#075B8E] via-[#0B7299] to-[#12B8A6] p-6 text-white shadow-xl sm:p-10 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-6">
                  <div className="text-xs font-semibold tracking-wide text-[#A7F3D0]">
                    Our Healthcare Services
                  </div>
                  <h2 className="font-display text-balance text-2xl font-bold text-white sm:text-3xl">
                    Integrated Care From Check-In to Follow-Up
                  </h2>
                  <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                    {[
                      { icon: Stethoscope, label: 'Specialist Consultations', tint: 'bg-sky-400/25 text-sky-100' },
                      { icon: Activity, label: 'Smart Crowd Balancing', tint: 'bg-teal-400/25 text-teal-100' },
                      { icon: Siren, label: '24/7 Emergency Triage', tint: 'bg-rose-400/25 text-rose-100' },
                      { icon: Sparkles, label: 'AI Care Navigation', tint: 'bg-indigo-400/25 text-indigo-100' },
                      { icon: Award, label: 'Digital Prescriptions & Records', tint: 'bg-amber-400/25 text-amber-100' },
                      { icon: UserCheck, label: 'Dedicated Patient Portal', tint: 'bg-emerald-400/25 text-emerald-100' },
                    ].map((svc) => {
                      const Icon = svc.icon;
                      return (
                        <div
                          key={svc.label}
                          className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-semibold text-white backdrop-blur-xs"
                        >
                          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${svc.tint}`}>
                            <Icon className="h-4 w-4" />
                          </div>
                          <span>{svc.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
                  <div className="overflow-hidden rounded-2xl border-2 border-white/30 shadow-md">
                    <img
                      src="/src/assets/images/hospital_triage_reception_1797067687382.jpg"
                      alt="Modern LifePulse reception and patient triage desk"
                      referrerPolicy="no-referrer"
                      className="aspect-4/3 h-full w-full object-cover"
                    />
                  </div>
                  <div className="overflow-hidden rounded-2xl border-2 border-white/30 shadow-md">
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

      {/* DOCTORS DIRECTORY SECTION */}
      {activeSection === 'doctors' && (
        <section className="py-14 lg:py-16">
          <div className="mx-auto max-w-7xl px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                  Verified Medical Team
                </div>
                <h2 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-[#183247] dark:text-white">
                  Choose a LifePulse Specialist
                </h2>
                <p className="mt-1.5 text-sm text-[#183247]/75 dark:text-slate-400">
                  Search or filter verified specialists actively scheduled in our hospital directory.
                </p>
              </div>

              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#4E6980]" />
                <input
                  type="search"
                  value={doctorSearch}
                  onChange={(e) => setDoctorSearch(e.target.value)}
                  placeholder="Search doctor, e.g. Shashi Kiran, Vineeth..."
                  aria-label="Search hospital doctors"
                  className="w-full rounded-xl border border-[#CBE6F5] bg-white py-2.5 pl-10 pr-3.5 text-xs font-medium text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSpecialtyFilter('ALL')}
                className={`whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                  specialtyFilter === 'ALL'
                    ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                    : 'border border-[#E8F6FC] bg-white text-[#183247] hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                All ({doctors.length})
              </button>
              {departments.map((d) => (
                <button
                  key={d.department_id}
                  type="button"
                  onClick={() => setSpecialtyFilter(d.department_id)}
                  className={`whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    specialtyFilter === d.department_id
                      ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                      : 'border border-[#E8F6FC] bg-white text-[#183247] hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {d.name}
                </button>
              ))}
            </div>

            {filteredDoctors.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-[#E8F6FC] bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm font-semibold text-[#183247] dark:text-white">
                  No doctors match &ldquo;{doctorSearch || specialtyFilter}&rdquo;.
                </p>
                <p className="mt-1 text-xs text-[#4E6980] dark:text-slate-400">
                  Clear your filter or search terms to browse all verified specialists.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDoctorSearch('');
                    setSpecialtyFilter('ALL');
                  }}
                  className="mt-4 rounded-xl bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#064B76]"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {filteredDoctors.map((doc) => (
                <article
                  key={doc.doctor_id}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E8F6FC] bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center gap-4 bg-gradient-to-r from-[#075B8E]/10 via-[#0EA5E9]/10 to-[#12B8A6]/15 p-5 dark:from-sky-950/60 dark:via-slate-900 dark:to-teal-950/50">
                      <img
                        src={doc.photo_url}
                        alt={doc.full_name}
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 shrink-0 rounded-2xl border-2 border-white object-cover object-top shadow-sm dark:border-slate-700"
                      />
                      <div className="min-w-0">
                        <span
                          className={`text-[11px] font-semibold ${
                            doc.status === 'Available'
                              ? 'text-[#0D9488] dark:text-teal-400'
                              : doc.status === 'Off Shift'
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {doc.status}
                        </span>
                        <h3 className="mt-0.5 truncate font-display text-lg font-bold text-[#183247] dark:text-white">
                          {doc.full_name}
                        </h3>
                        <p className="truncate text-xs font-semibold text-[#075B8E] dark:text-sky-400">
                          {doc.specialty}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5 p-5 text-xs text-[#183247]/80 dark:text-slate-300">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#183247]/65 dark:text-slate-400">Qualifications &amp; Dept</span>
                        <span className="truncate font-semibold text-[#183247] dark:text-white">
                          {doc.qualifications ? `${doc.qualifications} · ` : ''}
                          {doc.department_name}
                        </span>
                      </div>
                      <div className="flex items-center justify-between tabular-nums">
                        <span className="text-[#183247]/65 dark:text-slate-400">Experience</span>
                        <span className="font-semibold text-[#183247] dark:text-white">
                          {doc.experience_years} Years
                        </span>
                      </div>
                      <div className="flex items-center justify-between tabular-nums">
                        <span className="text-[#183247]/65 dark:text-slate-400">Availability Today</span>
                        <span className="font-semibold text-[#0D9488] dark:text-teal-400">
                          {doc.available_slots.length} open slot(s)
                        </span>
                      </div>
                      <div className="flex items-center justify-between tabular-nums">
                        <span className="text-[#183247]/65 dark:text-slate-400">Consultation Fee</span>
                        <span className="font-mono font-semibold text-[#075B8E] dark:text-sky-400">
                          ${doc.consultation_fee}
                        </span>
                      </div>
                      {doc.address && (
                        <div className="flex items-start gap-1.5 pt-0.5 text-[11px] text-[#4E6980] dark:text-slate-400">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#12B8A6]" />
                          <span>{doc.address}</span>
                        </div>
                      )}

                      {doc.available_slots.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-2">
                          {doc.available_slots.slice(0, 4).map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => onBookDoctor(doc.doctor_id, doc.available_date, slot)}
                              className="whitespace-nowrap shrink-0 rounded-lg border border-[#12B8A6]/30 bg-[#F4FAFD] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#075B8E] transition-colors hover:border-[#12B8A6] hover:bg-[#DDF7EF] dark:border-teal-800/60 dark:bg-slate-800 dark:text-teal-300 dark:hover:bg-teal-950/60"
                            >
                              {slot}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-[#E8F6FC] p-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onBookDoctor(doc.doctor_id, doc.available_date)}
                      className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105"
                    >
                      <CalendarPlus className="h-4 w-4" />
                      Book Appointment
                    </button>
                  </div>
                </article>
              ))}
            </div>
            )}
          </div>
        </section>
      )}

      {/* APPOINTMENTS SECTION */}
      {activeSection === 'appointments' && (
        <section className="py-14 lg:py-16">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                  Easy Appointment Booking
                </div>
                <h2 className="font-display text-balance text-3xl font-bold tracking-tight text-[#183247] dark:text-white">
                  Check Open Time Slots Before You Sign In
                </h2>
                <p className="text-sm leading-relaxed text-[#183247]/75 dark:text-slate-400">
                  Pick any verified LifePulse physician and preferred date to view real-time availability. Click an open slot to reserve it right inside the Patient Portal.
                </p>

                <div className="space-y-3 pt-1">
                  {[
                    {
                      step: '1. Select a specialist & consultation date',
                      badge: 'from-[#075B8E] to-[#0EA5E9]',
                    },
                    {
                      step: '2. Pick an open slot (breaks & booked slots stay locked)',
                      badge: 'from-[#0D9488] to-[#12B8A6]',
                    },
                    {
                      step: '3. Receive an instant queue token & wait estimate',
                      badge: 'from-indigo-500 to-cyan-500',
                    },
                  ].map((item, index) => (
                    <div
                      key={item.step}
                      className="flex items-center gap-3 rounded-xl border border-[#E8F6FC] bg-white px-4 py-3 text-xs font-semibold text-[#183247] shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${item.badge} text-[11px] font-bold text-white`}
                      >
                        {index + 1}
                      </span>
                      <span>{item.step.replace(/^\d+\.\s*/, '')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-[#E8F6FC] bg-white p-6 shadow-md lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                      Select Doctor
                    </label>
                    <select
                      value={previewDoctor?.doctor_id || ''}
                      onChange={(e) => onSelectDoctorForPreview(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F4FAFD] px-3 py-2.5 text-sm font-medium text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {doctors.map((d) => (
                        <option key={d.doctor_id} value={d.doctor_id}>
                          {d.full_name} — {d.department_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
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
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F4FAFD] px-3 py-2.5 text-sm font-medium text-[#183247] tabular-nums focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#183247] dark:text-white">
                      Live Slot Schedule {previewDoctor ? `· ${previewDoctor.full_name}` : ''}
                    </span>
                    {slotsLoading && (
                      <span className="text-[#075B8E] dark:text-sky-400">Checking live availability...</span>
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
                            previewDoctor && onBookDoctor(previewDoctor.doctor_id, selectedDate, slot.time)
                          }
                          className={`rounded-xl border px-2 py-2.5 text-center font-mono text-xs font-semibold tabular-nums transition-all ${
                            slot.available
                              ? 'border-[#12B8A6]/40 bg-[#DDF7EF]/60 text-[#075B8E] hover:bg-gradient-to-r hover:from-[#075B8E] hover:to-[#12B8A6] hover:text-white dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300'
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
          </div>
        </section>
      )}

      {/* CONTACT SECTION */}
      {activeSection === 'contact' && (
        <section className="py-14 lg:py-16">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Emergency Contact Spotlight */}
              <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-[#075B8E] via-[#0B7299] to-[#12B8A6] p-8 text-white shadow-lg lg:col-span-6">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-rose-200">
                    <Siren className="h-4 w-4 text-rose-200" />
                    <span>24/7 Emergency Triage &amp; Trauma Desk</span>
                  </div>
                  <h2 className="mt-4 font-display text-balance text-2xl font-bold sm:text-3xl">
                    Immediate Clinical Assistance When Every Minute Matters
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#E8F6FC]">
                    Our Emergency Trauma Unit on Floor 1 operates round the clock. Patients with urgent symptoms can call our triage helpline or submit a priority emergency request directly from the LifePulse Patient Portal.
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/15 bg-white/15 p-4 backdrop-blur-xs">
                    <div className="text-xs text-[#E8F6FC]">Emergency Helpline</div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-lg font-bold tabular-nums">
                      <PhoneCall className="h-4 w-4" />
                      108 / +91-80-2699-0911
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-white/15 p-4 backdrop-blur-xs">
                    <div className="text-xs text-[#E8F6FC]">Trauma Desk Location</div>
                    <div className="mt-1 text-sm font-semibold">
                      Ground &amp; Floor 1 · Gate A
                    </div>
                  </div>
                </div>
              </div>

              {/* Hospital Contact Details */}
              <div className="flex flex-col justify-between rounded-3xl border border-[#E8F6FC] bg-white p-8 shadow-sm lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                    Contact Us
                  </div>
                  <h2 className="mt-2 font-display text-balance text-2xl font-bold text-[#183247] dark:text-white">
                    LifePulse Campus &amp; Reception
                  </h2>
                  <div className="mt-5 space-y-4 text-sm text-[#183247]/85 dark:text-slate-300">
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#075B8E] dark:text-sky-400" />
                      <span>
                        Bull Temple Road, Basavanagudi Medical Enclave, Bengaluru 560019
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <PhoneCall className="h-4 w-4 shrink-0 text-[#12B8A6]" />
                      <span className="font-mono">+91-80-2662-2130 (OPD Reception · 08:00–20:00)</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Mail className="h-4 w-4 shrink-0 text-[#075B8E] dark:text-sky-400" />
                      <span>care@lifepulse-hospital.org</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap gap-3 border-t border-[#E8F6FC] pt-5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenPortalRole('patient', 'login')}
                    className="rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105"
                  >
                    Open Patient Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortalRole('doctor')}
                    className="rounded-xl border border-[#075B8E]/25 bg-[#F4FAFD] px-4 py-2.5 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
                  >
                    Doctor Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortalRole('admin')}
                    className="rounded-xl border border-[#075B8E]/25 bg-[#F4FAFD] px-4 py-2.5 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
                  >
                    Head-Coordinator Console
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

interface LifePulseFooterProps {
  onNavigateSection: (section: PublicPageSection) => void;
  onOpenPortalRole: (role: UserRole, mode?: 'login' | 'register') => void;
}

export const LifePulseFooter: React.FC<LifePulseFooterProps> = ({
  onNavigateSection,
  onOpenPortalRole,
}) => {
  return (
    <footer className="border-t border-[#E8F6FC] bg-gradient-to-r from-[#053D63] via-[#075B8E] to-[#0D9488] py-8 text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 text-xs">
        <div className="flex items-center gap-2.5 font-semibold">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-[#5EEAD4]">
            <Activity className="h-4 w-4" />
          </div>
          <span>LifePulse · Compassionate Healthcare &amp; Smart Queue Coordination</span>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-[#E8F6FC]">
          <button
            type="button"
            onClick={() => onNavigateSection('home')}
            className="transition-colors hover:text-white whitespace-nowrap"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('about')}
            className="transition-colors hover:text-white whitespace-nowrap"
          >
            About
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('services')}
            className="transition-colors hover:text-white whitespace-nowrap"
          >
            Services
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('doctors')}
            className="transition-colors hover:text-white whitespace-nowrap"
          >
            Doctors
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('appointments')}
            className="transition-colors hover:text-white whitespace-nowrap"
          >
            Appointments
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('contact')}
            className="transition-colors hover:text-white whitespace-nowrap"
          >
            Contact
          </button>
          <button
            type="button"
            onClick={() => onOpenPortalRole('patient', 'login')}
            className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold text-white transition-colors hover:bg-white/25 whitespace-nowrap"
          >
            Portal Login
          </button>
        </div>
      </div>
    </footer>
  );
};
