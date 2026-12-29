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
        <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
          Staff-Reviewed Visit Checklists
        </span>
        <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
          {t('prepHeading')}
        </h2>
        {disclaimer && <p className="mt-1 text-xs font-medium text-[#064B76]">{disclaimer}</p>}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {guides.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            No patient preparation guides have been published yet. The hospital administrator can add guides from the Admin Portal.
          </div>
        )}
        <div className="flex flex-wrap gap-2 lg:col-span-4 lg:flex-col">
          {guides.map((g) => (
            <button
              key={g.guide_id}
              type="button"
              onClick={() => setActiveId(g.guide_id)}
              className={`rounded-xl px-4 py-2.5 text-left text-xs font-semibold transition-colors ${
                current?.guide_id === g.guide_id
                  ? 'bg-[#075B8E] text-white'
                  : 'border border-sky-200 bg-white text-[#075B8E] hover:bg-[#EBF5FB] dark:border-sky-900 dark:bg-[#0B2233] dark:text-sky-100'
              }`}
            >
              {g.category}
            </button>
          ))}
        </div>

        {current && (
          <div className="space-y-4 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm lg:col-span-8 dark:border-sky-900 dark:bg-[#0B2233]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sky-100 pb-3">
              <div>
                <h3 className="font-display text-xl font-bold text-[#04395E] dark:text-white">{current.title}</h3>
                <p className="mt-1 text-xs text-[#075B8E]/80 dark:text-sky-100/80">{current.summary}</p>
              </div>
              <button
                type="button"
                onClick={downloadChecklist}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-[#EBF5FB] px-3 py-2 text-xs font-semibold text-[#075B8E] hover:bg-sky-100"
              >
                <Download className="h-3.5 w-3.5" />
                Checklist (.txt)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl bg-[#EBF5FB] p-4 dark:bg-sky-950/60">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#04395E] dark:text-white">
                  <ClipboardList className="h-4 w-4 text-[#0D9488]" />
                  Step-by-Step Instructions
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-[#075B8E] dark:text-sky-100">
                  {current.checklist.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl bg-[#E8F4FC] p-4 dark:bg-slate-800/50">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#064B76] dark:text-sky-300">
                  <FileCheck2 className="h-4 w-4 text-[#075B8E]" />
                  Required Documents &amp; Contact
                </h4>
                <ul className="mt-2 space-y-1 text-xs text-[#064B76] dark:text-sky-200">
                  {current.required_documents.map((doc, i) => (
                    <li key={i}>• {doc}</li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-[#CBE6F5] pt-2 text-[11px] font-semibold text-[#04395E] dark:text-white">
                  {current.department_contact} · Reviewed by {current.reviewed_by}
                </p>
              </div>
            </div>

            {current.faqs.length > 0 && (
              <div className="space-y-2 pt-1">
                <h4 className="text-xs font-bold text-[#04395E] dark:text-white">Category FAQs</h4>
                {current.faqs.map((f, idx) => (
                  <div key={idx} className="rounded-xl border border-sky-100 bg-slate-50/70 p-3 text-xs dark:border-sky-900 dark:bg-sky-950/30">
                    <div className="font-semibold text-[#04395E] dark:text-white">{f.q}</div>
                    <div className="mt-1 text-[#075B8E]/80 dark:text-sky-100/80">{f.a}</div>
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
        className="space-y-4 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm lg:col-span-7 dark:border-sky-900 dark:bg-[#0B2233]"
      >
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Educational Lifestyle Check
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">
            {t('assessmentHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#075B8E]/75 dark:text-sky-100/75">
            Reflect on sleep, physical activity, hydration, nutrition, and stress habits. Non-diagnostic wellness tool.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <label className="space-y-1 font-semibold text-[#04395E] dark:text-sky-100">
            <span>Average Sleep (hours/night): {sleep}h</span>
            <input type="range" min={3} max={11} step={0.5} value={sleep} onChange={(e) => setSleep(Number(e.target.value))} className="w-full accent-[#075B8E]" />
          </label>
          <label className="space-y-1 font-semibold text-[#04395E] dark:text-sky-100">
            <span>Weekly Exercise (minutes): {exercise}m</span>
            <input type="range" min={0} max={420} step={15} value={exercise} onChange={(e) => setExercise(Number(e.target.value))} className="w-full accent-[#075B8E]" />
          </label>
          <label className="space-y-1 font-semibold text-[#04395E] dark:text-sky-100">
            <span>Daily Water (liters): {hydration}L</span>
            <input type="range" min={0.5} max={4.5} step={0.25} value={hydration} onChange={(e) => setHydration(Number(e.target.value))} className="w-full accent-[#075B8E]" />
          </label>
          <label className="space-y-1 font-semibold text-[#04395E] dark:text-sky-100">
            <span>Balanced Nutrition (1–5): {diet}</span>
            <input type="range" min={1} max={5} value={diet} onChange={(e) => setDiet(Number(e.target.value))} className="w-full accent-[#075B8E]" />
          </label>
          <label className="space-y-1 font-semibold text-[#04395E] dark:text-sky-100">
            <span>Daily Stress Load (1=Low, 5=High): {stress}</span>
            <input type="range" min={1} max={5} value={stress} onChange={(e) => setStress(Number(e.target.value))} className="w-full accent-[#075B8E]" />
          </label>
          <label className="space-y-1 font-semibold text-[#04395E] dark:text-sky-100">
            <span>Tobacco / Smoking History</span>
            <select
              value={smoking}
              onChange={(e) => setSmoking(e.target.value as 'Never' | 'Former' | 'Current')}
              className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-[#04395E]"
            >
              <option value="Never">Never Smoked</option>
              <option value="Former">Former Smoker</option>
              <option value="Current">Current Smoker</option>
            </select>
          </label>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#075B8E] dark:text-sky-200">
          <input type="checkbox" checked={checkup} onChange={(e) => setCheckup(e.target.checked)} className="rounded border-sky-300 text-[#075B8E]" />
          Completed a preventive annual health checkup in the last 12 months
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-[#075B8E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E]"
        >
          {busy ? 'Evaluating Habits...' : 'View Preventive Wellness Guidance'}
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-[#CBE6F5] bg-[#E8F4FC] p-6 shadow-sm lg:col-span-5 dark:border-slate-700 dark:bg-slate-800/50">
        <h3 className="font-display text-lg font-bold text-[#04395E] dark:text-white">
          Preventive Guidance Result
        </h3>
        {result ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-white p-4 text-center shadow-xs">
              <div className="font-mono text-3xl font-bold text-[#075B8E]">{result.wellness_score}/100</div>
              <div className="mt-1 font-semibold text-[#075B8E]">{result.risk_band}</div>
            </div>
            <ul className="space-y-1.5 text-[#04395E]">
              {result.recommendations.map((rec, i) => (
                <li key={i} className="rounded-lg bg-white/90 px-3 py-2">
                  • {rec}
                </li>
              ))}
            </ul>
            <p className="rounded-xl border border-[#99D6EA] bg-white p-3 text-[11px] font-medium text-[#064B76]">
              {result.disclaimer}
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-xs text-[#064B76]">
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
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Ethics, Safety &amp; Institutional Accountability
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
            {t('transparencyHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#075B8E]/75 sm:text-sm dark:text-sky-100/75">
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
                activeKey === key ? 'bg-[#075B8E] text-white' : 'border border-sky-200 bg-white text-[#075B8E]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {visible.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            No hospital policies or accreditation records have been published yet.
          </div>
        )}
        {visible.map((item) => (
          <article
            key={item.item_id}
            className="rounded-2xl border border-sky-200 bg-white p-5 shadow-xs dark:border-sky-900 dark:bg-[#0B2233]"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#075B8E]">
              <span className="uppercase">{item.section_key}</span>
              <span className="font-mono text-[#0D9488]">{item.reference_code}</span>
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-[#04395E] dark:text-white">
              {item.title}
            </h3>
            {item.subtitle && <div className="text-[11px] font-semibold text-[#0D9488]">{item.subtitle}</div>}
            <p className="mt-2 text-xs leading-relaxed text-[#075B8E]/85 dark:text-sky-100/85">
              {item.content}
            </p>
            <div className="mt-3 border-t border-sky-100 pt-2 text-[10px] text-slate-500">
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
    <div className="rounded-2xl border border-sky-200 bg-[#EBF5FB] p-6 shadow-sm dark:border-sky-900 dark:bg-sky-950/60">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Consent-Scoped Family Updates
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">
            {t('caregiverHeading')}
          </h2>
          <p className="mt-1 text-xs text-[#075B8E]/80 dark:text-sky-100/80">
            Authorized family members can view ONLY the specific appointment updates or care instructions explicitly approved by the patient. Every view is logged.
          </p>
        </div>
        <HeartHandshake className="h-8 w-8 text-[#075B8E]" />
      </div>

      <form onSubmit={handleVerify} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="email"
          required
          value={caregiverEmail}
          onChange={(e) => setCaregiverEmail(e.target.value)}
          placeholder="Caregiver Registered Email"
          className="rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-xs text-[#04395E]"
        />
        <input
          type="text"
          required
          value={accessCode}
          onChange={(e) => setAccessCode(e.target.value)}
          placeholder="Patient Access Code (e.g. LP-A1B2C3)"
          className="rounded-xl border border-sky-200 bg-white px-3.5 py-2 font-mono text-xs uppercase text-[#04395E]"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#04395E]"
        >
          {loading ? 'Verifying Consent...' : 'View Permitted Care Updates'}
        </button>
      </form>

      {error && <p className="mt-3 text-xs font-semibold text-rose-700">{error}</p>}

      {sharedData && (
        <div className="mt-5 space-y-4 rounded-2xl border border-sky-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-3 text-xs">
            <div>
              <strong className="text-sm text-[#04395E]">Patient: {sharedData.patient_name}</strong>
              <p className="text-[#0D9488]">
                Caregiver: {sharedData.caregiver_name} ({sharedData.relationship})
              </p>
            </div>
            <span className="rounded-lg bg-[#E8F4FC] px-2.5 py-1 text-[11px] font-semibold text-[#064B76]">
              Permitted Scope: {sharedData.granted_permissions.join(' · ')}
            </span>
          </div>

          {sharedData.appointments && (
            <div>
              <h4 className="text-xs font-bold text-[#04395E]">Appointment &amp; Follow-Up Schedule</h4>
              {sharedData.appointments.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No upcoming appointments recorded.</p>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {sharedData.appointments.map((a, idx) => (
                    <div key={idx} className="rounded-xl bg-[#EBF5FB] p-3 text-xs">
                      <div className="font-semibold text-[#04395E]">
                        {String(a.doctor_name)} · {String(a.department_name)}
                      </div>
                      <div className="font-mono text-[11px] text-[#0D9488]">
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
              <h4 className="text-xs font-bold text-[#04395E]">Permitted Care &amp; Discharge Instructions</h4>
              {sharedData.care_instructions.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No care instructions posted yet.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {sharedData.care_instructions.map((c, idx) => (
                    <div key={idx} className="rounded-xl bg-slate-50 p-3 text-xs">
                      <div className="font-semibold text-[#04395E]">
                        {String(c.doctor_name)} · {String(c.recorded_at).slice(0, 10)}
                      </div>
                      <p className="mt-1 text-[#075B8E]">{String(c.notes || 'Routine instructions')}</p>
                      {Boolean(c.prescription) && (
                        <p className="mt-1 font-medium text-[#0D9488]">Selected Prescription: {String(c.prescription)}</p>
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
          <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
            Community Wellness &amp; Preventive Outreach
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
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
                statusFilter === tab ? 'bg-[#075B8E] text-white' : 'border border-sky-200 bg-white text-[#075B8E]'
              }`}
            >
              {tab === 'ALL' ? 'All Events' : tab}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-sky-300 bg-[#EBF5FB] p-3 text-xs font-semibold text-[#075B8E]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {events.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            No health camps or events are scheduled right now. Check back soon or publish events from the Admin Portal.
          </div>
        )}
        {events.map((evt) => (
          <div
            key={evt.event_id}
            className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-5 shadow-xs dark:border-sky-900 dark:bg-[#0B2233]"
          >
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[#075B8E]">{evt.category}</span>
                <span className={evt.status === 'Upcoming' ? 'text-[#0D9488]' : 'text-slate-500'}>
                  {evt.status}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-base font-bold text-[#04395E] dark:text-white">{evt.title}</h3>
              <p className="mt-1.5 text-xs text-[#075B8E]/80 dark:text-sky-100/80">{evt.description}</p>
              <div className="mt-3 space-y-1 text-[11px] text-[#04395E] dark:text-sky-200">
                <div className="flex items-center gap-1.5 font-mono">
                  <Calendar className="h-3.5 w-3.5 text-[#0D9488]" />
                  {evt.event_date} · {evt.start_time} – {evt.end_time}
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#075B8E]" />
                  {evt.venue}
                </div>
                <div className="font-semibold text-[#0D9488]">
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
                className="mt-4 w-full rounded-xl bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#04395E] disabled:opacity-50"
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
          className="rounded-2xl border-2 border-[#075B8E] bg-[#EBF5FB] p-5 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-display text-base font-bold text-[#04395E]">
              Register for: {selectedEvent.title}
            </h4>
            <button
              type="button"
              onClick={() => setSelectedEvent(null)}
              className="text-xs font-semibold text-[#064B76]"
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
              className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs"
            />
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#075B8E]">
              <input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
              Enable event schedule reminder
            </label>
            <button type="submit" className="rounded-xl bg-[#075B8E] px-5 py-2 text-xs font-semibold text-white">
              Confirm Free Seat
            </button>
          </div>
        </form>
      )}

      {/* Cancel Registration Strip */}
      <form
        onSubmit={handleCancel}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-sky-200 bg-white p-4 text-xs"
      >
        <span className="font-bold text-[#04395E]">Need to cancel a seat?</span>
        <input
          type="text"
          required
          placeholder="Registration ID (e.g. REG-ABC123)"
          value={cancelRegId}
          onChange={(e) => setCancelRegId(e.target.value)}
          className="rounded-lg border border-sky-200 px-3 py-1.5 font-mono text-xs"
        />
        <input
          type="email"
          required
          placeholder="Registered Email"
          value={cancelEmail}
          onChange={(e) => setCancelEmail(e.target.value)}
          className="rounded-lg border border-sky-200 px-3 py-1.5 text-xs"
        />
        <button type="submit" className="rounded-lg border border-[#99D6EA] bg-[#E8F4FC] px-3 py-1.5 font-semibold text-[#064B76]">
          Cancel Registration
        </button>
        {cancelFeedback && <span className="font-semibold text-[#0D9488]">{cancelFeedback}</span>}
      </form>
    </div>
  );
};

// ============================================================================
// SECTION 5A–E: EMERGENCY CENTER, GALLERY, ARTICLES, ENQUIRIES, CAREERS
// ============================================================================
export const EmergencyHelpCenter: React.FC<{
  onOpenMap?: () => void;
  siteSettings?: Record<string, string>;
}> = ({ onOpenMap, siteSettings = {} }) => {
  const emergencyPhone = siteSettings.emergency_phone || '';
  const ambulancePhone = siteSettings.ambulance_phone || emergencyPhone;
  const emergencyLocation = siteSettings.emergency_location || '';

  return (
    <div className="rounded-2xl border-2 border-red-400 bg-red-50 p-6 shadow-sm dark:border-red-700/80 dark:bg-red-950/40">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-600 text-white shadow-md ring-2 ring-red-300 dark:ring-red-800">
            <Siren className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              Emergency · No Login Required
            </span>
            <h2 className="mt-1 font-display text-2xl font-bold text-red-900 dark:text-red-100">
              24/7 Emergency Help Center &amp; Ambulance Dispatch
            </h2>
            <p className="mt-1 text-sm text-red-800/90 dark:text-red-200">
              {emergencyLocation ? (
                <>
                  Emergency Location: <strong>{emergencyLocation}</strong>
                </>
              ) : (
                'Emergency room location and direct helpline numbers can be entered by the Head-Coordinator in the Admin Portal.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={ambulancePhone ? `tel:${ambulancePhone.replace(/[^\d+]/g, '')}` : 'tel:108'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-red-700"
          >
            <PhoneCall className="h-4 w-4" />
            {ambulancePhone ? `Call ${ambulancePhone}` : 'Call 108 Ambulance'}
          </a>
          <a
            href={emergencyPhone ? `tel:${emergencyPhone.replace(/[^\d+]/g, '')}` : 'tel:112'}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-red-600 bg-white px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-200"
          >
            {emergencyPhone ? `Emergency: ${emergencyPhone}` : 'Call 112 Emergency'}
          </a>
          {onOpenMap && (
            <button
              type="button"
              onClick={onOpenMap}
              className="rounded-xl bg-[#075B8E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E]"
            >
              ER Floor Route →
            </button>
          )}
        </div>
      </div>

      {siteSettings.emergency_note && (
        <div className="mt-4 rounded-xl border border-red-200 bg-white p-3.5 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-100">
          {siteSettings.emergency_note}
        </div>
      )}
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
            <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">Campus Infrastructure</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">{t('galleryHeading')}</h2>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setGalCat(c)}
                className={`rounded-xl px-3 py-1.5 font-semibold ${
                  galCat === c ? 'bg-[#075B8E] text-white' : 'border border-sky-200 bg-white text-[#075B8E]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleGallery.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
              No facility photos have been uploaded yet. Add images from the Admin Portal.
            </div>
          )}
          {visibleGallery.map((item) => (
            <figure
              key={item.media_id}
              className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-xs dark:border-sky-900 dark:bg-[#0B2233]"
            >
              <img src={item.image_url} alt={item.title} className="aspect-16/10 w-full object-cover" />
              <figcaption className="p-4">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#075B8E]">
                  <span>{item.category}</span>
                  <span className="text-[#0D9488]">{item.floor_label}</span>
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-[#04395E] dark:text-white">{item.title}</h3>
                <p className="mt-1 text-xs text-[#075B8E]/80 dark:text-sky-100/80">{item.caption}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      {/* Health Knowledge Center */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">Doctor-Reviewed Guidance</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">{t('articlesHeading')}</h2>
          </div>
          <input
            type="search"
            value={artSearch}
            onChange={(e) => setArtSearch(e.target.value)}
            placeholder="Search health articles..."
            className="rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-xs text-[#04395E]"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleArticles.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
              No health education articles have been published yet.
            </div>
          )}
          {visibleArticles.map((art) => (
            <article
              key={art.article_id}
              className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-[#EBF5FB] p-5 shadow-xs dark:border-sky-900 dark:bg-sky-950/60"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-[#075B8E]">{art.category}</span>
                  <span className="text-[#0D9488]">{art.read_minutes} min read</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-[#04395E] dark:text-white">{art.title}</h3>
                <p className="mt-1 text-xs text-[#075B8E]/85 dark:text-sky-100/85">{art.summary}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-sky-200/70 pt-3 text-xs">
                <span className="font-semibold text-[#075B8E]">By {art.author_name}</span>
                <button
                  type="button"
                  onClick={() => setActiveArticle(art)}
                  className="font-bold text-[#075B8E] underline hover:text-[#075B8E]"
                >
                  Read Full Guide →
                </button>
              </div>
            </article>
          ))}
        </div>

        {activeArticle && (
          <div className="rounded-2xl border-2 border-[#075B8E] bg-white p-6 shadow-md">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold text-[#075B8E]">
                  {activeArticle.category} · Published {activeArticle.published_date}
                </span>
                <h3 className="font-display text-xl font-bold text-[#04395E]">{activeArticle.title}</h3>
                <p className="text-xs font-semibold text-[#0D9488]">Author: {activeArticle.author_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="rounded-lg border border-sky-200 px-3 py-1 text-xs font-semibold text-[#075B8E]"
              >
                Close
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#075B8E]">{activeArticle.body}</p>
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
          className="space-y-3 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm lg:col-span-7 dark:border-sky-900 dark:bg-[#0B2233]"
        >
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">Direct Hospital Desk</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">{t('contactHeading')}</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              value={enquiryType}
              onChange={(e) => setEnquiryType(e.target.value)}
              aria-label="Enquiry type"
              className="rounded-xl border border-sky-200 bg-[#EBF5FB] px-3 py-2 text-xs font-semibold text-[#04395E]"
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
              className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-[#04395E]"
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
            <input type="text" required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
            <input type="email" required placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
            <input type="tel" required placeholder="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
          </div>

          <input type="text" required placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border border-sky-200 px-3 py-2 text-xs" />
          <textarea rows={3} required placeholder="Write your message, appointment question, or grievance details..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full rounded-xl border border-sky-200 px-3 py-2 text-xs" />

          <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-[#075B8E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E]">
            <Send className="h-3.5 w-3.5" />
            Submit Enquiry
          </button>
          {enqFeedback && <p className="text-xs font-semibold text-[#0D9488]">{enqFeedback}</p>}
        </form>

        {/* Careers & Application Tracker Summary */}
        <div className="space-y-4 rounded-2xl border border-sky-200 bg-[#EBF5FB] p-6 shadow-sm lg:col-span-5 dark:border-sky-900 dark:bg-sky-950/60">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">Join Our Medical Team</span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] dark:text-white">{t('careersHeading')}</h2>
          </div>

          <div className="space-y-2.5">
            {vacancies.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/60 p-5 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
                No open vacancies are listed right now. Post openings from the Admin Portal.
              </div>
            )}
            {vacancies.map((v) => (
              <div key={v.vacancy_id} className="rounded-xl border border-sky-200 bg-white p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-bold text-[#04395E]">{v.title}</div>
                    <div className="text-[11px] font-semibold text-[#0D9488]">
                      {v.department_name} · {v.employment_type} · {v.experience_required}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedVacancy(v)}
                    className="shrink-0 rounded-lg bg-[#075B8E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#04395E]"
                  >
                    Apply
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[#075B8E]/80">{v.qualifications}</p>
              </div>
            ))}
          </div>

          {/* Application Status Check */}
          <form onSubmit={handleCheckStatus} className="space-y-2 border-t border-sky-200 pt-3 text-xs">
            <div className="font-bold text-[#04395E]">Track Job Application Status</div>
            <div className="flex flex-wrap gap-2">
              <input type="text" required placeholder="Ref ID (APP-XXX)" value={checkAppId} onChange={(e) => setCheckAppId(e.target.value)} className="flex-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 font-mono text-xs" />
              <input type="email" required placeholder="Email" value={checkEmail} onChange={(e) => setCheckEmail(e.target.value)} className="flex-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs" />
              <button type="submit" className="rounded-lg bg-[#075B8E] px-3 py-1.5 font-semibold text-white">Check</button>
            </div>
            {statusError && <p className="text-[#075B8E]">{statusError}</p>}
            {statusResult && (
              <div className="rounded-xl bg-white p-3 text-xs">
                <div className="font-bold text-[#04395E]">
                  {String(statusResult.job_title)} — Status: <span className="text-[#0D9488]">{String(statusResult.status)}</span>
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
        <div className="rounded-xl border border-sky-300 bg-[#EBF5FB] p-4 text-xs font-semibold text-[#075B8E]">
          {appFeedback}
        </div>
      )}

      {selectedVacancy && (
        <form onSubmit={submitJobApp} className="space-y-4 rounded-2xl border-2 border-[#075B8E] bg-white p-6 shadow-md">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#04395E]">
              Apply for: {selectedVacancy.title} ({selectedVacancy.department_name})
            </h3>
            <button type="button" onClick={() => setSelectedVacancy(null)} className="text-xs font-semibold text-[#075B8E]">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input type="text" required placeholder="Full Name" value={appName} onChange={(e) => setAppName(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
            <input type="email" required placeholder="Email Address" value={appEmail} onChange={(e) => setAppEmail(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
            <input type="tel" required placeholder="Phone Number" value={appPhone} onChange={(e) => setAppPhone(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input type="text" required placeholder="Qualifications (e.g. B.Sc Nursing, ACLS)" value={appQual} onChange={(e) => setAppQual(e.target.value)} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
            <input type="number" min={0} step={0.5} placeholder="Years Experience" value={appExp} onChange={(e) => setAppExp(Number(e.target.value))} className="rounded-xl border border-sky-200 px-3 py-2 text-xs" />
          </div>
          <textarea rows={2} placeholder="Brief cover note (optional)" value={appCover} onChange={(e) => setAppCover(e.target.value)} className="w-full rounded-xl border border-sky-200 px-3 py-2 text-xs" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-sky-300 bg-[#EBF5FB] px-3.5 py-2 text-xs font-semibold text-[#075B8E]">
              <Upload className="h-3.5 w-3.5" />
              <span>{resumeFile ? `Selected: ${resumeFile.name}` : 'Upload Resume (.pdf, .doc, .docx)'}</span>
              <input type="file" accept=".pdf,.doc,.docx" onChange={handleResumeSelect} className="hidden" />
            </label>
            <button type="submit" className="rounded-xl bg-[#075B8E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E]">
              Submit Job Application
            </button>
          </div>
          {appFeedback && <p className="text-xs font-semibold text-[#075B8E]">{appFeedback}</p>}
        </form>
      )}
    </div>
  );
};
