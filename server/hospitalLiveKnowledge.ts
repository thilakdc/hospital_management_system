import type { DatabaseSync } from 'node:sqlite';

export interface LiveHospitalSnapshot {
  synced_at: string;
  hospital_name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  opd_hours: string;
  visiting_hours: string;
  emergency_hours: string;
  emergency_phone: string;
  payment_bank_name: string;
  payment_account_holder: string;
  payment_account_number: string;
  payment_ifsc: string;
  payment_upi_id: string;
  payment_instructions: string;
  has_payment_qr: boolean;
  stats: {
    active_doctors: number;
    departments: number;
    campus_guide_entries: number;
    floors: number;
    locations: number;
    pricing_items: number;
    upcoming_events: number;
    prep_guides: number;
    articles: number;
    waiting_tokens: number;
  };
  doctors: Array<{
    doctor_id: string;
    full_name: string;
    specialty: string;
    department_id: string;
    department_name: string;
    status: string;
    experience_years: number;
    consultation_fee: number;
    qualifications: string;
    languages: string;
    consultation_modes: string;
    phone: string;
    address: string;
    avg_consult_minutes: number;
  }>;
  departments: Array<{
    department_id: string;
    name: string;
    floor: number;
    avg_consult_minutes: number;
    waiting_count: number;
    active_doctors: number;
    estimated_wait_minutes: number;
  }>;
  campus_guides: Array<{
    title: string;
    floor_wing: string;
    directions: string;
    visiting_hours: string;
    accessibility_note: string;
  }>;
  floors: Array<{
    floor_number: number;
    floor_name: string;
    subtitle: string;
    emergency_exit_note: string;
    accessibility_note: string;
  }>;
  locations: Array<{
    name: string;
    category: string;
    floor_number: number;
    wing: string;
    room_code: string;
    wheelchair_accessible: number;
    directions_note: string;
    hours: string;
  }>;
  pricing: Array<{
    category: string;
    title: string;
    consultation_mode: string;
    min_cost: number;
    max_cost: number;
    unit_label: string;
    included_notes: string;
    excluded_notes: string;
  }>;
  events: Array<{
    title: string;
    category: string;
    venue: string;
    event_date: string;
    start_time: string;
    end_time: string;
    status: string;
    seats_remaining: number;
    is_free: number;
  }>;
  prep_guides: Array<{
    category: string;
    title: string;
    summary: string;
  }>;
  articles: Array<{
    title: string;
    category: string;
    summary: string;
  }>;
  prompt_context: string;
}

let lastManualSyncAt: string | null = null;

export function markLiveKnowledgeSynced(): string {
  lastManualSyncAt = new Date().toISOString();
  return lastManualSyncAt;
}

export function getLastKnowledgeSyncAt(): string | null {
  return lastManualSyncAt;
}

function safeAll<T>(db: DatabaseSync, sql: string, ...args: unknown[]): T[] {
  try {
    return db.prepare(sql).all(...(args as Parameters<ReturnType<DatabaseSync['prepare']>['all']>)) as T[];
  } catch {
    return [];
  }
}

/**
 * Always queries SQLite live so any update made by the Head-Coordinator
 * (doctors, fees, status, Campus Guide, bank QR payment info, hours, pricing, events)
 * is immediately reflected in the AI agent's answers with zero retraining lag.
 */
