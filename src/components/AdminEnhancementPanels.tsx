import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  EyeOff,
  FileCheck2,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  CampusGuideEntry,
  CaregiverAuthorizationItem,
  ContactEnquiryItem,
  HealthArticleItem,
  HospitalEventItem,
  HospitalFloorItem,
  HospitalGalleryItem,
  HospitalLocationNode,
  HospitalTransparencyItem,
  InsuranceProviderItem,
  JobVacancyItem,
  PreparationGuideItem,
  TreatmentPricingItem,
  VerifiedReviewItem,
} from '../types/roleHospital';

interface AdminEnhancementPanelsProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

type SubTab =
  | 'site_settings'
  | 'map'
  | 'pricing'
  | 'reviews'
  | 'prep_quality'
  | 'events_media'
  | 'enquiries_careers'
  | 'caregivers_audit';

const DEFAULT_SITE_FORM: Record<string, string> = {
  hospital_name: '',
  tagline: '',
  hero_badge: '',
  hero_description: '',
  emergency_phone: '',
  ambulance_phone: '',
  emergency_location: '',
  emergency_note: '',
  stat_1_label: '',
  stat_1_value: '',
  stat_2_label: '',
  stat_2_value: '',
  stat_3_label: '',
  stat_3_value: '',
  contact_address: '',
  contact_email: '',
  footer_copyright: '',
  bank_account_name: '',
  bank_name: '',
  bank_account_number: '',
  bank_ifsc_code: '',
  bank_upi_id: '',
  bank_qr_image_url: '',
};

const INPUT_CLASS =
  'w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-xs text-[#183247] placeholder:text-slate-400 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#04395E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#075B8E] disabled:opacity-60';

const BTN_GHOST =
  'inline-flex items-center justify-center gap-1 rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200';

const EmptyHint: React.FC<{ text: string }> = ({ text }) => (
  <div className="rounded-xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/50 px-4 py-6 text-center text-xs text-[#4E6980] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
    {text}
  </div>
);

