import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Building2,
  Calculator,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Flag,
  Languages,
  Loader2,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
  Video,
  X,
} from 'lucide-react';
import { useAccessibilityLanguage } from '../context/AccessibilityLanguageContext';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  HospitalFloorItem,
  HospitalLocationNode,
  InsuranceProviderItem,
  PublicDoctorCard,
  PublicQueueBoardItem,
  RoleDoctorItem,
  SlotStatus,
  TreatmentPricingItem,
  VerifiedReviewItem,
} from '../types/roleHospital';

function todayIso(offsetDays = 0): string {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

// ============================================================================
// FEATURE 1: SMART DOCTOR FINDER + FULL DOCTOR PROFILE MODAL
// ============================================================================
interface SmartDoctorFinderProps {
  doctors: PublicDoctorCard[];
  departments: Array<{ department_id: string; name: string }>;
  onBookDoctor: (doctorId: string, date?: string, slot?: string, mode?: 'Online' | 'Offline') => void;
  initialDepartmentFilter?: string;
}

export const SmartDoctorFinder: React.FC<SmartDoctorFinderProps> = ({
  doctors,
  departments,
  onBookDoctor,
  initialDepartmentFilter = 'ALL',
}) => {
  const { t } = useAccessibilityLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState(initialDepartmentFilter);
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | 'Online' | 'Offline'>('ALL');
  const [minExpFilter, setMinExpFilter] = useState<number>(0);
  const [maxFeeFilter, setMaxFeeFilter] = useState<number>(9999);
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | 'AVAILABLE' | 'OPEN_TODAY'>('ALL');

  // Detailed Doctor Profile Modal State
  const [profileDoctorId, setProfileDoctorId] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileData, setProfileData] = useState<{
    doctor: RoleDoctorItem & { work_start: string; work_end: string; break_start: string; break_end: string; floor: number };
    reviews: VerifiedReviewItem[];
  } | null>(null);
  const [profileDate, setProfileDate] = useState(todayIso(0));
  const [profileSlots, setProfileSlots] = useState<SlotStatus[]>([]);
  const [profileDayOpen, setProfileDayOpen] = useState(true);
  const [profileSlotsLoading, setProfileSlotsLoading] = useState(false);
  const [chosenMode, setChosenMode] = useState<'Online' | 'Offline'>('Offline');

  useEffect(() => {
    setDeptFilter(initialDepartmentFilter || 'ALL');
  }, [initialDepartmentFilter]);

  const allLanguages = useMemo(() => {
    const set = new Set<string>();
    doctors.forEach((d) => {
      (d.languages || 'English')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((l) => set.add(l));
    });
    return Array.from(set).sort();
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (deptFilter !== 'ALL' && doc.department_id !== deptFilter) return false;
      if (minExpFilter > 0 && doc.experience_years < minExpFilter) return false;
      if (maxFeeFilter < 9999 && doc.consultation_fee > maxFeeFilter) return false;
      if (availabilityFilter === 'AVAILABLE' && doc.status !== 'Available') return false;
      if (availabilityFilter === 'OPEN_TODAY' && doc.available_slots.length === 0) return false;
      if (languageFilter !== 'ALL') {
        const langs = (doc.languages || '').toLowerCase();
        if (!langs.includes(languageFilter.toLowerCase())) return false;
      }
      if (modeFilter !== 'ALL') {
        const modes = (doc.consultation_modes || 'Online,Offline').toLowerCase();
        if (!modes.includes(modeFilter.toLowerCase())) return false;
      }
      if (!q) return true;
      return (
        doc.full_name.toLowerCase().includes(q) ||
        doc.specialty.toLowerCase().includes(q) ||
        doc.department_name.toLowerCase().includes(q) ||
        (doc.qualifications || '').toLowerCase().includes(q) ||
        (doc.languages || '').toLowerCase().includes(q)
      );
    });
  }, [doctors, deptFilter, minExpFilter, maxFeeFilter, availabilityFilter, languageFilter, modeFilter, searchQuery]);

  const openDoctorProfile = useCallback(async (doctorId: string) => {
    setProfileDoctorId(doctorId);
    setProfileDate(todayIso(0));
    setProfileLoading(true);
    try {
      const data = await roleHospitalApi.getPublicDoctorProfile(doctorId);
      setProfileData(data);
      const modes = (data.doctor.consultation_modes || 'Online,Offline').toLowerCase();
      setChosenMode(modes.includes('offline') ? 'Offline' : 'Online');
    } catch {
      setProfileData(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!profileDoctorId || !profileDate) return;
    let active = true;
    setProfileSlotsLoading(true);
    roleHospitalApi
      .getPublicDoctorSlots(profileDoctorId, profileDate)
      .then((res) => {
        if (!active) return;
        setProfileDayOpen(res.isDayAvailable);
        setProfileSlots(res.slots);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setProfileSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileDoctorId, profileDate]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E] dark:text-sky-400">
            Real-Time Slot Availability
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
            {t('finderHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#075B8E]/75 sm:text-sm dark:text-sky-100/75">
            Search verified physicians by specialty, department, language spoken, fee, experience, and Online or Offline mode.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            setDeptFilter('ALL');
            setLanguageFilter('ALL');
            setModeFilter('ALL');
            setMinExpFilter(0);
            setMaxFeeFilter(9999);
            setAvailabilityFilter('ALL');
          }}
          className="rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#075B8E] hover:bg-[#EBF5FB] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200"
        >
          Reset Filters
        </button>
      </div>

      {/* Multi-Attribute Search & Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-sky-200/80 bg-[#EBF5FB] p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6 dark:border-sky-900 dark:bg-sky-950/60">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#0D9488]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Name, specialty, qualification..."
            aria-label="Search doctor name or specialty"
            className="w-full rounded-xl border border-sky-200 bg-white py-2 pl-9 pr-3 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          aria-label="Filter by department"
          className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
        >
          <option value="ALL">All Departments</option>
          {departments.map((d) => (
            <option key={d.department_id} value={d.department_id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          value={languageFilter}
          onChange={(e) => setLanguageFilter(e.target.value)}
          aria-label="Filter by language"
          className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
        >
          <option value="ALL">All Languages</option>
          {allLanguages.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value as 'ALL' | 'Online' | 'Offline')}
          aria-label="Filter by consultation mode"
          className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
        >
          <option value="ALL">Online &amp; In-Person</option>
          <option value="Offline">Offline (In-Person)</option>
          <option value="Online">Online Consultation</option>
        </select>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={minExpFilter}
            onChange={(e) => setMinExpFilter(Number(e.target.value))}
            aria-label="Filter by minimum experience"
            className="rounded-xl border border-sky-200 bg-white px-2.5 py-2 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
          >
            <option value={0}>Any Exp</option>
            <option value={5}>5+ Yrs</option>
            <option value={10}>10+ Yrs</option>
            <option value={12}>12+ Yrs</option>
          </select>

          <select
            value={maxFeeFilter}
            onChange={(e) => setMaxFeeFilter(Number(e.target.value))}
            aria-label="Filter by maximum consultation fee"
            className="rounded-xl border border-sky-200 bg-white px-2.5 py-2 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
          >
            <option value={9999}>Any Fee</option>
            <option value={115}>Up to $115</option>
            <option value={125}>Up to $125</option>
            <option value={150}>Up to $150</option>
          </select>
        </div>
      </div>

      {/* Quick Availability Toggle Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: 'ALL', label: `All Doctors (${doctors.length})` },
            { id: 'AVAILABLE', label: 'On Duty Now' },
            { id: 'OPEN_TODAY', label: 'Open Slots Today' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAvailabilityFilter(opt.id)}
              className={`rounded-xl px-3.5 py-1.5 font-semibold transition-colors ${
                availabilityFilter === opt.id
                  ? 'bg-[#075B8E] text-white'
                  : 'border border-sky-200 bg-white text-[#075B8E] hover:bg-[#EBF5FB] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="font-medium text-[#075B8E]/80 dark:text-sky-200/80">
          Showing {filteredDoctors.length} verified specialist{filteredDoctors.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Results Grid */}
      {filteredDoctors.length === 0 ? (
        <div className="rounded-2xl border border-sky-200 bg-white p-10 text-center shadow-xs dark:border-sky-900 dark:bg-sky-950/40">
          <p className="text-sm font-semibold text-[#04395E] dark:text-white">
            No physicians match your selected criteria.
          </p>
          <p className="mt-1 text-xs text-[#075B8E]/70 dark:text-sky-200/70">
            Try clearing the fee cap, language filter, or search term.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredDoctors.map((doc) => {
            const nextSlot = doc.available_slots[0];
            return (
              <article
                key={doc.doctor_id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-sky-200/90 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:border-sky-400 hover:shadow-md dark:border-sky-900 dark:bg-[#0B2233]"
              >
                <div>
                  <div className="flex items-start gap-4 border-b border-sky-100 bg-[#EBF5FB] p-5 dark:border-sky-900/80 dark:bg-sky-950/70">
                    <img
                      src={doc.photo_url}
                      alt={doc.full_name}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 shrink-0 rounded-2xl border-2 border-white object-cover object-top shadow-xs dark:border-sky-800"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold ${
                            doc.status === 'Available'
                              ? 'text-[#0D9488] dark:text-sky-400'
                              : doc.status === 'Off Shift'
                                ? 'text-slate-500'
                                : 'text-[#DC2626] dark:text-red-400'
                          }`}
                        >
                          {doc.status}
                        </span>
                        {doc.avg_rating ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#B91C1C] dark:text-red-300">
                            <Star className="h-3 w-3 fill-current" />
                            {doc.avg_rating} ({doc.review_count})
                          </span>
                        ) : null}
                      </div>
                      <h3 className="mt-0.5 truncate font-display text-lg font-bold text-[#04395E] dark:text-white">
                        {doc.full_name}
                      </h3>
                      <p className="truncate text-xs font-semibold text-[#0D9488] dark:text-sky-300">
                        {doc.specialty}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#075B8E]/75 dark:text-sky-100/75">
                        {doc.qualifications || 'MD'} · {doc.experience_years} yrs exp
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5 p-5 text-xs text-[#075B8E] dark:text-sky-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[#075B8E]/70 dark:text-sky-200/70">Department</span>
                      <span className="font-semibold text-[#04395E] dark:text-white">
                        {doc.department_name} · Fl {doc.floor}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#075B8E]/70 dark:text-sky-200/70">Consultation Fee</span>
                      <span className="font-mono font-bold text-[#04395E] tabular-nums dark:text-sky-300">
                        ${doc.consultation_fee}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#075B8E]/70 dark:text-sky-200/70">Languages</span>
                      <span className="truncate font-medium">{doc.languages || 'English'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#075B8E]/70 dark:text-sky-200/70">Modes</span>
                      <span className="font-medium text-[#0D9488] dark:text-sky-300">
                        {(doc.consultation_modes || 'Online,Offline').replace(',', ' · ')}
                      </span>
                    </div>

                    <div className="rounded-xl border border-red-200/80 bg-[#FEF2F2] px-3 py-2 text-[11px] dark:border-red-900/40 dark:bg-red-950/20">
                      <div className="flex items-center justify-between font-semibold text-[#B91C1C] dark:text-red-300">
                        <span>Next Open Appointment</span>
                        <span className="font-mono tabular-nums">
                          {nextSlot ? `${doc.available_date} · ${nextSlot}` : 'Check schedule'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-sky-100 p-4 dark:border-sky-900">
                  <button
                    type="button"
                    onClick={() => openDoctorProfile(doc.doctor_id)}
                    className="rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#EBF5FB] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200"
                  >
                    View Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onBookDoctor(doc.doctor_id, doc.available_date, nextSlot)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#075B8E] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#04395E]"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Book Now
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Doctor Profile Modal */}
      {profileDoctorId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Doctor Detailed Profile"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setProfileDoctorId(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-sky-200 bg-white shadow-2xl dark:border-sky-800 dark:bg-[#081B29]"
            onClick={(e) => e.stopPropagation()}
          >
            {profileLoading ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-[#075B8E] dark:text-sky-200">
                <Loader2 className="h-5 w-5 animate-spin" />
                Loading verified physician profile...
              </div>
            ) : profileData ? (
              <div>
                <div className="flex items-start justify-between gap-4 border-b border-sky-100 bg-[#EBF5FB] p-6 dark:border-sky-900 dark:bg-sky-950">
                  <div className="flex items-center gap-4">
                    <img
                      src={profileData.doctor.photo_url}
                      alt={profileData.doctor.full_name}
                      className="h-24 w-24 rounded-2xl border-2 border-white object-cover object-top shadow-sm"
                    />
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-[#075B8E] dark:text-sky-400">
                        {profileData.doctor.department_name} · Floor {profileData.doctor.floor}
                      </span>
                      <h3 className="mt-0.5 font-display text-2xl font-bold text-[#04395E] dark:text-white">
                        {profileData.doctor.full_name}
                      </h3>
                      <p className="text-xs font-semibold text-[#0D9488] dark:text-sky-300">
                        {profileData.doctor.specialty}
                      </p>
                      <p className="mt-1 text-xs text-[#075B8E]/80 dark:text-sky-100/80">
                        {profileData.doctor.qualifications || 'MD'} · {profileData.doctor.experience_years} Years Experience · Fee ${profileData.doctor.consultation_fee}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProfileDoctorId(null)}
                    aria-label="Close doctor profile"
                    className="rounded-xl border border-sky-200 bg-white p-2 text-[#075B8E] hover:bg-sky-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-6 p-6 text-xs text-[#075B8E] dark:text-sky-100">
                  {profileData.doctor.bio && (
                    <div>
                      <h4 className="font-display text-sm font-bold text-[#04395E] dark:text-white">
                        Biography &amp; Clinical Focus
                      </h4>
                      <p className="mt-1 leading-relaxed text-[#075B8E]/85 dark:text-sky-100/85">
                        {profileData.doctor.bio}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-sky-200 bg-[#EBF5FB]/60 p-3 dark:border-sky-900 dark:bg-sky-950/40">
                      <div className="font-semibold text-[#04395E] dark:text-white">Consultation Timings</div>
                      <div className="mt-1 font-mono text-[11px]">
                        {profileData.doctor.work_start} – {profileData.doctor.work_end}
                      </div>
                      <div className="text-[11px] text-[#075B8E]/70">
                        Days: {(profileData.doctor.available_days || []).join(', ')}
                      </div>
                    </div>

                    <div className="rounded-xl border border-sky-200 bg-[#EBF5FB]/60 p-3 dark:border-sky-900 dark:bg-sky-950/40">
                      <div className="font-semibold text-[#04395E] dark:text-white">Languages &amp; Modes</div>
                      <div className="mt-1 text-[11px]">{profileData.doctor.languages || 'English'}</div>
                      <div className="text-[11px] font-semibold text-[#0D9488]">
                        {(profileData.doctor.consultation_modes || 'Online,Offline').replace(',', ' · ')}
                      </div>
                    </div>

                    <div className="rounded-xl border border-sky-200 bg-[#EBF5FB]/60 p-3 dark:border-sky-900 dark:bg-sky-950/40">
                      <div className="font-semibold text-[#04395E] dark:text-white">Hospital Suite</div>
                      <div className="mt-1 text-[11px]">
                        {profileData.doctor.address || `Floor ${profileData.doctor.floor}, LifePulse Campus`}
                      </div>
                    </div>
                  </div>

                  {/* Live Slots Selector Connected to Real SQLite DB */}
                  <div className="rounded-2xl border border-sky-200 bg-[#EBF5FB]/70 p-4 dark:border-sky-900 dark:bg-sky-950/50">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-display text-sm font-bold text-[#04395E] dark:text-white">
                          Available Appointment Slots (Live Database)
                        </h4>
                        <p className="text-[11px] text-[#075B8E]/75">
                          Booked, break, and elapsed slots are automatically locked.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={chosenMode}
                          onChange={(e) => setChosenMode(e.target.value as 'Online' | 'Offline')}
                          aria-label="Choose consultation mode"
                          className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#04395E]"
                        >
                          <option value="Offline">In-Person Visit</option>
                          <option value="Online">Online Video</option>
                        </select>
                        <input
                          type="date"
                          min={todayIso(0)}
                          value={profileDate}
                          onChange={(e) => setProfileDate(e.target.value)}
                          aria-label="Choose appointment date"
                          className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#04395E]"
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      {profileSlotsLoading ? (
                        <div className="flex items-center gap-2 text-xs text-[#075B8E]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Checking real-time availability...
                        </div>
                      ) : !profileDayOpen || profileSlots.filter((s) => s.available).length === 0 ? (
                        <p className="rounded-xl bg-white p-3 text-xs text-[#064B76]">
                          No open consultation slots remain on {profileDate}. Please pick another date.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {profileSlots
                            .filter((s) => s.available)
                            .map((s) => (
                              <button
                                key={s.time}
                                type="button"
                                onClick={() => {
                                  const dId = profileData.doctor.doctor_id;
                                  setProfileDoctorId(null);
                                  onBookDoctor(dId, profileDate, s.time, chosenMode);
                                }}
                                className="rounded-xl border border-sky-300 bg-white px-3 py-1.5 font-mono text-xs font-bold text-[#075B8E] hover:bg-[#075B8E] hover:text-white"
                              >
                                {s.time}
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Verified Patient Reviews for this Doctor */}
                  <div>
                    <h4 className="font-display text-sm font-bold text-[#04395E] dark:text-white">
                      Verified Patient Reviews ({profileData.reviews.length})
                    </h4>
                    {profileData.reviews.length === 0 ? (
                      <p className="mt-1.5 rounded-xl border border-sky-100 bg-slate-50 p-3 text-xs text-slate-600 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200/70">
                        No verified reviews submitted yet for this physician. Only patients who complete an appointment can submit a verified review.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-2">
                        {profileData.reviews.map((rev) => (
                          <div
                            key={rev.review_id}
                            className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC]/60 p-3 dark:border-slate-700 dark:bg-slate-800/50"
                          >
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span>{rev.patient_name_display} · Verified Visit</span>
                              <span className="text-[#075B8E]">★ {rev.overall_rating}/5</span>
                            </div>
                            <p className="mt-1 text-xs text-[#075B8E] dark:text-sky-100">{rev.comment}</p>
                            {rev.admin_reply && (
                              <p className="mt-1.5 rounded bg-white/80 px-2 py-1 text-[11px] text-[#04395E]">
                                Coordinator Reply: {rev.admin_reply}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-rose-700">Unable to load doctor profile.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// FEATURE 2: INTERACTIVE MULTI-FLOOR HOSPITAL NAVIGATION MAP
// ============================================================================
export const InteractiveHospitalMap: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [floors, setFloors] = useState<HospitalFloorItem[]>([]);
  const [locations, setLocations] = useState<HospitalLocationNode[]>([]);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [selectedFloor, setSelectedFloor] = useState<number>(0);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [accessibleOnly, setAccessibleOnly] = useState(true);
  const [showEmergencyExits, setShowEmergencyExits] = useState(true);
  const [searchFacility, setSearchFacility] = useState('');
  const [routeSteps, setRouteSteps] = useState<HospitalLocationNode[]>([]);
  const [directions, setDirections] = useState<string[]>([]);
  const [routeBlocked, setRouteBlocked] = useState(false);

  useEffect(() => {
    roleHospitalApi
      .getNavigationMap()
      .then((res) => {
        setFloors(res.floors);
        setLocations(res.locations);
        if (res.floors.length > 0) {
          setSelectedFloor(res.floors[0].floor_number);
        }
        const usable = res.locations.filter((l) => l.category !== 'Connector');
        if (usable.length >= 2) {
          setFromId(usable[0].location_id);
          setToId(usable[1].location_id);
        } else if (usable.length === 1) {
          setFromId(usable[0].location_id);
          setToId(usable[0].location_id);
        }
      })
      .catch(() => {})
      .finally(() => setMapLoaded(true));
  }, []);

  useEffect(() => {
    if (!fromId || !toId || locations.length === 0) {
      setRouteSteps([]);
      setDirections([]);
      setRouteBlocked(false);
      return;
    }
    roleHospitalApi
      .getNavigationRoute(fromId, toId, accessibleOnly)
      .then((res) => {
        setRouteSteps(res.steps);
        setDirections(res.instructions);
        setRouteBlocked(res.blockedByAccessibility);
        if (res.dest) setSelectedFloor(res.dest.floor_number);
      })
      .catch(() => {});
  }, [fromId, toId, accessibleOnly, locations.length]);

  const floorLocations = useMemo(
    () =>
      locations.filter((loc) => {
        if (loc.floor_number !== selectedFloor) return false;
        if (!showEmergencyExits && loc.is_emergency_exit === 1) return false;
        return true;
      }),
    [locations, selectedFloor, showEmergencyExits]
  );

  const searchMatches = useMemo(() => {
    const q = searchFacility.trim().toLowerCase();
    if (!q) return [];
    return locations.filter(
      (l) =>
        l.category !== 'Connector' &&
        (l.name.toLowerCase().includes(q) || l.category.toLowerCase().includes(q) || l.room_code.toLowerCase().includes(q))
    );
  }, [locations, searchFacility]);

  const currentFloorMeta = floors.find((f) => f.floor_number === selectedFloor);
  const floorRoutePoints = routeSteps.filter((s) => s.floor_number === selectedFloor);

  if (mapLoaded && floors.length === 0 && locations.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#CBE6F5] bg-white p-10 text-center shadow-xs dark:border-sky-900 dark:bg-slate-900">
        <MapPin className="mx-auto h-10 w-10 text-[#075B8E]/50 dark:text-sky-400/60" />
        <h2 className="mt-3 font-display text-2xl font-bold text-[#04395E] dark:text-white">
          Hospital Floor Directory Not Added Yet
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#4E6980] dark:text-slate-300">
          No floors, wards, or rooms have been pre-filled. Sign in as the <strong>Head-Coordinator (Admin)</strong> and open <strong>Smart Campus &amp; Content → Floor Map</strong> to enter your hospital floors and room locations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#0D9488] dark:text-teal-300">
            Indoor Wayfinding Guide
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
            {t('mapHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#075B8E]/75 sm:text-sm dark:text-sky-100/75">
            Interactive floor layout guide showing departments, restrooms, pharmacy, emergency exits, and step-free routes.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#0D9488]" />
          <input
            type="search"
            value={searchFacility}
            onChange={(e) => setSearchFacility(e.target.value)}
            placeholder="Find ICU, Pharmacy, Lab, Billing..."
            aria-label="Search hospital department or facility on map"
            className="w-full rounded-xl border border-sky-200 bg-white py-2 pl-9 pr-3 text-xs font-medium text-[#04395E] focus:border-[#075B8E] focus:outline-none dark:border-sky-800 dark:bg-sky-950 dark:text-white"
          />
          {searchMatches.length > 0 && (
            <div className="absolute right-0 top-10 z-20 w-full rounded-xl border border-sky-200 bg-white p-1.5 shadow-lg">
              {searchMatches.slice(0, 6).map((m) => (
                <button
                  key={m.location_id}
                  type="button"
                  onClick={() => {
                    setToId(m.location_id);
                    setSelectedFloor(m.floor_number);
                    setSearchFacility('');
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#EBF5FB]"
                >
                  <span className="font-semibold text-[#04395E]">{m.name}</span>
                  <span className="font-mono text-[10px] text-[#0D9488]">
                    {m.floor_number === 0 ? 'Ground' : `Fl ${m.floor_number}`} · {m.room_code}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Floor Selector & Route Controls */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-sky-200 bg-[#EBF5FB] p-4 lg:grid-cols-12 dark:border-sky-900 dark:bg-sky-950/60">
        <div className="flex flex-wrap gap-2 lg:col-span-6">
          {floors.map((fl) => (
            <button
              key={fl.floor_number}
              type="button"
              onClick={() => setSelectedFloor(fl.floor_number)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                selectedFloor === fl.floor_number
                  ? 'bg-[#075B8E] text-white'
                  : 'border border-sky-200 bg-white text-[#075B8E] hover:bg-sky-50 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
              }`}
            >
              {fl.floor_number === 0 ? 'Ground Floor' : `Floor ${fl.floor_number}`}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-6">
          <select
            value={fromId}
            onChange={(e) => setFromId(e.target.value)}
            aria-label="Starting point on campus"
            className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-[#04395E]"
          >
            {locations
              .filter((l) => l.category !== 'Connector')
              .map((l) => (
                <option key={l.location_id} value={l.location_id}>
                  Start: {l.name} ({l.floor_number === 0 ? 'G' : `F${l.floor_number}`})
                </option>
              ))}
          </select>

          <select
            value={toId}
            onChange={(e) => setToId(e.target.value)}
            aria-label="Destination facility on campus"
            className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-[#04395E]"
          >
            {locations
              .filter((l) => l.category !== 'Connector')
              .map((l) => (
                <option key={l.location_id} value={l.location_id}>
                  Dest: {l.name} ({l.floor_number === 0 ? 'G' : `F${l.floor_number}`})
                </option>
              ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs lg:col-span-12">
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#075B8E] dark:text-sky-200">
            <input
              type="checkbox"
              checked={accessibleOnly}
              onChange={(e) => setAccessibleOnly(e.target.checked)}
              className="rounded border-sky-300 text-[#075B8E]"
            />
            <Accessibility className="h-3.5 w-3.5 text-[#0D9488]" />
            Step-Free Wheelchair Route
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#B91C1C] dark:text-red-300">
            <input
              type="checkbox"
              checked={showEmergencyExits}
              onChange={(e) => setShowEmergencyExits(e.target.checked)}
              className="rounded border-red-300 text-[#DC2626]"
            />
            <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" />
            Highlight Emergency Exits
          </label>
        </div>
      </div>

      {/* Interactive SVG Map + Directions Panel */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white p-4 shadow-sm lg:col-span-8 dark:border-sky-900 dark:bg-[#0B2233]">
          {currentFloorMeta && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-2 text-xs dark:border-sky-900">
              <div>
                <span className="font-display text-sm font-bold text-[#04395E] dark:text-white">
                  {currentFloorMeta.floor_name}
                </span>
                <p className="text-[11px] text-[#075B8E]/75 dark:text-sky-200/75">{currentFloorMeta.subtitle}</p>
              </div>
              <span className="text-[11px] font-medium text-[#0D9488] dark:text-sky-300">
                {currentFloorMeta.accessibility_note}
              </span>
            </div>
          )}

          <svg
            viewBox="0 0 1000 540"
            role="img"
            aria-label={`Interactive architectural map for ${currentFloorMeta?.floor_name || 'hospital floor'}`}
            className="h-auto w-full rounded-xl border border-sky-100 bg-[#F8FAFC] dark:border-sky-900 dark:bg-[#06131D]"
          >
            {/* Outer Campus Footprint */}
            <rect x="30" y="30" width="940" height="480" rx="22" fill="#FFFFFF" stroke="#CBE6F5" strokeWidth="3" />
            {/* Main Horizontal & Vertical Corridors */}
            <rect x="60" y="235" width="880" height="58" rx="12" fill="#E8F4FC" stroke="#99F6E4" strokeWidth="1.5" />
            <rect x="468" y="60" width="64" height="420" rx="12" fill="#E8F4FC" stroke="#99F6E4" strokeWidth="1.5" />

            {/* Central Accessibility Step-Free Cross Label */}
            <text x="500" y="518" textAnchor="middle" fill="#0D9488" fontSize="13" fontWeight="600">
              Interactive Floor Layout Guide · Click any facility pin to set destination
            </text>

            {/* Walking Path Connector on current floor */}
            {floorRoutePoints.length >= 2 && (
              <polyline
                fill="none"
                stroke="#DC2626"
                strokeWidth="5"
                strokeDasharray="10 7"
                strokeLinecap="round"
                points={floorRoutePoints.map((p) => `${p.coord_x},${p.coord_y}`).join(' ')}
              />
            )}

            {/* Facility Nodes */}
            {floorLocations.map((loc) => {
              const isStart = loc.location_id === fromId;
              const isDest = loc.location_id === toId;
              const isExit = loc.is_emergency_exit === 1;
              const fill = isExit
                ? '#FEF2F2'
                : isDest
                  ? '#075B8E'
                  : isStart
                    ? '#DC2626'
                    : loc.category === 'Connector'
                      ? '#D5ECF7'
                      : '#FFFFFF';
              const stroke = isExit ? '#DC2626' : isDest ? '#04395E' : isStart ? '#B91C1C' : '#12B8A6';
              const textFill = isDest || isStart ? '#FFFFFF' : isExit ? '#B91C1C' : '#04395E';

              return (
                <g
                  key={loc.location_id}
                  onClick={() => loc.category !== 'Connector' && setToId(loc.location_id)}
                  className={loc.category !== 'Connector' ? 'cursor-pointer' : ''}
                >
                  <rect
                    x={loc.coord_x - 86}
                    y={loc.coord_y - 30}
                    width="172"
                    height="60"
                    rx="12"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isDest || isStart ? 3 : 1.75}
                  />
                  <text
                    x={loc.coord_x}
                    y={loc.coord_y - 5}
                    textAnchor="middle"
                    fill={textFill}
                    fontSize="12.5"
                    fontWeight="700"
                  >
                    {loc.name.length > 22 ? `${loc.name.slice(0, 20)}…` : loc.name}
                  </text>
                  <text
                    x={loc.coord_x}
                    y={loc.coord_y + 15}
                    textAnchor="middle"
                    fill={isDest || isStart ? '#E8F4FC' : '#4B5563'}
                    fontSize="11"
                    fontWeight="600"
                  >
                    {loc.room_code} · {isDest ? 'Destination' : isStart ? 'Start' : loc.category}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Step-by-Step Walking Instructions */}
        <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-5 shadow-sm lg:col-span-4 dark:border-sky-900 dark:bg-[#0B2233]">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[#04395E] dark:text-white">
              <Navigation className="h-5 w-5 text-[#075B8E]" />
              <h3 className="font-display text-lg font-bold">Step-by-Step Directions</h3>
            </div>

            {routeBlocked ? (
              <div className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] p-3 text-xs text-[#064B76]">
                One of the selected points is an emergency stairwell exit without step-free access. Switch off Step-Free mode or pick a main destination.
              </div>
            ) : (
              <ol className="space-y-2.5 text-xs text-[#075B8E] dark:text-sky-100">
                {directions.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 rounded-xl bg-[#EBF5FB] p-3 dark:bg-sky-950/60">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#075B8E] font-mono text-[10px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {currentFloorMeta && (
            <div className="mt-4 rounded-xl border border-red-200 bg-[#FEF2F2] p-3 text-[11px] text-[#B91C1C] dark:border-red-900/40 dark:bg-red-950/25 dark:text-red-200">
              <div className="font-bold">Emergency Exit Route ({currentFloorMeta.floor_name})</div>
              <p className="mt-0.5">{currentFloorMeta.emergency_exit_note}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 3: LIVE APPOINTMENT & QUEUE TRACKER (PUBLIC ANONYMIZED)
// ============================================================================
export const LiveQueueTrackerPanel: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [tokenQuery, setTokenQuery] = useState('');
  const [boards, setBoards] = useState<PublicQueueBoardItem[]>([]);
  const [matchedToken, setMatchedToken] = useState<{
    token_number: string;
    doctor_name: string;
    department_name: string;
    appointment_date: string;
    time_slot: string;
    queue_stage: string;
    current_token_serving: string | null;
    patients_ahead: number;
    delay_minutes: number;
    delay_reason: string;
    estimated_wait_minutes: number;
  } | null>(null);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadQueue = useCallback(async (tok?: string) => {
    setLoading(true);
    try {
      const data = await roleHospitalApi.getPublicQueueTracker(tok);
      setBoards(data.boards);
      setMatchedToken(data.matched_token);
      if (tok) setSearchedOnce(true);
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();
    const timer = window.setInterval(() => {
      loadQueue(tokenQuery.trim() || undefined);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [loadQueue, tokenQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Live Auto-Updating Consultation Flow
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
            {t('queueHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#075B8E]/75 sm:text-sm dark:text-sky-100/75">
            Track active consultation tokens, patients ahead, and doctor delay updates using your queue token number.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadQueue(tokenQuery.trim());
          }}
          className="flex w-full gap-2 sm:w-auto"
        >
          <input
            type="text"
            value={tokenQuery}
            onChange={(e) => setTokenQuery(e.target.value)}
            placeholder="Enter Token e.g. GEN-209"
            aria-label="Lookup queue token number"
            className="w-full rounded-xl border border-sky-200 bg-white px-3.5 py-2 font-mono text-xs uppercase text-[#04395E] sm:w-52"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#04395E]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Track
          </button>
        </form>
      </div>

      {matchedToken ? (
        <div className="rounded-2xl border-2 border-[#075B8E]/30 bg-[#EBF5FB] p-5 shadow-sm dark:border-sky-700 dark:bg-sky-950/70">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-[#075B8E]">
                Token Status · {matchedToken.queue_stage}
              </div>
              <h3 className="mt-0.5 font-display text-2xl font-bold text-[#04395E] dark:text-white">
                Token {matchedToken.token_number}
              </h3>
              <p className="text-xs text-[#075B8E] dark:text-sky-200">
                {matchedToken.doctor_name} · {matchedToken.department_name} · {matchedToken.appointment_date} at {matchedToken.time_slot}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-white px-3 py-2 shadow-xs">
                <div className="font-mono text-base font-bold text-[#04395E]">
                  {matchedToken.current_token_serving || 'Waiting'}
                </div>
                <div className="text-[10px] text-slate-500">Now Serving</div>
              </div>
              <div className="rounded-xl bg-white px-3 py-2 shadow-xs">
                <div className="font-mono text-base font-bold text-[#0D9488]">{matchedToken.patients_ahead}</div>
                <div className="text-[10px] text-slate-500">Ahead</div>
              </div>
              <div className="rounded-xl bg-[#E8F4FC] px-3 py-2 shadow-xs">
                <div className="font-mono text-base font-bold text-[#075B8E]">
                  {matchedToken.estimated_wait_minutes}m
                </div>
                <div className="text-[10px] text-[#064B76]">Est. Wait</div>
              </div>
            </div>
          </div>
          {matchedToken.delay_minutes > 0 && (
            <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              Schedule Delay Notice: +{matchedToken.delay_minutes} min{matchedToken.delay_reason ? ` (${matchedToken.delay_reason})` : ''}
            </div>
          )}
        </div>
      ) : searchedOnce && tokenQuery.trim() ? (
        <div className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] p-4 text-xs text-[#064B76]">
          No active queue record matched token &ldquo;{tokenQuery.trim().toUpperCase()}&rdquo;. Verify your appointment confirmation or sign in to view your Patient Portal queue.
        </div>
      ) : null}

      {/* Live Department / Doctor Queue Boards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {boards.map((b) => (
          <div
            key={b.doctor_id}
            className="rounded-2xl border border-sky-200 bg-white p-4 shadow-xs dark:border-sky-900 dark:bg-[#0B2233]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-[#04395E] dark:text-white">{b.doctor_name}</h4>
                <p className="text-[11px] font-medium text-[#0D9488] dark:text-sky-300">{b.department_name}</p>
              </div>
              <span className="text-[11px] font-semibold text-[#075B8E]">{b.doctor_status}</span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-[#EBF5FB] p-2 dark:bg-sky-950/60">
                <div className="font-mono font-bold text-[#04395E] dark:text-white">
                  {b.current_token_serving || 'Open'}
                </div>
                <div className="text-[10px] text-[#075B8E]/70">Serving</div>
              </div>
              <div className="rounded-xl bg-[#EBF5FB] p-2 dark:bg-sky-950/60">
                <div className="font-mono font-bold text-[#0D9488]">{b.waiting_count}</div>
                <div className="text-[10px] text-[#075B8E]/70">In Queue</div>
              </div>
              <div className="rounded-xl bg-[#E8F4FC] p-2 dark:bg-slate-800/50">
                <div className="font-mono font-bold text-[#075B8E]">{b.estimated_wait_minutes}m</div>
                <div className="text-[10px] text-[#064B76]">Est. Wait</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 4: TREATMENT COST ESTIMATOR
// ============================================================================
export const TreatmentCostEstimator: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [items, setItems] = useState<TreatmentPricingItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(['PRC-CON-GEN']);
  const [mode, setMode] = useState<'Offline' | 'Online'>('Offline');
  const [days, setDays] = useState(1);
  const [estimateResult, setEstimateResult] = useState<{
    estimate_id: string;
    total_min: number;
    total_max: number;
    disclaimer: string;
    breakdown: Array<{
      pricing_id: string;
      category: string;
      title: string;
      quantity: number;
      unit_label: string;
      line_min: number;
      line_max: number;
      included_notes: string;
      excluded_notes: string;
    }>;
  } | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [enquiryNotes, setEnquiryNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    roleHospitalApi
      .getTreatmentPricing()
      .then((res) => setItems(res.items))
      .catch(() => {});
  }, []);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCalculate = async (withEnquiry = false) => {
    if (selectedIds.length === 0) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await roleHospitalApi.calculateTreatmentEstimate({
        pricing_ids: selectedIds,
        consultation_mode: mode,
        inpatient_days: days,
        contact_name: withEnquiry ? contactName : undefined,
        contact_email: withEnquiry ? contactEmail : undefined,
        contact_phone: withEnquiry ? contactPhone : undefined,
        enquiry_notes: withEnquiry ? enquiryNotes : undefined,
      });
      setEstimateResult(res);
      if (withEnquiry && res.enquiry_submitted) {
        setMsg(`Cost estimate ${res.estimate_id} & billing enquiry submitted to our Hospital Coordinator.`);
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to calculate estimate.');
    } finally {
      setBusy(false);
    }
  };

  const downloadEstimateTxt = () => {
    if (!estimateResult) return;
    const lines = [
      `LIFEPULSE HOSPITAL — TREATMENT COST ESTIMATE (${estimateResult.estimate_id})`,
      `Mode: ${mode} | Inpatient Days (if room selected): ${days}`,
      '------------------------------------------------------------',
      ...estimateResult.breakdown.map(
        (b) => `${b.title} (${b.category}) x${b.quantity}: $${b.line_min} - $${b.line_max}\n   Included: ${b.included_notes}\n   Excluded: ${b.excluded_notes}`
      ),
      '------------------------------------------------------------',
      `ESTIMATED RANGE: $${estimateResult.total_min} - $${estimateResult.total_max}`,
      `DISCLAIMER: ${estimateResult.disclaimer}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${estimateResult.estimate_id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
          Financial Clarity Before Your Visit
        </span>
        <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
          {t('costHeading')}
        </h2>
        <p className="mt-1 text-xs text-[#075B8E]/75 sm:text-sm dark:text-sky-100/75">
          Combine specialist consultations, room categories, diagnostics, and procedures for an indicative range. All estimates are informational and not a guaranteed final bill.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-sky-200 bg-white p-5 shadow-sm lg:col-span-7 dark:border-sky-900 dark:bg-[#0B2233]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#04395E] dark:text-white">
              <span>Mode:</span>
              {(['Offline', 'Online'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-lg px-3 py-1 ${
                    mode === m ? 'bg-[#075B8E] text-white' : 'border border-sky-200 bg-[#EBF5FB] text-[#075B8E]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#04395E] dark:text-white">
              <span>Inpatient Days (if room selected):</span>
              <input
                type="number"
                min={1}
                max={30}
                value={days}
                onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 rounded-lg border border-sky-200 px-2 py-1 text-center font-mono text-xs"
              />
            </label>
          </div>

          <div className="grid max-h-96 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {items.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
                No pricing entries have been published yet. The hospital administrator can add cost estimates from the Admin Portal.
              </div>
            )}
            {items.map((item) => {
              const checked = selectedIds.includes(item.pricing_id);
              return (
                <label
                  key={item.pricing_id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                    checked
                      ? 'border-[#075B8E] bg-[#EBF5FB] dark:border-sky-500 dark:bg-sky-950/70'
                      : 'border-sky-100 bg-white hover:bg-slate-50 dark:border-sky-900 dark:bg-sky-950/20'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleId(item.pricing_id)}
                    className="mt-0.5 rounded border-sky-300 text-[#075B8E]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#04395E] dark:text-white">{item.title}</div>
                    <div className="text-[11px] text-[#0D9488]">{item.category} · {item.unit_label}</div>
                    <div className="mt-1 font-mono font-bold text-[#075B8E]">
                      ${item.min_cost} – ${item.max_cost}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <button
            type="button"
            disabled={busy || selectedIds.length === 0}
            onClick={() => handleCalculate(false)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#075B8E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E] disabled:opacity-60"
          >
            <Calculator className="h-4 w-4" />
            {busy ? 'Calculating...' : `Calculate Itemized Estimate (${selectedIds.length} selected)`}
          </button>
        </div>

        <div className="space-y-4 rounded-2xl border border-sky-200 bg-[#EBF5FB] p-5 shadow-sm lg:col-span-5 dark:border-sky-900 dark:bg-sky-950/50">
          <h3 className="font-display text-lg font-bold text-[#04395E] dark:text-white">
            Estimated Cost Summary
          </h3>
          {estimateResult ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] p-4 text-center">
                <div className="text-[11px] font-semibold uppercase text-[#064B76]">Indicative Range</div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#04395E] tabular-nums">
                  ${estimateResult.total_min} – ${estimateResult.total_max}
                </div>
                <div className="mt-1 text-[11px] text-[#064B76]">{estimateResult.disclaimer}</div>
              </div>

              <div className="max-h-48 space-y-2 overflow-y-auto">
                {estimateResult.breakdown.map((b) => (
                  <div key={b.pricing_id} className="rounded-xl bg-white p-2.5 shadow-xs">
                    <div className="flex items-center justify-between font-semibold text-[#04395E]">
                      <span>{b.title}</span>
                      <span className="font-mono">${b.line_min}–${b.line_max}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-sky-700">Includes: {b.included_notes}</p>
                    <p className="text-[10px] text-slate-500">Excludes: {b.excluded_notes}</p>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={downloadEstimateTxt}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-[#075B8E] hover:bg-sky-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download Estimate Summary (.txt)
              </button>
            </div>
          ) : (
            <p className="rounded-xl bg-white p-4 text-xs text-[#075B8E]/80">
              Select services on the left and click Calculate to view itemized inclusions, exclusions, and downloadable range.
            </p>
          )}

          {/* Optional Estimate Enquiry */}
          <div className="border-t border-sky-200 pt-3">
            <div className="text-xs font-bold text-[#04395E] dark:text-white">
              Need Billing Desk Clarification? Send Estimate Enquiry
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Your Name"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="email"
                placeholder="Email Address"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="tel"
                placeholder="Phone Number"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Questions (optional)"
                value={enquiryNotes}
                onChange={(e) => setEnquiryNotes(e.target.value)}
                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={busy || !contactName || !contactEmail}
              onClick={() => handleCalculate(true)}
              className="mt-2 w-full rounded-xl border border-[#075B8E] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#064B76] hover:bg-[#D5ECF7] disabled:opacity-50"
            >
              Submit Estimate Enquiry
            </button>
            {msg && <p className="mt-2 text-[11px] font-semibold text-[#0D9488]">{msg}</p>}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 5: INSURANCE ELIGIBILITY & INFORMATION PORTAL
// ============================================================================
export const InsurancePortalSection: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [providers, setProviders] = useState<InsuranceProviderItem[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [search, setSearch] = useState('');
  const [cashlessOnly, setCashlessOnly] = useState(false);

  const [selectedProviderId, setSelectedProviderId] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [policyMasked, setPolicyMasked] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    roleHospitalApi
      .getInsuranceProviders()
      .then((res) => {
        setProviders(res.providers);
        setDisclaimer(res.disclaimer);
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providers.filter((p) => {
      if (cashlessOnly && p.cashless_available !== 1) return false;
      if (!q) return true;
      return (
        p.provider_name.toLowerCase().includes(q) ||
        p.plan_types.toLowerCase().includes(q) ||
        p.covered_departments.toLowerCase().includes(q)
      );
    });
  }, [providers, search, cashlessOnly]);

  const submitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await roleHospitalApi.submitInsuranceEnquiry({
        provider_id: selectedProviderId || undefined,
        applicant_name: applicantName,
        email,
        phone,
        policy_number_masked: policyMasked,
        message,
      });
      setFeedback({
        ok: true,
        text: `Enquiry ${res.enquiry_id} logged (${res.status}). ${res.disclaimer}`,
      });
      setApplicantName('');
      setEmail('');
      setPhone('');
      setPolicyMasked('');
      setMessage('');
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to submit enquiry.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Cashless TPA &amp; Reimbursement Guidance
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
            {t('insuranceHeading')}
          </h2>
          {disclaimer && <p className="mt-1 text-xs font-medium text-[#064B76]">{disclaimer}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter insurer or plan..."
            className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-[#04395E]"
          />
          <button
            type="button"
            onClick={() => setCashlessOnly((v) => !v)}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ${
              cashlessOnly ? 'bg-[#075B8E] text-white' : 'border border-sky-200 bg-white text-[#075B8E]'
            }`}
          >
            Cashless Only
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          {filtered.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
              No insurance providers have been listed yet. The hospital administrator can add accepted providers from the Admin Portal.
            </div>
          )}
          {filtered.map((p) => (
            <div
              key={p.provider_id}
              className="rounded-2xl border border-sky-200 bg-white p-4 shadow-xs dark:border-sky-900 dark:bg-[#0B2233]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                  {p.provider_name}
                </h3>
                <span
                  className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
                    p.cashless_available ? 'bg-[#EBF5FB] text-[#0D9488]' : 'bg-[#E8F4FC] text-[#064B76]'
                  }`}
                >
                  {p.cashless_available ? 'Cashless TPA Available' : 'Reimbursement Support'}
                </span>
              </div>
              <p className="mt-1 text-xs font-semibold text-[#0D9488]">Plans: {p.plan_types}</p>
              <div className="mt-2 space-y-1 text-xs text-[#075B8E]/85 dark:text-sky-100/85">
                <p><strong>Covered Areas:</strong> {p.covered_departments}</p>
                <p><strong>Required Docs:</strong> {p.required_documents}</p>
                <p><strong>Claim Steps:</strong> {p.claim_steps}</p>
                <p className="pt-1 font-mono text-[11px] text-[#04395E] dark:text-sky-300">
                  Desk: {p.desk_phone} · {p.desk_email} · {p.processing_hours}
                </p>
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={submitEnquiry}
          className="h-fit space-y-3 rounded-2xl border border-[#CBE6F5] bg-[#E8F4FC]/80 p-5 shadow-sm lg:col-span-5 dark:border-slate-700 dark:bg-slate-800/50"
        >
          <h3 className="font-display text-lg font-bold text-[#04395E] dark:text-white">
            Insurance Verification Enquiry
          </h3>
          <select
            value={selectedProviderId}
            onChange={(e) => setSelectedProviderId(e.target.value)}
            aria-label="Choose insurance provider"
            className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-[#04395E]"
          >
            <option value="">Select Insurance Provider (Optional)</option>
            {providers.map((p) => (
              <option key={p.provider_id} value={p.provider_id}>
                {p.provider_name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Patient / Policyholder Name"
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
            className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="email"
              required
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs"
            />
            <input
              type="tel"
              required
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <input
            type="text"
            placeholder="Last 4 digits / Policy Plan Reference (optional)"
            value={policyMasked}
            onChange={(e) => setPolicyMasked(e.target.value)}
            className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs"
          />
          <textarea
            rows={3}
            required
            placeholder="Describe procedure, department, or pre-auth question..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#075B8E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E]"
          >
            {submitting ? 'Submitting...' : 'Submit Insurance Enquiry'}
          </button>
          {feedback && (
            <p className={`text-xs font-semibold ${feedback.ok ? 'text-[#0D9488]' : 'text-rose-700'}`}>
              {feedback.text}
            </p>
          )}
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 6: VERIFIED PATIENT EXPERIENCE & REVIEW SHOWCASE
// ============================================================================
export const VerifiedReviewsShowcase: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [reviews, setReviews] = useState<VerifiedReviewItem[]>([]);
  const [policy, setPolicy] = useState('');
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    roleHospitalApi
      .getPublicReviews()
      .then((res) => {
        setReviews(res.reviews);
        setPolicy(res.verification_policy);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleReport = async (reviewId: string) => {
    try {
      await roleHospitalApi.reportReview(reviewId, 'Visitor flagged for coordinator verification');
      setReportNotice('Review flagged for Head-Coordinator moderation.');
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Authentic Completed-Visit Feedback
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">
            {t('reviewsHeading')}
          </h2>
          {policy && <p className="mt-1 text-xs text-[#075B8E]/75 dark:text-sky-100/75">{policy}</p>}
        </div>
        {reportNotice && <span className="text-xs font-semibold text-[#075B8E]">{reportNotice}</span>}
      </div>

      {reviews.length === 0 ? (
        <div className="rounded-2xl border border-sky-200 bg-[#EBF5FB] p-6 text-xs text-[#075B8E] dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-100">
          No published reviews yet—verified patient reviews appear here automatically once patients with completed LifePulse consultations share feedback from their Patient Portal.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {reviews.map((rev) => (
            <div
              key={rev.review_id}
              className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-5 shadow-xs dark:border-sky-900 dark:bg-[#0B2233]"
            >
              <div>
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#0D9488]">{rev.department_name}</span>
                  <span className="text-[#075B8E]">★ {rev.overall_rating}/5</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#04395E] dark:text-sky-100">
                  &ldquo;{rev.comment}&rdquo;
                </p>
                {rev.admin_reply && (
                  <div className="mt-2 rounded-lg bg-[#EBF5FB] p-2 text-[11px] text-[#075B8E]">
                    <strong>Hospital Reply:</strong> {rev.admin_reply}
                  </div>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-sky-100 pt-2 text-[11px] text-slate-500">
                <span>
                  {rev.patient_name_display} · {rev.doctor_name}
                </span>
                <button
                  type="button"
                  onClick={() => handleReport(rev.review_id)}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-[#075B8E]"
                >
                  <Flag className="h-3 w-3" />
                  Report
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
