import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  HeartHandshake,
  Image as ImageIcon,
  Mail,
  MapPin,
  Newspaper,
  PhoneCall,
  Send,
  ShieldCheck,
  Siren,
  Upload,
  Users,
} from 'lucide-react';
import { useAccessibilityLanguage } from '../context/AccessibilityLanguageContext';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  HealthArticleItem,
  HospitalEventItem,
  HospitalGalleryItem,
  HospitalTransparencyItem,
  JobVacancyItem,
  PreparationGuideItem,
  PublicDepartmentSummary,
} from '../types/roleHospital';

// ============================================================================
// FEATURE 7: BEFORE YOU VISIT (9-CATEGORY PATIENT PREPARATION PORTAL)
// ============================================================================
export const BeforeYouVisitPortal: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [guides, setGuides] = useState<PreparationGuideItem[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [activeId, setActiveId] = useState('');

  useEffect(() => {
    roleHospitalApi
      .getPreparationGuides()
      .then((res) => {
        setGuides(res.guides);
        setDisclaimer(res.guideline_disclaimer);
        if (res.guides[0]) setActiveId(res.guides[0].guide_id);
      })
      .catch(() => {});
  }, []);

  const current = guides.find((g) => g.guide_id === activeId) ?? guides[0];

  const downloadChecklist = () => {
    if (!current) return;
    const text = [
      `LIFEPULSE HOSPITAL — ${current.title.toUpperCase()}`,
      `Category: ${current.category} | Reviewed by: ${current.reviewed_by}`,
      '',
      'PREPARATION CHECKLIST:',
      ...current.checklist.map((c, idx) => `${idx + 1}. [ ] ${c}`),
      '',
      'REQUIRED DOCUMENTS:',
      ...current.required_documents.map((d) => `- ${d}`),
      '',
      `DEPARTMENT CONTACT: ${current.department_contact}`,
      `NOTICE: ${disclaimer}`,
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${current.category.toLowerCase().replace(/\s+/g, '_')}_checklist.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">
          Staff-Reviewed Visit Checklists
        </span>
        <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] sm:text-3xl dark:text-white">
          {t('prepHeading')}
        </h2>
        {disclaimer && <p className="mt-1 text-xs font-medium text-[#9D174D]">{disclaimer}</p>}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-wrap gap-2 lg:col-span-4 lg:flex-col">
          {guides.map((g) => (
            <button
              key={g.guide_id}
              type="button"
              onClick={() => setActiveId(g.guide_id)}
              className={`rounded-xl px-4 py-2.5 text-left text-xs font-semibold transition-colors ${
                current?.guide_id === g.guide_id
                  ? 'bg-[#14532D] text-white'
                  : 'border border-emerald-200 bg-white text-[#14532D] hover:bg-[#F0FDF4] dark:border-emerald-900 dark:bg-[#0B2218] dark:text-emerald-100'
              }`}
            >
              {g.category}
            </button>
          ))}
        </div>

        {current && (
          <div className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm lg:col-span-8 dark:border-emerald-900 dark:bg-[#0B2218]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-100 pb-3">
              <div>
                <h3 className="font-display text-xl font-bold text-[#064E3B] dark:text-white">{current.title}</h3>
                <p className="mt-1 text-xs text-[#14532D]/80 dark:text-emerald-100/80">{current.summary}</p>
              </div>
              <button
                type="button"
                onClick={downloadChecklist}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-[#F0FDF4] px-3 py-2 text-xs font-semibold text-[#14532D] hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" />
                Checklist (.txt)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl bg-[#F0FDF4] p-4 dark:bg-emerald-950/60">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B] dark:text-white">
                  <ClipboardList className="h-4 w-4 text-[#15803D]" />
                  Step-by-Step Instructions
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-[#14532D] dark:text-emerald-100">
                  {current.checklist.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl bg-[#FDF2F8] p-4 dark:bg-pink-950/20">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#9D174D] dark:text-pink-300">
                  <FileCheck2 className="h-4 w-4 text-[#BE185D]" />
                  Required Documents &amp; Contact
                </h4>
                <ul className="mt-2 space-y-1 text-xs text-[#9D174D] dark:text-pink-200">
                  {current.required_documents.map((doc, i) => (
                    <li key={i}>• {doc}</li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-pink-200 pt-2 text-[11px] font-semibold text-[#064E3B] dark:text-white">
                  {current.department_contact} · Reviewed by {current.reviewed_by}
                </p>
              </div>
            </div>

            {current.faqs.length > 0 && (
              <div className="space-y-2 pt-1">
                <h4 className="text-xs font-bold text-[#064E3B] dark:text-white">Category FAQs</h4>
                {current.faqs.map((f, idx) => (
                  <div key={idx} className="rounded-xl border border-emerald-100 bg-slate-50/70 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                    <div className="font-semibold text-[#064E3B] dark:text-white">{f.q}</div>
                    <div className="mt-1 text-[#14532D]/80 dark:text-emerald-100/80">{f.a}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 8: NON-DIAGNOSTIC HEALTH RISK & WELLNESS ASSESSMENT
// ============================================================================
export const PreventiveHealthAssessmentTool: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [sleep, setSleep] = useState(7);
  const [exercise, setExercise] = useState(120);
  const [hydration, setHydration] = useState(2.2);
  const [diet, setDiet] = useState(4);
  const [stress, setStress] = useState(2);
  const [smoking, setSmoking] = useState<'Never' | 'Former' | 'Current'>('Never');
  const [checkup, setCheckup] = useState(true);
  const [result, setResult] = useState<{
    wellness_score: number;
    risk_band: string;
    recommendations: string[];
    disclaimer: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const runCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await roleHospitalApi.submitHealthAssessment({
        sleep_hours: sleep,
        exercise_minutes_week: exercise,
        hydration_liters: hydration,
        balanced_diet_score: diet,
        stress_score: stress,
        smoking_status: smoking,
        preventive_checkup_recent: checkup,
      });
      setResult(res);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={runCheck}
        className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm lg:col-span-7 dark:border-emerald-900 dark:bg-[#0B2218]"
      >
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">
            Educational Lifestyle Check
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] dark:text-white">
            {t('assessmentHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#14532D]/75 dark:text-emerald-100/75">
            Reflect on sleep, physical activity, hydration, nutrition, and stress habits. Non-diagnostic wellness tool.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <label className="space-y-1 font-semibold text-[#064E3B] dark:text-emerald-100">
            <span>Average Sleep (hours/night): {sleep}h</span>
            <input type="range" min={3} max={11} step={0.5} value={sleep} onChange={(e) => setSleep(Number(e.target.value))} className="w-full accent-[#14532D]" />
          </label>
          <label className="space-y-1 font-semibold text-[#064E3B] dark:text-emerald-100">
            <span>Weekly Exercise (minutes): {exercise}m</span>
            <input type="range" min={0} max={420} step={15} value={exercise} onChange={(e) => setExercise(Number(e.target.value))} className="w-full accent-[#14532D]" />
          </label>
          <label className="space-y-1 font-semibold text-[#064E3B] dark:text-emerald-100">
            <span>Daily Water (liters): {hydration}L</span>
            <input type="range" min={0.5} max={4.5} step={0.25} value={hydration} onChange={(e) => setHydration(Number(e.target.value))} className="w-full accent-[#14532D]" />
          </label>
          <label className="space-y-1 font-semibold text-[#064E3B] dark:text-emerald-100">
            <span>Balanced Nutrition (1–5): {diet}</span>
            <input type="range" min={1} max={5} value={diet} onChange={(e) => setDiet(Number(e.target.value))} className="w-full accent-[#14532D]" />
          </label>
          <label className="space-y-1 font-semibold text-[#064E3B] dark:text-emerald-100">
            <span>Daily Stress Load (1=Low, 5=High): {stress}</span>
            <input type="range" min={1} max={5} value={stress} onChange={(e) => setStress(Number(e.target.value))} className="w-full accent-[#BE185D]" />
          </label>
          <label className="space-y-1 font-semibold text-[#064E3B] dark:text-emerald-100">
            <span>Tobacco / Smoking History</span>
            <select
              value={smoking}
              onChange={(e) => setSmoking(e.target.value as 'Never' | 'Former' | 'Current')}
              className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs text-[#064E3B]"
            >
              <option value="Never">Never Smoked</option>
              <option value="Former">Former Smoker</option>
              <option value="Current">Current Smoker</option>
            </select>
          </label>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#14532D] dark:text-emerald-200">
          <input type="checkbox" checked={checkup} onChange={(e) => setCheckup(e.target.checked)} className="rounded border-emerald-300 text-[#14532D]" />
          Completed a preventive annual health checkup in the last 12 months
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-[#14532D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#064E3B]"
        >
          {busy ? 'Evaluating Habits...' : 'View Preventive Wellness Guidance'}
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-pink-200 bg-[#FDF2F8] p-6 shadow-sm lg:col-span-5 dark:border-pink-900/40 dark:bg-pink-950/20">
        <h3 className="font-display text-lg font-bold text-[#064E3B] dark:text-white">
          Preventive Guidance Result
        </h3>
        {result ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-white p-4 text-center shadow-xs">
              <div className="font-mono text-3xl font-bold text-[#14532D]">{result.wellness_score}/100</div>
              <div className="mt-1 font-semibold text-[#BE185D]">{result.risk_band}</div>
            </div>
            <ul className="space-y-1.5 text-[#064E3B]">
              {result.recommendations.map((rec, i) => (
                <li key={i} className="rounded-lg bg-white/90 px-3 py-2">
                  • {rec}
                </li>
              ))}
            </ul>
            <p className="rounded-xl border border-pink-300 bg-white p-3 text-[11px] font-medium text-[#9D174D]">
              {result.disclaimer}
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-xs text-[#9D174D]">
            <p>Complete the wellness check to receive tailored preventive lifestyle tips.</p>
            <p className="rounded-xl bg-white p-3 font-medium">
              Emergency Warning: If you experience chest pain, sudden weakness, difficulty breathing, or heavy bleeding, skip wellness screening and call 112 / 108 immediately.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 9: HOSPITAL TRANSPARENCY & QUALITY SECTION
// ============================================================================
export const TransparencyQualitySection: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [items, setItems] = useState<HospitalTransparencyItem[]>([]);
  const [activeKey, setActiveKey] = useState<string>('all');

  useEffect(() => {
    roleHospitalApi
      .getTransparencyInfo()
      .then((res) => setItems(res.items))
      .catch(() => {});
  }, []);

  const visible = activeKey === 'all' ? items : items.filter((i) => i.section_key === activeKey);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">
            Ethics, Safety &amp; Institutional Accountability
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] sm:text-3xl dark:text-white">
            {t('transparencyHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#14532D]/75 sm:text-sm dark:text-emerald-100/75">
            Admin-verified clinical policies, patient rights, infection prevention SOPs, privacy commitments, and grievance redressal channels.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            ['all', 'All Policies'],
            ['overview', 'Overview'],
            ['accreditation', 'Safety Registry'],
            ['rights', 'Patient Rights'],
            ['safety', 'Infection Control'],
            ['privacy', 'Privacy'],
            ['grievance', 'Grievance Redressal'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveKey(key)}
              className={`rounded-xl px-3 py-1.5 font-semibold ${
                activeKey === key ? 'bg-[#14532D] text-white' : 'border border-emerald-200 bg-white text-[#14532D]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {visible.map((item) => (
          <article
            key={item.item_id}
            className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs dark:border-emerald-900 dark:bg-[#0B2218]"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#BE185D]">
              <span className="uppercase">{item.section_key}</span>
              <span className="font-mono text-[#15803D]">{item.reference_code}</span>
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-[#064E3B] dark:text-white">
              {item.title}
            </h3>
            {item.subtitle && <div className="text-[11px] font-semibold text-[#15803D]">{item.subtitle}</div>}
            <p className="mt-2 text-xs leading-relaxed text-[#14532D]/85 dark:text-emerald-100/85">
              {item.content}
            </p>
            <div className="mt-3 border-t border-emerald-100 pt-2 text-[10px] text-slate-500">
              Verified by {item.verified_by}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// FEATURE 10: CAREGIVER & FAMILY ACCESS PORTAL (PUBLIC VERIFICATION VIEW)
// ============================================================================
export const CaregiverVerificationPortal: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [caregiverEmail, setCaregiverEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharedData, setSharedData] = useState<{
    caregiver_name: string;
    relationship: string;
    patient_name: string;
    granted_permissions: string[];
    appointments?: Array<Record<string, unknown>>;
    care_instructions?: Array<Record<string, unknown>>;
  } | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await roleHospitalApi.verifyCaregiverView({
        caregiver_email: caregiverEmail,
        access_code: accessCode,
      });
      setSharedData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify caregiver authorization.');
      setSharedData(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-[#F0FDF4] p-6 shadow-sm dark:border-emerald-900 dark:bg-emerald-950/60">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">
            Consent-Scoped Family Updates
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] dark:text-white">
            {t('caregiverHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#14532D]/80 dark:text-emerald-100/80">
            Authorized family members can view ONLY the specific appointment updates or care instructions explicitly approved by the patient. Every view is logged.
          </p>
        </div>
        <HeartHandshake className="h-8 w-8 text-[#BE185D]" />
      </div>

      <form onSubmit={handleVerify} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="email"
          required
          value={caregiverEmail}
          onChange={(e) => setCaregiverEmail(e.target.value)}
          placeholder="Caregiver Registered Email"
          className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs text-[#064E3B]"
        />
        <input
          type="text"
          required
          value={accessCode}
          onChange={(e) => setAccessCode(e.target.value)}
          placeholder="Patient Access Code (e.g. LP-A1B2C3)"
          className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 font-mono text-xs uppercase text-[#064E3B]"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#064E3B]"
        >
          {loading ? 'Verifying Consent...' : 'View Permitted Care Updates'}
        </button>
      </form>

      {error && <p className="mt-3 text-xs font-semibold text-rose-700">{error}</p>}

      {sharedData && (
        <div className="mt-5 space-y-4 rounded-2xl border border-emerald-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-3 text-xs">
            <div>
              <strong className="text-sm text-[#064E3B]">Patient: {sharedData.patient_name}</strong>
              <p className="text-[#15803D]">
                Caregiver: {sharedData.caregiver_name} ({sharedData.relationship})
              </p>
            </div>
            <span className="rounded-lg bg-[#FDF2F8] px-2.5 py-1 text-[11px] font-semibold text-[#9D174D]">
              Permitted Scope: {sharedData.granted_permissions.join(' · ')}
            </span>
          </div>

          {sharedData.appointments && (
            <div>
              <h4 className="text-xs font-bold text-[#064E3B]">Appointment &amp; Follow-Up Schedule</h4>
              {sharedData.appointments.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No upcoming appointments recorded.</p>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {sharedData.appointments.map((a, idx) => (
                    <div key={idx} className="rounded-xl bg-[#F0FDF4] p-3 text-xs">
                      <div className="font-semibold text-[#064E3B]">
                        {String(a.doctor_name)} · {String(a.department_name)}
                      </div>
                      <div className="font-mono text-[11px] text-[#15803D]">
                        {String(a.appointment_date)} {String(a.time_slot)} · Stage: {String(a.queue_stage || a.status)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {sharedData.care_instructions && (
            <div>
              <h4 className="text-xs font-bold text-[#064E3B]">Permitted Care &amp; Discharge Instructions</h4>
              {sharedData.care_instructions.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No care instructions posted yet.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {sharedData.care_instructions.map((c, idx) => (
                    <div key={idx} className="rounded-xl bg-slate-50 p-3 text-xs">
                      <div className="font-semibold text-[#064E3B]">
                        {String(c.doctor_name)} · {String(c.recorded_at).slice(0, 10)}
                      </div>
                      <p className="mt-1 text-[#14532D]">{String(c.notes || 'Routine instructions')}</p>
                      {Boolean(c.prescription) && (
                        <p className="mt-1 font-medium text-[#15803D]">Selected Prescription: {String(c.prescription)}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// FEATURE 11: HOSPITAL EVENTS & HEALTH CAMPS
// ============================================================================
export const EventsHealthCampsSection: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [events, setEvents] = useState<HospitalEventItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Upcoming' | 'Completed'>('ALL');
  const [selectedEvent, setSelectedEvent] = useState<HospitalEventItem | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [reminder, setReminder] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [cancelRegId, setCancelRegId] = useState('');
  const [cancelEmail, setCancelEmail] = useState('');
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);

  const loadEvents = useCallback(() => {
    roleHospitalApi
      .getHospitalEvents(statusFilter === 'ALL' ? undefined : statusFilter)
      .then((res) => setEvents(res.events))
      .catch(() => {});
  }, [statusFilter]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setFeedback(null);
    try {
      const res = await roleHospitalApi.registerForEvent(selectedEvent.event_id, {
        participant_name: name,
        email,
        phone,
        reminder_enabled: reminder,
      });
      setFeedback(`Confirmed! Registration ID: ${res.registration_id}. Save this code if you need to cancel later.`);
      setName('');
      setPhone('');
      setSelectedEvent(null);
      loadEvents();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCancelFeedback(null);
    try {
      await roleHospitalApi.cancelEventRegistration(cancelRegId.trim(), cancelEmail.trim());
      setCancelFeedback(`Registration ${cancelRegId.trim().toUpperCase()} cancelled and seat released.`);
      setCancelRegId('');
      setCancelEmail('');
      loadEvents();
    } catch (err) {
      setCancelFeedback(err instanceof Error ? err.message : 'Unable to cancel registration.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">
            Community Wellness &amp; Preventive Outreach
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] sm:text-3xl dark:text-white">
            {t('eventsHeading')}
          </h2>
        </div>

        <div className="flex gap-1.5 text-xs">
          {(['ALL', 'Upcoming', 'Completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-xl px-3.5 py-1.5 font-semibold ${
                statusFilter === tab ? 'bg-[#14532D] text-white' : 'border border-emerald-200 bg-white text-[#14532D]'
              }`}
            >
              {tab === 'ALL' ? 'All Events' : tab}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-300 bg-[#F0FDF4] p-3 text-xs font-semibold text-[#14532D]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {events.map((evt) => (
          <div
            key={evt.event_id}
            className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs dark:border-emerald-900 dark:bg-[#0B2218]"
          >
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[#BE185D]">{evt.category}</span>
                <span className={evt.status === 'Upcoming' ? 'text-[#15803D]' : 'text-slate-500'}>
                  {evt.status}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-base font-bold text-[#064E3B] dark:text-white">{evt.title}</h3>
              <p className="mt-1.5 text-xs text-[#14532D]/80 dark:text-emerald-100/80">{evt.description}</p>
              <div className="mt-3 space-y-1 text-[11px] text-[#064E3B] dark:text-emerald-200">
                <div className="flex items-center gap-1.5 font-mono">
                  <Calendar className="h-3.5 w-3.5 text-[#15803D]" />
                  {evt.event_date} · {evt.start_time} – {evt.end_time}
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#BE185D]" />
                  {evt.venue}
                </div>
                <div className="font-semibold text-[#15803D]">
                  {evt.status === 'Upcoming'
                    ? `${evt.seats_remaining} / ${evt.total_seats} seats available`
                    : 'Program Completed'}
                </div>
              </div>
            </div>

            {evt.status === 'Upcoming' && (
              <button
                type="button"
                disabled={evt.seats_remaining <= 0}
                onClick={() => setSelectedEvent(evt)}
                className="mt-4 w-full rounded-xl bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#064E3B] disabled:opacity-50"
              >
                {evt.seats_remaining > 0 ? 'Register Seat' : 'Seats Full'}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Registration Form Modal / Inline Drawer */}
      {selectedEvent && (
        <form
          onSubmit={handleRegister}
          className="rounded-2xl border-2 border-[#14532D] bg-[#F0FDF4] p-5 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-display text-base font-bold text-[#064E3B]">
              Register for: {selectedEvent.title}
            </h4>
            <button
              type="button"
              onClick={() => setSelectedEvent(null)}
              className="text-xs font-semibold text-[#9D174D]"
            >
              Close
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Participant Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs"
            />
            <input
              type="tel"
              required
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14532D]">
              <input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
              Enable event schedule reminder
            </label>
            <button type="submit" className="rounded-xl bg-[#14532D] px-5 py-2 text-xs font-semibold text-white">
              Confirm Free Seat
            </button>
          </div>
        </form>
      )}

      {/* Cancel Registration Strip */}
      <form
        onSubmit={handleCancel}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-white p-4 text-xs"
      >
        <span className="font-bold text-[#064E3B]">Need to cancel a seat?</span>
        <input
          type="text"
          required
          placeholder="Registration ID (e.g. REG-ABC123)"
          value={cancelRegId}
          onChange={(e) => setCancelRegId(e.target.value)}
          className="rounded-lg border border-emerald-200 px-3 py-1.5 font-mono text-xs"
        />
        <input
          type="email"
          required
          placeholder="Registered Email"
          value={cancelEmail}
          onChange={(e) => setCancelEmail(e.target.value)}
          className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs"
        />
        <button type="submit" className="rounded-lg border border-pink-300 bg-[#FDF2F8] px-3 py-1.5 font-semibold text-[#9D174D]">
          Cancel Registration
        </button>
        {cancelFeedback && <span className="font-semibold text-[#15803D]">{cancelFeedback}</span>}
      </form>
    </div>
  );
};

// ============================================================================
// SECTION 5A–E: EMERGENCY CENTER, GALLERY, ARTICLES, ENQUIRIES, CAREERS
// ============================================================================
export const EmergencyHelpCenter: React.FC<{ onOpenMap?: () => void }> = ({ onOpenMap }) => {
  return (
    <div className="rounded-2xl border-2 border-[#BE185D]/35 bg-[#FDF2F8] p-6 shadow-sm dark:border-pink-900 dark:bg-pink-950/30">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#BE185D] text-white shadow-sm">
            <Siren className="h-6 w-6" />
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-[#BE185D]">
              Immediate Access · No Login Required
            </span>
            <h2 className="font-display text-2xl font-bold text-[#064E3B] dark:text-white">
              24/7 Emergency Help Center &amp; Ambulance Dispatch
            </h2>
            <p className="mt-1 text-xs text-[#14532D] dark:text-emerald-100">
              Trauma Bay Location: <strong>Ground Floor, North Trauma Wing (Room G-ER)</strong> · Direct Ambulance Bay Entry
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href="tel:108"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE185D] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#9D174D]"
          >
            <PhoneCall className="h-4 w-4" />
            Call 108 Ambulance
          </a>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#14532D] bg-white px-4 py-2.5 text-xs font-bold text-[#14532D] hover:bg-[#F0FDF4]"
          >
            Call 112 Emergency
          </a>
          {onOpenMap && (
            <button
              type="button"
              onClick={onOpenMap}
              className="rounded-xl bg-[#14532D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#064E3B]"
            >
              ER Floor Route →
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
        <div className="rounded-xl bg-white p-3">
          <strong className="text-[#064E3B]">Chest Pain / Stroke / Trauma</strong>
          <p className="mt-0.5 text-[#14532D]/80">Immediate Priority Rank 1 stabilization &amp; telemetry bed assignment.</p>
        </div>
        <div className="rounded-xl bg-white p-3">
          <strong className="text-[#064E3B]">24/7 Pharmacy &amp; Diagnostics</strong>
          <p className="mt-0.5 text-[#14532D]/80">Round-the-clock emergency lab bloodwork, CT scan, and life-saving dispensary.</p>
        </div>
        <div className="rounded-xl bg-white p-3">
          <strong className="text-[#064E3B]">Crisis &amp; Behavioral Helpline</strong>
          <p className="mt-0.5 text-[#14532D]/80">Tele-MANAS: 14416 · On-call psychiatric emergency physician desk.</p>
        </div>
      </div>
    </div>
  );
};

export const FacilitiesGalleryAndKnowledge: React.FC = () => {
  const { t } = useAccessibilityLanguage();
  const [gallery, setGallery] = useState<HospitalGalleryItem[]>([]);
  const [articles, setArticles] = useState<HealthArticleItem[]>([]);
  const [galCat, setGalCat] = useState('ALL');
  const [artSearch, setArtSearch] = useState('');
  const [activeArticle, setActiveArticle] = useState<HealthArticleItem | null>(null);

  useEffect(() => {
    roleHospitalApi.getGallery().then((r) => setGallery(r.items)).catch(() => {});
    roleHospitalApi.getArticles().then((r) => setArticles(r.articles)).catch(() => {});
  }, []);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(gallery.map((g) => g.category)))],
    [gallery]
  );

  const visibleGallery = galCat === 'ALL' ? gallery : gallery.filter((g) => g.category === galCat);
  const visibleArticles = articles.filter((a) => {
    const q = artSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      a.title.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q) ||
      a.summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-12">
      {/* Facilities Gallery */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">Campus Infrastructure</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] dark:text-white">{t('galleryHeading')}</h2>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setGalCat(c)}
                className={`rounded-xl px-3 py-1.5 font-semibold ${
                  galCat === c ? 'bg-[#14532D] text-white' : 'border border-emerald-200 bg-white text-[#14532D]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleGallery.map((item) => (
            <figure
              key={item.media_id}
              className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs dark:border-emerald-900 dark:bg-[#0B2218]"
            >
              <img src={item.image_url} alt={item.title} className="aspect-16/10 w-full object-cover" />
              <figcaption className="p-4">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#BE185D]">
                  <span>{item.category}</span>
                  <span className="text-[#15803D]">{item.floor_label}</span>
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-[#064E3B] dark:text-white">{item.title}</h3>
                <p className="mt-1 text-xs text-[#14532D]/80 dark:text-emerald-100/80">{item.caption}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      {/* Health Knowledge Center */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">Doctor-Reviewed Guidance</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] dark:text-white">{t('articlesHeading')}</h2>
          </div>
          <input
            type="search"
            value={artSearch}
            onChange={(e) => setArtSearch(e.target.value)}
            placeholder="Search health articles..."
            className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs text-[#064E3B]"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleArticles.map((art) => (
            <article
              key={art.article_id}
              className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-[#F0FDF4] p-5 shadow-xs dark:border-emerald-900 dark:bg-emerald-950/60"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-[#BE185D]">{art.category}</span>
                  <span className="text-[#15803D]">{art.read_minutes} min read</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-[#064E3B] dark:text-white">{art.title}</h3>
                <p className="mt-1 text-xs text-[#14532D]/85 dark:text-emerald-100/85">{art.summary}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-emerald-200/70 pt-3 text-xs">
                <span className="font-semibold text-[#14532D]">By {art.author_name}</span>
                <button
                  type="button"
                  onClick={() => setActiveArticle(art)}
                  className="font-bold text-[#14532D] underline hover:text-[#BE185D]"
                >
                  Read Full Guide →
                </button>
              </div>
            </article>
          ))}
        </div>

        {activeArticle && (
          <div className="rounded-2xl border-2 border-[#14532D] bg-white p-6 shadow-md">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold text-[#BE185D]">
                  {activeArticle.category} · Published {activeArticle.published_date}
                </span>
                <h3 className="font-display text-xl font-bold text-[#064E3B]">{activeArticle.title}</h3>
                <p className="text-xs font-semibold text-[#15803D]">Author: {activeArticle.author_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="rounded-lg border border-emerald-200 px-3 py-1 text-xs font-semibold text-[#14532D]"
              >
                Close
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#14532D]">{activeArticle.body}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export const ContactAndCareersSection: React.FC<{ departments: PublicDepartmentSummary[] }> = ({ departments }) => {
  const { t } = useAccessibilityLanguage();

  // Contact Enquiry State
  const [enquiryType, setEnquiryType] = useState('General');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [deptId, setDeptId] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [enqFeedback, setEnqFeedback] = useState<string | null>(null);

  // Careers State
  const [vacancies, setVacancies] = useState<JobVacancyItem[]>([]);
  const [selectedVacancy, setSelectedVacancy] = useState<JobVacancyItem | null>(null);
  const [appName, setAppName] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appQual, setAppQual] = useState('');
  const [appExp, setAppExp] = useState(2);
  const [appCover, setAppCover] = useState('');
  const [resumeFile, setResumeFile] = useState<{ name: string; mime: string; b64: string } | null>(null);
  const [appFeedback, setAppFeedback] = useState<string | null>(null);

  // Status Tracker
  const [checkAppId, setCheckAppId] = useState('');
  const [checkEmail, setCheckEmail] = useState('');
  const [statusResult, setStatusResult] = useState<Record<string, unknown> | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    roleHospitalApi.getCareers().then((r) => setVacancies(r.vacancies)).catch(() => {});
  }, []);

  const submitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnqFeedback(null);
    try {
      const res = await roleHospitalApi.submitContactEnquiry({
        enquiry_type: enquiryType,
        full_name: fullName,
        email,
        phone,
        department_id: deptId || undefined,
        subject,
        message,
      });
      setEnqFeedback(`Submitted! Tracking ID: ${res.enquiry_id} (${res.status}).`);
      setFullName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setEnqFeedback(err instanceof Error ? err.message : 'Unable to submit enquiry.');
    }
  };

  const handleResumeSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(pdf|doc|docx)$/i.test(file.name)) {
      setAppFeedback('Please upload a .pdf, .doc, or .docx resume file.');
      return;
    }
    if (file.size > 1_800_000) {
      setAppFeedback('Resume file must be under 1.8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const b64 = dataUrl.split(',')[1] || '';
      setResumeFile({ name: file.name, mime: file.type || 'application/pdf', b64 });
      setAppFeedback(`Attached resume: ${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  const submitJobApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVacancy || !resumeFile) {
      setAppFeedback('Please select a vacancy and attach your resume file (.pdf/.doc/.docx).');
      return;
    }
    try {
      const res = await roleHospitalApi.applyForJob(selectedVacancy.vacancy_id, {
        applicant_name: appName,
        email: appEmail,
        phone: appPhone,
        qualification_summary: appQual,
        experience_years: appExp,
        cover_note: appCover,
        resume_filename: resumeFile.name,
        resume_mime: resumeFile.mime,
        resume_base64: resumeFile.b64,
      });
      setAppFeedback(`Application submitted! Save Reference ID: ${res.application_id} to track your status.`);
      setSelectedVacancy(null);
      setAppName('');
      setAppEmail('');
      setAppPhone('');
      setAppQual('');
      setAppCover('');
      setResumeFile(null);
    } catch (err) {
      setAppFeedback(err instanceof Error ? err.message : 'Submission failed.');
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusResult(null);
    try {
      const res = await roleHospitalApi.checkJobApplicationStatus(checkAppId, checkEmail);
      setStatusResult(res.application);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Application not found.');
    }
  };

  return (
    <div className="space-y-12">
      {/* Contact & Enquiry Management */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={submitEnquiry}
          className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm lg:col-span-7 dark:border-emerald-900 dark:bg-[#0B2218]"
        >
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">Direct Hospital Desk</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] dark:text-white">{t('contactHeading')}</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              value={enquiryType}
              onChange={(e) => setEnquiryType(e.target.value)}
              aria-label="Enquiry type"
              className="rounded-xl border border-emerald-200 bg-[#F0FDF4] px-3 py-2 text-xs font-semibold text-[#064E3B]"
            >
              {['General', 'Department', 'Appointment', 'Insurance', 'Feedback', 'Grievance'].map((opt) => (
                <option key={opt} value={opt}>
                  {opt} Enquiry
                </option>
              ))}
            </select>
            <select
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
              aria-label="Target department"
              className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs text-[#064E3B]"
            >
              <option value="">All / General Hospital Desk</option>
              {departments.map((d) => (
                <option key={d.department_id} value={d.department_id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input type="text" required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
            <input type="email" required placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
            <input type="tel" required placeholder="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
          </div>

          <input type="text" required placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
          <textarea rows={3} required placeholder="Write your message, appointment question, or grievance details..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full rounded-xl border border-emerald-200 px-3 py-2 text-xs" />

          <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-[#14532D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#064E3B]">
            <Send className="h-3.5 w-3.5" />
            Submit Enquiry
          </button>
          {enqFeedback && <p className="text-xs font-semibold text-[#15803D]">{enqFeedback}</p>}
        </form>

        {/* Careers & Application Tracker Summary */}
        <div className="space-y-4 rounded-2xl border border-emerald-200 bg-[#F0FDF4] p-6 shadow-sm lg:col-span-5 dark:border-emerald-900 dark:bg-emerald-950/60">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#BE185D]">Join Our Medical Team</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#064E3B] dark:text-white">{t('careersHeading')}</h2>
          </div>

          <div className="space-y-2.5">
            {vacancies.map((v) => (
              <div key={v.vacancy_id} className="rounded-xl border border-emerald-200 bg-white p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-bold text-[#064E3B]">{v.title}</div>
                    <div className="text-[11px] font-semibold text-[#15803D]">
                      {v.department_name} · {v.employment_type} · {v.experience_required}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedVacancy(v)}
                    className="shrink-0 rounded-lg bg-[#14532D] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#064E3B]"
                  >
                    Apply
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[#14532D]/80">{v.qualifications}</p>
              </div>
            ))}
          </div>

          {/* Application Status Check */}
          <form onSubmit={handleCheckStatus} className="space-y-2 border-t border-emerald-200 pt-3 text-xs">
            <div className="font-bold text-[#064E3B]">Track Job Application Status</div>
            <div className="flex flex-wrap gap-2">
              <input type="text" required placeholder="Ref ID (APP-XXX)" value={checkAppId} onChange={(e) => setCheckAppId(e.target.value)} className="flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-xs" />
              <input type="email" required placeholder="Email" value={checkEmail} onChange={(e) => setCheckEmail(e.target.value)} className="flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs" />
              <button type="submit" className="rounded-lg bg-[#BE185D] px-3 py-1.5 font-semibold text-white">Check</button>
            </div>
            {statusError && <p className="text-[#BE185D]">{statusError}</p>}
            {statusResult && (
              <div className="rounded-xl bg-white p-3 text-xs">
                <div className="font-bold text-[#064E3B]">
                  {String(statusResult.job_title)} — Status: <span className="text-[#15803D]">{String(statusResult.status)}</span>
                </div>
                {Boolean(statusResult.reviewer_notes) && (
                  <p className="mt-1 text-[11px] text-slate-600">HR Note: {String(statusResult.reviewer_notes)}</p>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Job Application Form */}
      {appFeedback && !selectedVacancy && (
        <div className="rounded-xl border border-emerald-300 bg-[#F0FDF4] p-4 text-xs font-semibold text-[#14532D]">
          {appFeedback}
        </div>
      )}

      {selectedVacancy && (
        <form onSubmit={submitJobApp} className="space-y-4 rounded-2xl border-2 border-[#14532D] bg-white p-6 shadow-md">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#064E3B]">
              Apply for: {selectedVacancy.title} ({selectedVacancy.department_name})
            </h3>
            <button type="button" onClick={() => setSelectedVacancy(null)} className="text-xs font-semibold text-[#BE185D]">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input type="text" required placeholder="Full Name" value={appName} onChange={(e) => setAppName(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
            <input type="email" required placeholder="Email Address" value={appEmail} onChange={(e) => setAppEmail(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
            <input type="tel" required placeholder="Phone Number" value={appPhone} onChange={(e) => setAppPhone(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input type="text" required placeholder="Qualifications (e.g. B.Sc Nursing, ACLS)" value={appQual} onChange={(e) => setAppQual(e.target.value)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
            <input type="number" min={0} step={0.5} placeholder="Years Experience" value={appExp} onChange={(e) => setAppExp(Number(e.target.value))} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
          </div>
          <textarea rows={2} placeholder="Brief cover note (optional)" value={appCover} onChange={(e) => setAppCover(e.target.value)} className="w-full rounded-xl border border-emerald-200 px-3 py-2 text-xs" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-300 bg-[#F0FDF4] px-3.5 py-2 text-xs font-semibold text-[#14532D]">
              <Upload className="h-3.5 w-3.5" />
              <span>{resumeFile ? `Selected: ${resumeFile.name}` : 'Upload Resume (.pdf, .doc, .docx)'}</span>
              <input type="file" accept=".pdf,.doc,.docx" onChange={handleResumeSelect} className="hidden" />
            </label>
            <button type="submit" className="rounded-xl bg-[#14532D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#064E3B]">
              Submit Job Application
            </button>
          </div>
          {appFeedback && <p className="text-xs font-semibold text-[#BE185D]">{appFeedback}</p>}
        </form>
      )}
    </div>
  );
};