export const AdminEnhancementPanels: React.FC<AdminEnhancementPanelsProps> = ({ onNotify }) => {
  const [subTab, setSubTab] = useState<SubTab>('site_settings');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Site Settings
  const [siteForm, setSiteForm] = useState<Record<string, string>>(DEFAULT_SITE_FORM);

  // Data sets
  const [floors, setFloors] = useState<HospitalFloorItem[]>([]);
  const [locations, setLocations] = useState<HospitalLocationNode[]>([]);
  const [pricing, setPricing] = useState<TreatmentPricingItem[]>([]);
  const [insurers, setInsurers] = useState<InsuranceProviderItem[]>([]);
  const [insEnquiries, setInsEnquiries] = useState<Array<Record<string, unknown>>>([]);
  const [reviews, setReviews] = useState<VerifiedReviewItem[]>([]);
  const [prepGuides, setPrepGuides] = useState<PreparationGuideItem[]>([]);
  const [transparency, setTransparency] = useState<HospitalTransparencyItem[]>([]);
  const [events, setEvents] = useState<HospitalEventItem[]>([]);
  const [gallery, setGallery] = useState<HospitalGalleryItem[]>([]);
  const [articles, setArticles] = useState<HealthArticleItem[]>([]);
  const [enquiries, setEnquiries] = useState<ContactEnquiryItem[]>([]);
  const [vacancies, setVacancies] = useState<JobVacancyItem[]>([]);
  const [applications, setApplications] = useState<Array<Record<string, unknown>>>([]);
  const [caregivers, setCaregivers] = useState<CaregiverAuthorizationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [campusGuideEntries, setCampusGuideEntries] = useState<CampusGuideEntry[]>([]);

  // Campus Guide Form
  const [editingGuideId, setEditingGuideId] = useState<string | null>(null);
  const [guideTitle, setGuideTitle] = useState('');
  const [guideFloorWing, setGuideFloorWing] = useState('');
  const [guideDirections, setGuideDirections] = useState('');
  const [guideVisitingHours, setGuideVisitingHours] = useState('');
  const [guideAccessNote, setGuideAccessNote] = useState('');
  const [guideOrder, setGuideOrder] = useState(0);

  // Floor Form
  const [editingFloorNum, setEditingFloorNum] = useState<number | null>(null);
  const [floorNumber, setFloorNumber] = useState(0);
  const [floorName, setFloorName] = useState('');
  const [floorSubtitle, setFloorSubtitle] = useState('');
  const [floorExitNote, setFloorExitNote] = useState('');
  const [floorAccessNote, setFloorAccessNote] = useState('');

  // Map Location Form
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [locName, setLocName] = useState('');
  const [locCat, setLocCat] = useState('OPD');
  const [locFloor, setLocFloor] = useState(0);
  const [locWing, setLocWing] = useState('');
  const [locRoom, setLocRoom] = useState('');
  const [locHours, setLocHours] = useState('08:00 - 20:00');
  const [locDirections, setLocDirections] = useState('');
  const [locWheelchair, setLocWheelchair] = useState(true);
  const [locExit, setLocExit] = useState(false);

  // Pricing Form
  const [editingPricingId, setEditingPricingId] = useState<string | null>(null);
  const [prcTitle, setPrcTitle] = useState('');
  const [prcCat, setPrcCat] = useState('Consultation');
  const [prcMode, setPrcMode] = useState('Both');
  const [prcMin, setPrcMin] = useState(0);
  const [prcMax, setPrcMax] = useState(0);
  const [prcUnit, setPrcUnit] = useState('per visit');
  const [prcInc, setPrcInc] = useState('');

  // Insurance Form
  const [editingInsuranceId, setEditingInsuranceId] = useState<string | null>(null);
  const [insName, setInsName] = useState('');
  const [insPlans, setInsPlans] = useState('');
  const [insSteps, setInsSteps] = useState('');
  const [insPhone, setInsPhone] = useState('');
  const [insCashless, setInsCashless] = useState(true);

  // Review reply inline map
  const [reviewReplyDraft, setReviewReplyDraft] = useState<Record<string, string>>({});

  // Prep Guide Form
  const [editingPrepId, setEditingPrepId] = useState<string | null>(null);
  const [prepCat, setPrepCat] = useState('Blood Tests');
  const [prepTitle, setPrepTitle] = useState('');
  const [prepSummary, setPrepSummary] = useState('');
  const [prepChecklistText, setPrepChecklistText] = useState('');

  // Transparency Form
  const [editingTransparencyId, setEditingTransparencyId] = useState<string | null>(null);
  const [trnSection, setTrnSection] = useState<
    'overview' | 'accreditation' | 'rights' | 'safety' | 'privacy' | 'grievance'
  >('safety');
  const [trnTitle, setTrnTitle] = useState('');
  const [trnContent, setTrnContent] = useState('');

  // Event Form
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtCategory, setEvtCategory] = useState('Screening Camp');
  const [evtVenue, setEvtVenue] = useState('');
  const [evtDate, setEvtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evtTime, setEvtTime] = useState('09:00');
  const [evtSeats, setEvtSeats] = useState(50);
  const [evtStatus, setEvtStatus] = useState<'Upcoming' | 'Completed'>('Upcoming');

  // Gallery Form
  const [editingGalleryId, setEditingGalleryId] = useState<string | null>(null);
  const [galTitle, setGalTitle] = useState('');
  const [galCategory, setGalCategory] = useState('Campus');
  const [galImage, setGalImage] = useState('');
  const [galCaption, setGalCaption] = useState('');

  // Article Form
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [artTitle, setArtTitle] = useState('');
  const [artCat, setArtCat] = useState('Preventive Care');
  const [artSummary, setArtSummary] = useState('');
  const [artBody, setArtBody] = useState('');

  // Enquiry response map
  const [enqReplyDraft, setEnqReplyDraft] = useState<Record<string, string>>({});

  // Vacancy Form
  const [editingVacancyId, setEditingVacancyId] = useState<string | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobDept, setJobDept] = useState('');
  const [jobExp, setJobExp] = useState('');
  const [jobQual, setJobQual] = useState('');
  const [jobSummary, setJobSummary] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        siteRes,
        mapRes,
        prcRes,
        insRes,
        insEnqRes,
        revRes,
        prepRes,
        trnRes,
        evtRes,
        galRes,
        artRes,
        enqRes,
        carRes,
        cgRes,
        logRes,
        guideRes,
      ] = await Promise.all([
        roleHospitalApi.getPublicSiteSettings(),
        roleHospitalApi.getNavigationMap(),
        roleHospitalApi.getTreatmentPricing(),
        roleHospitalApi.getInsuranceProviders(),
        roleHospitalApi.adminGetInsuranceEnquiries(),
        roleHospitalApi.adminGetReviews(),
        roleHospitalApi.getPreparationGuides(),
        roleHospitalApi.getTransparencyInfo(),
        roleHospitalApi.getHospitalEvents(),
        roleHospitalApi.getGallery(),
        roleHospitalApi.getArticles(),
        roleHospitalApi.adminGetEnquiries(),
        roleHospitalApi.adminGetCareersOverview(),
        roleHospitalApi.adminGetCaregivers(),
        roleHospitalApi.adminGetAuditLogs(),
        roleHospitalApi.getCampusGuide(),
      ]);
      setSiteForm({ ...DEFAULT_SITE_FORM, ...(siteRes.settings || {}) });
      setFloors(mapRes.floors || []);
      setLocations(mapRes.locations || []);
      setPricing(prcRes.items || []);
      setInsurers(insRes.providers || []);
      setInsEnquiries(insEnqRes.enquiries || []);
      setReviews(revRes.reviews || []);
      setPrepGuides(prepRes.guides || []);
      setTransparency(trnRes.items || []);
      setEvents(evtRes.events || []);
      setGallery(galRes.items || []);
      setArticles(artRes.articles || []);
      setEnquiries(enqRes.enquiries || []);
      setVacancies(carRes.vacancies || []);
      setApplications(carRes.applications || []);
      setCaregivers(cgRes.authorizations || []);
      setAuditLogs(logRes.logs || []);
      setCampusGuideEntries(guideRes.entries || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load hospital settings & content.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function runMutation(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true);
    try {
      await action();
      onNotify('success', successMessage);
      await loadAll();
      return true;
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Action failed.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function resetFloorForm() {
    setEditingFloorNum(null);
    setFloorNumber(floors.length > 0 ? Math.max(...floors.map((f) => f.floor_number)) + 1 : 0);
    setFloorName('');
    setFloorSubtitle('');
    setFloorExitNote('');
    setFloorAccessNote('');
  }

  function resetLocationForm() {
    setEditingLocationId(null);
    setLocName('');
    setLocCat('OPD');
    setLocFloor(floors[0]?.floor_number ?? 0);
    setLocWing('');
    setLocRoom('');
    setLocHours('08:00 - 20:00');
    setLocDirections('');
    setLocWheelchair(true);
    setLocExit(false);
  }

  function resetPricingForm() {
    setEditingPricingId(null);
    setPrcTitle('');
    setPrcCat('Consultation');
    setPrcMode('Both');
    setPrcMin(0);
    setPrcMax(0);
    setPrcUnit('per visit');
    setPrcInc('');
  }

  function resetInsuranceForm() {
    setEditingInsuranceId(null);
    setInsName('');
    setInsPlans('');
    setInsSteps('');
    setInsPhone('');
    setInsCashless(true);
  }

  function resetPrepForm() {
    setEditingPrepId(null);
    setPrepCat('Blood Tests');
    setPrepTitle('');
    setPrepSummary('');
    setPrepChecklistText('');
  }

  function resetTransparencyForm() {
    setEditingTransparencyId(null);
    setTrnSection('safety');
    setTrnTitle('');
    setTrnContent('');
  }

  function resetEventForm() {
    setEditingEventId(null);
    setEvtTitle('');
    setEvtCategory('Screening Camp');
    setEvtVenue('');
    setEvtDate(new Date().toISOString().slice(0, 10));
    setEvtTime('09:00');
    setEvtSeats(50);
    setEvtStatus('Upcoming');
  }

  function resetGalleryForm() {
    setEditingGalleryId(null);
    setGalTitle('');
    setGalCategory('Campus');
    setGalImage('');
    setGalCaption('');
  }

  function resetArticleForm() {
    setEditingArticleId(null);
    setArtTitle('');
    setArtCat('Preventive Care');
    setArtSummary('');
    setArtBody('');
  }

  function resetVacancyForm() {
    setEditingVacancyId(null);
    setJobTitle('');
    setJobDept('');
    setJobExp('');
    setJobQual('');
    setJobSummary('');
  }

  function resetGuideForm() {
    setEditingGuideId(null);
    setGuideTitle('');
    setGuideFloorWing('');
    setGuideDirections('');
    setGuideVisitingHours('');
    setGuideAccessNote('');
    setGuideOrder(campusGuideEntries.length);
  }

  const subTabs: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'site_settings', label: 'Site Information & Payment QR', icon: Building2 },
    { id: 'map', label: 'Campus Guide & Map', icon: MapPin },
    { id: 'pricing', label: 'Cost Estimates', icon: DollarSign },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'prep_quality', label: 'Preparation & Policies', icon: ClipboardCheck },
    { id: 'events_media', label: 'Events & Media', icon: CalendarDays },
    { id: 'enquiries_careers', label: 'Enquiries & Careers', icon: Briefcase },
    { id: 'caregivers_audit', label: 'Caregivers & Audit', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBE6F5] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-base font-bold text-[#04395E] dark:text-white">
            Hospital Site Settings &amp; Content Operations
          </h2>
          <p className="text-xs text-[#4E6980] dark:text-slate-400">
            All campus floors, rooms, pricing, policies, events, and homepage stats start empty so you control exactly what appears to patients.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className={BTN_GHOST}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reload Data
        </button>
      </div>

      {/* Horizontally scrollable sub-tabs */}
      <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1">
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                active
                  ? 'border-[#04395E] bg-[#04395E] text-white shadow-xs'
                  : 'border-[#CBE6F5] bg-white text-[#04395E] hover:bg-[#E8F4FC] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#CBE6F5] bg-white p-10 text-center text-xs text-[#4E6980] dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[#0D9488]" />
          Loading hospital settings and modules...
        </div>
      ) : (
        <>
          {/* 0. SITE INFO, EMERGENCY & DYNAMIC STATS */}
          {subTab === 'site_settings' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runMutation(
                  () => roleHospitalApi.adminSaveSiteSettings(siteForm),
                  'Hospital site details & stats saved live.'
                );
              }}
              className="space-y-5 rounded-2xl border border-[#CBE6F5] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBE6F5] pb-3 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                    Hospital Identity, Emergency Contacts &amp; Homepage Stats
                  </h3>
                  <p className="text-xs text-[#4E6980] dark:text-slate-400">
                    Leave any stat value blank to display the live count directly from the hospital database.
                  </p>
                </div>
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                  <Save className="h-3.5 w-3.5" /> Save Site Settings
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#075B8E] dark:text-sky-300">
                    Hospital Branding &amp; Hero
                  </h4>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Hospital Name</span>
                    <input
                      type="text"
                      value={siteForm.hospital_name}
                      onChange={(e) => setSiteForm((p) => ({ ...p, hospital_name: e.target.value }))}
                      placeholder="e.g. LifePulse Hospital"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Tagline</span>
                    <input
                      type="text"
                      value={siteForm.tagline}
                      onChange={(e) => setSiteForm((p) => ({ ...p, tagline: e.target.value }))}
                      placeholder="e.g. Smart Clinical Care & Live Scheduling"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Hero Badge Label</span>
                    <input
                      type="text"
                      value={siteForm.hero_badge}
                      onChange={(e) => setSiteForm((p) => ({ ...p, hero_badge: e.target.value }))}
                      placeholder="e.g. 24/7 Multi-Specialty Hospital"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Hero Description</span>
                    <textarea
                      rows={3}
                      value={siteForm.hero_description}
                      onChange={(e) => setSiteForm((p) => ({ ...p, hero_description: e.target.value }))}
                      placeholder="Brief introduction displayed on the homepage hero..."
                      className={INPUT_CLASS}
                    />
                  </label>
                </div>

                <div className="space-y-3 rounded-xl border-2 border-red-300 bg-red-50/70 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                  <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-700 dark:text-red-300">
                    <span className="inline-block h-2 w-2 rounded-full bg-red-600" />
                    Emergency Signs &amp; Contact Details
                  </h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-red-900 dark:text-red-200">Emergency Helpline</span>
                      <input
                        type="text"
                        value={siteForm.emergency_phone}
                        onChange={(e) => setSiteForm((p) => ({ ...p, emergency_phone: e.target.value }))}
                        placeholder="e.g. 108 / 112"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-red-900 dark:text-red-200">Ambulance Dispatch</span>
                      <input
                        type="text"
                        value={siteForm.ambulance_phone}
                        onChange={(e) => setSiteForm((p) => ({ ...p, ambulance_phone: e.target.value }))}
                        placeholder="e.g. +91-80-2699-0911"
                        className={INPUT_CLASS}
                      />
                    </label>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-red-900 dark:text-red-200">Emergency Entrance / Location</span>
                    <input
                      type="text"
                      value={siteForm.emergency_location}
                      onChange={(e) => setSiteForm((p) => ({ ...p, emergency_location: e.target.value }))}
                      placeholder="e.g. Ground Floor, Gate 1 Trauma Bay"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-red-900 dark:text-red-200">Emergency Triage Notice</span>
                    <textarea
                      rows={3}
                      value={siteForm.emergency_note}
                      onChange={(e) => setSiteForm((p) => ({ ...p, emergency_note: e.target.value }))}
                      placeholder="Shown inside red emergency alert banners across the site..."
                      className={INPUT_CLASS}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#075B8E] dark:text-sky-300">
                  Editable Homepage Stats (Leave Value Blank to Use Live DB Count)
                </h4>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {([1, 2, 3] as const).map((idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-xl border border-[#CBE6F5] bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="text-[11px] font-bold text-[#0D9488]">Stat Card #{idx}</div>
                      <input
                        type="text"
                        value={siteForm[`stat_${idx}_label`] || ''}
                        onChange={(e) =>
                          setSiteForm((p) => ({ ...p, [`stat_${idx}_label`]: e.target.value }))
                        }
                        placeholder={
                          idx === 1
                            ? 'Label (default: Registered Doctors)'
                            : idx === 2
                              ? 'Label (default: Clinical Departments)'
                              : 'Label (default: 24/7 Emergency)'
                        }
                        className={INPUT_CLASS}
                      />
                      <input
                        type="text"
                        value={siteForm[`stat_${idx}_value`] || ''}
                        onChange={(e) =>
                          setSiteForm((p) => ({ ...p, [`stat_${idx}_value`]: e.target.value }))
                        }
                        placeholder={
                          idx === 3 ? 'Value (e.g. 24/7 Open)' : 'Custom value (optional)'
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/50 p-4 md:grid-cols-3 dark:border-slate-800 dark:bg-slate-800/40">
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#04395E] dark:text-slate-200">Campus Address</span>
                  <input
                    type="text"
                    value={siteForm.contact_address}
                    onChange={(e) => setSiteForm((p) => ({ ...p, contact_address: e.target.value }))}
                    placeholder="Street, City, PIN"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#04395E] dark:text-slate-200">Public Contact Email</span>
                  <input
                    type="email"
                    value={siteForm.contact_email}
                    onChange={(e) => setSiteForm((p) => ({ ...p, contact_email: e.target.value }))}
                    placeholder="desk@hospital.org"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#04395E] dark:text-slate-200">Footer Copyright Line</span>
                  <input
                    type="text"
                    value={siteForm.footer_copyright}
                    onChange={(e) => setSiteForm((p) => ({ ...p, footer_copyright: e.target.value }))}
                    placeholder="e.g. © 2026 LifePulse Hospital"
                    className={INPUT_CLASS}
                  />
                </label>
              </div>

              <div className="space-y-4 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#0D9488]" />
                  <div>
                    <h4 className="text-sm font-bold text-[#04395E] dark:text-white">
                      Hospital Bank Account &amp; QR Code Payment Settings
                    </h4>
                    <p className="text-[11px] text-[#4E6980] dark:text-slate-400">
                      Displayed after every appointment booking so patients can pay by scanning the hospital bank QR code. If no custom QR image is uploaded, a scannable QR code is generated automatically from the UPI Identification below.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Account Holder Name</span>
                    <input
                      type="text"
                      value={siteForm.bank_account_name || ''}
                      onChange={(e) => setSiteForm((p) => ({ ...p, bank_account_name: e.target.value }))}
                      placeholder="LifePulse Hospital Care Account"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Bank Name</span>
                    <input
                      type="text"
                      value={siteForm.bank_name || ''}
                      onChange={(e) => setSiteForm((p) => ({ ...p, bank_name: e.target.value }))}
                      placeholder="National Care Bank"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">UPI Identification</span>
                    <input
                      type="text"
                      value={siteForm.bank_upi_id || ''}
                      onChange={(e) => setSiteForm((p) => ({ ...p, bank_upi_id: e.target.value }))}
                      placeholder="lifepulsehospital@upi"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Bank Account Number</span>
                    <input
                      type="text"
                      value={siteForm.bank_account_number || ''}
                      onChange={(e) => setSiteForm((p) => ({ ...p, bank_account_number: e.target.value }))}
                      placeholder="Enter official account number"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Branch / IFSC Code</span>
                    <input
                      type="text"
                      value={siteForm.bank_ifsc_code || ''}
                      onChange={(e) => setSiteForm((p) => ({ ...p, bank_ifsc_code: e.target.value }))}
                      placeholder="Enter IFSC or routing code"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Upload Custom Bank QR Image (Optional)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 1_000_000) {
                          onNotify('error', 'QR image file must be under 1 MB.');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            setSiteForm((p) => ({ ...p, bank_qr_image_url: reader.result as string }));
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                      className="w-full rounded-xl border border-[#CBE6F5] bg-white px-2.5 py-1.5 text-[11px] text-[#183247]"
                    />
                  </label>
                </div>
                {siteForm.bank_qr_image_url && (
                  <div className="flex items-center gap-4 rounded-xl border border-[#CBE6F5] bg-white p-3">
                    <img
                      src={siteForm.bank_qr_image_url}
                      alt="Uploaded hospital bank QR code preview"
                      className="h-20 w-20 rounded-lg border border-[#CBE6F5] object-contain"
                    />
                    <div className="text-xs text-[#4E6980]">
                      <p className="font-semibold text-[#04395E]">Custom QR code image active</p>
                      <button
                        type="button"
                        onClick={() => setSiteForm((p) => ({ ...p, bank_qr_image_url: '' }))}
                        className="mt-1 inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove Image &amp; Use Auto-Generated QR
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </form>
          )}

          {/* 1. FLOORS & MAP LOCATIONS */}
          {subTab === 'map' && (
            <div className="space-y-5">
              {/* Floors CRUD */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      floor_number: Number(floorNumber),
                      floor_name: floorName,
                      subtitle: floorSubtitle,
                      emergency_exit_note: floorExitNote,
                      accessibility_note: floorAccessNote,
                    };
                    const promise =
                      editingFloorNum !== null
                        ? runMutation(
                            () => roleHospitalApi.adminUpdateFloor(editingFloorNum, payload),
                            `Updated Floor ${editingFloorNum}.`
                          )
                        : runMutation(
                            () => roleHospitalApi.adminAddFloor(payload),
                            `Added Floor ${floorNumber} (${floorName}).`
                          );
                    void promise.then((ok) => {
                      if (ok) resetFloorForm();
                    });
                  }}
                  className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                      <Layers className="h-4 w-4 text-[#0D9488]" />
                      {editingFloorNum !== null ? `Edit Floor ${editingFloorNum}` : 'Add Hospital Floor'}
                    </h3>
                    {editingFloorNum !== null && (
                      <button type="button" onClick={resetFloorForm} className="text-xs font-semibold text-[#075B8E] hover:underline">
                        Cancel
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={-2}
                      max={20}
                      required
                      disabled={editingFloorNum !== null}
                      value={floorNumber}
                      onChange={(e) => setFloorNumber(Number(e.target.value))}
                      placeholder="No."
                      className={INPUT_CLASS}
                    />
                    <input
                      type="text"
                      required
                      value={floorName}
                      onChange={(e) => setFloorName(e.target.value)}
                      placeholder="Floor Name (e.g. Ground Floor)"
                      className={`${INPUT_CLASS} col-span-2`}
                    />
                  </div>
                  <input
                    type="text"
                    value={floorSubtitle}
                    onChange={(e) => setFloorSubtitle(e.target.value)}
                    placeholder="Departments / summary on this floor"
                    className={INPUT_CLASS}
                  />
                  <input
                    type="text"
                    value={floorExitNote}
                    onChange={(e) => setFloorExitNote(e.target.value)}
                    placeholder="Emergency exit instructions (shown in red)"
                    className={INPUT_CLASS}
                  />
                  <input
                    type="text"
                    value={floorAccessNote}
                    onChange={(e) => setFloorAccessNote(e.target.value)}
                    placeholder="Lift / wheelchair accessibility note"
                    className={INPUT_CLASS}
                  />
                  <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                    {editingFloorNum !== null ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {editingFloorNum !== null ? 'Update Floor' : 'Add Floor'}
                  </button>
                </form>

                <div className="rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-3 text-sm font-bold text-[#04395E] dark:text-white">
                    Hospital Floors ({floors.length})
                  </h3>
                  {floors.length === 0 ? (
                    <EmptyHint text="No floors configured yet. Add your first floor on the left to build the campus map." />
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
                      {floors.map((fl) => (
                        <div
                          key={fl.floor_number}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                        >
                          <div>
                            <div className="font-semibold text-[#04395E] dark:text-white">
                              Floor {fl.floor_number} — {fl.floor_name}
                            </div>
                            {fl.subtitle && <div className="mt-0.5 text-[#4E6980] dark:text-slate-300">{fl.subtitle}</div>}
                            {fl.emergency_exit_note && (
                              <div className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                                Emergency Exit: {fl.emergency_exit_note}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFloorNum(fl.floor_number);
                                setFloorNumber(fl.floor_number);
                                setFloorName(fl.floor_name);
                                setFloorSubtitle(fl.subtitle || '');
                                setFloorExitNote(fl.emergency_exit_note || '');
                                setFloorAccessNote(fl.accessibility_note || '');
                              }}
                              className="rounded-lg border border-[#CBE6F5] bg-white p-1.5 text-[#075B8E] hover:bg-[#D5ECF7]"
                              title="Edit floor"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runMutation(
                                  () => roleHospitalApi.adminDeleteFloor(fl.floor_number),
                                  `Deleted Floor ${fl.floor_number} and its rooms.`
                                )
                              }
                              className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                              title="Delete floor"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Map Locations CRUD */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      name: locName,
                      category: locCat,
                      floor_number: locFloor,
                      wing: locWing,
                      room_code: locRoom,
                      wheelchair_accessible: locWheelchair,
                      is_emergency_exit: locExit,
                      directions_note: locDirections,
                      hours: locHours || '08:00 - 20:00',
                    };
                    const promise = editingLocationId
                      ? runMutation(
                          () => roleHospitalApi.adminUpdateLocation(editingLocationId, payload),
                          `Updated location "${locName}".`
                        )
                      : runMutation(
                          () => roleHospitalApi.adminAddLocation(payload),
                          `Added location "${locName}".`
                        );
                    void promise.then((ok) => {
                      if (ok) resetLocationForm();
                    });
                  }}
                  className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                      {editingLocationId ? 'Edit Room / Facility' : 'Add Room / Facility'}
                    </h3>
                    {editingLocationId && (
                      <button type="button" onClick={resetLocationForm} className="text-xs font-semibold text-[#075B8E] hover:underline">
                        Cancel
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={locName}
                    onChange={(e) => setLocName(e.target.value)}
                    placeholder="Facility Name (e.g., Main Reception)"
                    className={INPUT_CLASS}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={locCat}
                      onChange={(e) => setLocCat(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="OPD">OPD</option>
                      <option value="Emergency">Emergency</option>
                      <option value="Diagnostics">Diagnostics</option>
                      <option value="Pharmacy">Pharmacy</option>
                      <option value="Support">Support</option>
                      <option value="Exit">Emergency Exit</option>
                    </select>
                    {floors.length > 0 ? (
                      <select
                        value={locFloor}
                        onChange={(e) => setLocFloor(Number(e.target.value))}
                        className={INPUT_CLASS}
                      >
                        {floors.map((fl) => (
                          <option key={fl.floor_number} value={fl.floor_number}>
                            Floor {fl.floor_number} — {fl.floor_name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="number"
                        min={-2}
                        max={20}
                        value={locFloor}
                        onChange={(e) => setLocFloor(Number(e.target.value))}
                        placeholder="Floor #"
                        className={INPUT_CLASS}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={locWing}
                      onChange={(e) => setLocWing(e.target.value)}
                      placeholder="Wing (e.g. East Wing)"
                      className={INPUT_CLASS}
                    />
                    <input
                      type="text"
                      value={locRoom}
                      onChange={(e) => setLocRoom(e.target.value)}
                      placeholder="Room Code"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <input
                    type="text"
                    value={locHours}
                    onChange={(e) => setLocHours(e.target.value)}
                    placeholder="Hours (e.g. 24/7 or 08:00 - 20:00)"
                    className={INPUT_CLASS}
                  />
                  <textarea
                    rows={2}
                    required
                    value={locDirections}
                    onChange={(e) => setLocDirections(e.target.value)}
                    placeholder="Walking directions from entrance..."
                    className={INPUT_CLASS}
                  />
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#183247] dark:text-slate-200">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={locWheelchair}
                        onChange={(e) => setLocWheelchair(e.target.checked)}
                      />
                      Wheelchair Accessible
                    </label>
                    <label className="flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-300">
                      <input
                        type="checkbox"
                        checked={locExit}
                        onChange={(e) => setLocExit(e.target.checked)}
                      />
                      Emergency Exit
                    </label>
                  </div>
                  <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                    {editingLocationId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {editingLocationId ? 'Update Location' : 'Save Location Node'}
                  </button>
                </form>

                <div className="rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-3 text-sm font-bold text-[#04395E] dark:text-white">
                    Rooms &amp; Map Nodes ({locations.length})
                  </h3>
                  {locations.length === 0 ? (
                    <EmptyHint text="No hospital rooms or departments have been added to the floor map yet." />
                  ) : (
                    <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 text-xs">
                      {locations.map((loc) => (
                        <div
                          key={loc.location_id}
                          className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                            loc.is_emergency_exit || loc.category === 'Emergency'
                              ? 'border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/20'
                              : 'border-[#CBE6F5] bg-[#EBF5FB]/60 dark:border-slate-800 dark:bg-slate-800/50'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-[#04395E] dark:text-white">
                              {loc.name} · Floor {loc.floor_number}
                              {loc.wing || loc.room_code ? ` (${[loc.wing, loc.room_code].filter(Boolean).join(', ')})` : ''}
                            </div>
                            <div className="mt-0.5 text-[#4E6980] dark:text-slate-300">{loc.directions_note}</div>
                            <div className="mt-1 text-[11px] font-medium text-[#0D9488]">
                              {loc.category} · {loc.wheelchair_accessible ? 'Wheelchair Accessible' : 'Stair Access'}
                              {loc.is_emergency_exit ? (
                                <span className="ml-1.5 font-bold text-red-700">· Emergency Exit</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLocationId(loc.location_id);
                                setLocName(loc.name);
                                setLocCat(loc.category);
                                setLocFloor(loc.floor_number);
                                setLocWing(loc.wing || '');
                                setLocRoom(loc.room_code || '');
                                setLocHours(loc.hours || '08:00 - 20:00');
                                setLocDirections(loc.directions_note || '');
                                setLocWheelchair(Boolean(loc.wheelchair_accessible));
                                setLocExit(Boolean(loc.is_emergency_exit));
                              }}
                              className="rounded-lg border border-[#CBE6F5] bg-white p-1.5 text-[#075B8E] hover:bg-[#D5ECF7]"
                              title="Edit location"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runMutation(
                                  () => roleHospitalApi.adminDeleteLocation(loc.location_id),
                                  `Deleted location ${loc.name}.`
                                )
                              }
                              className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                              title="Delete location"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Head-Coordinator Campus Guide Entries */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      title: guideTitle.trim(),
                      floor_wing: guideFloorWing.trim(),
                      directions: guideDirections.trim(),
                      visiting_hours: guideVisitingHours.trim(),
                      accessibility_note: guideAccessNote.trim(),
                      display_order: Number(guideOrder) || 0,
                    };
                    if (!payload.title || !payload.floor_wing || !payload.directions) {
                      onNotify('error', 'Section title, floor or wing, and directions are required.');
                      return;
                    }
                    void runMutation(
                      () =>
                        editingGuideId
                          ? roleHospitalApi.adminUpdateCampusGuide(editingGuideId, payload)
                          : roleHospitalApi.adminAddCampusGuide(payload),
                      editingGuideId ? 'Campus guide entry updated.' : 'Campus guide entry added.'
                    ).then((ok) => {
                      if (ok) resetGuideForm();
                    });
                  }}
                  className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                      {editingGuideId ? 'Edit Campus Guide Entry' : 'Add Campus Guide Detail'}
                    </h3>
                    {editingGuideId && (
                      <button type="button" onClick={resetGuideForm} className="text-xs font-semibold text-[#075B8E]">
                        Cancel
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#4E6980] dark:text-slate-400">
                    Entries added here by the Head-Coordinator appear immediately on the public Campus Guide page for patients and visitors.
                  </p>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Section / Facility Title</span>
                    <input
                      type="text"
                      required
                      value={guideTitle}
                      onChange={(e) => setGuideTitle(e.target.value)}
                      placeholder="Example: Main Reception & Outpatient Desk"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="col-span-2 block space-y-1 text-xs">
                      <span className="font-semibold text-[#04395E] dark:text-slate-200">Floor / Wing</span>
                      <input
                        type="text"
                        required
                        value={guideFloorWing}
                        onChange={(e) => setGuideFloorWing(e.target.value)}
                        placeholder="Ground Floor, East Wing"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-[#04395E] dark:text-slate-200">Order</span>
                      <input
                        type="number"
                        value={guideOrder}
                        onChange={(e) => setGuideOrder(Number(e.target.value))}
                        className={INPUT_CLASS}
                      />
                    </label>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Step-by-Step Directions</span>
                    <textarea
                      required
                      rows={3}
                      value={guideDirections}
                      onChange={(e) => setGuideDirections(e.target.value)}
                      placeholder="Describe landmarks, elevators, and hallway turns..."
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Visiting Hours (Optional)</span>
                    <input
                      type="text"
                      value={guideVisitingHours}
                      onChange={(e) => setGuideVisitingHours(e.target.value)}
                      placeholder="08:00 AM - 08:00 PM Daily"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#04395E] dark:text-slate-200">Accessibility Note (Optional)</span>
                    <input
                      type="text"
                      value={guideAccessNote}
                      onChange={(e) => setGuideAccessNote(e.target.value)}
                      placeholder="Wheelchair ramp & lift access available"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                    {editingGuideId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {editingGuideId ? 'Update Campus Guide Entry' : 'Save Campus Guide Entry'}
                  </button>
                </form>

                <div className="rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-3 text-sm font-bold text-[#04395E] dark:text-white">
                    Published Campus Guide Details ({campusGuideEntries.length})
                  </h3>
                  {campusGuideEntries.length === 0 ? (
                    <EmptyHint text="No campus guide entries published yet. Use the form on the left to guide patients and visitors through the hospital." />
                  ) : (
                    <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1 text-xs">
                      {campusGuideEntries.map((entry) => (
                        <div
                          key={entry.guide_id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-[#04395E] dark:text-white">{entry.title}</span>
                              <span className="rounded-md bg-[#0D9488]/15 px-2 py-0.5 text-[11px] font-semibold text-[#0D9488]">
                                {entry.floor_wing}
                              </span>
                              <span className="text-[11px] text-[#4E6980]">Order #{entry.display_order}</span>
                            </div>
                            <p className="text-[#183247] dark:text-slate-200">{entry.directions}</p>
                            <div className="flex flex-wrap gap-3 text-[11px] text-[#4E6980] dark:text-slate-400">
                              {entry.visiting_hours && <span>Hours: {entry.visiting_hours}</span>}
                              {entry.accessibility_note && <span>Accessibility: {entry.accessibility_note}</span>}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGuideId(entry.guide_id);
                                setGuideTitle(entry.title);
                                setGuideFloorWing(entry.floor_wing);
                                setGuideDirections(entry.directions);
                                setGuideVisitingHours(entry.visiting_hours || '');
                                setGuideAccessNote(entry.accessibility_note || '');
                                setGuideOrder(entry.display_order || 0);
                              }}
                              className="rounded-lg border border-[#CBE6F5] bg-white p-1.5 text-[#075B8E] hover:bg-[#D5ECF7]"
                              title="Edit campus guide entry"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runMutation(
                                  () => roleHospitalApi.adminDeleteCampusGuide(entry.guide_id),
                                  `Removed campus guide entry: ${entry.title}.`
                                )
                              }
                              className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                              title="Delete campus guide entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. PRICING */}
          {subTab === 'pricing' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const payload = {
                    category: prcCat,
                    title: prcTitle,
                    consultation_mode: prcMode,
                    min_cost: Number(prcMin),
                    max_cost: Number(prcMax),
                    unit_label: prcUnit,
                    included_notes: prcInc || 'Standard hospital consultation & summary',
                  };
                  const promise = editingPricingId
                    ? runMutation(
                        () => roleHospitalApi.adminUpdatePricing(editingPricingId, payload),
                        `Updated pricing item "${prcTitle}".`
                      )
                    : runMutation(
                        () => roleHospitalApi.adminAddPricing(payload),
                        `Added pricing item "${prcTitle}".`
                      );
                  void promise.then((ok) => {
                    if (ok) resetPricingForm();
                  });
                }}
                className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                    {editingPricingId ? 'Edit Cost Estimate' : 'Add Cost Estimate'}
                  </h3>
                  {editingPricingId && (
                    <button type="button" onClick={resetPricingForm} className="text-xs font-semibold text-[#075B8E] hover:underline">
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={prcTitle}
                  onChange={(e) => setPrcTitle(e.target.value)}
                  placeholder="Service / Procedure Title"
                  className={INPUT_CLASS}
                />
                <div className="grid grid-cols-2 gap-2">
                  <select value={prcCat} onChange={(e) => setPrcCat(e.target.value)} className={INPUT_CLASS}>
                    <option value="Consultation">Consultation</option>
                    <option value="Diagnostics">Diagnostics</option>
                    <option value="Procedure">Procedure</option>
                    <option value="Room Category">Room Category</option>
                    <option value="Additional Service">Additional Service</option>
                  </select>
                  <select value={prcMode} onChange={(e) => setPrcMode(e.target.value)} className={INPUT_CLASS}>
                    <option value="Both">Online &amp; Offline</option>
                    <option value="Offline">Offline</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={prcMin}
                    onChange={(e) => setPrcMin(Number(e.target.value))}
                    placeholder="Min"
                    className={INPUT_CLASS}
                  />
                  <input
                    type="number"
                    min={0}
                    value={prcMax}
                    onChange={(e) => setPrcMax(Number(e.target.value))}
                    placeholder="Max"
                    className={INPUT_CLASS}
                  />
                  <input
                    type="text"
                    value={prcUnit}
                    onChange={(e) => setPrcUnit(e.target.value)}
                    placeholder="Unit"
                    className={INPUT_CLASS}
                  />
                </div>
                <textarea
                  rows={2}
                  value={prcInc}
                  onChange={(e) => setPrcInc(e.target.value)}
                  placeholder="Included clinical items..."
                  className={INPUT_CLASS}
                />
                <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                  {editingPricingId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {editingPricingId ? 'Update Pricing Entry' : 'Add Pricing Entry'}
                </button>
              </form>

              <div className="rounded-2xl border border-[#CBE6F5] bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 text-sm font-bold text-[#04395E] dark:text-white">
                  Transparent Pricing Catalog ({pricing.length})
                </h3>
                {pricing.length === 0 ? (
                  <EmptyHint text="No cost estimates published yet. Add fees or package ranges on the left." />
                ) : (
                  <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 text-xs">
                    {pricing.map((p) => (
                      <div
                        key={p.pricing_id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <div>
                          <div className="font-semibold text-[#04395E] dark:text-white">
                            {p.title} ({p.category})
                          </div>
                          <div className="mt-0.5 font-mono font-bold text-[#0D9488]">
                            ${p.min_cost} – ${p.max_cost} {p.unit_label}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#4E6980] dark:text-slate-300">{p.included_notes}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPricingId(p.pricing_id);
                              setPrcTitle(p.title);
                              setPrcCat(p.category);
                              setPrcMode(p.consultation_mode || 'Both');
                              setPrcMin(p.min_cost);
                              setPrcMax(p.max_cost);
                              setPrcUnit(p.unit_label || 'per visit');
                              setPrcInc(p.included_notes || '');
                            }}
                            className="rounded-lg border border-[#CBE6F5] bg-white p-1.5 text-[#075B8E] hover:bg-[#D5ECF7]"
                            title="Edit pricing"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runMutation(
                                () => roleHospitalApi.adminDeletePricing(p.pricing_id),
                                `Deleted pricing item "${p.title}".`
                              )
                            }
                            className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                            title="Delete pricing"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. REVIEWS */}
          {subTab === 'reviews' && (
            <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                Verified Patient Reviews Moderation ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <EmptyHint text="No verified patient reviews submitted yet." />
              ) : (
                <div className="space-y-3 text-xs">
                  {reviews.map((rev) => (
                    <div
                      key={rev.review_id}
                      className="space-y-2 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/50 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-[#04395E] dark:text-white">
                          {rev.patient_name_display} · {rev.doctor_name} · Overall {rev.overall_rating}/5
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            Number(rev.reported_count || 0) > 0
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-[#E8F4FC] text-[#04395E] border border-[#CBE6F5]'
                          }`}
                        >
                          {rev.status} {Number(rev.reported_count || 0) > 0 ? `· Flagged (${rev.reported_count})` : ''}
                        </span>
                      </div>
                      <p className="text-[#183247] dark:text-slate-200">{rev.comment}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reviewReplyDraft[rev.review_id] ?? rev.admin_reply ?? ''}
                          onChange={(e) =>
                            setReviewReplyDraft((prev) => ({ ...prev, [rev.review_id]: e.target.value }))
                          }
                          placeholder="Coordinator reply..."
                          className="min-w-[220px] flex-1 rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void runMutation(
                              () =>
                                roleHospitalApi.adminModerateReview(rev.review_id, {
                                  status: 'Approved',
                                  admin_reply: reviewReplyDraft[rev.review_id] ?? rev.admin_reply ?? '',
                                }),
                              `Approved review ${rev.review_id}.`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#04395E] px-3 py-1.5 font-semibold text-white hover:bg-[#075B8E]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Reply
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void runMutation(
                              () => roleHospitalApi.adminModerateReview(rev.review_id, { status: 'Hidden' }),
                              `Hidden review ${rev.review_id}.`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                        >
                          <EyeOff className="h-3.5 w-3.5" /> Hide
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. PREP GUIDES & TRANSPARENCY */}
          {subTab === 'prep_quality' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-4 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      category: prepCat,
                      title: prepTitle,
                      summary: prepSummary,
                      checklist: prepChecklistText
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    };
                    const promise = editingPrepId
                      ? runMutation(
                          () => roleHospitalApi.adminUpdatePrepGuide(editingPrepId, payload),
                          `Updated prep guide "${prepTitle}".`
                        )
                      : runMutation(
                          () => roleHospitalApi.adminAddPrepGuide(payload),
                          `Added prep guide "${prepTitle}".`
                        );
                    void promise.then((ok) => {
                      if (ok) resetPrepForm();
                    });
                  }}
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                      Patient Preparation Guides ({prepGuides.length})
                    </h3>
                    {editingPrepId && (
                      <button type="button" onClick={resetPrepForm} className="inline-flex items-center gap-1 text-xs font-semibold text-[#075B8E]">
                        <X className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={prepCat}
                      onChange={(e) => setPrepCat(e.target.value)}
                      placeholder="Category"
                      className={INPUT_CLASS}
                    />
                    <input
                      type="text"
                      required
                      value={prepTitle}
                      onChange={(e) => setPrepTitle(e.target.value)}
                      placeholder="Guide Title"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={prepSummary}
                    onChange={(e) => setPrepSummary(e.target.value)}
                    placeholder="Summary instructions"
                    className={INPUT_CLASS}
                  />
                  <textarea
                    rows={2}
                    value={prepChecklistText}
                    onChange={(e) => setPrepChecklistText(e.target.value)}
                    placeholder="Checklist items (one per line)..."
                    className={INPUT_CLASS}
                  />
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    {editingPrepId ? 'Update Prep Guide' : 'Add Prep Guide'}
                  </button>
                </form>
                {prepGuides.length === 0 ? (
                  <EmptyHint text="No preparation guides published yet." />
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                    {prepGuides.map((g) => (
                      <div key={g.guide_id} className="flex items-center justify-between gap-2 rounded-xl border border-[#CBE6F5] p-2.5 dark:border-slate-800">
                        <div className="min-w-0">
                          <span className="font-semibold text-[#04395E] dark:text-white">{g.title}</span>
                          <span className="ml-1.5 text-[11px] text-[#4E6980]">({g.category})</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPrepId(g.guide_id);
                              setPrepCat(g.category);
                              setPrepTitle(g.title);
                              setPrepSummary(g.summary);
                              setPrepChecklistText((g.checklist || []).join('\n'));
                            }}
                            className="rounded-lg border border-[#CBE6F5] p-1 text-[#075B8E] hover:bg-[#D5ECF7]"
                            title="Edit guide"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(
                                () => roleHospitalApi.adminDeletePrepGuide(g.guide_id),
                                `Deleted prep guide "${g.title}".`
                              )
                            }
                            className="rounded-lg border border-red-200 p-1 text-red-700 hover:bg-red-50"
                            title="Delete guide"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      section_key: trnSection,
                      title: trnTitle,
                      content: trnContent,
                    };
                    const promise = editingTransparencyId
                      ? runMutation(
                          () => roleHospitalApi.adminUpdateTransparency(editingTransparencyId, payload),
                          `Updated policy "${trnTitle}".`
                        )
                      : runMutation(
                          () => roleHospitalApi.adminAddTransparency(payload),
                          `Added policy "${trnTitle}".`
                        );
                    void promise.then((ok) => {
                      if (ok) resetTransparencyForm();
                    });
                  }}
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#04395E] dark:text-white">
                      Hospital Transparency &amp; Policies ({transparency.length})
                    </h3>
                    {editingTransparencyId && (
                      <button type="button" onClick={resetTransparencyForm} className="inline-flex items-center gap-1 text-xs font-semibold text-[#075B8E]">
                        <X className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={trnSection}
                      onChange={(e) =>
                        setTrnSection(
                          e.target.value as 'overview' | 'accreditation' | 'rights' | 'safety' | 'privacy' | 'grievance'
                        )
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="overview">Hospital Overview</option>
                      <option value="accreditation">Accreditations</option>
                      <option value="rights">Patient Rights</option>
                      <option value="safety">Infection &amp; Safety</option>
                      <option value="privacy">Data Privacy</option>
                      <option value="grievance">Grievance Charter</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={trnTitle}
                      onChange={(e) => setTrnTitle(e.target.value)}
                      placeholder="Policy Title"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={trnContent}
                    onChange={(e) => setTrnContent(e.target.value)}
                    placeholder="Verified hospital policy or standard content..."
                    className={INPUT_CLASS}
                  />
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    {editingTransparencyId ? 'Update Policy' : 'Add Transparency Record'}
                  </button>
                </form>
                {transparency.length === 0 ? (
                  <EmptyHint text="No hospital policies or accreditations added yet." />
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                    {transparency.map((t) => (
                      <div key={t.item_id} className="flex items-center justify-between gap-2 rounded-xl border border-[#CBE6F5] p-2.5 dark:border-slate-800">
                        <div className="min-w-0">
                          <span className="font-semibold text-[#04395E] dark:text-white">{t.title}</span>
                          <span className="ml-1.5 text-[11px] text-[#0D9488]">({t.section_key})</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTransparencyId(t.item_id);
                              setTrnSection(t.section_key);
                              setTrnTitle(t.title);
                              setTrnContent(t.content);
                            }}
                            className="rounded-lg border border-[#CBE6F5] p-1 text-[#075B8E] hover:bg-[#D5ECF7]"
                            title="Edit policy"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(
                                () => roleHospitalApi.adminDeleteTransparency(t.item_id),
                                `Removed policy "${t.title}".`
                              )
                            }
                            className="rounded-lg border border-red-200 p-1 text-red-700 hover:bg-red-50"
                            title="Delete policy"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. EVENTS, GALLERY, HEALTH ARTICLES */}
          {subTab === 'events_media' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {/* Events */}
              <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                    <CalendarDays className="h-4 w-4 text-[#0D9488]" /> Events ({events.length})
                  </h3>
                  {editingEventId && (
                    <button type="button" onClick={resetEventForm} className="text-xs font-semibold text-[#075B8E]">Cancel</button>
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      title: evtTitle,
                      category: evtCategory,
                      venue: evtVenue,
                      event_date: evtDate,
                      start_time: evtTime,
                      total_seats: evtSeats,
                      status: evtStatus,
                    };
                    const promise = editingEventId
                      ? runMutation(() => roleHospitalApi.adminUpdateEvent(editingEventId, payload), `Updated event "${evtTitle}".`)
                      : runMutation(() => roleHospitalApi.adminAddEvent(payload), `Created event "${evtTitle}".`);
                    void promise.then((ok) => {
                      if (ok) resetEventForm();
                    });
                  }}
                  className="space-y-2"
                >
                  <input type="text" required value={evtTitle} onChange={(e) => setEvtTitle(e.target.value)} placeholder="Event / Camp Title" className={INPUT_CLASS} />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" value={evtCategory} onChange={(e) => setEvtCategory(e.target.value)} placeholder="Category" className={INPUT_CLASS} />
                    <input type="text" required value={evtVenue} onChange={(e) => setEvtVenue(e.target.value)} placeholder="Venue" className={INPUT_CLASS} />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input type="date" value={evtDate} onChange={(e) => setEvtDate(e.target.value)} className={INPUT_CLASS} />
                    <input type="time" value={evtTime} onChange={(e) => setEvtTime(e.target.value)} className={INPUT_CLASS} />
                    <input type="number" min={1} value={evtSeats} onChange={(e) => setEvtSeats(Number(e.target.value))} className={INPUT_CLASS} />
                  </div>
                  <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                    {editingEventId ? 'Update Event' : 'Publish Camp / Event'}
                  </button>
                </form>
                {events.length === 0 ? (
                  <EmptyHint text="No health events published yet." />
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {events.map((ev) => (
                      <div key={ev.event_id} className="flex items-center justify-between gap-2 rounded-xl border border-[#CBE6F5] p-2 dark:border-slate-800">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#04395E] dark:text-white">{ev.title}</div>
                          <div className="text-[11px] text-[#4E6980]">
                            {ev.event_date} · {ev.seats_remaining}/{ev.total_seats} seats
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEventId(ev.event_id);
                              setEvtTitle(ev.title);
                              setEvtCategory(ev.category);
                              setEvtVenue(ev.venue);
                              setEvtDate(ev.event_date);
                              setEvtTime(ev.start_time);
                              setEvtSeats(ev.total_seats);
                              setEvtStatus(ev.status);
                            }}
                            className="rounded-lg border border-[#CBE6F5] p-1 text-[#075B8E]"
                            title="Edit event"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void runMutation(() => roleHospitalApi.adminDeleteEvent(ev.event_id), 'Event deleted.')}
                            className="rounded-lg border border-red-200 p-1 text-red-700"
                            title="Delete event"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Gallery */}
              <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                    <ImageIcon className="h-4 w-4 text-[#0D9488]" /> Gallery ({gallery.length})
                  </h3>
                  {editingGalleryId && (
                    <button type="button" onClick={resetGalleryForm} className="text-xs font-semibold text-[#075B8E]">Cancel</button>
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      title: galTitle,
                      image_url: galImage,
                      caption: galCaption,
                      category: galCategory || 'Campus',
                    };
                    const promise = editingGalleryId
                      ? runMutation(() => roleHospitalApi.adminUpdateGallery(editingGalleryId, payload), `Updated gallery item "${galTitle}".`)
                      : runMutation(() => roleHospitalApi.adminAddGallery(payload), `Added gallery item "${galTitle}".`);
                    void promise.then((ok) => {
                      if (ok) resetGalleryForm();
                    });
                  }}
                  className="space-y-2"
                >
                  <input type="text" required value={galTitle} onChange={(e) => setGalTitle(e.target.value)} placeholder="Facility Title" className={INPUT_CLASS} />
                  <input type="text" value={galCategory} onChange={(e) => setGalCategory(e.target.value)} placeholder="Category (e.g. ICU, OPD)" className={INPUT_CLASS} />
                  <input type="text" required value={galImage} onChange={(e) => setGalImage(e.target.value)} placeholder="Image URL (https://... or /src/assets/...)" className={INPUT_CLASS} />
                  <input type="text" required value={galCaption} onChange={(e) => setGalCaption(e.target.value)} placeholder="Descriptive caption" className={INPUT_CLASS} />
                  <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                    {editingGalleryId ? 'Update Photo' : 'Add Facility Photo'}
                  </button>
                </form>
                {gallery.length === 0 ? (
                  <EmptyHint text="No facility photos uploaded yet." />
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {gallery.map((g) => (
                      <div key={g.media_id} className="flex items-center justify-between gap-2 rounded-xl border border-[#CBE6F5] p-2 dark:border-slate-800">
                        <span className="truncate font-semibold text-[#04395E] dark:text-white">{g.title}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGalleryId(g.media_id);
                              setGalTitle(g.title);
                              setGalCategory(g.category || 'Campus');
                              setGalImage(g.image_url);
                              setGalCaption(g.caption);
                            }}
                            className="rounded-lg border border-[#CBE6F5] p-1 text-[#075B8E]"
                            title="Edit photo"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void runMutation(() => roleHospitalApi.adminDeleteGallery(g.media_id), 'Gallery item removed.')}
                            className="rounded-lg border border-red-200 p-1 text-red-700"
                            title="Delete photo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Health Articles */}
              <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                    <BookOpen className="h-4 w-4 text-[#0D9488]" /> Articles ({articles.length})
                  </h3>
                  {editingArticleId && (
                    <button type="button" onClick={resetArticleForm} className="text-xs font-semibold text-[#075B8E]">Cancel</button>
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      title: artTitle,
                      category: artCat,
                      summary: artSummary,
                      body: artBody,
                    };
                    const promise = editingArticleId
                      ? runMutation(() => roleHospitalApi.adminUpdateArticle(editingArticleId, payload), `Updated article "${artTitle}".`)
                      : runMutation(() => roleHospitalApi.adminAddArticle(payload), `Published article "${artTitle}".`);
                    void promise.then((ok) => {
                      if (ok) resetArticleForm();
                    });
                  }}
                  className="space-y-2"
                >
                  <input type="text" required value={artTitle} onChange={(e) => setArtTitle(e.target.value)} placeholder="Article Title" className={INPUT_CLASS} />
                  <input type="text" value={artCat} onChange={(e) => setArtCat(e.target.value)} placeholder="Category" className={INPUT_CLASS} />
                  <input type="text" required value={artSummary} onChange={(e) => setArtSummary(e.target.value)} placeholder="Short Summary" className={INPUT_CLASS} />
                  <textarea rows={2} required value={artBody} onChange={(e) => setArtBody(e.target.value)} placeholder="Full patient guide text..." className={INPUT_CLASS} />
                  <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
                    {editingArticleId ? 'Update Article' : 'Publish Article'}
                  </button>
                </form>
                {articles.length === 0 ? (
                  <EmptyHint text="No health articles published yet." />
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {articles.map((a) => (
                      <div key={a.article_id} className="flex items-center justify-between gap-2 rounded-xl border border-[#CBE6F5] p-2 dark:border-slate-800">
                        <span className="truncate font-semibold text-[#04395E] dark:text-white">{a.title}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingArticleId(a.article_id);
                              setArtTitle(a.title);
                              setArtCat(a.category);
                              setArtSummary(a.summary);
                              setArtBody(a.body);
                            }}
                            className="rounded-lg border border-[#CBE6F5] p-1 text-[#075B8E]"
                            title="Edit article"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void runMutation(() => roleHospitalApi.adminDeleteArticle(a.article_id), 'Article deleted.')}
                            className="rounded-lg border border-red-200 p-1 text-red-700"
                            title="Delete article"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. ENQUIRIES & CAREERS */}
          {subTab === 'enquiries_careers' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                  <MessageSquare className="h-4 w-4 text-[#0D9488]" /> Contact Enquiries &amp; Grievances ({enquiries.length})
                </h3>
                {enquiries.length === 0 ? (
                  <EmptyHint text="No patient or visitor enquiries received yet." />
                ) : (
                  <div className="max-h-[460px] space-y-3 overflow-y-auto text-xs">
                    {enquiries.map((eq) => (
                      <div key={eq.enquiry_id} className="space-y-2 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#04395E] dark:text-white">
                            [{eq.enquiry_type}] {eq.subject} — {eq.full_name}
                          </span>
                          <span className="rounded border border-[#CBE6F5] bg-[#E8F4FC] px-2 py-0.5 font-semibold text-[#04395E]">
                            {eq.status}
                          </span>
                        </div>
                        <p className="text-[#4E6980] dark:text-slate-300">{eq.message}</p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={enqReplyDraft[eq.enquiry_id] ?? eq.admin_response ?? ''}
                            onChange={(e) =>
                              setEnqReplyDraft((prev) => ({ ...prev, [eq.enquiry_id]: e.target.value }))
                            }
                            placeholder="Coordinator resolution note..."
                            className="flex-1 rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(
                                () =>
                                  roleHospitalApi.adminUpdateEnquiry(eq.enquiry_id, {
                                    status: 'Resolved',
                                    admin_response:
                                      enqReplyDraft[eq.enquiry_id] || 'Addressed by Head-Coordinator desk.',
                                  }),
                                `Resolved enquiry ${eq.enquiry_id}.`
                              )
                            }
                            className={BTN_PRIMARY}
                          >
                            Resolve
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload = {
                      title: jobTitle,
                      department_name: jobDept,
                      experience_required: jobExp,
                      qualifications: jobQual,
                      summary: jobSummary,
                    };
                    const promise = editingVacancyId
                      ? runMutation(
                          () => roleHospitalApi.adminUpdateVacancy(editingVacancyId, payload),
                          `Updated vacancy "${jobTitle}".`
                        )
                      : runMutation(
                          () => roleHospitalApi.adminAddVacancy(payload),
                          `Published vacancy "${jobTitle}".`
                        );
                    void promise.then((ok) => {
                      if (ok) resetVacancyForm();
                    });
                  }}
                  className="space-y-2 border-b border-[#CBE6F5] pb-4 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                      <Briefcase className="h-4 w-4 text-[#0D9488]" /> Open Vacancies ({vacancies.length}) &amp; Applications ({applications.length})
                    </h3>
                    {editingVacancyId && (
                      <button type="button" onClick={resetVacancyForm} className="text-xs font-semibold text-[#075B8E]">Cancel</button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Role Title (e.g., Staff Nurse)" className={INPUT_CLASS} />
                    <input type="text" required value={jobDept} onChange={(e) => setJobDept(e.target.value)} placeholder="Department" className={INPUT_CLASS} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" value={jobExp} onChange={(e) => setJobExp(e.target.value)} placeholder="Experience Required" className={INPUT_CLASS} />
                    <input type="text" required value={jobQual} onChange={(e) => setJobQual(e.target.value)} placeholder="Qualifications" className={INPUT_CLASS} />
                  </div>
                  <input type="text" required value={jobSummary} onChange={(e) => setJobSummary(e.target.value)} placeholder="Role Summary" className={INPUT_CLASS} />
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    {editingVacancyId ? 'Update Vacancy' : 'Post Job Vacancy'}
                  </button>
                </form>

                {vacancies.length === 0 ? (
                  <EmptyHint text="No job vacancies posted yet." />
                ) : (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                    {vacancies.map((v) => (
                      <div key={v.vacancy_id} className="flex items-center justify-between gap-2 rounded-lg border border-[#CBE6F5] p-2 dark:border-slate-800">
                        <span className="truncate font-semibold text-[#04395E] dark:text-white">
                          {v.title} · {v.department_name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVacancyId(v.vacancy_id);
                              setJobTitle(v.title);
                              setJobDept(v.department_name);
                              setJobExp(v.experience_required || '');
                              setJobQual(v.qualifications || '');
                              setJobSummary(v.summary || '');
                            }}
                            className="rounded-lg border border-[#CBE6F5] p-1 text-[#075B8E]"
                            title="Edit vacancy"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(
                                () => roleHospitalApi.adminDeleteVacancy(v.vacancy_id),
                                `Closed vacancy "${v.title}".`
                              )
                            }
                            className="rounded-lg border border-red-200 p-1 text-red-700"
                            title="Delete vacancy"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {applications.length > 0 && (
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {applications.map((app) => (
                      <div key={String(app.application_id)} className="rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#04395E] dark:text-white">
                            {String(app.applicant_name)} · {String(app.job_title)}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#075B8E]">
                            {String(app.application_id)} ({String(app.status)})
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {(['Shortlisted', 'Interview Scheduled', 'Selected'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                void runMutation(
                                  () =>
                                    roleHospitalApi.adminUpdateJobApplication(String(app.application_id), {
                                      status: st,
                                      reviewer_notes: `Updated to ${st} by Head-Coordinator`,
                                    }),
                                  `Application ${String(app.application_id)} marked ${st}.`
                                )
                              }
                              className="rounded-md border border-[#CBE6F5] bg-white px-2 py-1 text-[11px] font-semibold text-[#04395E] hover:bg-[#D5ECF7] dark:bg-slate-900 dark:text-slate-200"
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 8. CAREGIVERS & AUDIT LOGS */}
          {subTab === 'caregivers_audit' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                  <Users className="h-4 w-4 text-[#0D9488]" /> Active Caregiver Consent Authorizations ({caregivers.length})
                </h3>
                <div className="max-h-[420px] space-y-2 overflow-y-auto text-xs">
                  {caregivers.length === 0 ? (
                    <EmptyHint text="No caregiver authorizations registered yet." />
                  ) : (
                    caregivers.map((cg) => (
                      <div key={cg.auth_id} className="rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#04395E] dark:text-white">
                            {cg.caregiver_name} ({cg.relationship})
                          </span>
                          <span className={`font-semibold ${cg.is_revoked ? 'text-red-600' : 'text-[#0D9488]'}`}>
                            {cg.is_revoked ? 'Revoked' : 'Active'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#4E6980] dark:text-slate-300">
                          Patient: {cg.patient_name || cg.patient_id} · Email: {cg.caregiver_email}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#04395E] dark:text-white">
                  <FileCheck2 className="h-4 w-4 text-[#0D9488]" /> Coordinator Security &amp; Access Audit Trail ({auditLogs.length})
                </h3>
                <div className="max-h-[420px] space-y-2 overflow-y-auto text-xs">
                  {auditLogs.length === 0 ? (
                    <EmptyHint text="No audit events logged yet." />
                  ) : (
                    auditLogs.map((log) => (
                      <div key={String(log.audit_id)} className="rounded-xl border border-[#CBE6F5] p-2.5 dark:border-slate-800">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold text-[#04395E] dark:text-sky-300">{String(log.action)}</span>
                          <span className="text-slate-400">{String(log.created_at).slice(0, 16).replace('T', ' ')}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#4E6980] dark:text-slate-300">
                          {String(log.actor_role)} ({String(log.actor_user_id)}) · {String(log.entity_type)} {String(log.entity_id || '')}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
