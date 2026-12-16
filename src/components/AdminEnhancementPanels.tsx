import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  EyeOff,
  FileCheck2,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  CaregiverAuthorizationItem,
  ContactEnquiryItem,
  HealthArticleItem,
  HospitalEventItem,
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
  | 'map'
  | 'pricing'
  | 'insurance'
  | 'reviews'
  | 'prep_quality'
  | 'events_media'
  | 'enquiries_careers'
  | 'caregivers_audit';

export const AdminEnhancementPanels: React.FC<AdminEnhancementPanelsProps> = ({ onNotify }) => {
  const [subTab, setSubTab] = useState<SubTab>('map');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Data sets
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

  // Map Form
  const [locName, setLocName] = useState('');
  const [locCat, setLocCat] = useState('OPD');
  const [locFloor, setLocFloor] = useState(0);
  const [locWing, setLocWing] = useState('East Wing');
  const [locRoom, setLocRoom] = useState('');
  const [locDirections, setLocDirections] = useState('');
  const [locWheelchair, setLocWheelchair] = useState(true);
  const [locExit, setLocExit] = useState(false);

  // Pricing Form
  const [prcTitle, setPrcTitle] = useState('');
  const [prcCat, setPrcCat] = useState('Consultation');
  const [prcMode, setPrcMode] = useState('Both');
  const [prcMin, setPrcMin] = useState(50);
  const [prcMax, setPrcMax] = useState(120);
  const [prcUnit, setPrcUnit] = useState('per visit');
  const [prcInc, setPrcInc] = useState('');

  // Insurance Form
  const [insName, setInsName] = useState('');
  const [insPlans, setInsPlans] = useState('');
  const [insSteps, setInsSteps] = useState('');
  const [insPhone, setInsPhone] = useState('');
  const [insCashless, setInsCashless] = useState(true);

  // Review reply inline map
  const [reviewReplyDraft, setReviewReplyDraft] = useState<Record<string, string>>({});

  // Prep Guide Form
  const [prepCat, setPrepCat] = useState('Blood Tests');
  const [prepTitle, setPrepTitle] = useState('');
  const [prepSummary, setPrepSummary] = useState('');
  const [prepChecklistText, setPrepChecklistText] = useState('');

  // Transparency Form
  const [trnSection, setTrnSection] = useState<
    'overview' | 'accreditation' | 'rights' | 'safety' | 'privacy' | 'grievance'
  >('safety');
  const [trnTitle, setTrnTitle] = useState('');
  const [trnContent, setTrnContent] = useState('');

  // Event Form
  const [evtTitle, setEvtTitle] = useState('');
  const [evtCategory, setEvtCategory] = useState('Screening Camp');
  const [evtVenue, setEvtVenue] = useState('Ground Atrium');
  const [evtDate, setEvtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evtTime, setEvtTime] = useState('09:00');
  const [evtSeats, setEvtSeats] = useState(80);

  // Gallery & Article Forms
  const [galTitle, setGalTitle] = useState('');
  const [galImage, setGalImage] = useState('/src/assets/images/clinical_command_suite_1797067686325.jpg');
  const [galCaption, setGalCaption] = useState('');

  const [artTitle, setArtTitle] = useState('');
  const [artCat, setArtCat] = useState('Preventive Care');
  const [artSummary, setArtSummary] = useState('');
  const [artBody, setArtBody] = useState('');

  // Enquiry response map
  const [enqReplyDraft, setEnqReplyDraft] = useState<Record<string, string>>({});

  // Vacancy Form
  const [jobTitle, setJobTitle] = useState('');
  const [jobDept, setJobDept] = useState('General Medicine');
  const [jobExp, setJobExp] = useState('2+ Years');
  const [jobQual, setJobQual] = useState('');
  const [jobSummary, setJobSummary] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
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
      ] = await Promise.all([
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
      ]);
      setLocations(mapRes.locations);
      setPricing(prcRes.items);
      setInsurers(insRes.providers);
      setInsEnquiries(insEnqRes.enquiries);
      setReviews(revRes.reviews);
      setPrepGuides(prepRes.guides);
      setTransparency(trnRes.items);
      setEvents(evtRes.events);
      setGallery(galRes.items);
      setArticles(artRes.articles);
      setEnquiries(enqRes.enquiries);
      setVacancies(carRes.vacancies);
      setApplications(carRes.applications);
      setCaregivers(cgRes.authorizations);
      setAuditLogs(logRes.logs);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load Smart Campus records.');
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
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  const subTabs: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'map', label: 'Floor Map', icon: MapPin },
    { id: 'pricing', label: 'Cost Estimates', icon: DollarSign },
    { id: 'insurance', label: 'Insurance & Enq', icon: ShieldCheck },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'prep_quality', label: 'Prep & Quality', icon: ClipboardCheck },
    { id: 'events_media', label: 'Camps, Gallery & Guides', icon: CalendarDays },
    { id: 'enquiries_careers', label: 'Enquiries & Careers', icon: Briefcase },
    { id: 'caregivers_audit', label: 'Caregivers & Audit', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BBF7D0] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-base font-bold text-[#064E3B] dark:text-white">
            Smart Hospital Campus &amp; Content Operations
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Manage live floor directory nodes, transparent cost ranges, insurance desks, verified reviews, camps, recruitment, and security audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#064E3B] hover:bg-[#DCFCE7] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reload Data
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                active
                  ? 'bg-[#FDF2F8] text-[#831843] border border-[#FBCFE8] shadow-xs'
                  : 'bg-white text-[#064E3B] border border-[#BBF7D0] hover:bg-[#ECFDF5] dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#BBF7D0] bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[#15803D]" />
          Loading hospital operations modules...
        </div>
      ) : (
        <>
          {/* 1. FLOOR MAP */}
          {subTab === 'map' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(
                    () =>
                      roleHospitalApi.adminAddLocation({
                        name: locName,
                        category: locCat,
                        floor_number: locFloor,
                        wing: locWing,
                        room_code: locRoom || 'G-10',
                        wheelchair_accessible: locWheelchair,
                        is_emergency_exit: locExit,
                        directions_note: locDirections,
                        hours: '08:00 - 20:00',
                      }),
                    `Added map node "${locName}".`
                  ).then(() => {
                    setLocName('');
                    setLocRoom('');
                    setLocDirections('');
                  });
                }}
                className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
              >
                <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">Add Campus Map Location</h3>
                <input
                  type="text"
                  required
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="Facility Name (e.g., Dialysis Wing)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={locCat}
                    onChange={(e) => setLocCat(e.target.value)}
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="OPD">OPD</option>
                    <option value="Emergency">Emergency</option>
                    <option value="Diagnostics">Diagnostics</option>
                    <option value="Pharmacy">Pharmacy</option>
                    <option value="Support">Support</option>
                    <option value="Exit">Emergency Exit</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={locFloor}
                    onChange={(e) => setLocFloor(Number(e.target.value))}
                    placeholder="Floor"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={locWing}
                    onChange={(e) => setLocWing(e.target.value)}
                    placeholder="Wing"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={locRoom}
                    onChange={(e) => setLocRoom(e.target.value)}
                    placeholder="Room Code"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={locDirections}
                  onChange={(e) => setLocDirections(e.target.value)}
                  placeholder="Walking directions from Main Reception..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={locWheelchair}
                      onChange={(e) => setLocWheelchair(e.target.checked)}
                    />
                    Wheelchair Accessible
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={locExit}
                      onChange={(e) => setLocExit(e.target.checked)}
                    />
                    Emergency Exit
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" /> Save Location Node
                </button>
              </form>

              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
                <h3 className="mb-3 text-sm font-bold text-[#064E3B] dark:text-white">
                  Interactive Navigation Nodes ({locations.length})
                </h3>
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 text-xs">
                  {locations.map((loc) => (
                    <div
                      key={loc.location_id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-[#F0FDF4]/60 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div>
                        <div className="font-semibold text-[#064E3B] dark:text-white">
                          {loc.name} · Floor {loc.floor_number} ({loc.wing}, {loc.room_code})
                        </div>
                        <div className="mt-0.5 text-slate-600 dark:text-slate-300">{loc.directions_note}</div>
                        <div className="mt-1 text-[11px] text-[#15803D]">
                          {loc.category} · {loc.wheelchair_accessible ? 'Wheelchair Accessible' : 'Stair Access'}
                          {loc.is_emergency_exit ? ' · Emergency Exit' : ''}
                        </div>
                      </div>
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
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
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
                  void runMutation(
                    () =>
                      roleHospitalApi.adminAddPricing({
                        category: prcCat,
                        title: prcTitle,
                        consultation_mode: prcMode,
                        min_cost: Number(prcMin),
                        max_cost: Number(prcMax),
                        unit_label: prcUnit,
                        included_notes: prcInc || 'Standard hospital consultation & summary',
                      }),
                    `Added pricing item "${prcTitle}".`
                  ).then(() => {
                    setPrcTitle('');
                    setPrcInc('');
                  });
                }}
                className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
              >
                <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">Add Cost Estimate Entry</h3>
                <input
                  type="text"
                  required
                  value={prcTitle}
                  onChange={(e) => setPrcTitle(e.target.value)}
                  placeholder="Service / Procedure Title"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={prcCat}
                    onChange={(e) => setPrcCat(e.target.value)}
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="Consultation">Consultation</option>
                    <option value="Diagnostics">Diagnostics</option>
                    <option value="Procedure">Procedure</option>
                    <option value="Room Category">Room Category</option>
                    <option value="Additional Service">Additional Service</option>
                  </select>
                  <select
                    value={prcMode}
                    onChange={(e) => setPrcMode(e.target.value)}
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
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
                    placeholder="Min $"
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    min={0}
                    value={prcMax}
                    onChange={(e) => setPrcMax(Number(e.target.value))}
                    placeholder="Max $"
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={prcUnit}
                    onChange={(e) => setPrcUnit(e.target.value)}
                    placeholder="Unit"
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <textarea
                  rows={2}
                  value={prcInc}
                  onChange={(e) => setPrcInc(e.target.value)}
                  placeholder="Included clinical items..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Pricing Entry
                </button>
              </form>

              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
                <h3 className="mb-3 text-sm font-bold text-[#064E3B] dark:text-white">
                  Transparent Pricing Catalog ({pricing.length})
                </h3>
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 text-xs">
                  {pricing.map((p) => (
                    <div
                      key={p.pricing_id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-[#F0FDF4]/60 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div>
                        <div className="font-semibold text-[#064E3B] dark:text-white">
                          {p.title} ({p.category})
                        </div>
                        <div className="mt-0.5 font-mono font-bold text-[#15803D]">
                          ${p.min_cost} – ${p.max_cost} {p.unit_label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{p.included_notes}</div>
                      </div>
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
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. INSURANCE & ENQUIRIES */}
          {subTab === 'insurance' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddInsurance({
                          provider_name: insName,
                          plan_types: insPlans,
                          cashless_available: insCashless,
                          claim_steps: insSteps,
                          desk_phone: insPhone,
                        }),
                      `Added insurer "${insName}".`
                    ).then(() => {
                      setInsName('');
                      setInsPlans('');
                      setInsSteps('');
                      setInsPhone('');
                    });
                  }}
                  className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
                >
                  <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">Add Insurance Partner</h3>
                  <input
                    type="text"
                    required
                    value={insName}
                    onChange={(e) => setInsName(e.target.value)}
                    placeholder="Provider Name"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    required
                    value={insPlans}
                    onChange={(e) => setInsPlans(e.target.value)}
                    placeholder="Plan Types (e.g., Family Floater, Corporate)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    required
                    value={insPhone}
                    onChange={(e) => setInsPhone(e.target.value)}
                    placeholder="TPA Desk Phone"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <textarea
                    rows={2}
                    required
                    value={insSteps}
                    onChange={(e) => setInsSteps(e.target.value)}
                    placeholder="Claim steps summary..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={insCashless}
                      onChange={(e) => setInsCashless(e.target.checked)}
                    />
                    Cashless Pre-Authorization Available
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Provider
                  </button>
                </form>

                <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
                  <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">
                    Insurance Desk Partners ({insurers.length}) &amp; Verification Enquiries ({insEnquiries.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    {insurers.map((ins) => (
                      <div
                        key={ins.provider_id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-[#F0FDF4]/60 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <div>
                          <div className="font-semibold text-[#064E3B] dark:text-white">{ins.provider_name}</div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">{ins.plan_types}</div>
                          <div className="text-[11px] text-[#15803D]">
                            {ins.cashless_available ? 'Cashless Eligible' : 'Reimbursement Only'} · {ins.desk_phone}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void runMutation(
                              () => roleHospitalApi.adminDeleteInsurance(ins.provider_id),
                              `Removed insurer ${ins.provider_name}.`
                            )
                          }
                          className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-slate-100 pt-3 space-y-2 text-xs dark:border-slate-800">
                    {insEnquiries.slice(0, 8).map((eq) => (
                      <div
                        key={String(eq.enquiry_id)}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
                      >
                        <div>
                          <div className="font-semibold text-[#064E3B] dark:text-white">
                            {String(eq.applicant_name)} · {String(eq.provider_name || 'General Query')} ({String(eq.status)})
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">{String(eq.message)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void runMutation(
                              () =>
                                roleHospitalApi.adminUpdateInsuranceEnquiry(String(eq.enquiry_id), {
                                  status: 'Desk Verified',
                                  admin_notes: 'Reviewed by TPA Coordinator',
                                }),
                              `Marked enquiry ${String(eq.enquiry_id)} as Desk Verified.`
                            )
                          }
                          className="rounded-lg bg-[#064E3B] px-3 py-1.5 font-semibold text-white hover:bg-[#14532D]"
                        >
                          Mark Verified
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. REVIEWS */}
          {subTab === 'reviews' && (
            <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">
                Verified Patient Reviews Moderation ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <p className="text-xs text-slate-500">No verified patient reviews submitted yet.</p>
              ) : (
                <div className="space-y-3 text-xs">
                  {reviews.map((rev) => (
                    <div
                      key={rev.review_id}
                      className="rounded-xl border border-slate-200 bg-[#F0FDF4]/50 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-[#064E3B] dark:text-white">
                          {rev.patient_name_display} · {rev.doctor_name} · Overall {rev.overall_rating}/5
                        </div>
                        <span className="rounded-md bg-[#FDF2F8] px-2 py-0.5 text-[11px] font-semibold text-[#831843]">
                          {rev.status} {Number(rev.reported_count || 0) > 0 ? `· Flagged (${rev.reported_count})` : ''}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200">{rev.comment}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reviewReplyDraft[rev.review_id] ?? rev.admin_reply ?? ''}
                          onChange={(e) =>
                            setReviewReplyDraft((prev) => ({ ...prev, [rev.review_id]: e.target.value }))
                          }
                          placeholder="Coordinator reply..."
                          className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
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
                          className="inline-flex items-center gap-1 rounded-lg bg-[#064E3B] px-3 py-1.5 font-semibold text-white hover:bg-[#14532D]"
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
              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddPrepGuide({
                          category: prepCat,
                          title: prepTitle,
                          summary: prepSummary,
                          checklist: prepChecklistText
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        }),
                      `Added prep guide "${prepTitle}".`
                    ).then(() => {
                      setPrepTitle('');
                      setPrepSummary('');
                      setPrepChecklistText('');
                    });
                  }}
                  className="space-y-2.5"
                >
                  <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">
                    Patient Preparation Guides ({prepGuides.length})
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={prepCat}
                      onChange={(e) => setPrepCat(e.target.value)}
                      placeholder="Category"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      required
                      value={prepTitle}
                      onChange={(e) => setPrepTitle(e.target.value)}
                      placeholder="Guide Title"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={prepSummary}
                    onChange={(e) => setPrepSummary(e.target.value)}
                    placeholder="Summary instructions"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <textarea
                    rows={2}
                    value={prepChecklistText}
                    onChange={(e) => setPrepChecklistText(e.target.value)}
                    placeholder="Checklist items (one per line)..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
                  >
                    Add Prep Guide
                  </button>
                </form>
                <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                  {prepGuides.map((g) => (
                    <div key={g.guide_id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2.5 dark:border-slate-800">
                      <div>
                        <span className="font-semibold text-[#064E3B] dark:text-white">{g.title}</span>
                        <span className="ml-1.5 text-[11px] text-slate-500">({g.category})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(
                            () => roleHospitalApi.adminDeletePrepGuide(g.guide_id),
                            `Deleted prep guide "${g.title}".`
                          )
                        }
                        className="rounded-lg border border-red-200 p-1 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddTransparency({
                          section_key: trnSection,
                          title: trnTitle,
                          content: trnContent,
                        }),
                      `Added quality/policy item "${trnTitle}".`
                    ).then(() => {
                      setTrnTitle('');
                      setTrnContent('');
                    });
                  }}
                  className="space-y-2.5"
                >
                  <h3 className="text-sm font-bold text-[#064E3B] dark:text-white">
                    Hospital Transparency &amp; Policies ({transparency.length})
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={trnSection}
                      onChange={(e) =>
                        setTrnSection(
                          e.target.value as 'overview' | 'accreditation' | 'rights' | 'safety' | 'privacy' | 'grievance'
                        )
                      }
                      className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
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
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={trnContent}
                    onChange={(e) => setTrnContent(e.target.value)}
                    placeholder="Verified hospital policy or standard content..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
                  >
                    Add Transparency Record
                  </button>
                </form>
                <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                  {transparency.map((t) => (
                    <div key={t.item_id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2.5 dark:border-slate-800">
                      <div>
                        <span className="font-semibold text-[#064E3B] dark:text-white">{t.title}</span>
                        <span className="ml-1.5 text-[11px] text-[#15803D]">({t.section_key})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(
                            () => roleHospitalApi.adminDeleteTransparency(t.item_id),
                            `Removed transparency policy "${t.title}".`
                          )
                        }
                        className="rounded-lg border border-red-200 p-1 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6. EVENTS, GALLERY, HEALTH ARTICLES */}
          {subTab === 'events_media' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {/* Events */}
              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                  <CalendarDays className="h-4 w-4 text-[#15803D]" /> Events &amp; Camps ({events.length})
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddEvent({
                          title: evtTitle,
                          category: evtCategory,
                          venue: evtVenue,
                          event_date: evtDate,
                          start_time: evtTime,
                          total_seats: evtSeats,
                          status: 'Upcoming',
                        }),
                      `Created hospital event "${evtTitle}".`
                    ).then(() => setEvtTitle(''));
                  }}
                  className="space-y-2"
                >
                  <input
                    type="text"
                    required
                    value={evtTitle}
                    onChange={(e) => setEvtTitle(e.target.value)}
                    placeholder="Event / Camp Title"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={evtCategory}
                      onChange={(e) => setEvtCategory(e.target.value)}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      required
                      value={evtVenue}
                      onChange={(e) => setEvtVenue(e.target.value)}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="date"
                      value={evtDate}
                      onChange={(e) => setEvtDate(e.target.value)}
                      className="rounded-xl border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="time"
                      value={evtTime}
                      onChange={(e) => setEvtTime(e.target.value)}
                      className="rounded-xl border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="number"
                      min={1}
                      value={evtSeats}
                      onChange={(e) => setEvtSeats(Number(e.target.value))}
                      className="rounded-xl border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-[#064E3B] py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
                  >
                    Publish Camp / Event
                  </button>
                </form>
                <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                  {events.map((ev) => (
                    <div key={ev.event_id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2 dark:border-slate-800">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#064E3B] dark:text-white">{ev.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {ev.event_date} · {ev.seats_remaining}/{ev.total_seats} seats
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(() => roleHospitalApi.adminDeleteEvent(ev.event_id), 'Event deleted.')
                        }
                        className="rounded-lg border border-red-200 p-1 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gallery */}
              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                  <ImageIcon className="h-4 w-4 text-[#15803D]" /> Facilities Gallery ({gallery.length})
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddGallery({
                          title: galTitle,
                          image_url: galImage,
                          caption: galCaption,
                          category: 'Campus',
                        }),
                      `Added gallery item "${galTitle}".`
                    ).then(() => {
                      setGalTitle('');
                      setGalCaption('');
                    });
                  }}
                  className="space-y-2"
                >
                  <input
                    type="text"
                    required
                    value={galTitle}
                    onChange={(e) => setGalTitle(e.target.value)}
                    placeholder="Facility Title"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    required
                    value={galImage}
                    onChange={(e) => setGalImage(e.target.value)}
                    placeholder="/src/assets/images/..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    required
                    value={galCaption}
                    onChange={(e) => setGalCaption(e.target.value)}
                    placeholder="Descriptive caption"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-[#064E3B] py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
                  >
                    Add Facility Photo
                  </button>
                </form>
                <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                  {gallery.map((g) => (
                    <div key={g.media_id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2 dark:border-slate-800">
                      <span className="truncate font-semibold text-[#064E3B] dark:text-white">{g.title}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(() => roleHospitalApi.adminDeleteGallery(g.media_id), 'Gallery item removed.')
                        }
                        className="rounded-lg border border-red-200 p-1 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Health Articles */}
              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                  <BookOpen className="h-4 w-4 text-[#15803D]" /> Health Knowledge Center ({articles.length})
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddArticle({
                          title: artTitle,
                          category: artCat,
                          summary: artSummary,
                          body: artBody,
                        }),
                      `Published health article "${artTitle}".`
                    ).then(() => {
                      setArtTitle('');
                      setArtSummary('');
                      setArtBody('');
                    });
                  }}
                  className="space-y-2"
                >
                  <input
                    type="text"
                    required
                    value={artTitle}
                    onChange={(e) => setArtTitle(e.target.value)}
                    placeholder="Article Title"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={artCat}
                    onChange={(e) => setArtCat(e.target.value)}
                    placeholder="Category"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    required
                    value={artSummary}
                    onChange={(e) => setArtSummary(e.target.value)}
                    placeholder="Short Summary"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <textarea
                    rows={2}
                    required
                    value={artBody}
                    onChange={(e) => setArtBody(e.target.value)}
                    placeholder="Full patient guide text..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-[#064E3B] py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
                  >
                    Publish Article
                  </button>
                </form>
                <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                  {articles.map((a) => (
                    <div key={a.article_id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2 dark:border-slate-800">
                      <span className="truncate font-semibold text-[#064E3B] dark:text-white">{a.title}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(() => roleHospitalApi.adminDeleteArticle(a.article_id), 'Article deleted.')
                        }
                        className="rounded-lg border border-red-200 p-1 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 7. ENQUIRIES & CAREERS */}
          {subTab === 'enquiries_careers' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                  <MessageSquare className="h-4 w-4 text-[#15803D]" /> Contact Enquiries &amp; Grievances ({enquiries.length})
                </h3>
                <div className="max-h-[460px] space-y-3 overflow-y-auto text-xs">
                  {enquiries.map((eq) => (
                    <div key={eq.enquiry_id} className="rounded-xl border border-slate-100 bg-[#F0FDF4]/60 p-3 space-y-2 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#064E3B] dark:text-white">
                          [{eq.enquiry_type}] {eq.subject} — {eq.full_name}
                        </span>
                        <span className="rounded bg-[#FDF2F8] px-2 py-0.5 font-semibold text-[#831843]">
                          {eq.status}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{eq.message}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={enqReplyDraft[eq.enquiry_id] ?? eq.admin_response ?? ''}
                          onChange={(e) =>
                            setEnqReplyDraft((prev) => ({ ...prev, [eq.enquiry_id]: e.target.value }))
                          }
                          placeholder="Coordinator resolution note..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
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
                          className="rounded-lg bg-[#064E3B] px-3 py-1.5 font-semibold text-white hover:bg-[#14532D]"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        roleHospitalApi.adminAddVacancy({
                          title: jobTitle,
                          department_name: jobDept,
                          experience_required: jobExp,
                          qualifications: jobQual,
                          summary: jobSummary,
                        }),
                      `Published vacancy "${jobTitle}".`
                    ).then(() => {
                      setJobTitle('');
                      setJobQual('');
                      setJobSummary('');
                    });
                  }}
                  className="space-y-2 border-b border-slate-100 pb-4 dark:border-slate-800"
                >
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                    <Briefcase className="h-4 w-4 text-[#15803D]" /> Open Vacancies ({vacancies.length}) &amp; Applications ({applications.length})
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="Role Title (e.g., ICU Staff Nurse)"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      required
                      value={jobDept}
                      onChange={(e) => setJobDept(e.target.value)}
                      placeholder="Department"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={jobExp}
                      onChange={(e) => setJobExp(e.target.value)}
                      placeholder="Experience Required"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      required
                      value={jobQual}
                      onChange={(e) => setJobQual(e.target.value)}
                      placeholder="Qualifications"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={jobSummary}
                    onChange={(e) => setJobSummary(e.target.value)}
                    placeholder="Role Summary"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
                  >
                    Post Job Vacancy
                  </button>
                </form>

                <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                  {vacancies.map((v) => (
                    <div key={v.vacancy_id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2 dark:border-slate-800">
                      <span className="font-semibold text-[#064E3B] dark:text-white">
                        {v.title} · {v.department_name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(
                            () => roleHospitalApi.adminDeleteVacancy(v.vacancy_id),
                            `Closed vacancy "${v.title}".`
                          )
                        }
                        className="rounded-lg border border-red-200 p-1 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                  {applications.map((app) => (
                    <div key={String(app.application_id)} className="rounded-xl border border-slate-100 bg-[#F0FDF4]/60 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#064E3B] dark:text-white">
                          {String(app.applicant_name)} · {String(app.job_title)}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#831843]">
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
                            className="rounded-md border border-[#BBF7D0] bg-white px-2 py-1 text-[11px] font-semibold text-[#064E3B] hover:bg-[#DCFCE7] dark:bg-slate-900 dark:text-slate-200"
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 8. CAREGIVERS & AUDIT LOGS */}
          {subTab === 'caregivers_audit' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                  <Users className="h-4 w-4 text-[#15803D]" /> Active Caregiver Consent Authorizations ({caregivers.length})
                </h3>
                <div className="max-h-[420px] space-y-2 overflow-y-auto text-xs">
                  {caregivers.length === 0 ? (
                    <p className="text-slate-500">No caregiver authorizations registered yet.</p>
                  ) : (
                    caregivers.map((cg) => (
                      <div key={cg.auth_id} className="rounded-xl border border-slate-100 bg-[#F0FDF4]/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#064E3B] dark:text-white">
                            {cg.caregiver_name} ({cg.relationship})
                          </span>
                          <span className={`font-semibold ${cg.is_revoked ? 'text-red-600' : 'text-[#15803D]'}`}>
                            {cg.is_revoked ? 'Revoked' : 'Active'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          Patient: {cg.patient_name || cg.patient_id} · Email: {cg.caregiver_email}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#BBF7D0] bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#064E3B] dark:text-white">
                  <FileCheck2 className="h-4 w-4 text-[#15803D]" /> Coordinator Security &amp; Access Audit Trail ({auditLogs.length})
                </h3>
                <div className="max-h-[420px] space-y-2 overflow-y-auto text-xs">
                  {auditLogs.map((log) => (
                    <div key={String(log.audit_id)} className="rounded-xl border border-slate-100 p-2.5 dark:border-slate-800">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-bold text-[#064E3B] dark:text-emerald-300">{String(log.action)}</span>
                        <span className="text-slate-400">{String(log.created_at).slice(0, 16).replace('T', ' ')}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {String(log.actor_role)} ({String(log.actor_user_id)}) · {String(log.entity_type)} {String(log.entity_id || '')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