export function buildLiveHospitalKnowledgeSnapshot(db: DatabaseSync): LiveHospitalSnapshot {
  const settingsRows = safeAll<{ setting_key: string; setting_value: string }>(
    db,
    'SELECT setting_key, setting_value FROM HospitalSiteSettings'
  );
  const settings = new Map<string, string>();
  for (const r of settingsRows) {
    settings.set(String(r.setting_key || '').trim(), String(r.setting_value || '').trim());
  }

  const pickSetting = (keys: string[], fallback = ''): string => {
    for (const k of keys) {
      const val = settings.get(k);
      if (val) return val;
    }
    return fallback;
  };

  const hospitalName = pickSetting(['hospital_name', 'site_name'], 'LifePulse Medical Center');
  const tagline = pickSetting(
    ['hero_subtitle', 'tagline'],
    'Modern, compassionate multi-specialty healthcare with live queue tracking and smart triage guidance.'
  );
  const address = pickSetting(['hospital_address', 'address'], '');
  const phone = pickSetting(['hospital_phone', 'contact_phone', 'phone'], '');
  const email = pickSetting(['hospital_email', 'contact_email', 'email'], '');
  const opdHours = pickSetting(['opd_hours', 'working_hours', 'hours'], 'Monday to Saturday, 9:00 AM to 5:00 PM');
  const visitingHours = pickSetting(
    ['visiting_hours', 'visitor_hours'],
    'Please check the Campus Guide tab or contact reception for current ward-specific visiting hours.'
  );
  const emergencyHours = pickSetting(['emergency_hours'], '24 hours a day, 7 days a week');
  const emergencyPhone = pickSetting(['emergency_phone', 'ambulance_phone'], '108 / 112');

  const paymentBankName = pickSetting(['payment_bank_name', 'bank_name'], '');
  const paymentAccountHolder = pickSetting(['payment_account_holder', 'account_holder'], hospitalName);
  const paymentAccountNumber = pickSetting(['payment_account_number', 'bank_account_number'], '');
  const paymentIfsc = pickSetting(['payment_ifsc', 'bank_ifsc'], '');
  const paymentUpiId = pickSetting(['payment_upi_id', 'upi_id'], '');
  const paymentInstructions = pickSetting(
    ['payment_instructions'],
    'After booking an appointment, scan the hospital bank account QR code shown in the payment window, enter your transaction reference number, and confirm payment to receive a downloadable PDF receipt.'
  );
  const hasPaymentQr = Boolean(settings.get('payment_qr_image') || paymentUpiId || paymentAccountNumber);

  const doctors = safeAll<LiveHospitalSnapshot['doctors'][number]>(
    db,
    `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
            COALESCE(d.name, 'General Medicine') AS department_name,
            doc.status, doc.experience_years, doc.consultation_fee,
            COALESCE(doc.qualifications, '') AS qualifications,
            COALESCE(doc.languages, 'English') AS languages,
            COALESCE(doc.consultation_modes, 'Online,Offline') AS consultation_modes,
            COALESCE(doc.phone, '') AS phone,
            COALESCE(doc.address, '') AS address,
            COALESCE(doc.avg_consult_minutes, 15) AS avg_consult_minutes
     FROM Doctors doc
     LEFT JOIN Departments d ON d.department_id = doc.department_id
     WHERE doc.is_active = 1
     ORDER BY doc.department_id ASC, doc.full_name ASC`
  );

  const rawDepts = safeAll<{
    department_id: string;
    name: string;
    floor: number;
    avg_consult_minutes: number;
  }>(db, 'SELECT department_id, name, floor, avg_consult_minutes FROM Departments ORDER BY floor ASC, name ASC');

  const waitingByDept = new Map<string, number>();
  for (const row of safeAll<{ department_id: string; c: number }>(
    db,
    "SELECT department_id, COUNT(*) AS c FROM QueueTokens WHERE status = 'Waiting' GROUP BY department_id"
  )) {
    waitingByDept.set(row.department_id, Number(row.c) || 0);
  }

  const activeDocsByDept = new Map<string, number>();
  for (const doc of doctors) {
    if (doc.status !== 'Off Shift') {
      activeDocsByDept.set(doc.department_id, (activeDocsByDept.get(doc.department_id) || 0) + 1);
    }
  }

  const departments = rawDepts.map((d) => {
    const waitingCount = waitingByDept.get(d.department_id) || 0;
    const activeDocCount = activeDocsByDept.get(d.department_id) || 0;
    const avgMin = Math.max(8, Number(d.avg_consult_minutes) || 14);
    const estWait = waitingCount === 0 ? 0 : Math.round((waitingCount * avgMin) / Math.max(1, activeDocCount));
    return {
      department_id: d.department_id,
      name: d.name,
      floor: Number(d.floor) || 1,
      avg_consult_minutes: avgMin,
      waiting_count: waitingCount,
      active_doctors: activeDocCount,
      estimated_wait_minutes: estWait,
    };
  });

  const totalWaiting = departments.reduce((sum, d) => sum + d.waiting_count, 0);

  const campusGuides = safeAll<LiveHospitalSnapshot['campus_guides'][number]>(
    db,
    `SELECT title, floor_wing, directions, visiting_hours, accessibility_note
     FROM CampusGuideEntries
     ORDER BY display_order ASC, title ASC
     LIMIT 40`
  );

  const floors = safeAll<LiveHospitalSnapshot['floors'][number]>(
    db,
    `SELECT floor_number, floor_name, subtitle, emergency_exit_note, accessibility_note
     FROM HospitalFloors
     ORDER BY floor_number ASC`
  );

  const locations = safeAll<LiveHospitalSnapshot['locations'][number]>(
    db,
    `SELECT name, category, floor_number, wing, room_code, wheelchair_accessible, directions_note, hours
     FROM HospitalLocations
     ORDER BY floor_number ASC, name ASC
     LIMIT 50`
  );

  const pricing = safeAll<LiveHospitalSnapshot['pricing'][number]>(
    db,
    `SELECT category, title, consultation_mode, min_cost, max_cost, unit_label, included_notes, excluded_notes
     FROM TreatmentPricing
     WHERE is_active = 1
     ORDER BY category ASC, title ASC
     LIMIT 40`
  );

  const events = safeAll<LiveHospitalSnapshot['events'][number]>(
    db,
    `SELECT title, category, venue, event_date, start_time, end_time, status, seats_remaining, is_free
     FROM HospitalEvents
     ORDER BY event_date ASC
     LIMIT 20`
  );

  const prepGuides = safeAll<LiveHospitalSnapshot['prep_guides'][number]>(
    db,
    `SELECT category, title, summary
     FROM PatientPreparationGuides
     ORDER BY category ASC, title ASC
     LIMIT 20`
  );

  const articles = safeAll<LiveHospitalSnapshot['articles'][number]>(
    db,
    `SELECT title, category, summary
     FROM HealthArticles
     ORDER BY is_featured DESC, published_date DESC
     LIMIT 15`
  );

  const lines: string[] = [
    `LIVE HOSPITAL KNOWLEDGE SNAPSHOT (synced ${new Date().toISOString()}):`,
    `- Hospital Name: ${hospitalName}`,
    address ? `- Address: ${address}` : '',
    phone ? `- Reception Phone: ${phone}` : '',
    email ? `- Email: ${email}` : '',
    `- OPD Hours: ${opdHours}`,
    `- Visiting Hours: ${visitingHours}`,
    `- Emergency Hours: ${emergencyHours} (Helpline: ${emergencyPhone})`,
    `- Active Doctors (${doctors.length}): ${
      doctors.length > 0
        ? doctors
            .slice(0, 15)
            .map(
              (d) =>
                `${d.full_name} (${d.specialty}, Dept: ${d.department_name}, Status: ${d.status}, Fee: $${d.consultation_fee}, Exp: ${d.experience_years}y, Languages: ${d.languages}, Modes: ${d.consultation_modes}${d.address ? `, Location: ${d.address}` : ''})`
            )
            .join(' | ')
        : 'Currently only Head-Coordinator / awaiting doctor additions.'
    }`,
    `- Departments (${departments.length}): ${departments
      .map((d) => `${d.name} (Floor ${d.floor}, Waiting: ${d.waiting_count}, Est wait: ${d.estimated_wait_minutes} min)`)
      .join(' | ')}`,
    paymentBankName || paymentUpiId || paymentAccountNumber
      ? `- Payment Details (QR Code Bank Transfer): Bank=${paymentBankName || 'Configured'}, Account Holder=${paymentAccountHolder}, Account No=${paymentAccountNumber || 'Shown in QR modal'}, IFSC=${paymentIfsc || 'N/A'}, UPI=${paymentUpiId || 'N/A'}.`
      : '- Payment Method: After booking, pay using the hospital bank account QR code modal and confirm with your transaction reference number to download a PDF receipt.',
    campusGuides.length > 0
      ? `- Campus Guide Entries (${campusGuides.length}): ${campusGuides
          .slice(0, 20)
          .map(
            (g) =>
              `${g.title}${g.floor_wing ? ` [${g.floor_wing}]` : ''}: ${g.directions || 'See reception'}${g.visiting_hours ? ` (Visiting: ${g.visiting_hours})` : ''}${g.accessibility_note ? ` (Access: ${g.accessibility_note})` : ''}`
          )
          .join(' | ')}`
      : '- Campus Guide: Currently awaiting Head-Coordinator campus guide entries in the Admin portal.',
    floors.length > 0
      ? `- Floors (${floors.length}): ${floors
          .map((f) => `Floor ${f.floor_number} (${f.floor_name}): ${f.subtitle}`)
          .join(' | ')}`
      : '',
    pricing.length > 0
      ? `- Treatment Pricing (${pricing.length}): ${pricing
          .slice(0, 15)
          .map((p) => `${p.title} (${p.category}): ${p.min_cost}–${p.max_cost} ${p.unit_label}`)
          .join(' | ')}`
      : '',
    events.length > 0
      ? `- Upcoming Events (${events.length}): ${events
          .slice(0, 10)
          .map((e) => `${e.title} on ${e.event_date} at ${e.venue} (${e.is_free ? 'Free' : 'Paid'}, ${e.seats_remaining} seats left)`)
          .join(' | ')}`
      : '',
    prepGuides.length > 0
      ? `- Preparation Guides (${prepGuides.length}): ${prepGuides
          .slice(0, 10)
          .map((g) => `${g.title}: ${g.summary}`)
          .join(' | ')}`
      : '',
    '- Portal Features Available: Smart Doctor Finder, Booking with QR Code Bank Payment & PDF Receipt, Live Queue Token Tracking, Treatment Cost Estimator, Family Details & Healthcare (with Family Doctor request & booking appointments for family members once approved), PDF downloads for consultation summaries/medical reports/receipts, Interactive Campus Guide & Map, Health Events, and Preparation Guides.',
  ].filter(Boolean);

  return {
    synced_at: new Date().toISOString(),
    hospital_name: hospitalName,
    tagline,
    address,
    phone,
    email,
    opd_hours: opdHours,
    visiting_hours: visitingHours,
    emergency_hours: emergencyHours,
    emergency_phone: emergencyPhone,
    payment_bank_name: paymentBankName,
    payment_account_holder: paymentAccountHolder,
    payment_account_number: paymentAccountNumber,
    payment_ifsc: paymentIfsc,
    payment_upi_id: paymentUpiId,
    payment_instructions: paymentInstructions,
    has_payment_qr: hasPaymentQr,
    stats: {
      active_doctors: doctors.length,
      departments: departments.length,
      campus_guide_entries: campusGuides.length,
      floors: floors.length,
      locations: locations.length,
      pricing_items: pricing.length,
      upcoming_events: events.length,
      prep_guides: prepGuides.length,
      articles: articles.length,
      waiting_tokens: totalWaiting,
    },
    doctors,
    departments,
    campus_guides: campusGuides,
    floors,
    locations,
    pricing,
    events,
    prep_guides: prepGuides,
    articles,
    prompt_context: lines.join('\n'),
  };
}

