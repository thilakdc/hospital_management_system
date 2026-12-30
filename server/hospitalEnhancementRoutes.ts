import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthedRequest, UserRole } from './hospitalRoutes.ts';

interface EnhancementHelpers {
  isoNow: (offsetMinutes?: number) => string;
  todayDate: (offsetDays?: number) => string;
  recalculateDepartmentWaitTimes: (departmentId: string) => void;
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRole: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  createNotification: (params: {
    targetRole: UserRole;
    targetDoctorId?: string | null;
    targetPatientId?: string | null;
    title: string;
    message: string;
    severity: 'Emergency' | 'Warning' | 'Info';
  }) => void;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function registerHospitalEnhancementRoutes(
  app: Express,
  db: DatabaseSync,
  helpers: EnhancementHelpers
): void {
  const {
    isoNow,
    todayDate,
    recalculateDepartmentWaitTimes,
    requireAuth,
    requireRole,
    createNotification,
  } = helpers;

  // -------------------------------------------------------------------------
  // 1. Safe Schema Additions & Feature Tables
  // -------------------------------------------------------------------------
  ensureColumn(db, 'Doctors', 'consultation_modes', "TEXT NOT NULL DEFAULT 'Online,Offline'");
  ensureColumn(db, 'Appointments', 'consultation_mode', "TEXT NOT NULL DEFAULT 'Offline'");
  ensureColumn(db, 'Appointments', 'queue_stage', "TEXT NOT NULL DEFAULT 'Booked'");
  ensureColumn(db, 'Appointments', 'checked_in_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'started_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'completed_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'delay_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'Appointments', 'delay_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'QueueTokens', 'delay_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'QueueTokens', 'delay_reason', "TEXT NOT NULL DEFAULT ''");

  db.exec(`
    CREATE TABLE IF NOT EXISTS HospitalSiteSettings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalFloors (
      floor_number INTEGER PRIMARY KEY,
      floor_name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      emergency_exit_note TEXT NOT NULL,
      accessibility_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalLocations (
      location_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      floor_number INTEGER NOT NULL,
      wing TEXT NOT NULL,
      room_code TEXT NOT NULL,
      coord_x INTEGER NOT NULL,
      coord_y INTEGER NOT NULL,
      wheelchair_accessible INTEGER NOT NULL DEFAULT 1,
      is_emergency_exit INTEGER NOT NULL DEFAULT 0,
      directions_note TEXT NOT NULL,
      hours TEXT NOT NULL DEFAULT '24/7',
      contact_ext TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS TreatmentPricing (
      pricing_id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK(category IN ('Consultation', 'Room Category', 'Diagnostics', 'Procedure', 'Additional Service')),
      specialty_department_id TEXT,
      title TEXT NOT NULL,
      consultation_mode TEXT NOT NULL DEFAULT 'Both',
      min_cost INTEGER NOT NULL,
      max_cost INTEGER NOT NULL,
      unit_label TEXT NOT NULL DEFAULT 'per visit',
      included_notes TEXT NOT NULL,
      excluded_notes TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS TreatmentEstimates (
      estimate_id TEXT PRIMARY KEY,
      patient_id TEXT,
      patient_name TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      department_id TEXT,
      consultation_mode TEXT NOT NULL DEFAULT 'Offline',
      selected_items_json TEXT NOT NULL,
      total_min INTEGER NOT NULL,
      total_max INTEGER NOT NULL,
      enquiry_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Saved',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS InsuranceProviders (
      provider_id TEXT PRIMARY KEY,
      provider_name TEXT NOT NULL,
      plan_types TEXT NOT NULL,
      cashless_available INTEGER NOT NULL DEFAULT 1,
      covered_departments TEXT NOT NULL,
      required_documents TEXT NOT NULL,
      claim_steps TEXT NOT NULL,
      desk_phone TEXT NOT NULL,
      desk_email TEXT NOT NULL,
      processing_hours TEXT NOT NULL DEFAULT 'Mon-Sat 08:30 - 18:00',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS InsuranceEnquiries (
      enquiry_id TEXT PRIMARY KEY,
      provider_id TEXT,
      applicant_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      policy_number_masked TEXT NOT NULL DEFAULT '',
      department_id TEXT,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Desk Review',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS PatientReviews (
      review_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      patient_name_display TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      department_id TEXT NOT NULL,
      appointment_id TEXT NOT NULL UNIQUE,
      overall_rating INTEGER NOT NULL CHECK(overall_rating BETWEEN 1 AND 5),
      doctor_rating INTEGER NOT NULL CHECK(doctor_rating BETWEEN 1 AND 5),
      wait_rating INTEGER NOT NULL CHECK(wait_rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Approved' CHECK(status IN ('Pending', 'Approved', 'Hidden')),
      reported_count INTEGER NOT NULL DEFAULT 0,
      last_report_reason TEXT NOT NULL DEFAULT '',
      issue_category TEXT NOT NULL DEFAULT 'None',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
      FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id),
      FOREIGN KEY (appointment_id) REFERENCES Appointments(appointment_id)
    );

    CREATE TABLE IF NOT EXISTS PatientPreparationGuides (
      guide_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      required_documents_json TEXT NOT NULL,
      faqs_json TEXT NOT NULL,
      department_contact TEXT NOT NULL,
      reviewed_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HealthRiskAssessments (
      assessment_id TEXT PRIMARY KEY,
      user_id TEXT,
      patient_id TEXT,
      sleep_hours REAL NOT NULL,
      exercise_minutes_week INTEGER NOT NULL,
      hydration_liters REAL NOT NULL,
      balanced_diet_score INTEGER NOT NULL,
      stress_score INTEGER NOT NULL,
      smoking_status TEXT NOT NULL,
      preventive_checkup_recent INTEGER NOT NULL DEFAULT 0,
      wellness_score INTEGER NOT NULL,
      risk_band TEXT NOT NULL,
      guidance_summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalTransparencyItems (
      item_id TEXT PRIMARY KEY,
      section_key TEXT NOT NULL CHECK(section_key IN ('overview', 'accreditation', 'rights', 'safety', 'privacy', 'grievance')),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      reference_code TEXT NOT NULL DEFAULT '',
      verified_by TEXT NOT NULL DEFAULT 'Head-Coordinator',
      sort_order INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS CaregiverAuthorizations (
      auth_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      caregiver_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      caregiver_email TEXT NOT NULL,
      caregiver_phone TEXT NOT NULL,
      access_code TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      consent_confirmed INTEGER NOT NULL DEFAULT 1,
      is_revoked INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    );

    CREATE TABLE IF NOT EXISTS CaregiverAccessLogs (
      log_id TEXT PRIMARY KEY,
      auth_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      caregiver_email TEXT NOT NULL,
      action TEXT NOT NULL,
      accessed_sections TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalEvents (
      event_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      venue TEXT NOT NULL,
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Upcoming', 'Completed')),
      total_seats INTEGER NOT NULL,
      seats_remaining INTEGER NOT NULL,
      organizer TEXT NOT NULL DEFAULT 'LifePulse Community Health',
      is_free INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS EventRegistrations (
      registration_id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      patient_id TEXT,
      participant_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      reminder_enabled INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Confirmed' CHECK(status IN ('Confirmed', 'Cancelled')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (event_id) REFERENCES HospitalEvents(event_id)
    );

    CREATE TABLE IF NOT EXISTS HospitalGallery (
      media_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL,
      floor_label TEXT NOT NULL DEFAULT 'Campus',
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HealthArticles (
      article_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      body TEXT NOT NULL,
      author_name TEXT NOT NULL,
      read_minutes INTEGER NOT NULL DEFAULT 4,
      video_guide_url TEXT NOT NULL DEFAULT '',
      published_date TEXT NOT NULL,
      is_featured INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ContactEnquiries (
      enquiry_id TEXT PRIMARY KEY,
      enquiry_type TEXT NOT NULL CHECK(enquiry_type IN ('General', 'Department', 'Appointment', 'Insurance', 'Feedback', 'Grievance')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      department_id TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open', 'In Review', 'Resolved')),
      admin_response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS JobVacancies (
      vacancy_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      department_name TEXT NOT NULL,
      employment_type TEXT NOT NULL,
      experience_required TEXT NOT NULL,
      qualifications TEXT NOT NULL,
      summary TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'LifePulse Medical Campus',
      is_open INTEGER NOT NULL DEFAULT 1,
      posted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS JobApplications (
      application_id TEXT PRIMARY KEY,
      vacancy_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      qualification_summary TEXT NOT NULL,
      experience_years REAL NOT NULL DEFAULT 0,
      cover_note TEXT NOT NULL DEFAULT '',
      resume_filename TEXT NOT NULL,
      resume_mime TEXT NOT NULL,
      resume_size_bytes INTEGER NOT NULL,
      resume_data_base64 TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK(status IN ('Submitted', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Closed')),
      reviewer_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (vacancy_id) REFERENCES JobVacancies(vacancy_id)
    );

    CREATE TABLE IF NOT EXISTS AuditLogs (
      audit_id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);

  function recordAuditLog(params: {
    actorUserId?: string | null;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): void {
    db.prepare(
      `INSERT INTO AuditLogs (audit_id, actor_user_id, actor_role, action, entity_type, entity_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      params.actorUserId ?? null,
      params.actorRole,
      params.action,
      params.entityType,
      params.entityId,
      JSON.stringify(params.details ?? {}),
      isoNow()
    );
  }

  // -------------------------------------------------------------------------
  // 2. Site Settings Helpers & Public/Admin Configuration
  // -------------------------------------------------------------------------
  const ALLOWED_SITE_SETTING_KEYS = [
    'hospital_name',
    'tagline',
    'hero_badge',
    'hero_description',
    'emergency_phone',
    'ambulance_phone',
    'emergency_location',
    'emergency_note',
    'stat_1_label',
    'stat_1_value',
    'stat_2_label',
    'stat_2_value',
    'stat_3_label',
    'stat_3_value',
    'footer_copyright',
    'contact_address',
    'contact_email',
    'bank_account_name',
    'bank_name',
    'bank_account_number',
    'bank_ifsc_code',
    'bank_upi_id',
    'bank_qr_image_url',
  ];

  function readSiteSettingsMap(): Record<string, string> {
    const rows = db.prepare('SELECT setting_key, setting_value FROM HospitalSiteSettings').all() as Array<{
      setting_key: string;
      setting_value: string;
    }>;
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.setting_key] = r.setting_value;
    }
    return map;
  }

  app.get('/api/public/site-settings', (_req, res) => {
    res.json({ settings: readSiteSettingsMap() });
  });

  app.put('/api/admin/site-settings', requireRole('admin'), (req: AuthedRequest, res) => {
    const incoming = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : req.body || {};
    const upsert = db.prepare(
      `INSERT INTO HospitalSiteSettings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`
    );
    const now = isoNow();
    for (const key of ALLOWED_SITE_SETTING_KEYS) {
      if (Object.prototype.hasOwnProperty.call(incoming, key)) {
        const maxLen = key === 'bank_qr_image_url' ? 1_500_000 : 400;
        const val = String(incoming[key] ?? '').trim().slice(0, maxLen);
        upsert.run(key, val, now);
      }
    }
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'UPDATE_SITE_SETTINGS',
      entityType: 'HospitalSiteSettings',
      entityId: 'global',
    });
    res.json({ ok: true, settings: readSiteSettingsMap() });
  });

  // Note: Enhancement content tables (Floors, Locations, Pricing, Insurance,
  // Preparation Guides, Transparency, Events, Gallery, Articles, Vacancies)
  // intentionally remain empty by default until populated by the Head-Coordinator / Admin.
  // -------------------------------------------------------------------------
  // 3. Helper: Shortest Multi-Floor Navigation Route Solver
  // -------------------------------------------------------------------------
  function computeNavigationRoute(fromId: string, toId: string, wheelchairOnly: boolean) {
    const locs = db.prepare('SELECT * FROM HospitalLocations').all() as Array<{
      location_id: string;
      name: string;
      category: string;
      floor_number: number;
      wing: string;
      room_code: string;
      coord_x: number;
      coord_y: number;
      wheelchair_accessible: number;
      is_emergency_exit: number;
      directions_note: string;
      hours: string;
      contact_ext: string;
    }>;

    const byId = new Map(locs.map((l) => [l.location_id, l]));
    const start = byId.get(fromId);
    const dest = byId.get(toId);
    if (!start || !dest) return null;
    if (wheelchairOnly && (!start.wheelchair_accessible || !dest.wheelchair_accessible)) {
      return { blockedByAccessibility: true, start, dest, steps: [] as Array<Record<string, unknown>>, instructions: [] as string[] };
    }

    const steps: Array<Record<string, unknown>> = [];
    const instructions: string[] = [];

    if (start.location_id === dest.location_id) {
      steps.push(start);
      instructions.push(`You are currently at ${start.name} (${start.room_code}, Floor ${start.floor_number}).`);
      return { blockedByAccessibility: false, start, dest, steps, instructions };
    }

    if (start.floor_number === dest.floor_number) {
      steps.push(start, dest);
      instructions.push(`Start at ${start.name} (${start.room_code}, Floor ${start.floor_number} · ${start.wing}).`);
      instructions.push(`Follow the step-free ${wheelchairOnly ? 'wheelchair-accessible ' : ''}corridor signage on Floor ${start.floor_number} to ${dest.name} (${dest.room_code} · ${dest.wing}).`);
      instructions.push(dest.directions_note);
      return { blockedByAccessibility: false, start, dest, steps, instructions };
    }

    const startElev = locs.find((l) => l.floor_number === start.floor_number && l.category === 'Connector') || start;
    const destElev = locs.find((l) => l.floor_number === dest.floor_number && l.category === 'Connector') || dest;

    steps.push(start);
    if (startElev.location_id !== start.location_id) steps.push(startElev);
    if (destElev.location_id !== startElev.location_id) steps.push(destElev);
    if (dest.location_id !== destElev.location_id) steps.push(dest);

    const floorLabel = (f: number) => (f === 0 ? 'Ground Floor' : `Floor ${f}`);
    instructions.push(`Start at ${start.name} (${start.room_code}, ${floorLabel(start.floor_number)}).`);
    if (startElev.location_id !== start.location_id) {
      instructions.push(`Walk along the ${wheelchairOnly ? 'step-free accessible ' : ''}central corridor to ${startElev.name} (${startElev.room_code}).`);
    }
    instructions.push(
      `Take the Central Step-Free Elevator ${dest.floor_number > start.floor_number ? 'up' : 'down'} from ${floorLabel(start.floor_number)} to ${floorLabel(dest.floor_number)}.`
    );
    instructions.push(`Exit elevator onto ${floorLabel(dest.floor_number)} and proceed to ${dest.name} (${dest.room_code} · ${dest.wing}).`);
    instructions.push(dest.directions_note);

    return { blockedByAccessibility: false, start, dest, steps, instructions };
  }

  // -------------------------------------------------------------------------
  // 4. FEATURE 1 & 2: Navigation Map & Doctor Profile Reviews Summary
  // -------------------------------------------------------------------------
  app.get('/api/public/doctors/:doctorId/profile', (req, res) => {
    const doc = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                d.name AS department_name, d.floor, doc.experience_years,
                doc.consultation_fee, doc.status, doc.avg_consult_minutes, doc.photo_url,
                doc.address, doc.bio, doc.qualifications, doc.languages, doc.consultation_modes
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.doctor_id = ? AND doc.is_active = 1`
      )
      .get(req.params.doctorId) as Record<string, unknown> | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Doctor profile not found.' });
      return;
    }

    const avail = db
      .prepare('SELECT available_days, work_start, work_end, break_start, break_end FROM DoctorAvailability WHERE doctor_id = ?')
      .get(req.params.doctorId) as
      | { available_days: string; work_start: string; work_end: string; break_start: string; break_end: string }
      | undefined;

    const reviews = db
      .prepare(
        `SELECT review_id, patient_name_display, overall_rating, doctor_rating, wait_rating,
                comment, is_anonymous, admin_reply, created_at
         FROM PatientReviews
         WHERE doctor_id = ? AND status = 'Approved'
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(req.params.doctorId) as Array<{ overall_rating: number }>;

    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.overall_rating, 0) / reviews.length).toFixed(1))
        : null;

    res.json({
      doctor: {
        ...doc,
        available_days: avail ? (JSON.parse(avail.available_days) as string[]) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        work_start: avail?.work_start || '09:00',
        work_end: avail?.work_end || '17:00',
        break_start: avail?.break_start || '13:00',
        break_end: avail?.break_end || '14:00',
        avg_rating: avgRating,
        review_count: reviews.length,
      },
      reviews,
    });
  });

  app.get('/api/public/navigation-map', (_req, res) => {
    const floors = db.prepare('SELECT * FROM HospitalFloors ORDER BY floor_number ASC').all();
    const locations = db.prepare('SELECT * FROM HospitalLocations ORDER BY floor_number ASC, name ASC').all();
    res.json({
      notice: 'Interactive architectural floor layout guide for wayfinding and accessibility planning.',
      floors,
      locations,
    });
  });

  app.get('/api/public/navigation-route', (req, res) => {
    const fromId = String(req.query.from || '').trim();
    const toId = String(req.query.to || '').trim();
    if (!fromId || !toId) {
      res.status(400).json({ error: 'Select both a starting location and destination.' });
      return;
    }
    const wheelchairOnly = String(req.query.accessible || '0') === '1';
    const route = computeNavigationRoute(fromId, toId, wheelchairOnly);
    if (!route) {
      res.status(404).json({ error: 'Start or destination facility not found on map.' });
      return;
    }
    res.json(route);
  });

  app.post('/api/admin/floors', requireRole('admin'), (req: AuthedRequest, res) => {
    const { floor_number, floor_name, subtitle, emergency_exit_note, accessibility_note } = req.body || {};
    const floorNum = Number(floor_number);
    if (!Number.isInteger(floorNum) || floorNum < -2 || floorNum > 20 || !floor_name || String(floor_name).trim().length < 2) {
      res.status(400).json({ error: 'Valid floor number (-2 to 20) and floor name are required.' });
      return;
    }
    const existing = db.prepare('SELECT floor_number FROM HospitalFloors WHERE floor_number = ?').get(floorNum);
    if (existing) {
      res.status(409).json({ error: `Floor ${floorNum} already exists. Use Edit to modify it.` });
      return;
    }
    db.prepare(
      `INSERT INTO HospitalFloors (floor_number, floor_name, subtitle, emergency_exit_note, accessibility_note)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      floorNum,
      String(floor_name).trim(),
      String(subtitle || '').trim(),
      String(emergency_exit_note || '').trim(),
      String(accessibility_note || '').trim()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_FLOOR',
      entityType: 'HospitalFloors',
      entityId: String(floorNum),
    });
    res.status(201).json({ floor_number: floorNum });
  });

  app.patch('/api/admin/floors/:floorNumber', requireRole('admin'), (req: AuthedRequest, res) => {
    const floorNum = Number(req.params.floorNumber);
    const existing = db.prepare('SELECT * FROM HospitalFloors WHERE floor_number = ?').get(floorNum);
    if (!existing) {
      res.status(404).json({ error: 'Floor not found.' });
      return;
    }
    const { floor_name, subtitle, emergency_exit_note, accessibility_note } = req.body || {};
    db.prepare(
      `UPDATE HospitalFloors
       SET floor_name = COALESCE(?, floor_name),
           subtitle = COALESCE(?, subtitle),
           emergency_exit_note = COALESCE(?, emergency_exit_note),
           accessibility_note = COALESCE(?, accessibility_note)
       WHERE floor_number = ?`
    ).run(
      floor_name !== undefined ? String(floor_name).trim() : null,
      subtitle !== undefined ? String(subtitle).trim() : null,
      emergency_exit_note !== undefined ? String(emergency_exit_note).trim() : null,
      accessibility_note !== undefined ? String(accessibility_note).trim() : null,
      floorNum
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'UPDATE_FLOOR',
      entityType: 'HospitalFloors',
      entityId: String(floorNum),
    });
    res.json({ ok: true });
  });

  app.delete('/api/admin/floors/:floorNumber', requireRole('admin'), (req: AuthedRequest, res) => {
    const floorNum = Number(req.params.floorNumber);
    const info = db.prepare('DELETE FROM HospitalFloors WHERE floor_number = ?').run(floorNum);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Floor not found.' });
      return;
    }
    db.prepare('DELETE FROM HospitalLocations WHERE floor_number = ?').run(floorNum);
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'DELETE_FLOOR',
      entityType: 'HospitalFloors',
      entityId: String(floorNum),
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/navigation-locations', requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      name,
      category,
      floor_number,
      wing,
      room_code,
      coord_x,
      coord_y,
      wheelchair_accessible,
      is_emergency_exit,
      directions_note,
      hours,
      contact_ext,
    } = req.body || {};

    if (!name || String(name).trim().length < 2 || !directions_note) {
      res.status(400).json({ error: 'Facility name and walking directions are required.' });
      return;
    }
    const floorNum = Number(floor_number);
    const x = Math.max(40, Math.min(960, Number(coord_x) || 500));
    const y = Math.max(40, Math.min(520, Number(coord_y) || 280));
    if (!Number.isFinite(floorNum) || floorNum < 0 || floorNum > 10) {
      res.status(400).json({ error: 'Valid floor number (0-10) required.' });
      return;
    }

    const locationId = `LOC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HospitalLocations
       (location_id, name, category, floor_number, wing, room_code, coord_x, coord_y, wheelchair_accessible, is_emergency_exit, directions_note, hours, contact_ext)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      locationId,
      String(name).trim(),
      String(category || 'OPD').trim(),
      floorNum,
      String(wing || 'Main Wing').trim(),
      String(room_code || 'TBD').trim(),
      x,
      y,
      wheelchair_accessible !== false ? 1 : 0,
      is_emergency_exit ? 1 : 0,
      String(directions_note).trim(),
      String(hours || '08:00 - 20:00').trim(),
      String(contact_ext || '').trim()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_MAP_LOCATION',
      entityType: 'HospitalLocations',
      entityId: locationId,
      details: { name: String(name).trim(), floorNum },
    });
    res.status(201).json({ location_id: locationId });
  });

  app.patch('/api/admin/navigation-locations/:locationId', requireRole('admin'), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT * FROM HospitalLocations WHERE location_id = ?').get(req.params.locationId);
    if (!existing) {
      res.status(404).json({ error: 'Map facility not found.' });
      return;
    }
    const {
      name,
      category,
      floor_number,
      wing,
      room_code,
      coord_x,
      coord_y,
      wheelchair_accessible,
      is_emergency_exit,
      directions_note,
      hours,
      contact_ext,
    } = req.body || {};
    db.prepare(
      `UPDATE HospitalLocations
       SET name = COALESCE(?, name),
           category = COALESCE(?, category),
           floor_number = COALESCE(?, floor_number),
           wing = COALESCE(?, wing),
           room_code = COALESCE(?, room_code),
           coord_x = COALESCE(?, coord_x),
           coord_y = COALESCE(?, coord_y),
           wheelchair_accessible = COALESCE(?, wheelchair_accessible),
           is_emergency_exit = COALESCE(?, is_emergency_exit),
           directions_note = COALESCE(?, directions_note),
           hours = COALESCE(?, hours),
           contact_ext = COALESCE(?, contact_ext)
       WHERE location_id = ?`
    ).run(
      name !== undefined ? String(name).trim() : null,
      category !== undefined ? String(category).trim() : null,
      floor_number !== undefined ? Number(floor_number) : null,
      wing !== undefined ? String(wing).trim() : null,
      room_code !== undefined ? String(room_code).trim() : null,
      coord_x !== undefined ? Math.max(40, Math.min(960, Number(coord_x))) : null,
      coord_y !== undefined ? Math.max(40, Math.min(520, Number(coord_y))) : null,
      wheelchair_accessible !== undefined ? (wheelchair_accessible ? 1 : 0) : null,
      is_emergency_exit !== undefined ? (is_emergency_exit ? 1 : 0) : null,
      directions_note !== undefined ? String(directions_note).trim() : null,
      hours !== undefined ? String(hours).trim() : null,
      contact_ext !== undefined ? String(contact_ext).trim() : null,
      req.params.locationId
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'UPDATE_MAP_LOCATION',
      entityType: 'HospitalLocations',
      entityId: String(req.params.locationId),
    });
    res.json({ ok: true });
  });

  app.delete('/api/admin/navigation-locations/:locationId', requireRole('admin'), (req: AuthedRequest, res) => {
    const info = db.prepare('DELETE FROM HospitalLocations WHERE location_id = ?').run(req.params.locationId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Map facility not found.' });
      return;
    }
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'DELETE_MAP_LOCATION',
      entityType: 'HospitalLocations',
      entityId: String(req.params.locationId),
    });
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 5. FEATURE 3: Live Appointment & Queue Tracker
  // -------------------------------------------------------------------------
  app.get('/api/public/queue-tracker', (req, res) => {
    const tokenLookup = String(req.query.token || '').trim().toUpperCase();
    const doctorIdFilter = String(req.query.doctorId || '').trim();

    const doctors = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                d.name AS department_name, doc.status, doc.avg_consult_minutes
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.is_active = 1
         ORDER BY doc.doctor_id ASC`
      )
      .all() as Array<{
      doctor_id: string;
      full_name: string;
      specialty: string;
      department_id: string;
      department_name: string;
      status: string;
      avg_consult_minutes: number;
    }>;

    const liveBoards = doctors
      .filter((d) => !doctorIdFilter || d.doctor_id === doctorIdFilter)
      .map((doc) => {
        const servingTok = db
          .prepare(
            `SELECT token_number FROM QueueTokens
             WHERE (doctor_id = ? OR department_id = ?) AND status = 'Serving'
             ORDER BY called_at DESC LIMIT 1`
          )
          .get(doc.doctor_id, doc.department_id) as { token_number: string } | undefined;

        const waitingTokens = db
          .prepare(
            `SELECT token_number, priority_rank, delay_minutes, estimated_wait_minutes
             FROM QueueTokens
             WHERE (doctor_id = ? OR (doctor_id IS NULL AND department_id = ?)) AND status = 'Waiting'
             ORDER BY priority_rank ASC, issued_at ASC`
          )
          .all(doc.doctor_id, doc.department_id) as Array<{
          token_number: string;
          priority_rank: number;
          delay_minutes: number;
          estimated_wait_minutes: number;
        }>;

        const maxDelay = db
          .prepare(
            `SELECT COALESCE(MAX(delay_minutes), 0) AS m FROM Appointments
             WHERE doctor_id = ? AND status IN ('Pending', 'Confirmed')`
          )
          .get(doc.doctor_id) as { m: number };

        const avgMin = Math.max(5, doc.avg_consult_minutes || 15);
        const activeDelay = Math.max(0, maxDelay.m || 0);
        const estimatedNextWait = waitingTokens.length * avgMin + activeDelay;

        return {
          doctor_id: doc.doctor_id,
          doctor_name: doc.full_name,
          specialty: doc.specialty,
          department_id: doc.department_id,
          department_name: doc.department_name,
          doctor_status: doc.status,
          current_token_serving: servingTok?.token_number || null,
          waiting_count: waitingTokens.length,
          avg_consult_minutes: avgMin,
          active_delay_minutes: activeDelay,
          estimated_wait_minutes: estimatedNextWait,
        };
      });

    // Anonymized single token lookup — zero patient PII (no full name, phone, email, or history)
    let matchedToken: Record<string, unknown> | null = null;
    if (tokenLookup) {
      const appt = db
        .prepare(
          `SELECT a.queue_number, a.appointment_date, a.time_slot, a.status, a.queue_stage,
                  a.delay_minutes, a.delay_reason, a.doctor_id, a.department_id,
                  doc.full_name AS doctor_name, doc.avg_consult_minutes, d.name AS department_name
           FROM Appointments a
           JOIN Doctors doc ON doc.doctor_id = a.doctor_id
           JOIN Departments d ON d.department_id = a.department_id
           WHERE upper(a.queue_number) = ?
           ORDER BY a.created_at DESC LIMIT 1`
        )
        .get(tokenLookup) as
        | {
            queue_number: string;
            appointment_date: string;
            time_slot: string;
            status: string;
            queue_stage: string;
            delay_minutes: number;
            delay_reason: string;
            doctor_id: string;
            department_id: string;
            doctor_name: string;
            avg_consult_minutes: number;
            department_name: string;
          }
        | undefined;

      if (appt) {
        const qTok = db
          .prepare('SELECT token_id, status, priority_rank, issued_at FROM QueueTokens WHERE upper(token_number) = ? LIMIT 1')
          .get(tokenLookup) as
          | { token_id: string; status: string; priority_rank: number; issued_at: string }
          | undefined;

        let patientsAhead = 0;
        if (qTok && qTok.status === 'Waiting') {
          const ahead = db
            .prepare(
              `SELECT COUNT(*) AS c FROM QueueTokens
               WHERE department_id = ? AND status = 'Waiting'
                 AND (priority_rank < ? OR (priority_rank = ? AND issued_at < ?))`
            )
            .get(appt.department_id, qTok.priority_rank, qTok.priority_rank, qTok.issued_at) as { c: number };
          patientsAhead = ahead.c;
        }

        const servingRow = db
          .prepare("SELECT token_number FROM QueueTokens WHERE doctor_id = ? AND status = 'Serving' ORDER BY called_at DESC LIMIT 1")
          .get(appt.doctor_id) as { token_number: string } | undefined;

        const computedWait =
          appt.status === 'Completed' || appt.status === 'Cancelled'
            ? 0
            : patientsAhead * Math.max(5, appt.avg_consult_minutes || 15) + Math.max(0, appt.delay_minutes || 0);

        matchedToken = {
          token_number: appt.queue_number,
          doctor_name: appt.doctor_name,
          department_name: appt.department_name,
          appointment_date: appt.appointment_date,
          time_slot: appt.time_slot,
          queue_stage:
            appt.status === 'Completed'
              ? 'Completed'
              : appt.status === 'Cancelled'
                ? 'Cancelled'
                : appt.queue_stage || 'Booked',
          current_token_serving: servingRow?.token_number || null,
          patients_ahead: patientsAhead,
          delay_minutes: appt.delay_minutes || 0,
          delay_reason: appt.delay_reason || '',
          estimated_wait_minutes: computedWait,
        };
      }
    }

    res.json({
      refreshed_at: isoNow(),
      boards: liveBoards,
      matched_token: matchedToken,
    });
  });

  app.get('/api/patient/queue-live', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(404).json({ error: 'Patient profile required.' });
      return;
    }

    const appts = db
      .prepare(
        `SELECT a.appointment_id, a.queue_number, a.appointment_date, a.time_slot, a.status,
                a.queue_stage, a.consultation_mode, a.delay_minutes, a.delay_reason,
                a.doctor_id, a.department_id,
                doc.full_name AS doctor_name, doc.avg_consult_minutes, d.name AS department_name
         FROM Appointments a
         JOIN Doctors doc ON doc.doctor_id = a.doctor_id
         JOIN Departments d ON d.department_id = a.department_id
         WHERE a.patient_id = ?
         ORDER BY a.appointment_date DESC, a.time_slot ASC`
      )
      .all(patientId) as Array<Record<string, unknown>>;

    const items = appts.map((a) => {
      const qTok = a.queue_number
        ? (db
            .prepare('SELECT status, priority_rank, issued_at FROM QueueTokens WHERE token_number = ? LIMIT 1')
            .get(String(a.queue_number)) as { status: string; priority_rank: number; issued_at: string } | undefined)
        : undefined;

      let patientsAhead = 0;
      if (qTok && qTok.status === 'Waiting') {
        const ahead = db
          .prepare(
            `SELECT COUNT(*) AS c FROM QueueTokens
             WHERE department_id = ? AND status = 'Waiting'
               AND (priority_rank < ? OR (priority_rank = ? AND issued_at < ?))`
          )
          .get(String(a.department_id), qTok.priority_rank, qTok.priority_rank, qTok.issued_at) as { c: number };
        patientsAhead = ahead.c;
      }

      const serving = db
        .prepare("SELECT token_number FROM QueueTokens WHERE doctor_id = ? AND status = 'Serving' ORDER BY called_at DESC LIMIT 1")
        .get(String(a.doctor_id)) as { token_number: string } | undefined;

      const avgMin = Math.max(5, Number(a.avg_consult_minutes) || 15);
      const delayMin = Math.max(0, Number(a.delay_minutes) || 0);
      const isClosed = a.status === 'Completed' || a.status === 'Cancelled';
      const estWait = isClosed ? 0 : patientsAhead * avgMin + delayMin;

      return {
        ...a,
        queue_stage: isClosed ? a.status : String(a.queue_stage || 'Booked'),
        current_token_serving: serving?.token_number || null,
        patients_ahead: patientsAhead,
        estimated_wait_minutes: estWait,
      };
    });

    res.json({ refreshed_at: isoNow(), items });
  });

  app.patch('/api/doctor/queue/:appointmentId/stage', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const appt = db.prepare('SELECT * FROM Appointments WHERE appointment_id = ?').get(req.params.appointmentId) as
      | {
          appointment_id: string;
          patient_id: string;
          doctor_id: string;
          department_id: string;
          queue_number: string;
          status: string;
        }
      | undefined;

    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (req.roleUser!.role === 'doctor' && appt.doctor_id !== req.roleUser!.doctorId) {
      res.status(403).json({ error: 'You may only update queue stages for your own appointments.' });
      return;
    }

    const rawStage = String(req.body?.queue_stage || '').trim();
    const stageLookup: Record<string, string> = {
      booked: 'Booked',
      'checked in': 'Checked In',
      waiting: 'Waiting',
      'in consultation': 'In Consultation',
      completed: 'Completed',
      cancelled: 'Cancelled',
      delayed: 'Delayed',
    };
    const stage = stageLookup[rawStage.toLowerCase()];
    if (!stage) {
      res.status(400).json({ error: 'Invalid queue stage.' });
      return;
    }

    const delayMinutes = Math.max(0, Math.min(240, Number(req.body?.delay_minutes ?? 0) || 0));
    const delayReason = String(req.body?.delay_reason || '').trim().slice(0, 180);
    const now = isoNow();

    let nextApptStatus = appt.status;
    let nextTokenStatus: string | null = null;
    if (stage === 'Checked In' || stage === 'Waiting' || stage === 'Delayed') {
      nextApptStatus = 'Confirmed';
      nextTokenStatus = 'Waiting';
    } else if (stage === 'In Consultation') {
      nextApptStatus = 'Confirmed';
      nextTokenStatus = 'Serving';
    } else if (stage === 'Completed') {
      nextApptStatus = 'Completed';
      nextTokenStatus = 'Completed';
    } else if (stage === 'Cancelled') {
      nextApptStatus = 'Cancelled';
      nextTokenStatus = 'Cancelled';
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE Appointments
         SET queue_stage = ?,
             status = ?,
             delay_minutes = ?,
             delay_reason = ?,
             checked_in_at = CASE WHEN ? = 'Checked In' AND checked_in_at = '' THEN ? ELSE checked_in_at END,
             started_at = CASE WHEN ? = 'In Consultation' AND started_at = '' THEN ? ELSE started_at END,
             completed_at = CASE WHEN ? = 'Completed' THEN ? ELSE completed_at END
         WHERE appointment_id = ?`
      ).run(stage, nextApptStatus, delayMinutes, delayReason, stage, now, stage, now, stage, now, appt.appointment_id);

      if (appt.queue_number && nextTokenStatus) {
        db.prepare(
          `UPDATE QueueTokens
           SET status = ?,
               delay_minutes = ?,
               delay_reason = ?,
               called_at = CASE WHEN ? = 'Serving' THEN ? ELSE called_at END,
               completed_at = CASE WHEN ? = 'Completed' THEN ? ELSE completed_at END
           WHERE token_number = ? AND patient_id = ?`
        ).run(nextTokenStatus, delayMinutes, delayReason, nextTokenStatus, now, nextTokenStatus, now, appt.queue_number, appt.patient_id);
      }

      if (stage === 'In Consultation') {
        db.prepare("UPDATE Doctors SET status = 'In Consultation' WHERE doctor_id = ?").run(appt.doctor_id);
        db.prepare("UPDATE Patients SET status = 'In Consultation' WHERE patient_id = ?").run(appt.patient_id);
      } else if (stage === 'Completed') {
        db.prepare("UPDATE Doctors SET status = 'Available' WHERE doctor_id = ?").run(appt.doctor_id);
        db.prepare("UPDATE Patients SET status = 'Discharged' WHERE patient_id = ?").run(appt.patient_id);
      }

      recalculateDepartmentWaitTimes(appt.department_id);

      createNotification({
        targetRole: 'patient',
        targetPatientId: appt.patient_id,
        title: `Queue Update: ${stage}`,
        message: `Token ${appt.queue_number || appt.appointment_id} is now ${stage}${delayMinutes > 0 ? ` (Delay +${delayMinutes} min${delayReason ? `: ${delayReason}` : ''})` : ''}.`,
        severity: delayMinutes > 0 ? 'Warning' : 'Info',
      });

      recordAuditLog({
        actorUserId: req.roleUser!.userId,
        actorRole: req.roleUser!.role,
        action: 'UPDATE_QUEUE_STAGE',
        entityType: 'Appointments',
        entityId: appt.appointment_id,
        details: { stage, delayMinutes, delayReason },
      });

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update queue stage.' });
      return;
    }

    res.json({ ok: true, queue_stage: stage, status: nextApptStatus, delay_minutes: delayMinutes });
  });

  app.post('/api/queue-live/advance', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const targetDoctorId =
      req.roleUser!.role === 'doctor' ? req.roleUser!.doctorId : String(req.body?.doctor_id || req.roleUser!.doctorId || '');
    if (!targetDoctorId) {
      res.status(400).json({ error: 'Doctor ID required to advance consultation queue.' });
      return;
    }

    const now = isoNow();
    let calledToken: string | null = null;
    db.exec('BEGIN IMMEDIATE');
    try {
      const currentServing = db
        .prepare("SELECT token_id, token_number, patient_id, department_id FROM QueueTokens WHERE doctor_id = ? AND status = 'Serving' LIMIT 1")
        .get(targetDoctorId) as { token_id: string; token_number: string; patient_id: string; department_id: string } | undefined;

      if (currentServing) {
        db.prepare("UPDATE QueueTokens SET status = 'Completed', completed_at = ? WHERE token_id = ?").run(now, currentServing.token_id);
        db.prepare(
          "UPDATE Appointments SET status = 'Completed', queue_stage = 'Completed', completed_at = ? WHERE queue_number = ? AND doctor_id = ?"
        ).run(now, currentServing.token_number, targetDoctorId);
      }

      const nextWaiting = db
        .prepare(
          `SELECT token_id, token_number, patient_id, department_id
           FROM QueueTokens
           WHERE (doctor_id = ? OR doctor_id IS NULL) AND status = 'Waiting'
           ORDER BY CASE WHEN doctor_id = ? THEN 0 ELSE 1 END, priority_rank ASC, issued_at ASC
           LIMIT 1`
        )
        .get(targetDoctorId, targetDoctorId) as
        | { token_id: string; token_number: string; patient_id: string; department_id: string }
        | undefined;

      if (nextWaiting) {
        calledToken = nextWaiting.token_number;
        db.prepare("UPDATE QueueTokens SET status = 'Serving', called_at = ?, doctor_id = ? WHERE token_id = ?").run(
          now,
          targetDoctorId,
          nextWaiting.token_id
        );
        db.prepare(
          "UPDATE Appointments SET status = 'Confirmed', queue_stage = 'In consultation', started_at = ? WHERE queue_number = ?"
        ).run(now, nextWaiting.token_number);
        db.prepare("UPDATE Doctors SET status = 'In Consultation' WHERE doctor_id = ?").run(targetDoctorId);
        recalculateDepartmentWaitTimes(nextWaiting.department_id);
        createNotification({
          targetRole: 'patient',
          targetPatientId: nextWaiting.patient_id,
          title: `Now Calling Token ${nextWaiting.token_number}`,
          message: 'Please proceed to your consultation room — your doctor is ready to see you.',
          severity: 'Info',
        });
      } else {
        db.prepare("UPDATE Doctors SET status = 'Available' WHERE doctor_id = ?").run(targetDoctorId);
        if (currentServing) recalculateDepartmentWaitTimes(currentServing.department_id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to advance queue.' });
      return;
    }

    res.json({ ok: true, called_token: calledToken });
  });

  // -------------------------------------------------------------------------
  // 6. FEATURE 4: Treatment Cost Estimator
  // -------------------------------------------------------------------------
  app.get('/api/public/treatment-pricing', (_req, res) => {
    const items = db
      .prepare('SELECT * FROM TreatmentPricing WHERE is_active = 1 ORDER BY category ASC, title ASC')
      .all();
    res.json({
      disclaimer: 'All amounts shown are indicative estimates configured by hospital administration and are NOT a guaranteed final bill.',
      items,
    });
  });

  app.post('/api/public/treatment-estimate', (req, res) => {
    const itemIds = Array.isArray(req.body?.pricing_ids) ? (req.body.pricing_ids as string[]) : [];
    const consultationMode = req.body?.consultation_mode === 'Online' ? 'Online' : 'Offline';
    const inpatientDays = Math.max(0, Math.min(30, Number(req.body?.inpatient_days ?? 1) || 1));
    const contactName = String(req.body?.contact_name || '').trim();
    const contactEmail = String(req.body?.contact_email || '').trim().toLowerCase();
    const contactPhone = String(req.body?.contact_phone || '').trim();
    const enquiryNotes = String(req.body?.enquiry_notes || '').trim();

    if (itemIds.length === 0) {
      res.status(400).json({ error: 'Select at least one consultation, test, room, or service to estimate.' });
      return;
    }

    const placeholders = itemIds.map(() => '?').join(',');
    const selectedRows = db
      .prepare(`SELECT * FROM TreatmentPricing WHERE is_active = 1 AND pricing_id IN (${placeholders})`)
      .all(...itemIds) as Array<{
      pricing_id: string;
      category: string;
      specialty_department_id: string | null;
      title: string;
      min_cost: number;
      max_cost: number;
      unit_label: string;
      included_notes: string;
      excluded_notes: string;
    }>;

    if (selectedRows.length === 0) {
      res.status(404).json({ error: 'Selected pricing items are unavailable.' });
      return;
    }

    let totalMin = 0;
    let totalMax = 0;
    const breakdown = selectedRows.map((row) => {
      const multiplier = row.category === 'Room Category' ? Math.max(1, inpatientDays) : 1;
      const modeDiscount = consultationMode === 'Online' && row.category === 'Consultation' ? 0.9 : 1;
      const lineMin = Math.round(row.min_cost * multiplier * modeDiscount);
      const lineMax = Math.round(row.max_cost * multiplier * modeDiscount);
      totalMin += lineMin;
      totalMax += lineMax;
      return {
        pricing_id: row.pricing_id,
        category: row.category,
        title: row.title,
        quantity: multiplier,
        unit_label: row.unit_label,
        line_min: lineMin,
        line_max: lineMax,
        included_notes: row.included_notes,
        excluded_notes: row.excluded_notes,
      };
    });

    const estimateId = `EST-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const hasEnquiry = Boolean(contactName && contactEmail);
    if (hasEnquiry && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address for billing follow-up.' });
      return;
    }

    db.prepare(
      `INSERT INTO TreatmentEstimates
       (estimate_id, patient_name, contact_email, contact_phone, consultation_mode, selected_items_json, total_min, total_max, enquiry_notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      estimateId,
      contactName,
      contactEmail,
      contactPhone,
      consultationMode,
      JSON.stringify(breakdown),
      totalMin,
      totalMax,
      enquiryNotes,
      hasEnquiry ? 'Enquiry Submitted' : 'Saved',
      isoNow()
    );

    if (hasEnquiry) {
      createNotification({
        targetRole: 'admin',
        title: `Cost Estimate Enquiry (${estimateId})`,
        message: `${contactName} (${contactEmail}) requested billing clarification ($${totalMin}–$${totalMax}).`,
        severity: 'Info',
      });
    }

    res.status(201).json({
      estimate_id: estimateId,
      consultation_mode: consultationMode,
      inpatient_days: inpatientDays,
      breakdown,
      total_min: totalMin,
      total_max: totalMax,
      disclaimer:
        'Indicative Estimate Only: Actual hospital billing depends on clinician evaluation, final room duration, diagnostics performed, and consumables used.',
      enquiry_submitted: hasEnquiry,
    });
  });

  app.post('/api/admin/treatment-pricing', requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      category,
      specialty_department_id,
      title,
      consultation_mode,
      min_cost,
      max_cost,
      unit_label,
      included_notes,
      excluded_notes,
    } = req.body || {};

    if (!title || String(title).trim().length < 2) {
      res.status(400).json({ error: 'Service or procedure title is required.' });
      return;
    }
    const minC = Math.max(0, Number(min_cost) || 0);
    const maxC = Math.max(minC, Number(max_cost) || minC);
    const pricingId = `PRC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    db.prepare(
      `INSERT INTO TreatmentPricing
       (pricing_id, category, specialty_department_id, title, consultation_mode, min_cost, max_cost, unit_label, included_notes, excluded_notes, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      pricingId,
      String(category || 'Procedure'),
      specialty_department_id || null,
      String(title).trim(),
      String(consultation_mode || 'Both'),
      minC,
      maxC,
      String(unit_label || 'per visit').trim(),
      String(included_notes || 'Standard clinical service included').trim(),
      String(excluded_notes || 'Additional diagnostics or pharmacy items').trim(),
      isoNow()
    );

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_PRICING_ITEM',
      entityType: 'TreatmentPricing',
      entityId: pricingId,
      details: { title, minC, maxC },
    });
    res.status(201).json({ pricing_id: pricingId });
  });

  app.patch('/api/admin/treatment-pricing/:pricingId', requireRole('admin'), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT * FROM TreatmentPricing WHERE pricing_id = ?').get(req.params.pricingId);
    if (!existing) {
      res.status(404).json({ error: 'Pricing item not found.' });
      return;
    }
    const { category, title, consultation_mode, min_cost, max_cost, unit_label, included_notes, excluded_notes, is_active } = req.body || {};
    db.prepare(
      `UPDATE TreatmentPricing
       SET category = COALESCE(?, category),
           title = COALESCE(?, title),
           consultation_mode = COALESCE(?, consultation_mode),
           min_cost = COALESCE(?, min_cost),
           max_cost = COALESCE(?, max_cost),
           unit_label = COALESCE(?, unit_label),
           included_notes = COALESCE(?, included_notes),
           excluded_notes = COALESCE(?, excluded_notes),
           is_active = COALESCE(?, is_active),
           updated_at = ?
       WHERE pricing_id = ?`
    ).run(
      category ?? null,
      title ?? null,
      consultation_mode ?? null,
      min_cost !== undefined ? Number(min_cost) : null,
      max_cost !== undefined ? Number(max_cost) : null,
      unit_label ?? null,
      included_notes ?? null,
      excluded_notes ?? null,
      is_active !== undefined ? (is_active ? 1 : 0) : null,
      isoNow(),
      req.params.pricingId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/treatment-pricing/:pricingId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM TreatmentPricing WHERE pricing_id = ?').run(req.params.pricingId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Pricing item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 7. FEATURE 5: Insurance Eligibility & Information Portal
  // -------------------------------------------------------------------------
  app.get('/api/public/insurance', (_req, res) => {
    const providers = db
      .prepare('SELECT * FROM InsuranceProviders WHERE is_active = 1 ORDER BY cashless_available DESC, provider_name ASC')
      .all();
    res.json({
      disclaimer:
        'Listed coverage and cashless desks are informational guides. Final claim approval, co-pay, and room-rent limits depend on direct verification by your insurance provider.',
      providers,
    });
  });

  app.post('/api/public/insurance-enquiry', (req, res) => {
    const { provider_id, applicant_name, email, phone, policy_number_masked, department_id, message } = req.body || {};
    if (!applicant_name || String(applicant_name).trim().length < 2 || !email || !phone || !message) {
      res.status(400).json({ error: 'Name, email, phone number, and insurance question are required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const enquiryId = `INQ-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO InsuranceEnquiries
       (enquiry_id, provider_id, applicant_name, email, phone, policy_number_masked, department_id, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending Desk Review', ?)`
    ).run(
      enquiryId,
      provider_id || null,
      String(applicant_name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      String(policy_number_masked || '').trim().slice(0, 24),
      department_id || null,
      String(message).trim(),
      isoNow()
    );

    createNotification({
      targetRole: 'admin',
      title: `Insurance Verification Enquiry (${enquiryId})`,
      message: `${String(applicant_name).trim()} submitted an insurance eligibility query.`,
      severity: 'Info',
    });

    res.status(201).json({
      enquiry_id: enquiryId,
      status: 'Pending Desk Review',
      disclaimer: 'Final cashless or reimbursement approval depends strictly on your insurer verification.',
    });
  });

  app.get('/api/admin/insurance-enquiries', requireRole('admin'), (_req, res) => {
    const enquiries = db
      .prepare(
        `SELECT e.*, p.provider_name
         FROM InsuranceEnquiries e
         LEFT JOIN InsuranceProviders p ON p.provider_id = e.provider_id
         ORDER BY e.created_at DESC`
      )
      .all();
    res.json({ enquiries });
  });

  app.post('/api/admin/insurance', requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      provider_name,
      plan_types,
      cashless_available,
      covered_departments,
      required_documents,
      claim_steps,
      desk_phone,
      desk_email,
      processing_hours,
    } = req.body || {};

    if (!provider_name || !plan_types || !claim_steps || !desk_phone) {
      res.status(400).json({ error: 'Provider name, plans, claim steps, and desk phone are required.' });
      return;
    }
    const providerId = `INS-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO InsuranceProviders
       (provider_id, provider_name, plan_types, cashless_available, covered_departments, required_documents, claim_steps, desk_phone, desk_email, processing_hours, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      providerId,
      String(provider_name).trim(),
      String(plan_types).trim(),
      cashless_available !== false ? 1 : 0,
      String(covered_departments || 'General Medicine & Inpatient Care').trim(),
      String(required_documents || 'Policy E-Card, Photo ID, Clinical Note').trim(),
      String(claim_steps).trim(),
      String(desk_phone).trim(),
      String(desk_email || 'tpa@lifepulse.example').trim(),
      String(processing_hours || 'Mon-Sat 08:30 - 18:00').trim(),
      isoNow()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_INSURANCE_PROVIDER',
      entityType: 'InsuranceProviders',
      entityId: providerId,
    });
    res.status(201).json({ provider_id: providerId });
  });

  app.patch('/api/admin/insurance/:providerId', requireRole('admin'), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT * FROM InsuranceProviders WHERE provider_id = ?').get(req.params.providerId);
    if (!existing) {
      res.status(404).json({ error: 'Insurance provider not found.' });
      return;
    }
    const {
      provider_name,
      plan_types,
      cashless_available,
      covered_departments,
      required_documents,
      claim_steps,
      desk_phone,
      desk_email,
      processing_hours,
    } = req.body || {};
    db.prepare(
      `UPDATE InsuranceProviders
       SET provider_name = COALESCE(?, provider_name),
           plan_types = COALESCE(?, plan_types),
           cashless_available = COALESCE(?, cashless_available),
           covered_departments = COALESCE(?, covered_departments),
           required_documents = COALESCE(?, required_documents),
           claim_steps = COALESCE(?, claim_steps),
           desk_phone = COALESCE(?, desk_phone),
           desk_email = COALESCE(?, desk_email),
           processing_hours = COALESCE(?, processing_hours),
           updated_at = ?
       WHERE provider_id = ?`
    ).run(
      provider_name !== undefined ? String(provider_name).trim() : null,
      plan_types !== undefined ? String(plan_types).trim() : null,
      cashless_available !== undefined ? (cashless_available ? 1 : 0) : null,
      covered_departments !== undefined ? String(covered_departments).trim() : null,
      required_documents !== undefined ? String(required_documents).trim() : null,
      claim_steps !== undefined ? String(claim_steps).trim() : null,
      desk_phone !== undefined ? String(desk_phone).trim() : null,
      desk_email !== undefined ? String(desk_email).trim() : null,
      processing_hours !== undefined ? String(processing_hours).trim() : null,
      isoNow(),
      req.params.providerId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/insurance/:providerId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM InsuranceProviders WHERE provider_id = ?').run(req.params.providerId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Insurance provider not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/admin/insurance-enquiries/:enquiryId', requireRole('admin'), (req, res) => {
    const { status, admin_notes } = req.body || {};
    db.prepare('UPDATE InsuranceEnquiries SET status = COALESCE(?, status), admin_notes = COALESCE(?, admin_notes) WHERE enquiry_id = ?').run(
      status ?? null,
      admin_notes ?? null,
      req.params.enquiryId
    );
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 8. FEATURE 6: Verified Patient Experience & Review System
  // -------------------------------------------------------------------------
  app.get('/api/public/reviews', (req, res) => {
    const doctorId = String(req.query.doctorId || '').trim();
    const departmentId = String(req.query.departmentId || '').trim();

    const whereClauses = ["r.status = 'Approved'"];
    const params: string[] = [];
    if (doctorId) {
      whereClauses.push('r.doctor_id = ?');
      params.push(doctorId);
    }
    if (departmentId) {
      whereClauses.push('r.department_id = ?');
      params.push(departmentId);
    }

    const reviews = db
      .prepare(
        `SELECT r.review_id, r.patient_name_display, r.doctor_id, doc.full_name AS doctor_name,
                r.department_id, d.name AS department_name, r.overall_rating, r.doctor_rating,
                r.wait_rating, r.comment, r.is_anonymous, r.admin_reply, r.created_at
         FROM PatientReviews r
         JOIN Doctors doc ON doc.doctor_id = r.doctor_id
         JOIN Departments d ON d.department_id = r.department_id
         WHERE ${whereClauses.join(' AND ')}
         ORDER BY r.created_at DESC LIMIT 50`
      )
      .all(...params);

    const departmentRatings = db
      .prepare(
        `SELECT d.department_id, d.name AS department_name,
                COUNT(r.review_id) AS review_count,
                ROUND(AVG(r.overall_rating), 1) AS avg_overall_rating,
                ROUND(AVG(r.wait_rating), 1) AS avg_wait_rating
         FROM Departments d
         LEFT JOIN PatientReviews r ON r.department_id = d.department_id AND r.status = 'Approved'
         GROUP BY d.department_id
         ORDER BY review_count DESC, d.name ASC`
      )
      .all();

    res.json({
      verification_policy: 'Only reviews backed by a completed LifePulse hospital appointment are published.',
      reviews,
      department_ratings: departmentRatings,
    });
  });

  app.post('/api/patient/reviews', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient account required to submit a verified review.' });
      return;
    }

    const appointmentId = String(req.body?.appointment_id || '').trim();
    const overallRating = Number(req.body?.overall_rating);
    const doctorRating = Number(req.body?.doctor_rating ?? overallRating);
    const waitRating = Number(req.body?.wait_rating ?? overallRating);
    const comment = String(req.body?.comment || '').trim();
    const isAnonymous = Boolean(req.body?.is_anonymous);

    if (!appointmentId || comment.length < 5) {
      res.status(400).json({ error: 'Completed appointment ID and feedback comment (min 5 characters) are required.' });
      return;
    }
    if (
      ![overallRating, doctorRating, waitRating].every((n) => Number.isInteger(n) && n >= 1 && n <= 5)
    ) {
      res.status(400).json({ error: 'All ratings must be between 1 and 5.' });
      return;
    }

    const appt = db
      .prepare(
        `SELECT appointment_id, patient_id, doctor_id, department_id, status
         FROM Appointments WHERE appointment_id = ?`
      )
      .get(appointmentId) as
      | { appointment_id: string; patient_id: string; doctor_id: string; department_id: string; status: string }
      | undefined;

    if (!appt || (req.roleUser!.role === 'patient' && appt.patient_id !== patientId)) {
      res.status(403).json({ error: 'Review blocked: appointment record does not belong to your account.' });
      return;
    }
    if (appt.status !== 'Completed') {
      res.status(403).json({
        error: 'Verified Review Policy: reviews can only be submitted after your appointment is marked Completed.',
      });
      return;
    }

    const duplicate = db.prepare('SELECT review_id FROM PatientReviews WHERE appointment_id = ?').get(appointmentId);
    if (duplicate) {
      res.status(409).json({ error: 'A verified review has already been recorded for this appointment.' });
      return;
    }

    const pat = db.prepare('SELECT full_name FROM Patients WHERE patient_id = ?').get(appt.patient_id) as
      | { full_name: string }
      | undefined;
    const rawName = pat?.full_name || req.roleUser!.fullName || 'Verified Patient';
    const parts = rawName.split(/\s+/);
    const displayName = isAnonymous
      ? 'Verified Patient'
      : parts.length > 1
        ? `${parts[0]} ${parts[parts.length - 1][0]}.`
        : parts[0];

    const reviewId = `REV-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO PatientReviews
       (review_id, patient_id, patient_name_display, doctor_id, department_id, appointment_id, overall_rating, doctor_rating, wait_rating, comment, is_anonymous, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', ?)`
    ).run(
      reviewId,
      appt.patient_id,
      displayName,
      appt.doctor_id,
      appt.department_id,
      appt.appointment_id,
      overallRating,
      doctorRating,
      waitRating,
      comment,
      isAnonymous ? 1 : 0,
      isoNow()
    );

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'SUBMIT_VERIFIED_REVIEW',
      entityType: 'PatientReviews',
      entityId: reviewId,
      details: { doctor_id: appt.doctor_id, overallRating },
    });

    res.status(201).json({ review_id: reviewId, status: 'Approved' });
  });

  app.post('/api/public/reviews/:reviewId/report', (req, res) => {
    const reason = String(req.body?.reason || 'Inappropriate content').trim().slice(0, 160);
    const info = db
      .prepare('UPDATE PatientReviews SET reported_count = reported_count + 1, last_report_reason = ? WHERE review_id = ?')
      .run(reason, req.params.reviewId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    createNotification({
      targetRole: 'admin',
      title: 'Patient Review Reported for Moderation',
      message: `Review ${req.params.reviewId} flagged: ${reason}`,
      severity: 'Warning',
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/reviews', requireRole('admin'), (_req, res) => {
    const reviews = db
      .prepare(
        `SELECT r.*, doc.full_name AS doctor_name, d.name AS department_name
         FROM PatientReviews r
         JOIN Doctors doc ON doc.doctor_id = r.doctor_id
         JOIN Departments d ON d.department_id = r.department_id
         ORDER BY r.reported_count DESC, r.created_at DESC`
      )
      .all();
    res.json({ reviews });
  });

  app.patch('/api/admin/reviews/:reviewId', requireRole('admin'), (req: AuthedRequest, res) => {
    const { status, admin_reply, issue_category } = req.body || {};
    if (status && !['Pending', 'Approved', 'Hidden'].includes(status)) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }
    db.prepare(
      `UPDATE PatientReviews
       SET status = COALESCE(?, status),
           admin_reply = COALESCE(?, admin_reply),
           issue_category = COALESCE(?, issue_category)
       WHERE review_id = ?`
    ).run(status ?? null, admin_reply ?? null, issue_category ?? null, req.params.reviewId);
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'MODERATE_REVIEW',
      entityType: 'PatientReviews',
      entityId: String(req.params.reviewId),
      details: { status, issue_category },
    });
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 9. FEATURE 7: Before You Visit (Patient Preparation Portal)
  // -------------------------------------------------------------------------
  app.get('/api/public/preparation-guides', (_req, res) => {
    const guides = db.prepare('SELECT * FROM PatientPreparationGuides ORDER BY category ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      guideline_disclaimer:
        'General hospital-reviewed preparation checklist. Never change prescribed medications or fasting rules without consulting your treating doctor.',
      guides: guides.map((g) => ({
        ...g,
        checklist: JSON.parse(String(g.checklist_json || '[]')),
        required_documents: JSON.parse(String(g.required_documents_json || '[]')),
        faqs: JSON.parse(String(g.faqs_json || '[]')),
      })),
    });
  });

  app.post('/api/admin/preparation-guides', requireRole('admin'), (req: AuthedRequest, res) => {
    const { category, title, summary, checklist, required_documents, faqs, department_contact } = req.body || {};
    if (!category || !title || !summary) {
      res.status(400).json({ error: 'Category, title, and summary are required.' });
      return;
    }
    const guideId = `PREP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO PatientPreparationGuides
       (guide_id, category, title, summary, checklist_json, required_documents_json, faqs_json, department_contact, reviewed_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      guideId,
      String(category).trim(),
      String(title).trim(),
      String(summary).trim(),
      JSON.stringify(Array.isArray(checklist) ? checklist : []),
      JSON.stringify(Array.isArray(required_documents) ? required_documents : []),
      JSON.stringify(Array.isArray(faqs) ? faqs : []),
      String(department_contact || 'Reception Ext. 101').trim(),
      req.roleUser!.fullName,
      isoNow()
    );
    res.status(201).json({ guide_id: guideId });
  });

  app.patch('/api/admin/preparation-guides/:guideId', requireRole('admin'), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT * FROM PatientPreparationGuides WHERE guide_id = ?').get(req.params.guideId);
    if (!existing) {
      res.status(404).json({ error: 'Preparation guide not found.' });
      return;
    }
    const { category, title, summary, checklist, required_documents, department_contact } = req.body || {};
    db.prepare(
      `UPDATE PatientPreparationGuides
       SET category = COALESCE(?, category),
           title = COALESCE(?, title),
           summary = COALESCE(?, summary),
           checklist_json = COALESCE(?, checklist_json),
           required_documents_json = COALESCE(?, required_documents_json),
           department_contact = COALESCE(?, department_contact),
           reviewed_by = ?,
           updated_at = ?
       WHERE guide_id = ?`
    ).run(
      category !== undefined ? String(category).trim() : null,
      title !== undefined ? String(title).trim() : null,
      summary !== undefined ? String(summary).trim() : null,
      Array.isArray(checklist) ? JSON.stringify(checklist) : null,
      Array.isArray(required_documents) ? JSON.stringify(required_documents) : null,
      department_contact !== undefined ? String(department_contact).trim() : null,
      req.roleUser!.fullName,
      isoNow(),
      req.params.guideId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/preparation-guides/:guideId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM PatientPreparationGuides WHERE guide_id = ?').run(req.params.guideId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Preparation guide not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 10. FEATURE 8: Health Risk Assessment Portal (Wellness & Preventive)
  // -------------------------------------------------------------------------
  app.post('/api/public/health-assessment', (req, res) => {
    // Optionally attach user if cookie/bearer session present
    const sleepHours = Math.max(2, Math.min(14, Number(req.body?.sleep_hours ?? 7)));
    const exerciseMin = Math.max(0, Math.min(1200, Number(req.body?.exercise_minutes_week ?? 90)));
    const hydrationLiters = Math.max(0.5, Math.min(6, Number(req.body?.hydration_liters ?? 2)));
    const dietScore = Math.max(1, Math.min(5, Number(req.body?.balanced_diet_score ?? 3)));
    const stressScore = Math.max(1, Math.min(5, Number(req.body?.stress_score ?? 3)));
    const smokingStatus = ['Never', 'Former', 'Current'].includes(String(req.body?.smoking_status))
      ? String(req.body.smoking_status)
      : 'Never';
    const preventiveCheckup = Boolean(req.body?.preventive_checkup_recent);

    let score = 0;
    score += sleepHours >= 7 && sleepHours <= 9 ? 22 : sleepHours >= 6 ? 15 : 8;
    score += exerciseMin >= 150 ? 25 : exerciseMin >= 75 ? 18 : 9;
    score += hydrationLiters >= 2 ? 15 : hydrationLiters >= 1.2 ? 10 : 5;
    score += dietScore * 4; // max 20
    score += (6 - stressScore) * 3; // max 15
    score += smokingStatus === 'Never' ? 8 : smokingStatus === 'Former' ? 5 : 0;
    if (preventiveCheckup) score += 5;
    score = Math.max(10, Math.min(100, Math.round((score / 110) * 100)));

    const riskBand =
      score >= 78 ? 'Strong Preventive Habits' : score >= 52 ? 'Moderate Habit Opportunity' : 'Needs Preventive Check-In';

    const tips: string[] = [];
    if (sleepHours < 7) tips.push('Aim for 7–8 hours of regular sleep schedule.');
    if (exerciseMin < 150) tips.push('Build gradually toward 150 minutes/week of moderate walking or activity.');
    if (hydrationLiters < 2) tips.push('Increase plain water hydration across the day.');
    if (stressScore >= 4) tips.push('Incorporate daily recovery breaks or stress counseling support.');
    if (smokingStatus === 'Current') tips.push('Ask a primary physician about structured tobacco cessation support.');
    if (!preventiveCheckup) tips.push('Consider scheduling an annual preventive wellness checkup.');
    if (tips.length === 0) tips.push('Maintain your current healthy preventive routine and annual checkups.');

    const guidanceSummary = `${riskBand} (${score}/100). ${tips.join(' ')}`;

    const userId = typeof req.body?.user_id === 'string' ? req.body.user_id : null;
    const patientId = typeof req.body?.patient_id === 'string' ? req.body.patient_id : null;
    const saveRequested = Boolean(req.body?.save_history && (userId || patientId));

    const assessmentId = `HRA-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    if (saveRequested) {
      db.prepare(
        `INSERT INTO HealthRiskAssessments
         (assessment_id, user_id, patient_id, sleep_hours, exercise_minutes_week, hydration_liters, balanced_diet_score, stress_score, smoking_status, preventive_checkup_recent, wellness_score, risk_band, guidance_summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        assessmentId,
        userId,
        patientId,
        sleepHours,
        exerciseMin,
        hydrationLiters,
        dietScore,
        stressScore,
        smokingStatus,
        preventiveCheckup ? 1 : 0,
        score,
        riskBand,
        guidanceSummary,
        isoNow()
      );
    }

    res.status(201).json({
      assessment_id: assessmentId,
      saved: saveRequested,
      wellness_score: score,
      risk_band: riskBand,
      recommendations: tips,
      guidance_summary: guidanceSummary,
      disclaimer:
        'Educational Wellness Screening Only: This questionnaire does NOT diagnose any medical condition. For new symptoms or emergency warning signs, consult a physician or call 112 / 108 immediately.',
    });
  });

  app.get('/api/patient/health-assessments', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const items = db
      .prepare('SELECT * FROM HealthRiskAssessments WHERE patient_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(patientId);
    res.json({ items });
  });

  app.post('/api/patient/health-assessments', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const sleepHours = Math.max(2, Math.min(14, Number(req.body?.sleep_hours ?? 7)));
    const exerciseMin = Math.max(0, Math.min(1200, Number(req.body?.exercise_minutes_week ?? 90)));
    const hydrationLiters = Math.max(0.5, Math.min(6, Number(req.body?.hydration_liters ?? 2)));
    const dietScore = Math.max(1, Math.min(5, Number(req.body?.balanced_diet_score ?? 3)));
    const stressScore = Math.max(1, Math.min(5, Number(req.body?.stress_score ?? 3)));
    const smokingStatus = ['Never', 'Former', 'Current'].includes(String(req.body?.smoking_status))
      ? String(req.body.smoking_status)
      : 'Never';
    const preventiveCheckup = Boolean(req.body?.preventive_checkup_recent);

    let score = 0;
    score += sleepHours >= 7 && sleepHours <= 9 ? 22 : sleepHours >= 6 ? 15 : 8;
    score += exerciseMin >= 150 ? 25 : exerciseMin >= 75 ? 18 : 9;
    score += hydrationLiters >= 2 ? 15 : hydrationLiters >= 1.2 ? 10 : 5;
    score += dietScore * 4;
    score += (6 - stressScore) * 3;
    score += smokingStatus === 'Never' ? 8 : smokingStatus === 'Former' ? 5 : 0;
    if (preventiveCheckup) score += 5;
    score = Math.max(10, Math.min(100, Math.round((score / 110) * 100)));

    const riskBand =
      score >= 78 ? 'Strong Preventive Habits' : score >= 52 ? 'Moderate Habit Opportunity' : 'Needs Preventive Check-In';
    const guidanceSummary = `${riskBand} (${score}/100). Non-diagnostic wellness profile saved to your history.`;
    const assessmentId = `HRA-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    db.prepare(
      `INSERT INTO HealthRiskAssessments
       (assessment_id, user_id, patient_id, sleep_hours, exercise_minutes_week, hydration_liters, balanced_diet_score, stress_score, smoking_status, preventive_checkup_recent, wellness_score, risk_band, guidance_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      assessmentId,
      req.roleUser!.userId,
      patientId,
      sleepHours,
      exerciseMin,
      hydrationLiters,
      dietScore,
      stressScore,
      smokingStatus,
      preventiveCheckup ? 1 : 0,
      score,
      riskBand,
      guidanceSummary,
      isoNow()
    );

    res.status(201).json({ assessment_id: assessmentId, wellness_score: score, risk_band: riskBand, guidance_summary: guidanceSummary });
  });

  app.delete('/api/patient/health-assessments/:assessmentId', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const existing = db
      .prepare('SELECT patient_id FROM HealthRiskAssessments WHERE assessment_id = ?')
      .get(req.params.assessmentId) as { patient_id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Assessment entry not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && existing.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You may only delete your own assessment records.' });
      return;
    }
    db.prepare('DELETE FROM HealthRiskAssessments WHERE assessment_id = ?').run(req.params.assessmentId);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 11. FEATURE 9: Hospital Transparency & Quality
  // -------------------------------------------------------------------------
  app.get('/api/public/transparency', (_req, res) => {
    const items = db
      .prepare('SELECT * FROM HospitalTransparencyItems ORDER BY sort_order ASC, updated_at DESC')
      .all();
    res.json({ items });
  });

  app.post('/api/admin/transparency', requireRole('admin'), (req: AuthedRequest, res) => {
    const { section_key, title, subtitle, content, reference_code } = req.body || {};
    if (!['overview', 'accreditation', 'rights', 'safety', 'privacy', 'grievance'].includes(String(section_key))) {
      res.status(400).json({ error: 'Invalid transparency section key.' });
      return;
    }
    if (!title || !content) {
      res.status(400).json({ error: 'Title and verified policy text are required.' });
      return;
    }
    const itemId = `TRN-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HospitalTransparencyItems
       (item_id, section_key, title, subtitle, content, reference_code, verified_by, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 10, ?)`
    ).run(
      itemId,
      String(section_key),
      String(title).trim(),
      String(subtitle || '').trim(),
      String(content).trim(),
      String(reference_code || 'LP-DOC').trim(),
      req.roleUser!.fullName,
      isoNow()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'ADD_TRANSPARENCY_ITEM',
      entityType: 'HospitalTransparencyItems',
      entityId: itemId,
    });
    res.status(201).json({ item_id: itemId });
  });

  app.patch('/api/admin/transparency/:itemId', requireRole('admin'), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT * FROM HospitalTransparencyItems WHERE item_id = ?').get(req.params.itemId);
    if (!existing) {
      res.status(404).json({ error: 'Transparency entry not found.' });
      return;
    }
    const { section_key, title, subtitle, content, reference_code } = req.body || {};
    if (section_key && !['overview', 'accreditation', 'rights', 'safety', 'privacy', 'grievance'].includes(String(section_key))) {
      res.status(400).json({ error: 'Invalid transparency section key.' });
      return;
    }
    db.prepare(
      `UPDATE HospitalTransparencyItems
       SET section_key = COALESCE(?, section_key),
           title = COALESCE(?, title),
           subtitle = COALESCE(?, subtitle),
           content = COALESCE(?, content),
           reference_code = COALESCE(?, reference_code),
           verified_by = ?,
           updated_at = ?
       WHERE item_id = ?`
    ).run(
      section_key !== undefined ? String(section_key) : null,
      title !== undefined ? String(title).trim() : null,
      subtitle !== undefined ? String(subtitle).trim() : null,
      content !== undefined ? String(content).trim() : null,
      reference_code !== undefined ? String(reference_code).trim() : null,
      req.roleUser!.fullName,
      isoNow(),
      req.params.itemId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/transparency/:itemId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM HospitalTransparencyItems WHERE item_id = ?').run(req.params.itemId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Transparency entry not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 12. FEATURE 10: Caregiver & Family Portal (Consent-Scoped & Audited)
  // -------------------------------------------------------------------------
  const ALLOWED_CAREGIVER_PERMS = [
    'appointment_updates',
    'selected_documents',
    'discharge_instructions',
    'follow_up_schedules',
    'care_instructions',
  ];

  app.get('/api/patient/caregivers', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const authorizations = db
      .prepare('SELECT * FROM CaregiverAuthorizations WHERE patient_id = ? ORDER BY created_at DESC')
      .all(patientId) as Array<Record<string, unknown>>;
    const logs = db
      .prepare('SELECT * FROM CaregiverAccessLogs WHERE patient_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(patientId);

    res.json({
      authorizations: authorizations.map((a) => ({
        ...a,
        permissions: JSON.parse(String(a.permissions_json || '[]')),
      })),
      access_logs: logs,
    });
  });

  app.post('/api/patient/caregivers', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }

    const caregiverName = String(req.body?.caregiver_name || '').trim();
    const relationship = String(req.body?.relationship || '').trim();
    const caregiverEmail = String(req.body?.caregiver_email || '').trim().toLowerCase();
    const caregiverPhone = String(req.body?.caregiver_phone || '').trim();
    const consentConfirmed = Boolean(req.body?.consent_confirmed);
    const rawPerms = Array.isArray(req.body?.permissions) ? (req.body.permissions as string[]) : [];
    const permissions = rawPerms.filter((p) => ALLOWED_CAREGIVER_PERMS.includes(p));

    if (!consentConfirmed) {
      res.status(400).json({ error: 'Explicit patient consent confirmation is required before sharing updates.' });
      return;
    }
    if (!caregiverName || !relationship || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(caregiverEmail) || caregiverPhone.length < 3) {
      res.status(400).json({ error: 'Caregiver name, relationship, valid email, and phone number are required.' });
      return;
    }
    if (permissions.length === 0) {
      res.status(400).json({ error: 'Select at least one specific permission scope for the caregiver.' });
      return;
    }

    const authId = `CG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const accessCode = `LP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();

    db.prepare(
      `INSERT INTO CaregiverAuthorizations
       (auth_id, patient_id, caregiver_name, relationship, caregiver_email, caregiver_phone, access_code, permissions_json, consent_confirmed, is_revoked, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
    ).run(
      authId,
      patientId,
      caregiverName,
      relationship,
      caregiverEmail,
      caregiverPhone,
      accessCode,
      JSON.stringify(permissions),
      expiresAt,
      isoNow()
    );

    db.prepare(
      `INSERT INTO CaregiverAccessLogs (log_id, auth_id, patient_id, caregiver_email, action, accessed_sections, created_at)
       VALUES (?, ?, ?, ?, 'CONSENT_GRANTED', ?, ?)`
    ).run(`CGL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, authId, patientId, caregiverEmail, permissions.join(', '), isoNow());

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'GRANT_CAREGIVER_CONSENT',
      entityType: 'CaregiverAuthorizations',
      entityId: authId,
      details: { permissions },
    });

    res.status(201).json({ auth_id: authId, access_code: accessCode, permissions, expires_at: expiresAt });
  });

  app.patch('/api/patient/caregivers/:authId/revoke', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const authRow = db
      .prepare('SELECT * FROM CaregiverAuthorizations WHERE auth_id = ?')
      .get(req.params.authId) as { auth_id: string; patient_id: string; caregiver_email: string } | undefined;

    if (!authRow) {
      res.status(404).json({ error: 'Caregiver authorization not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && authRow.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You may only revoke authorizations for your own patient record.' });
      return;
    }

    const now = isoNow();
    db.prepare('UPDATE CaregiverAuthorizations SET is_revoked = 1, revoked_at = ? WHERE auth_id = ?').run(now, authRow.auth_id);
    db.prepare(
      `INSERT INTO CaregiverAccessLogs (log_id, auth_id, patient_id, caregiver_email, action, accessed_sections, created_at)
       VALUES (?, ?, ?, ?, 'ACCESS_REVOKED', 'all', ?)`
    ).run(`CGL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, authRow.auth_id, authRow.patient_id, authRow.caregiver_email, now);

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'REVOKE_CAREGIVER_CONSENT',
      entityType: 'CaregiverAuthorizations',
      entityId: authRow.auth_id,
    });
    res.json({ ok: true });
  });

  app.post('/api/caregiver/verify-view', (req, res) => {
    const caregiverEmail = String(req.body?.caregiver_email || '').trim().toLowerCase();
    const accessCode = String(req.body?.access_code || '').trim().toUpperCase();
    if (!caregiverEmail || !accessCode) {
      res.status(400).json({ error: 'Caregiver email and patient-issued access code are required.' });
      return;
    }

    const authRow = db
      .prepare(
        `SELECT c.*, p.full_name AS patient_name
         FROM CaregiverAuthorizations c
         JOIN Patients p ON p.patient_id = c.patient_id
         WHERE lower(c.caregiver_email) = ? AND upper(c.access_code) = ?`
      )
      .get(caregiverEmail, accessCode) as
      | {
          auth_id: string;
          patient_id: string;
          patient_name: string;
          caregiver_name: string;
          relationship: string;
          permissions_json: string;
          consent_confirmed: number;
          is_revoked: number;
          expires_at: string;
        }
      | undefined;

    if (!authRow || authRow.consent_confirmed !== 1) {
      res.status(403).json({ error: 'Invalid caregiver email or verification code.' });
      return;
    }
    if (authRow.is_revoked === 1 || new Date(authRow.expires_at).getTime() < Date.now()) {
      res.status(403).json({ error: 'Caregiver authorization has been revoked or expired by the patient.' });
      return;
    }

    const perms = JSON.parse(authRow.permissions_json || '[]') as string[];
    const shared: Record<string, unknown> = {
      caregiver_name: authRow.caregiver_name,
      relationship: authRow.relationship,
      patient_name: authRow.patient_name,
      granted_permissions: perms,
    };

    if (perms.includes('appointment_updates') || perms.includes('follow_up_schedules')) {
      shared.appointments = db
        .prepare(
          `SELECT a.appointment_id, a.appointment_date, a.time_slot, a.status, a.queue_stage,
                  a.queue_number, a.consultation_mode, doc.full_name AS doctor_name, d.name AS department_name
           FROM Appointments a
           JOIN Doctors doc ON doc.doctor_id = a.doctor_id
           JOIN Departments d ON d.department_id = a.department_id
           WHERE a.patient_id = ?
           ORDER BY a.appointment_date DESC LIMIT 10`
        )
        .all(authRow.patient_id);
    }

    if (perms.includes('care_instructions') || perms.includes('discharge_instructions') || perms.includes('selected_documents')) {
      shared.care_instructions = db
        .prepare(
          `SELECT m.record_id, m.recorded_at, doc.full_name AS doctor_name,
                  CASE WHEN ? = 1 THEN m.prescription ELSE '' END AS prescription,
                  m.notes
           FROM MedicalRecords m
           JOIN Doctors doc ON doc.doctor_id = m.doctor_id
           WHERE m.patient_id = ?
           ORDER BY m.recorded_at DESC LIMIT 6`
        )
        .all(perms.includes('selected_documents') ? 1 : 0, authRow.patient_id);
    }

    db.prepare(
      `INSERT INTO CaregiverAccessLogs (log_id, auth_id, patient_id, caregiver_email, action, accessed_sections, created_at)
       VALUES (?, ?, ?, ?, 'CAREGIVER_PORTAL_VIEW', ?, ?)`
    ).run(`CGL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, authRow.auth_id, authRow.patient_id, caregiverEmail, perms.join(', '), isoNow());

    res.json(shared);
  });

  app.get('/api/admin/caregivers', requireRole('admin'), (_req, res) => {
    const authorizations = db
      .prepare(
        `SELECT c.auth_id, c.patient_id, p.full_name AS patient_name, c.caregiver_name,
                c.relationship, c.caregiver_email, c.permissions_json, c.is_revoked,
                c.expires_at, c.created_at, c.revoked_at
         FROM CaregiverAuthorizations c
         JOIN Patients p ON p.patient_id = c.patient_id
         ORDER BY c.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const logs = db.prepare('SELECT * FROM CaregiverAccessLogs ORDER BY created_at DESC LIMIT 50').all();
    res.json({
      authorizations: authorizations.map((a) => ({ ...a, permissions: JSON.parse(String(a.permissions_json || '[]')) })),
      logs,
    });
  });

  // -------------------------------------------------------------------------
  // 13. FEATURE 11: Hospital Events & Health Camps
  // -------------------------------------------------------------------------
  app.get('/api/public/events', (req, res) => {
    const statusFilter = String(req.query.status || '').trim();
    const events = statusFilter && ['Upcoming', 'Completed'].includes(statusFilter)
      ? db.prepare('SELECT * FROM HospitalEvents WHERE status = ? ORDER BY event_date ASC').all(statusFilter)
      : db.prepare('SELECT * FROM HospitalEvents ORDER BY CASE WHEN status = \'Upcoming\' THEN 0 ELSE 1 END, event_date ASC').all();
    res.json({ events });
  });

  app.post('/api/public/events/:eventId/register', (req, res) => {
    const participantName = String(req.body?.participant_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const reminderEnabled = req.body?.reminder_enabled !== false ? 1 : 0;
    const patientId = typeof req.body?.patient_id === 'string' ? req.body.patient_id : null;

    if (participantName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length < 3) {
      res.status(400).json({ error: 'Valid name, email, and phone number are required to register.' });
      return;
    }

    const regId = `REG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.exec('BEGIN IMMEDIATE');
    try {
      const evt = db.prepare('SELECT * FROM HospitalEvents WHERE event_id = ?').get(req.params.eventId) as
        | { event_id: string; title: string; status: string; seats_remaining: number; event_date: string }
        | undefined;
      if (!evt) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Event not found.' });
        return;
      }
      if (evt.status !== 'Upcoming') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Registration is closed for completed events.' });
        return;
      }
      if (evt.seats_remaining <= 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'No seats remaining for this event.' });
        return;
      }

      const duplicate = db
        .prepare("SELECT registration_id FROM EventRegistrations WHERE event_id = ? AND lower(email) = ? AND status = 'Confirmed'")
        .get(evt.event_id, email);
      if (duplicate) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'This email is already registered for the selected event.' });
        return;
      }

      db.prepare('UPDATE HospitalEvents SET seats_remaining = seats_remaining - 1 WHERE event_id = ? AND seats_remaining > 0').run(
        evt.event_id
      );
      db.prepare(
        `INSERT INTO EventRegistrations
         (registration_id, event_id, patient_id, participant_name, email, phone, reminder_enabled, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Confirmed', ?)`
      ).run(regId, evt.event_id, patientId, participantName, email, phone, reminderEnabled, isoNow());

      createNotification({
        targetRole: 'admin',
        title: `Event Registration (${evt.title})`,
        message: `${participantName} registered (${regId}).`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
      return;
    }

    res.status(201).json({ registration_id: regId, status: 'Confirmed' });
  });

  app.post('/api/public/events/registrations/:regId/cancel', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Registered email address is required to cancel.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const reg = db
        .prepare('SELECT * FROM EventRegistrations WHERE registration_id = ?')
        .get(req.params.regId) as
        | { registration_id: string; event_id: string; email: string; status: string }
        | undefined;
      if (!reg || reg.email.toLowerCase() !== email) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Matching event registration not found.' });
        return;
      }
      if (reg.status === 'Cancelled') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Registration is already cancelled.' });
        return;
      }

      db.prepare("UPDATE EventRegistrations SET status = 'Cancelled' WHERE registration_id = ?").run(reg.registration_id);
      db.prepare('UPDATE HospitalEvents SET seats_remaining = MIN(total_seats, seats_remaining + 1) WHERE event_id = ?').run(
        reg.event_id
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to cancel registration.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/patient/event-registrations', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const email = req.roleUser!.email.toLowerCase();
    const patientId = req.roleUser!.patientId;
    const rows = db
      .prepare(
        `SELECT r.*, e.title AS event_title, e.event_date, e.start_time, e.venue, e.status AS event_status
         FROM EventRegistrations r
         JOIN HospitalEvents e ON e.event_id = r.event_id
         WHERE lower(r.email) = ? OR (? IS NOT NULL AND r.patient_id = ?)
         ORDER BY r.created_at DESC`
      )
      .all(email, patientId, patientId);
    res.json({ registrations: rows });
  });

  app.post('/api/admin/events', requireRole('admin'), (req: AuthedRequest, res) => {
    const { title, category, description, venue, event_date, start_time, end_time, status, total_seats, organizer, is_free } = req.body || {};
    if (!title || !venue || !event_date || !start_time) {
      res.status(400).json({ error: 'Title, venue, date, and start time are required.' });
      return;
    }
    const seats = Math.max(1, Math.min(2000, Number(total_seats) || 50));
    const eventId = `EVT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HospitalEvents
       (event_id, title, category, description, venue, event_date, start_time, end_time, status, total_seats, seats_remaining, organizer, is_free, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      eventId,
      String(title).trim(),
      String(category || 'Health Awareness').trim(),
      String(description || '').trim(),
      String(venue).trim(),
      String(event_date).trim(),
      String(start_time).trim(),
      String(end_time || '13:00').trim(),
      status === 'Completed' ? 'Completed' : 'Upcoming',
      seats,
      seats,
      String(organizer || req.roleUser!.fullName).trim(),
      is_free !== false ? 1 : 0,
      isoNow()
    );
    res.status(201).json({ event_id: eventId });
  });

  app.patch('/api/admin/events/:eventId', requireRole('admin'), (req, res) => {
    const existing = db.prepare('SELECT * FROM HospitalEvents WHERE event_id = ?').get(req.params.eventId) as
      | { total_seats: number; seats_remaining: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const { title, category, description, venue, event_date, start_time, end_time, status, total_seats, organizer, is_free } = req.body || {};
    const nextTotal = total_seats !== undefined ? Math.max(1, Math.min(2000, Number(total_seats) || existing.total_seats)) : null;
    const seatDelta = nextTotal !== null ? nextTotal - existing.total_seats : 0;
    const nextRem = nextTotal !== null ? Math.max(0, Math.min(nextTotal, existing.seats_remaining + seatDelta)) : null;
    db.prepare(
      `UPDATE HospitalEvents
       SET title = COALESCE(?, title),
           category = COALESCE(?, category),
           description = COALESCE(?, description),
           venue = COALESCE(?, venue),
           event_date = COALESCE(?, event_date),
           start_time = COALESCE(?, start_time),
           end_time = COALESCE(?, end_time),
           status = COALESCE(?, status),
           total_seats = COALESCE(?, total_seats),
           seats_remaining = COALESCE(?, seats_remaining),
           organizer = COALESCE(?, organizer),
           is_free = COALESCE(?, is_free)
       WHERE event_id = ?`
    ).run(
      title !== undefined ? String(title).trim() : null,
      category !== undefined ? String(category).trim() : null,
      description !== undefined ? String(description).trim() : null,
      venue !== undefined ? String(venue).trim() : null,
      event_date !== undefined ? String(event_date).trim() : null,
      start_time !== undefined ? String(start_time).trim() : null,
      end_time !== undefined ? String(end_time).trim() : null,
      status !== undefined ? (status === 'Completed' ? 'Completed' : 'Upcoming') : null,
      nextTotal,
      nextRem,
      organizer !== undefined ? String(organizer).trim() : null,
      is_free !== undefined ? (is_free ? 1 : 0) : null,
      req.params.eventId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/events/:eventId', requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM EventRegistrations WHERE event_id = ?').run(req.params.eventId);
    const info = db.prepare('DELETE FROM HospitalEvents WHERE event_id = ?').run(req.params.eventId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 14. Additional Modules: Gallery, Health Knowledge Center, Enquiries, Careers
  // -------------------------------------------------------------------------
  app.get('/api/public/gallery', (_req, res) => {
    const items = db.prepare('SELECT * FROM HospitalGallery ORDER BY sort_order ASC, created_at DESC').all();
    res.json({ items });
  });

  app.post('/api/admin/gallery', requireRole('admin'), (req, res) => {
    const { title, category, image_url, caption, floor_label } = req.body || {};
    if (!title || !image_url || !caption) {
      res.status(400).json({ error: 'Title, verified image path, and caption are required.' });
      return;
    }
    const mediaId = `GAL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      'INSERT INTO HospitalGallery (media_id, title, category, image_url, caption, floor_label, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, 10, ?)'
    ).run(mediaId, String(title).trim(), String(category || 'Campus').trim(), String(image_url).trim(), String(caption).trim(), String(floor_label || 'Campus').trim(), isoNow());
    res.status(201).json({ media_id: mediaId });
  });

  app.patch('/api/admin/gallery/:mediaId', requireRole('admin'), (req, res) => {
    const existing = db.prepare('SELECT * FROM HospitalGallery WHERE media_id = ?').get(req.params.mediaId);
    if (!existing) {
      res.status(404).json({ error: 'Gallery item not found.' });
      return;
    }
    const { title, category, image_url, caption, floor_label } = req.body || {};
    db.prepare(
      `UPDATE HospitalGallery
       SET title = COALESCE(?, title),
           category = COALESCE(?, category),
           image_url = COALESCE(?, image_url),
           caption = COALESCE(?, caption),
           floor_label = COALESCE(?, floor_label)
       WHERE media_id = ?`
    ).run(
      title !== undefined ? String(title).trim() : null,
      category !== undefined ? String(category).trim() : null,
      image_url !== undefined ? String(image_url).trim() : null,
      caption !== undefined ? String(caption).trim() : null,
      floor_label !== undefined ? String(floor_label).trim() : null,
      req.params.mediaId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/gallery/:mediaId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM HospitalGallery WHERE media_id = ?').run(req.params.mediaId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Gallery item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/public/articles', (_req, res) => {
    const articles = db.prepare('SELECT * FROM HealthArticles ORDER BY is_featured DESC, published_date DESC').all();
    res.json({ articles });
  });

  app.post('/api/admin/articles', requireRole('admin'), (req: AuthedRequest, res) => {
    const { title, category, summary, body, author_name, read_minutes, video_guide_url } = req.body || {};
    if (!title || !summary || !body) {
      res.status(400).json({ error: 'Title, summary, and article body are required.' });
      return;
    }
    const articleId = `ART-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HealthArticles
       (article_id, title, category, summary, body, author_name, read_minutes, video_guide_url, published_date, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      articleId,
      String(title).trim(),
      String(category || 'Health Guides').trim(),
      String(summary).trim(),
      String(body).trim(),
      String(author_name || req.roleUser!.fullName).trim(),
      Math.max(1, Math.min(30, Number(read_minutes) || 4)),
      String(video_guide_url || '').trim(),
      todayDate(0)
    );
    res.status(201).json({ article_id: articleId });
  });

  app.patch('/api/admin/articles/:articleId', requireRole('admin'), (req, res) => {
    const existing = db.prepare('SELECT * FROM HealthArticles WHERE article_id = ?').get(req.params.articleId);
    if (!existing) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    const { title, category, summary, body, author_name, read_minutes, video_guide_url } = req.body || {};
    db.prepare(
      `UPDATE HealthArticles
       SET title = COALESCE(?, title),
           category = COALESCE(?, category),
           summary = COALESCE(?, summary),
           body = COALESCE(?, body),
           author_name = COALESCE(?, author_name),
           read_minutes = COALESCE(?, read_minutes),
           video_guide_url = COALESCE(?, video_guide_url)
       WHERE article_id = ?`
    ).run(
      title !== undefined ? String(title).trim() : null,
      category !== undefined ? String(category).trim() : null,
      summary !== undefined ? String(summary).trim() : null,
      body !== undefined ? String(body).trim() : null,
      author_name !== undefined ? String(author_name).trim() : null,
      read_minutes !== undefined ? Math.max(1, Math.min(30, Number(read_minutes) || 4)) : null,
      video_guide_url !== undefined ? String(video_guide_url).trim() : null,
      req.params.articleId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/articles/:articleId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM HealthArticles WHERE article_id = ?').run(req.params.articleId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/public/enquiries', (req, res) => {
    const { enquiry_type, full_name, email, phone, department_id, subject, message } = req.body || {};
    const validTypes = ['General', 'Department', 'Appointment', 'Insurance', 'Feedback', 'Grievance'];
    const type = validTypes.includes(String(enquiry_type)) ? String(enquiry_type) : 'General';
    if (!full_name || String(full_name).trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim()) || !phone || !subject || !message) {
      res.status(400).json({ error: 'Full name, valid email, phone, subject, and message are required.' });
      return;
    }
    const enquiryId = `ENQ-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = isoNow();
    db.prepare(
      `INSERT INTO ContactEnquiries
       (enquiry_id, enquiry_type, full_name, email, phone, department_id, subject, message, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)`
    ).run(
      enquiryId,
      type,
      String(full_name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      department_id || null,
      String(subject).trim(),
      String(message).trim(),
      now,
      now
    );

    createNotification({
      targetRole: 'admin',
      title: `New ${type} Enquiry (${enquiryId})`,
      message: `${String(full_name).trim()}: ${String(subject).trim()}`,
      severity: type === 'Grievance' ? 'Warning' : 'Info',
    });

    res.status(201).json({ enquiry_id: enquiryId, status: 'Open' });
  });

  app.get('/api/admin/enquiries', requireRole('admin'), (_req, res) => {
    const enquiries = db
      .prepare(
        `SELECT e.*, d.name AS department_name
         FROM ContactEnquiries e
         LEFT JOIN Departments d ON d.department_id = e.department_id
         ORDER BY e.created_at DESC`
      )
      .all();
    res.json({ enquiries });
  });

  app.patch('/api/admin/enquiries/:enquiryId', requireRole('admin'), (req, res) => {
    const { status, admin_response } = req.body || {};
    if (status && !['Open', 'In Review', 'Resolved'].includes(String(status))) {
      res.status(400).json({ error: 'Invalid enquiry status.' });
      return;
    }
    db.prepare(
      `UPDATE ContactEnquiries
       SET status = COALESCE(?, status),
           admin_response = COALESCE(?, admin_response),
           updated_at = ?
       WHERE enquiry_id = ?`
    ).run(status ?? null, admin_response ?? null, isoNow(), req.params.enquiryId);
    res.json({ ok: true });
  });

  app.get('/api/public/careers', (_req, res) => {
    const vacancies = db.prepare('SELECT * FROM JobVacancies WHERE is_open = 1 ORDER BY posted_at DESC').all();
    res.json({ vacancies });
  });

  app.post('/api/public/careers/:vacancyId/apply', (req, res) => {
    const vacancy = db.prepare('SELECT vacancy_id, title, is_open FROM JobVacancies WHERE vacancy_id = ?').get(req.params.vacancyId) as
      | { vacancy_id: string; title: string; is_open: number }
      | undefined;
    if (!vacancy || vacancy.is_open !== 1) {
      res.status(404).json({ error: 'Vacancy not found or closed.' });
      return;
    }

    const { applicant_name, email, phone, qualification_summary, experience_years, cover_note, resume_filename, resume_mime, resume_base64 } = req.body || {};
    if (!applicant_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim()) || !phone || !qualification_summary) {
      res.status(400).json({ error: 'Applicant name, valid email, phone, and qualifications are required.' });
      return;
    }

    const cleanFile = String(resume_filename || '').trim();
    const cleanB64 = String(resume_base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    const cleanMime = String(resume_mime || 'application/pdf').trim().toLowerCase();
    const allowedExt = /\.(pdf|doc|docx)$/i.test(cleanFile);
    if (!cleanFile || !allowedExt || !cleanB64) {
      res.status(400).json({ error: 'Please attach a resume file (.pdf, .doc, or .docx).' });
      return;
    }
    const byteSize = Math.floor((cleanB64.length * 3) / 4);
    if (byteSize > 2_000_000) {
      res.status(400).json({ error: 'Resume file size must be under 2 MB.' });
      return;
    }

    const applicationId = `APP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = isoNow();
    db.prepare(
      `INSERT INTO JobApplications
       (application_id, vacancy_id, applicant_name, email, phone, qualification_summary, experience_years, cover_note, resume_filename, resume_mime, resume_size_bytes, resume_data_base64, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?)`
    ).run(
      applicationId,
      vacancy.vacancy_id,
      String(applicant_name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      String(qualification_summary).trim(),
      Math.max(0, Number(experience_years) || 0),
      String(cover_note || '').trim(),
      cleanFile,
      cleanMime,
      byteSize,
      cleanB64,
      now,
      now
    );

    createNotification({
      targetRole: 'admin',
      title: `New Job Application (${vacancy.title})`,
      message: `${String(applicant_name).trim()} applied for ${vacancy.title} (${applicationId}).`,
      severity: 'Info',
    });

    res.status(201).json({ application_id: applicationId, status: 'Submitted' });
  });

  app.post('/api/public/careers/status', (req, res) => {
    const applicationId = String(req.body?.application_id || '').trim().toUpperCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!applicationId || !email) {
      res.status(400).json({ error: 'Application reference ID and email are required.' });
      return;
    }
    const row = db
      .prepare(
        `SELECT a.application_id, a.applicant_name, a.status, a.reviewer_notes, a.created_at, a.updated_at, v.title AS job_title, v.department_name
         FROM JobApplications a
         JOIN JobVacancies v ON v.vacancy_id = a.vacancy_id
         WHERE upper(a.application_id) = ? AND lower(a.email) = ?`
      )
      .get(applicationId, email);
    if (!row) {
      res.status(404).json({ error: 'No matching application found.' });
      return;
    }
    res.json({ application: row });
  });

  app.get('/api/admin/careers/overview', requireRole('admin'), (_req, res) => {
    const vacancies = db.prepare('SELECT * FROM JobVacancies ORDER BY posted_at DESC').all();
    const applications = db
      .prepare(
        `SELECT a.application_id, a.vacancy_id, v.title AS job_title, a.applicant_name, a.email, a.phone,
                a.qualification_summary, a.experience_years, a.cover_note, a.resume_filename,
                a.resume_size_bytes, a.status, a.reviewer_notes, a.created_at, a.updated_at
         FROM JobApplications a
         JOIN JobVacancies v ON v.vacancy_id = a.vacancy_id
         ORDER BY a.created_at DESC`
      )
      .all();
    res.json({ vacancies, applications });
  });

  app.post('/api/admin/careers/vacancies', requireRole('admin'), (req, res) => {
    const { title, department_name, employment_type, experience_required, qualifications, summary } = req.body || {};
    if (!title || !department_name || !qualifications || !summary) {
      res.status(400).json({ error: 'Job title, department, qualifications, and summary are required.' });
      return;
    }
    const vacancyId = `JOB-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO JobVacancies
       (vacancy_id, title, department_name, employment_type, experience_required, qualifications, summary, location, is_open, posted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'LifePulse Medical Campus', 1, ?)`
    ).run(
      vacancyId,
      String(title).trim(),
      String(department_name).trim(),
      String(employment_type || 'Full-Time').trim(),
      String(experience_required || '1+ Years').trim(),
      String(qualifications).trim(),
      String(summary).trim(),
      isoNow()
    );
    res.status(201).json({ vacancy_id: vacancyId });
  });

  app.patch('/api/admin/careers/applications/:applicationId', requireRole('admin'), (req, res) => {
    const { status, reviewer_notes } = req.body || {};
    if (status && !['Submitted', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Closed'].includes(String(status))) {
      res.status(400).json({ error: 'Invalid application status.' });
      return;
    }
    db.prepare(
      `UPDATE JobApplications
       SET status = COALESCE(?, status),
           reviewer_notes = COALESCE(?, reviewer_notes),
           updated_at = ?
       WHERE application_id = ?`
    ).run(status ?? null, reviewer_notes ?? null, isoNow(), req.params.applicationId);
    res.json({ ok: true });
  });

  app.patch('/api/admin/careers/vacancies/:vacancyId', requireRole('admin'), (req, res) => {
    const existing = db.prepare('SELECT * FROM JobVacancies WHERE vacancy_id = ?').get(req.params.vacancyId);
    if (!existing) {
      res.status(404).json({ error: 'Vacancy not found.' });
      return;
    }
    const { title, department_name, employment_type, experience_required, qualifications, summary, is_open } = req.body || {};
    db.prepare(
      `UPDATE JobVacancies
       SET title = COALESCE(?, title),
           department_name = COALESCE(?, department_name),
           employment_type = COALESCE(?, employment_type),
           experience_required = COALESCE(?, experience_required),
           qualifications = COALESCE(?, qualifications),
           summary = COALESCE(?, summary),
           is_open = COALESCE(?, is_open)
       WHERE vacancy_id = ?`
    ).run(
      title !== undefined ? String(title).trim() : null,
      department_name !== undefined ? String(department_name).trim() : null,
      employment_type !== undefined ? String(employment_type).trim() : null,
      experience_required !== undefined ? String(experience_required).trim() : null,
      qualifications !== undefined ? String(qualifications).trim() : null,
      summary !== undefined ? String(summary).trim() : null,
      is_open !== undefined ? (is_open ? 1 : 0) : null,
      req.params.vacancyId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/careers/vacancies/:vacancyId', requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM JobApplications WHERE vacancy_id = ?').run(req.params.vacancyId);
    const info = db.prepare('DELETE FROM JobVacancies WHERE vacancy_id = ?').run(req.params.vacancyId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Vacancy not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/audit-logs', requireRole('admin'), (_req, res) => {
    const logs = db.prepare('SELECT * FROM AuditLogs ORDER BY created_at DESC LIMIT 80').all();
    res.json({ logs });
  });
}