export interface BasicFaqMatch {
  topic: string;
  reply: string;
  intent:
    | 'General conversation'
    | 'Health advice';
}

/**
 * Answers all common basic patient & hospital portal questions accurately
 * using live SQLite snapshot values so replies stay automatically current
 * whenever the Head-Coordinator updates hospital information.
 */
export function matchBasicPatientFaq(rawQuery: string, snapshot: LiveHospitalSnapshot): BasicFaqMatch | null {
  const q = rawQuery.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q || q.length < 2) return null;

  // Never intercept clear emergency symptoms here
  if (
    /\b(chest pain|can't breathe|cannot breathe|shortness of breath|unconscious|not breathing|stroke|heavy bleeding|seizure|suicid|overdose|heart attack|severe allergic|anaphylaxis)\b/.test(
      q
    )
  ) {
    return null;
  }

  // 1. Download PDF documents / reports / medical records / summaries (prioritized ahead of payment so "download PDF receipt" lands here)
  if (/\b(download|pdf|reports?|lab reports?|medical records?|prescription download|documents?|summary|download receipt|print receipt|health summary)\b/.test(q)) {
    return {
      topic: 'download_documents',
      intent: 'General conversation',
      reply:
        `You can download official PDF documents directly from your portal:\n• In the Patient Portal: open My Appointments to download your Appointment Receipt PDF, and open Medical Records & Reports to download consultation summaries, prescriptions, and clinical report PDFs.\n• In the Doctor Portal: doctors can download consultation receipts, patient reports, and visit summaries directly from the appointment and records tables.\n• Make sure you are signed in to your authorized account — patient records are strictly protected from unauthorized users.`,
    };
  }

  // 2. Payment / QR code / Bank Account / Receipt
  if (/\b(qr|qr code|pay|payment|bank account|upi|ifsc|transfer|transaction|receipt|bill|pay fee|consultation fee payment|how to pay|pay online|refund)\b/.test(q)) {
    const bankLines: string[] = [];
    if (snapshot.payment_bank_name) bankLines.push(`Bank: ${snapshot.payment_bank_name}`);
    if (snapshot.payment_account_holder) bankLines.push(`Account Holder: ${snapshot.payment_account_holder}`);
    if (snapshot.payment_account_number) bankLines.push(`Account Number: ${snapshot.payment_account_number}`);
    if (snapshot.payment_ifsc) bankLines.push(`IFSC Code: ${snapshot.payment_ifsc}`);
    if (snapshot.payment_upi_id) bankLines.push(`UPI ID: ${snapshot.payment_upi_id}`);

    const bankBlock =
      bankLines.length > 0
        ? `\n\nCurrent hospital bank details:\n${bankLines.map((l) => `• ${l}`).join('\n')}`
        : '\n\nHospital bank account and QR code details appear automatically right after you confirm an appointment booking (and can be updated anytime by the Head-Coordinator).';

    return {
      topic: 'payment_qr',
      intent: 'General conversation',
      reply:
        `After booking any appointment in the Patient Portal, the QR Code payment window opens automatically so you can complete your fee transfer securely via the hospital bank account QR code.\n\nSteps to pay:\n1. Book your appointment slot in the Patient Portal.\n2. Scan the displayed hospital bank account QR code using any UPI or banking app.\n3. Enter your payment transaction reference number and click Confirm Payment.\n4. Download your official PDF payment receipt anytime from your appointments list.` +
        bankBlock,
    };
  }

  // 3. Family details / Family doctor request / Booking for family members
  if (/\b(family|family doctor|family member|parent|mother|father|child|spouse|relative|husband|wife|book for family|dependent|household)\b/.test(q)) {
    return {
      topic: 'family_care',
      intent: 'General conversation',
      reply:
        `You can manage your loved ones inside the Patient Portal under Family Details & Healthcare:\n1. Add Family Members with their name, relationship, age, blood group, and basic health notes.\n2. Choose a physician and send a Family Doctor Request directly to them.\n3. The doctor receives your request in their Doctor Portal under Family Doctor Requests and can Accept or Decline it.\n4. Once the doctor approves your request, you can book appointments directly for your family members inside the Family section.`,
    };
  }

  // 4. Campus Guide / Floor Locations / Directions / Parking / Wheelchair / Visiting areas
  if (/\b(campus|campus guide|floor|wing|direction|where is|how to reach|navigate|map|room|pharmacy|radiology|lab|laboratory|cafeteria|restroom|toilet|parking|wheelchair|lift|elevator|accessibility|exit|icu|opd|ward|reception|billing section)\b/.test(q)) {
    if (snapshot.campus_guides.length > 0) {
      const matched = snapshot.campus_guides.filter((g) => {
        const hay = `${g.title} ${g.floor_wing} ${g.directions}`.toLowerCase();
        return q.split(' ').some((w) => w.length >= 4 && hay.includes(w));
      });
      const list = (matched.length > 0 ? matched : snapshot.campus_guides).slice(0, 6);
      const formatted = list
        .map(
          (g) =>
            `• ${g.title}${g.floor_wing ? ` (${g.floor_wing})` : ''}: ${g.directions || 'Directions at reception'}${g.visiting_hours ? ` | Visiting: ${g.visiting_hours}` : ''}${g.accessibility_note ? ` | Accessibility: ${g.accessibility_note}` : ''}`
        )
        .join('\n');
      return {
        topic: 'campus_guide',
        intent: 'General conversation',
        reply: `Here is the live Campus Guide for ${snapshot.hospital_name}:\n${formatted}\n\nYou can also browse the complete directory anytime under the Campus Guide section on the homepage.`,
      };
    }

    if (snapshot.locations.length > 0 || snapshot.floors.length > 0) {
      const floorText = snapshot.floors
        .map((f) => `• Floor ${f.floor_number} — ${f.floor_name}: ${f.subtitle || 'Hospital clinical services'}`)
        .join('\n');
      return {
        topic: 'campus_guide',
        intent: 'General conversation',
        reply: `Here is the current floor directory for ${snapshot.hospital_name}:\n${floorText}\n\nFor specific room directions or wheelchair routes, visit the Campus Guide section or ask the front reception desk.`,
      };
    }

    return {
      topic: 'campus_guide',
      intent: 'General conversation',
      reply: `Campus Guide entries are managed live by the Head-Coordinator in the Admin Portal and are currently being updated. Once added, exact wing, floor, directions, visiting hours, and accessibility routes appear automatically both on the homepage Campus Guide and here in the assistant.`,
    };
  }

  // 5. Visiting hours / OPD timings / Hospital hours / Open now / Weekend
  if (/\b(visiting hours?|visitors?|opening hours?|hospital hours?|opd timings?|opd hours?|what time|when open|open today|sunday|weekend|closing times?|timings?)\b/.test(q)) {
    const cgHours = snapshot.campus_guides
      .filter((g) => g.visiting_hours)
      .slice(0, 4)
      .map((g) => `• ${g.title}: ${g.visiting_hours}`)
      .join('\n');
    return {
      topic: 'hospital_hours',
      intent: 'General conversation',
      reply:
        `Current hours at ${snapshot.hospital_name}:\n• Outpatient (OPD) Consultations: ${snapshot.opd_hours}\n• Visiting Hours: ${snapshot.visiting_hours}\n• Emergency Services: ${snapshot.emergency_hours} (Helpline: ${snapshot.emergency_phone})` +
        (cgHours ? `\n\nDepartment-specific visiting notes from Campus Guide:\n${cgHours}` : ''),
    };
  }

  // 6. Appointment booking / Rescheduling / Cancelling / Slots
  if (/\b(how to book|book appointment|book an appointment|schedule appointment|reschedule|cancel appointment|cancel booking|miss appointment|appointment slot|book online|video consultation|teleconsult|online consult|offline consult|walk.?in)\b/.test(q)) {
    return {
      topic: 'booking_guide',
      intent: 'General conversation',
      reply:
        `To book an appointment at ${snapshot.hospital_name}:\n1. Sign in to the Patient Portal (or create a patient account).\n2. Browse available doctors, check their specialty, fee, consultation mode (Online or Offline), and real-time open slots.\n3. Select your date and time slot, describe your reason for visiting, and submit.\n4. Complete the fee transfer via the hospital bank account QR code window and download your PDF receipt.\n\nTo cancel or reschedule, open My Appointments inside the Patient Portal before your slot time.`,
    };
  }

  // 7. Live queue / Token number / Waiting time
  if (/\b(queue|token|wait time|waiting time|how long|patients ahead|current token|delayed|delay|line|crowd)\b/.test(q)) {
    const busiest = snapshot.departments
      .filter((d) => d.waiting_count > 0)
      .sort((a, b) => b.waiting_count - a.waiting_count)
      .slice(0, 5);
    const deptLines =
      busiest.length > 0
        ? busiest
            .map((d) => `• ${d.name} (Floor ${d.floor}): ${d.waiting_count} waiting · ~${d.estimated_wait_minutes} min estimated wait`)
            .join('\n')
        : 'All departments currently have zero waiting patients (instant check-in).';
    return {
      topic: 'live_queue',
      intent: 'General conversation',
      reply:
        `Live queue snapshot at ${snapshot.hospital_name} (${snapshot.stats.waiting_tokens} total waiting right now):\n${deptLines}\n\nAfter booking, track your personal appointment token, current serving token, patients ahead, and live wait updates in the Patient Portal.`,
    };
  }

  // 8. Treatment cost estimator / Charges / Fees / How much
  if (/\b(cost|price|pricing|fee|fees|charges|estimate|estimator|expensive|how much|room charge|test cost|lab cost)\b/.test(q)) {
    const docFeeLine =
      snapshot.doctors.length > 0
        ? `Current active consultation fees:\n${snapshot.doctors
            .slice(0, 6)
            .map((d) => `• ${d.full_name} (${d.department_name}): $${d.consultation_fee}`)
            .join('\n')}`
        : 'No doctor consultation fees are listed yet — please check back once specialists are registered by the Head-Coordinator.';
    const pricingLine =
      snapshot.pricing.length > 0
        ? `\n\nConfigured procedure & diagnostic estimates:\n${snapshot.pricing
            .slice(0, 5)
            .map((p) => `• ${p.title} (${p.category}): $${p.min_cost}–$${p.max_cost} ${p.unit_label}`)
            .join('\n')}`
        : '';
    return {
      topic: 'cost_estimator',
      intent: 'General conversation',
      reply: `${docFeeLine}${pricingLine}\n\nNote: These figures are estimates only and not a guaranteed final bill. Open the Treatment Cost Estimator to calculate itemized procedure, diagnostic, and room estimates.`,
    };
  }

  // 9. Health camps / Events / Workshops
  if (/\b(event|health camp|camp|workshop|webinar|screening|blood donation|vaccination camp|seminar|free checkup)\b/.test(q)) {
    if (snapshot.events.length > 0) {
      const evLines = snapshot.events
        .slice(0, 5)
        .map(
          (e) =>
            `• ${e.title} (${e.category}) — ${e.event_date}, ${e.start_time}–${e.end_time} at ${e.venue} (${e.is_free ? 'Free' : 'Paid'}, ${e.seats_remaining} seats open)`
        )
        .join('\n');
      return {
        topic: 'events',
        intent: 'General conversation',
        reply: `Upcoming health events at ${snapshot.hospital_name}:\n${evLines}`,
      };
    }
    return {
      topic: 'events',
      intent: 'General conversation',
      reply: `There are no upcoming health camps or workshops posted yet. New community screenings and wellness events added by the Head-Coordinator appear automatically here and on the homepage.`,
    };
  }

  // 10. Preparation guides / Fasting / What to bring
  if (/\b(what to bring|prepare|preparation|fasting|before test|blood test prep|mri prep|ct scan prep|checkup prep|documents to bring|id proof)\b/.test(q)) {
    const guides =
      snapshot.prep_guides.length > 0
        ? `\n\nSaved hospital preparation guides:\n${snapshot.prep_guides
            .slice(0, 4)
            .map((g) => `• ${g.title} (${g.category}): ${g.summary}`)
            .join('\n')}`
        : '';
    return {
      topic: 'prep_guide',
      intent: 'General conversation',
      reply:
        `For most outpatient visits at ${snapshot.hospital_name}, please bring:\n• A valid photo ID and your appointment token or PDF receipt\n• Previous medical reports, scans, discharge summaries, and lab results\n• A current list of medications, supplements, and known allergies\n• For fasting blood tests (such as fasting glucose or lipid panels), fast for 8–12 hours while drinking plain water unless your doctor advises otherwise.` +
        guides,
    };
  }

  // 11. Hospital overview / Contact / Address / Location / Email / About
  if (/\b(about hospital|what is lifepulse|address|location|phone number|contact number|helpline|reception number|email address|where are you located)\b/.test(q)) {
    const details: string[] = [`Hospital: ${snapshot.hospital_name}`, snapshot.tagline];
    if (snapshot.address) details.push(`Address: ${snapshot.address}`);
    if (snapshot.phone) details.push(`Phone: ${snapshot.phone}`);
    if (snapshot.email) details.push(`Email: ${snapshot.email}`);
    details.push(`OPD Hours: ${snapshot.opd_hours}`);
    details.push(`Visiting Hours: ${snapshot.visiting_hours}`);
    details.push(`Emergency Helpline: ${snapshot.emergency_phone} (${snapshot.emergency_hours})`);
    return {
      topic: 'hospital_overview',
      intent: 'General conversation',
      reply: details.join('\n'),
    };
  }

  // 12. Privacy / Security / Data Protection / Login / Register / Account
  if (/\b(privacy|secure|security|my data|confidential|who can see|sign up|register|create account|forgot password|reset password|login|log in|how to sign in)\b/.test(q)) {
    return {
      topic: 'account_privacy',
      intent: 'General conversation',
      reply:
        `Patient privacy and role-based security are strictly enforced at ${snapshot.hospital_name}:\n• Only you, your assigned doctor, and authorized Head-Coordinator administration can access your clinical records and appointments.\n• Patients can create a personal account or sign in using the Patient Portal button at the top of the page.\n• Doctors sign in through the Doctor Portal with credentials managed by the Head-Coordinator.\n• All passwords are stored securely with cryptographic hashing and authenticated HttpOnly sessions.`,
    };
  }

  // 13. Emergency number / Ambulance inquiry (non-acute phrasing)
  if (/\b(ambulance|emergency number|emergency contact|helpline number|call emergency)\b/.test(q)) {
    return {
      topic: 'emergency_info',
      intent: 'General conversation',
      reply: `For any life-threatening medical emergency, call ${snapshot.emergency_phone} immediately or proceed straight to the 24/7 Emergency Department. Warning signs that need immediate emergency care include severe chest pain, trouble breathing, stroke symptoms (face drooping, arm weakness, slurred speech), heavy bleeding, or loss of consciousness.`,
    };
  }

  // 14. Basic greeting/capabilities query
  if (/\b(what can you do|how can you help|help me|who are you|capabilities|what questions|features)\b/.test(q)) {
    return {
      topic: 'capabilities',
      intent: 'General conversation',
      reply:
        `I am the ${snapshot.hospital_name} smart healthcare assistant, connected live to our hospital database so my answers update automatically whenever details change.\n\nYou can ask me about:\n• Symptoms, wellness advice, diseases, and medication safety\n• Live doctors (${snapshot.stats.active_doctors} active), specialties, fees, and open slots\n• Departments (${snapshot.stats.departments}) and current live queue wait times\n• Visiting hours, OPD timings, and Campus Guide directions\n• Appointment booking, QR code bank payment, and downloading PDF receipts/reports\n• Family Details, Family Doctor requests, and booking for family members\n• Test preparation checklists, treatment cost estimates, and health events\n\nI also remember your earlier questions in our chat so you can ask natural follow-ups!`,
    };
  }

  return null;
}
