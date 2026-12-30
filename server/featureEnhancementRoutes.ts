import crypto from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import PDFDocument from 'pdfkit';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthedRequest } from './hospitalRoutes.ts';

interface FeatureRouteDeps {
  isoNow: () => string;
  todayDate: (offsetDays?: number) => string;
  recalculateDepartmentWaitTimes: (departmentId: string) => void;
  requireAuth: RequestHandler;
  requireRole: (...roles: Array<'patient' | 'doctor' | 'admin'>) => RequestHandler;
  createNotification: (args: {
    targetRole: 'patient' | 'doctor' | 'admin';
    targetPatientId?: string | null;
    targetDoctorId?: string | null;
    title: string;
    message: string;
    severity: 'Emergency' | 'Warning' | 'Info';
  }) => void;
  getDoctorSlotSchedule: (doctorId: string, dateStr: string) => {
    isDayAvailable: boolean;
    slots: Array<{ time: string; available: boolean; reason?: string }>;
  };
  isValidDateStr: (val: string) => boolean;
  isValidTimeStr: (val: string) => boolean;
  nowTimeHHMM: () => string;
}

function readBankPaymentConfig(db: DatabaseSync) {
  const keys = [
    'hospital_name',
    'bank_account_name',
    'bank_name',
    'bank_account_number',
    'bank_ifsc_code',
    'bank_upi_id',
    'bank_qr_image_url',
  ];
  const placeholders = keys.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT setting_key, setting_value FROM HospitalSiteSettings WHERE setting_key IN (${placeholders})`)
    .all(...keys) as Array<{ setting_key: string; setting_value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.setting_key] = r.setting_value;
  return {
    hospital_name: map.hospital_name || 'LifePulse Smart Hospital',
    bank_account_name: map.bank_account_name || 'LifePulse Hospital Care Account',
    bank_name: map.bank_name || 'Hospital Designated Bank Account',
    bank_account_number: map.bank_account_number || '',
    bank_ifsc_code: map.bank_ifsc_code || '',
    bank_upi_id: map.bank_upi_id || 'lifepulsehospital@upi',
    bank_qr_image_url: map.bank_qr_image_url || '',
  };
}

function writePdfHeader(doc: PDFKit.PDFDocument, hospitalName: string, title: string, subtitle: string) {
  doc.rect(0, 0, doc.page.width, 86).fill('#04395E');
  doc.fillColor('#7EF0DF').fontSize(10).font('Helvetica-Bold').text(hospitalName.toUpperCase(), 44, 24);
  doc.fillColor('#FFFFFF').fontSize(18).font('Helvetica-Bold').text(title, 44, 40);
  doc.fillColor('#D5ECF7').fontSize(9.5).font('Helvetica').text(subtitle, 44, 63);
  doc.fillColor('#183247').y = 108;
}

function drawKeyValueRow(doc: PDFKit.PDFDocument, label: string, value: string, y: number) {
  doc.fillColor('#4E6980').fontSize(9.5).font('Helvetica-Bold').text(label, 48, y, { width: 175 });
  doc.fillColor('#04395E').fontSize(9.5).font('Helvetica').text(value || 'Not provided', 228, y, { width: 320 });
}

export function registerFeatureEnhancementRoutes(
  app: Express,
  db: DatabaseSync,
  deps: FeatureRouteDeps
) {
  const {
    isoNow,
    todayDate,
    recalculateDepartmentWaitTimes,
    requireAuth,
    requireRole,
    createNotification,
    getDoctorSlotSchedule,
    isValidDateStr,
    isValidTimeStr,
    nowTimeHHMM,
  } = deps;

  // ---------------------------------------------------------------------------
  // 1. Idempotent Schema Setup
  // ---------------------------------------------------------------------------
  db.exec(`
    CREATE TABLE IF NOT EXISTS AppointmentPayments (
      appointment_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'QR Code',
      payment_status TEXT NOT NULL DEFAULT 'Pending Payment',
      transaction_ref TEXT NOT NULL DEFAULT '',
      paid_for_member TEXT NOT NULL DEFAULT '',
      paid_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS FamilyMembers (
      member_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL,
      blood_group TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      health_conditions TEXT NOT NULL DEFAULT '',
      allergies TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS FamilyDoctorRequests (
      request_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      patient_note TEXT NOT NULL DEFAULT '',
      doctor_response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      responded_at TEXT
    );

    CREATE TABLE IF NOT EXISTS CampusGuideEntries (
      guide_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      floor_wing TEXT NOT NULL,
      directions TEXT NOT NULL,
      visiting_hours TEXT NOT NULL DEFAULT '',
      accessibility_note TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);

  for (const colSql of [
    "ALTER TABLE Appointments ADD COLUMN family_member_id TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE Appointments ADD COLUMN family_member_name TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE Appointments ADD COLUMN family_relationship TEXT NOT NULL DEFAULT ''",
  ]) {
    try {
      db.exec(colSql);
    } catch {
      // Column already exists
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Hospital Bank QR Payment Configuration & Tracking
  // ---------------------------------------------------------------------------
  app.get('/api/public/payment-config', (_req, res) => {
    res.json(readBankPaymentConfig(db));
  });

  app.get('/api/patient/payments', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId =
      req.roleUser!.role === 'admin' && req.query.patientId
        ? String(req.query.patientId)
        : req.roleUser!.patientId;
    if (!patientId) {
      res.status(404).json({ error: 'Patient profile not linked to this account.' });
      return;
    }

    // Ensure every non-cancelled appointment has a payment record
    const missing = db
      .prepare(
        `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.family_member_name, a.created_at,
                COALESCE(d.consultation_fee, 0) AS fee
         FROM Appointments a
         JOIN Doctors d ON d.doctor_id = a.doctor_id
         LEFT JOIN AppointmentPayments p ON p.appointment_id = a.appointment_id
         WHERE a.patient_id = ? AND p.appointment_id IS NULL`
      )
      .all(patientId) as Array<{
      appointment_id: string;
      patient_id: string;
      doctor_id: string;
      family_member_name: string;
      created_at: string;
      fee: number;
    }>;
    const ins = db.prepare(
      `INSERT OR IGNORE INTO AppointmentPayments
       (appointment_id, patient_id, doctor_id, amount, payment_method, payment_status, transaction_ref, paid_for_member, created_at)
       VALUES (?, ?, ?, ?, 'QR Code', 'Pending Payment', '', ?, ?)`
    );
    for (const row of missing) {
      ins.run(row.appointment_id, row.patient_id, row.doctor_id, Number(row.fee || 0), row.family_member_name || '', row.created_at || isoNow());
    }

    const payments = db
      .prepare(
        `SELECT p.*, d.full_name AS doctor_name, d.specialty AS doctor_specialty,
                a.appointment_date, a.time_slot, a.queue_number, a.status AS appointment_status,
                a.family_member_name, a.family_relationship
         FROM AppointmentPayments p
         LEFT JOIN Doctors d ON d.doctor_id = p.doctor_id
         LEFT JOIN Appointments a ON a.appointment_id = p.appointment_id
         WHERE p.patient_id = ?
         ORDER BY p.created_at DESC`
      )
      .all(patientId);

    res.json({ payments, bank_config: readBankPaymentConfig(db) });
  });

  app.post('/api/patient/payments/:appointmentId/confirm', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const appointmentId = String(req.params.appointmentId || '').trim();
    const transactionRef = String(req.body?.transaction_ref || '').trim().slice(0, 80);

    if (transactionRef.length < 4) {
      res.status(400).json({ error: 'Please enter a valid payment transaction reference number (at least 4 characters).' });
      return;
    }

    const appt = db
      .prepare(
        `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.appointment_date, a.time_slot,
                a.queue_number, a.family_member_name, COALESCE(d.consultation_fee, 0) AS fee, d.full_name AS doctor_name
         FROM Appointments a
         JOIN Doctors d ON d.doctor_id = a.doctor_id
         WHERE a.appointment_id = ?`
      )
      .get(appointmentId) as
      | {
          appointment_id: string;
          patient_id: string;
          doctor_id: string;
          appointment_date: string;
          time_slot: string;
          queue_number: string;
          family_member_name: string;
          fee: number;
          doctor_name: string;
        }
      | undefined;

    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && appt.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You can only update payment status for your own appointments.' });
      return;
    }

    const now = isoNow();
    db.prepare(
      `INSERT INTO AppointmentPayments
       (appointment_id, patient_id, doctor_id, amount, payment_method, payment_status, transaction_ref, paid_for_member, paid_at, created_at)
       VALUES (?, ?, ?, ?, 'QR Code', 'Paid', ?, ?, ?, ?)
       ON CONFLICT(appointment_id) DO UPDATE SET
         payment_method = 'QR Code',
         payment_status = 'Paid',
         transaction_ref = excluded.transaction_ref,
         paid_at = excluded.paid_at`
    ).run(appt.appointment_id, appt.patient_id, appt.doctor_id, Number(appt.fee || 0), transactionRef, appt.family_member_name || '', now, now);

    createNotification({
      targetRole: 'patient',
      targetPatientId: appt.patient_id,
      title: 'QR Code Payment Recorded',
      message: `Payment of $${Number(appt.fee || 0).toFixed(2)} recorded for appointment ${appt.appointment_id} (Reference: ${transactionRef}).`,
      severity: 'Info',
    });
    createNotification({
      targetRole: 'doctor',
      targetDoctorId: appt.doctor_id,
      title: 'Appointment Payment Completed',
      message: `${req.roleUser!.fullName} completed QR Code payment for ${appt.appointment_id} (${appt.queue_number}).`,
      severity: 'Info',
    });

    const updated = db
      .prepare('SELECT * FROM AppointmentPayments WHERE appointment_id = ?')
      .get(appt.appointment_id);
    res.json({ ok: true, payment: updated });
  });

  // ---------------------------------------------------------------------------
  // 3. Head-Coordinator Campus Guide Management
  // ---------------------------------------------------------------------------
  app.get('/api/public/campus-guide', (_req, res) => {
    const entries = db
      .prepare('SELECT * FROM CampusGuideEntries ORDER BY display_order ASC, updated_at DESC')
      .all();
    res.json({ entries });
  });

  app.post('/api/admin/campus-guide', requireRole('admin'), (req: AuthedRequest, res) => {
    const title = String(req.body?.title || '').trim();
    const floorWing = String(req.body?.floor_wing || '').trim();
    const directions = String(req.body?.directions || '').trim();
    const visitingHours = String(req.body?.visiting_hours || '').trim();
    const accessibilityNote = String(req.body?.accessibility_note || '').trim();
    const displayOrder = Number(req.body?.display_order || 0);

    if (!title || !floorWing || !directions) {
      res.status(400).json({ error: 'Section title, floor or wing, and directions are required.' });
      return;
    }

    const guideId = `CGD-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = isoNow();
    db.prepare(
      `INSERT INTO CampusGuideEntries
       (guide_id, title, floor_wing, directions, visiting_hours, accessibility_note, display_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(guideId, title, floorWing, directions, visitingHours, accessibilityNote, Number.isFinite(displayOrder) ? displayOrder : 0, now);

    const entry = db.prepare('SELECT * FROM CampusGuideEntries WHERE guide_id = ?').get(guideId);
    res.status(201).json({ ok: true, entry });
  });

  app.patch('/api/admin/campus-guide/:guideId', requireRole('admin'), (req: AuthedRequest, res) => {
    const guideId = String(req.params.guideId || '').trim();
    const existing = db.prepare('SELECT * FROM CampusGuideEntries WHERE guide_id = ?').get(guideId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Campus guide entry not found.' });
      return;
    }

    const title = req.body?.title !== undefined ? String(req.body.title).trim() : String(existing.title);
    const floorWing = req.body?.floor_wing !== undefined ? String(req.body.floor_wing).trim() : String(existing.floor_wing);
    const directions = req.body?.directions !== undefined ? String(req.body.directions).trim() : String(existing.directions);
    const visitingHours = req.body?.visiting_hours !== undefined ? String(req.body.visiting_hours).trim() : String(existing.visiting_hours || '');
    const accessibilityNote =
      req.body?.accessibility_note !== undefined ? String(req.body.accessibility_note).trim() : String(existing.accessibility_note || '');
    const displayOrder =
      req.body?.display_order !== undefined ? Number(req.body.display_order) : Number(existing.display_order || 0);

    if (!title || !floorWing || !directions) {
      res.status(400).json({ error: 'Section title, floor or wing, and directions are required.' });
      return;
    }

    db.prepare(
      `UPDATE CampusGuideEntries
       SET title = ?, floor_wing = ?, directions = ?, visiting_hours = ?, accessibility_note = ?, display_order = ?, updated_at = ?
       WHERE guide_id = ?`
    ).run(title, floorWing, directions, visitingHours, accessibilityNote, Number.isFinite(displayOrder) ? displayOrder : 0, isoNow(), guideId);

    const entry = db.prepare('SELECT * FROM CampusGuideEntries WHERE guide_id = ?').get(guideId);
    res.json({ ok: true, entry });
  });

  app.delete('/api/admin/campus-guide/:guideId', requireRole('admin'), (req: AuthedRequest, res) => {
    const info = db.prepare('DELETE FROM CampusGuideEntries WHERE guide_id = ?').run(String(req.params.guideId || '').trim());
    if (info.changes === 0) {
      res.status(404).json({ error: 'Campus guide entry not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 4. Family Details, Healthcare Profiles & Family Doctor Requests
  // ---------------------------------------------------------------------------
  app.get('/api/patient/family', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId =
      req.roleUser!.role === 'admin' && req.query.patientId
        ? String(req.query.patientId)
        : req.roleUser!.patientId;
    if (!patientId) {
      res.status(404).json({ error: 'Patient profile not linked to this account.' });
      return;
    }

    const members = db
      .prepare('SELECT * FROM FamilyMembers WHERE patient_id = ? ORDER BY created_at DESC')
      .all(patientId);

    const requests = db
      .prepare(
        `SELECT r.*, d.full_name AS doctor_name, d.specialty AS doctor_specialty,
                d.consultation_fee, d.photo_url AS doctor_photo_url,
                d.phone AS doctor_phone, dept.name AS department_name
         FROM FamilyDoctorRequests r
         JOIN Doctors d ON d.doctor_id = r.doctor_id
         LEFT JOIN Departments dept ON dept.department_id = d.department_id
         WHERE r.patient_id = ?
         ORDER BY r.created_at DESC`
      )
      .all(patientId);

    res.json({ members, requests });
  });

  app.post('/api/patient/family/members', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }

    const fullName = String(req.body?.full_name || '').trim();
    const relationship = String(req.body?.relationship || '').trim();
    const age = Number(req.body?.age);
    const gender = String(req.body?.gender || '').trim();
    const bloodGroup = String(req.body?.blood_group || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const healthConditions = String(req.body?.health_conditions || '').trim();
    const allergies = String(req.body?.allergies || '').trim();

    if (!fullName || !relationship || !Number.isFinite(age) || age < 0 || age > 130 || !gender) {
      res.status(400).json({ error: 'Full name, relationship, valid age, and gender are required for a family member.' });
      return;
    }

    const memberId = `FAM-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO FamilyMembers
       (member_id, patient_id, full_name, relationship, age, gender, blood_group, phone, health_conditions, allergies, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(memberId, patientId, fullName, relationship, Math.round(age), gender, bloodGroup, phone, healthConditions, allergies, isoNow());

    const member = db.prepare('SELECT * FROM FamilyMembers WHERE member_id = ?').get(memberId);
    res.status(201).json({ ok: true, member });
  });

  app.patch('/api/patient/family/members/:memberId', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const memberId = String(req.params.memberId || '').trim();
    const existing = db.prepare('SELECT * FROM FamilyMembers WHERE member_id = ?').get(memberId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Family member not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && existing.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You can only update your own family members.' });
      return;
    }

    const fullName = req.body?.full_name !== undefined ? String(req.body.full_name).trim() : String(existing.full_name);
    const relationship = req.body?.relationship !== undefined ? String(req.body.relationship).trim() : String(existing.relationship);
    const age = req.body?.age !== undefined ? Number(req.body.age) : Number(existing.age);
    const gender = req.body?.gender !== undefined ? String(req.body.gender).trim() : String(existing.gender);
    const bloodGroup = req.body?.blood_group !== undefined ? String(req.body.blood_group).trim() : String(existing.blood_group || '');
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : String(existing.phone || '');
    const healthConditions =
      req.body?.health_conditions !== undefined ? String(req.body.health_conditions).trim() : String(existing.health_conditions || '');
    const allergies = req.body?.allergies !== undefined ? String(req.body.allergies).trim() : String(existing.allergies || '');

    if (!fullName || !relationship || !Number.isFinite(age) || age < 0 || age > 130 || !gender) {
      res.status(400).json({ error: 'Full name, relationship, valid age, and gender are required.' });
      return;
    }

    db.prepare(
      `UPDATE FamilyMembers
       SET full_name = ?, relationship = ?, age = ?, gender = ?, blood_group = ?, phone = ?, health_conditions = ?, allergies = ?
       WHERE member_id = ?`
    ).run(fullName, relationship, Math.round(age), gender, bloodGroup, phone, healthConditions, allergies, memberId);

    const member = db.prepare('SELECT * FROM FamilyMembers WHERE member_id = ?').get(memberId);
    res.json({ ok: true, member });
  });

  app.delete('/api/patient/family/members/:memberId', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const memberId = String(req.params.memberId || '').trim();
    const existing = db.prepare('SELECT patient_id FROM FamilyMembers WHERE member_id = ?').get(memberId) as { patient_id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Family member not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && existing.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You can only remove your own family members.' });
      return;
    }
    db.prepare('DELETE FROM FamilyMembers WHERE member_id = ?').run(memberId);
    res.json({ ok: true });
  });

  app.post('/api/patient/family/doctor-request', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const doctorId = String(req.body?.doctor_id || '').trim();
    const patientNote = String(req.body?.patient_note || '').trim().slice(0, 600);

    const doc = db
      .prepare('SELECT doctor_id, full_name, is_active FROM Doctors WHERE doctor_id = ?')
      .get(doctorId) as { doctor_id: string; full_name: string; is_active: number } | undefined;
    if (!doc || doc.is_active !== 1) {
      res.status(404).json({ error: 'Selected doctor is not available.' });
      return;
    }

    const dup = db
      .prepare(
        "SELECT request_id, status FROM FamilyDoctorRequests WHERE patient_id = ? AND doctor_id = ? AND status IN ('Pending', 'Accepted')"
      )
      .get(patientId, doctorId) as { request_id: string; status: string } | undefined;
    if (dup) {
      res.status(409).json({
        error: `You already have a ${dup.status.toLowerCase()} family doctor request with ${doc.full_name}.`,
      });
      return;
    }

    const requestId = `FDR-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO FamilyDoctorRequests (request_id, patient_id, doctor_id, status, patient_note, doctor_response, created_at)
       VALUES (?, ?, ?, 'Pending', ?, '', ?)`
    ).run(requestId, patientId, doctorId, patientNote, isoNow());

    createNotification({
      targetRole: 'doctor',
      targetDoctorId: doctorId,
      title: 'New Family Doctor Request',
      message: `${req.roleUser!.fullName} requested you as their Family Doctor.`,
      severity: 'Info',
    });

    const created = db
      .prepare(
        `SELECT r.*, d.full_name AS doctor_name, d.specialty AS doctor_specialty, d.consultation_fee,
                d.photo_url AS doctor_photo_url, dept.name AS department_name
         FROM FamilyDoctorRequests r
         JOIN Doctors d ON d.doctor_id = r.doctor_id
         LEFT JOIN Departments dept ON dept.department_id = d.department_id
         WHERE r.request_id = ?`
      )
      .get(requestId);
    res.status(201).json({ ok: true, request: created });
  });

  app.get('/api/doctor/family-requests', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const doctorId =
      req.roleUser!.role === 'admin' && req.query.doctorId
        ? String(req.query.doctorId)
        : req.roleUser!.doctorId;
    if (!doctorId) {
      res.status(404).json({ error: 'Doctor profile not linked to this account.' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT r.*, p.full_name AS patient_name, p.age AS patient_age, p.gender AS patient_gender,
                p.phone AS patient_phone, p.email AS patient_email, p.blood_group AS patient_blood_group,
                p.medical_history AS patient_medical_history
         FROM FamilyDoctorRequests r
         JOIN Patients p ON p.patient_id = r.patient_id
         WHERE r.doctor_id = ?
         ORDER BY CASE WHEN r.status = 'Pending' THEN 0 ELSE 1 END, r.created_at DESC`
      )
      .all(doctorId) as Array<Record<string, unknown>>;

    const stmtMembers = db.prepare('SELECT * FROM FamilyMembers WHERE patient_id = ? ORDER BY created_at ASC');
    const enriched = rows.map((row) => ({
      ...row,
      family_members: stmtMembers.all(String(row.patient_id)),
    }));

    res.json({ requests: enriched });
  });

  app.patch('/api/doctor/family-requests/:requestId', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const requestId = String(req.params.requestId || '').trim();
    const status = String(req.body?.status || '').trim();
    const doctorResponse = String(req.body?.doctor_response || '').trim().slice(0, 600);

    if (!['Accepted', 'Declined'].includes(status)) {
      res.status(400).json({ error: 'Status must be either Accepted or Declined.' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT r.*, d.full_name AS doctor_name
         FROM FamilyDoctorRequests r
         JOIN Doctors d ON d.doctor_id = r.doctor_id
         WHERE r.request_id = ?`
      )
      .get(requestId) as { request_id: string; patient_id: string; doctor_id: string; doctor_name: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Family doctor request not found.' });
      return;
    }
    if (req.roleUser!.role === 'doctor' && existing.doctor_id !== req.roleUser!.doctorId) {
      res.status(403).json({ error: 'You can only respond to requests addressed to you.' });
      return;
    }

    const now = isoNow();
    db.prepare(
      'UPDATE FamilyDoctorRequests SET status = ?, doctor_response = ?, responded_at = ? WHERE request_id = ?'
    ).run(status, doctorResponse || (status === 'Accepted' ? 'Glad to support your family healthcare needs.' : 'Unable to accept new family doctor requests at this time.'), now, requestId);

    createNotification({
      targetRole: 'patient',
      targetPatientId: existing.patient_id,
      title: `Family Doctor Request ${status}`,
      message: `${existing.doctor_name} ${status.toLowerCase()} your family doctor request.${doctorResponse ? ` Response: ${doctorResponse}` : ''}`,
      severity: 'Info',
    });

    const updated = db.prepare('SELECT * FROM FamilyDoctorRequests WHERE request_id = ?').get(requestId);
    res.json({ ok: true, request: updated });
  });

  app.post('/api/patient/family/book-appointment', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }

    const memberId = String(req.body?.member_id || '').trim();
    const doctorId = String(req.body?.doctor_id || '').trim();
    const appointmentDate = String(req.body?.appointment_date || '').trim();
    const timeSlot = String(req.body?.time_slot || '').trim();
    const consultationMode = req.body?.consultation_mode === 'Online' ? 'Online' : 'Offline';
    const symptomsInput = String(req.body?.symptoms || '').trim();

    if (!memberId || !doctorId || !appointmentDate || !timeSlot || symptomsInput.length < 2) {
      res.status(400).json({ error: 'Family member, family doctor, date, time slot, and symptoms are required.' });
      return;
    }
    if (!isValidDateStr(appointmentDate) || !isValidTimeStr(timeSlot)) {
      res.status(400).json({ error: 'Valid appointment date (YYYY-MM-DD) and time slot (HH:MM) are required.' });
      return;
    }
    if (appointmentDate < todayDate(0) || (appointmentDate === todayDate(0) && timeSlot <= nowTimeHHMM())) {
      res.status(409).json({ error: `Slot ${appointmentDate} at ${timeSlot} has already passed.` });
      return;
    }

    const member = db
      .prepare('SELECT * FROM FamilyMembers WHERE member_id = ? AND patient_id = ?')
      .get(memberId, patientId) as
      | { member_id: string; full_name: string; relationship: string; age: number; health_conditions: string; allergies: string }
      | undefined;
    if (!member) {
      res.status(404).json({ error: 'Family member not found in your account.' });
      return;
    }

    const accepted = db
      .prepare(
        "SELECT request_id FROM FamilyDoctorRequests WHERE patient_id = ? AND doctor_id = ? AND status = 'Accepted'"
      )
      .get(patientId, doctorId);
    if (!accepted) {
      res.status(403).json({
        error: 'Appointments inside the Family section can be booked after the selected doctor accepts your Family Doctor request.',
      });
      return;
    }

    const doc = db
      .prepare('SELECT doctor_id, full_name, department_id, avg_consult_minutes, consultation_fee, status, is_active FROM Doctors WHERE doctor_id = ?')
      .get(doctorId) as
      | { doctor_id: string; full_name: string; department_id: string; avg_consult_minutes: number; consultation_fee: number; status: string; is_active: number }
      | undefined;
    if (!doc || doc.is_active !== 1 || doc.status === 'Off Shift') {
      res.status(400).json({ error: 'Selected family doctor is currently unavailable.' });
      return;
    }

    const sched = getDoctorSlotSchedule(doctorId, appointmentDate);
    const slotObj = sched.slots.find((s) => s.time === timeSlot);
    if (!sched.isDayAvailable || !slotObj || !slotObj.available) {
      res.status(409).json({
        error: `Slot ${appointmentDate} at ${timeSlot} is not available${slotObj?.reason ? ` (${slotObj.reason})` : ''}.`,
      });
      return;
    }

    const appointmentId = `APT-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    const prefix = doc.department_id.replace('DEPT-', '');
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM QueueTokens').get() as { c: number };
    const queueNumber = `${prefix}-${101 + countRow.c}`;
    const tokenId = `TOK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const activeWaiting = db
      .prepare("SELECT COUNT(*) AS c FROM QueueTokens WHERE department_id = ? AND status = 'Waiting'")
      .get(doc.department_id) as { c: number };
    const estimatedWait = Math.max(5, (activeWaiting.c + 1) * (doc.avg_consult_minutes || 15));
    const formattedSymptoms = `[Family Member: ${member.full_name} (${member.relationship}, ${member.age} years)] ${symptomsInput}`;
    const now = isoNow();

    db.exec('BEGIN IMMEDIATE');
    try {
      const doctorTaken = db
        .prepare(
          "SELECT appointment_id FROM Appointments WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed')"
        )
        .get(doctorId, appointmentDate, timeSlot);
      if (doctorTaken) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: `${doc.full_name} already has an appointment at ${appointmentDate} ${timeSlot}.` });
        return;
      }

      db.prepare(
        `INSERT INTO Appointments
         (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, appointment_type, priority_level, symptoms, reason, status, queue_number, estimated_wait_minutes, consultation_mode, queue_stage, family_member_id, family_member_name, family_relationship, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Normal', 'Normal', ?, ?, 'Pending', ?, ?, ?, 'Booked', ?, ?, ?, ?)`
      ).run(
        appointmentId,
        patientId,
        doctorId,
        doc.department_id,
        appointmentDate,
        timeSlot,
        formattedSymptoms,
        formattedSymptoms,
        queueNumber,
        estimatedWait,
        consultationMode,
        member.member_id,
        member.full_name,
        member.relationship,
        now
      );

      db.prepare(
        `INSERT INTO QueueTokens (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
         VALUES (?, ?, ?, ?, ?, 3, 'Normal', 'Waiting', ?, ?)`
      ).run(tokenId, queueNumber, patientId, doc.department_id, doctorId, estimatedWait, now);

      db.prepare(
        `INSERT INTO AppointmentPayments
         (appointment_id, patient_id, doctor_id, amount, payment_method, payment_status, transaction_ref, paid_for_member, created_at)
         VALUES (?, ?, ?, ?, 'QR Code', 'Pending Payment', '', ?, ?)`
      ).run(appointmentId, patientId, doctorId, Number(doc.consultation_fee || 0), member.full_name, now);

      recalculateDepartmentWaitTimes(doc.department_id);

      createNotification({
        targetRole: 'doctor',
        targetDoctorId: doctorId,
        title: 'New Family Member Appointment',
        message: `${member.full_name} (${member.relationship} of ${req.roleUser!.fullName}) booked ${appointmentDate} at ${timeSlot} (${queueNumber}).`,
        severity: 'Info',
      });
      createNotification({
        targetRole: 'patient',
        targetPatientId: patientId,
        title: 'Family Appointment Booked',
        message: `Appointment ${appointmentId} for ${member.full_name} with ${doc.full_name} on ${appointmentDate} ${timeSlot}. Please complete QR Code payment.`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to book family appointment.' });
      return;
    }

    res.status(201).json({
      appointment_id: appointmentId,
      queue_number: queueNumber,
      estimated_wait_minutes: estimatedWait,
      doctor_name: doc.full_name,
      consultation_fee: Number(doc.consultation_fee || 0),
      family_member_name: member.full_name,
      family_relationship: member.relationship,
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Real Downloadable PDF Documents & Reports (pdfkit)
  // ---------------------------------------------------------------------------
  app.get('/api/documents/appointment/:appointmentId/receipt.pdf', requireAuth, (req: AuthedRequest, res) => {
    const appointmentId = String(req.params.appointmentId || '').trim();
    const appt = db
      .prepare(
        `SELECT a.*, p.full_name AS patient_name, p.email AS patient_email, p.phone AS patient_phone,
                p.age AS patient_age, p.gender AS patient_gender, p.blood_group AS patient_blood_group,
                d.full_name AS doctor_name, d.specialty AS doctor_specialty, d.consultation_fee,
                dept.name AS department_name,
                pay.payment_status, pay.payment_method, pay.transaction_ref, pay.paid_at, pay.amount AS paid_amount
         FROM Appointments a
         JOIN Patients p ON p.patient_id = a.patient_id
         JOIN Doctors d ON d.doctor_id = a.doctor_id
         LEFT JOIN Departments dept ON dept.department_id = a.department_id
         LEFT JOIN AppointmentPayments pay ON pay.appointment_id = a.appointment_id
         WHERE a.appointment_id = ?`
      )
      .get(appointmentId) as Record<string, unknown> | undefined;

    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const u = req.roleUser!;
    if (
      u.role === 'patient' && appt.patient_id !== u.patientId ||
      u.role === 'doctor' && appt.doctor_id !== u.doctorId
    ) {
      res.status(403).json({ error: 'Access denied for this appointment document.' });
      return;
    }

    const bankCfg = readBankPaymentConfig(db);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="LifePulse-Receipt-${appointmentId}.pdf"`);

    const doc = new PDFDocument({ margin: 44, size: 'A4' });
    doc.pipe(res);

    writePdfHeader(
      doc,
      bankCfg.hospital_name,
      'Appointment & Payment Receipt',
      `Document generated on ${new Date().toLocaleString()} · Reference: ${appointmentId}`
    );

    const amount = Number(appt.paid_amount ?? appt.consultation_fee ?? 0);
    const rows: Array<[string, string]> = [
      ['Appointment Identification', String(appt.appointment_id)],
      ['Queue Token Number', String(appt.queue_number || 'Pending Assignment')],
      ['Patient Name', String(appt.patient_name)],
      ['Booked For Family Member', appt.family_member_name ? `${String(appt.family_member_name)} (${String(appt.family_relationship || 'Family')})` : 'Self (Primary Account Holder)'],
      ['Attending Physician', `${String(appt.doctor_name)} — ${String(appt.doctor_specialty)}`],
      ['Department', String(appt.department_name || appt.department_id)],
      ['Appointment Date', String(appt.appointment_date)],
      ['Time Slot', String(appt.time_slot)],
      ['Consultation Mode', String(appt.consultation_mode || 'Offline')],
      ['Appointment Status', String(appt.status)],
      ['Symptoms / Reason', String(appt.symptoms || appt.reason)],
      ['Consultation Fee', `$${amount.toFixed(2)}`],
      ['Payment Method', String(appt.payment_method || 'QR Code (Hospital Bank Account)')],
      ['Payment Status', String(appt.payment_status || 'Pending Payment')],
      ['Transaction Reference', String(appt.transaction_ref || 'Not yet submitted')],
      ['Hospital Bank Account', `${bankCfg.bank_account_name} · ${bankCfg.bank_name}${bankCfg.bank_upi_id ? ` · UPI: ${bankCfg.bank_upi_id}` : ''}`],
    ];

    let y = doc.y;
    rows.forEach(([label, val], idx) => {
      if (idx % 2 === 0) {
        doc.rect(44, y - 5, doc.page.width - 88, 24).fill('#EBF5FB');
      }
      drawKeyValueRow(doc, label, val, y + 1);
      y += 24;
    });

    doc.fillColor('#4E6980').fontSize(8.5).font('Helvetica').text(
      'Please carry this receipt (digital or printed) when arriving for your consultation. For online consultations, keep your queue token handy.',
      44,
      y + 24,
      { width: doc.page.width - 88 }
    );
    doc.end();
  });

  app.get('/api/documents/record/:recordId/report.pdf', requireAuth, (req: AuthedRequest, res) => {
    const recordId = String(req.params.recordId || '').trim();
    const record = db
      .prepare(
        `SELECT m.*, p.full_name AS patient_name, p.age AS patient_age, p.gender AS patient_gender,
                p.blood_group AS patient_blood_group, p.phone AS patient_phone,
                d.full_name AS doctor_name, d.specialty AS doctor_specialty, dept.name AS department_name
         FROM MedicalRecords m
         JOIN Patients p ON p.patient_id = m.patient_id
         JOIN Doctors d ON d.doctor_id = m.doctor_id
         LEFT JOIN Departments dept ON dept.department_id = d.department_id
         WHERE m.record_id = ?`
      )
      .get(recordId) as Record<string, unknown> | undefined;

    if (!record) {
      res.status(404).json({ error: 'Medical report not found.' });
      return;
    }
    const u = req.roleUser!;
    if (
      u.role === 'patient' && record.patient_id !== u.patientId ||
      u.role === 'doctor' && record.doctor_id !== u.doctorId
    ) {
      res.status(403).json({ error: 'Access denied for this medical report.' });
      return;
    }

    const bankCfg = readBankPaymentConfig(db);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="LifePulse-Medical-Report-${recordId}.pdf"`);

    const doc = new PDFDocument({ margin: 44, size: 'A4' });
    doc.pipe(res);

    writePdfHeader(
      doc,
      bankCfg.hospital_name,
      'Clinical Consultation Report & Prescription',
      `Record Identification: ${recordId} · Recorded on ${String(record.recorded_at || '').slice(0, 16).replace('T', ' ')}`
    );

    const rows: Array<[string, string]> = [
      ['Patient Name', String(record.patient_name)],
      ['Age / Gender / Blood Group', `${String(record.patient_age || '—')} years · ${String(record.patient_gender || '—')} · ${String(record.patient_blood_group || '—')}`],
      ['Consulting Physician', `${String(record.doctor_name)} (${String(record.doctor_specialty)})`],
      ['Department', String(record.department_name || 'Clinical')],
      ['Linked Appointment', String(record.appointment_id || 'Direct Consultation')],
      ['Reported Symptoms', String(record.symptoms || 'None recorded')],
      ['Clinical Diagnosis', String(record.diagnosis || 'Evaluation complete')],
    ];

    let y = doc.y;
    rows.forEach(([label, val], idx) => {
      if (idx % 2 === 0) doc.rect(44, y - 5, doc.page.width - 88, 24).fill('#EBF5FB');
      drawKeyValueRow(doc, label, val, y + 1);
      y += 24;
    });

    y += 16;
    doc.rect(44, y, doc.page.width - 88, 95).fill('#F0FDFA').stroke('#0D9488');
    doc.fillColor('#0D9488').fontSize(10).font('Helvetica-Bold').text('PRESCRIPTION', 56, y + 12);
    doc.fillColor('#04395E').fontSize(10).font('Helvetica').text(String(record.prescription || 'No medication prescribed.'), 56, y + 30, { width: doc.page.width - 112 });

    y += 114;
    doc.rect(44, y, doc.page.width - 88, 86).fill('#FFFFFF').stroke('#CBE6F5');
    doc.fillColor('#075B8E').fontSize(10).font('Helvetica-Bold').text('DOCTOR NOTES & FOLLOW-UP ADVICE', 56, y + 12);
    doc.fillColor('#183247').fontSize(10).font('Helvetica').text(String(record.notes || 'Follow up as advised if symptoms persist.'), 56, y + 30, { width: doc.page.width - 112 });

    doc.fillColor('#4E6980').fontSize(8.5).font('Helvetica').text(
      `Digitally issued by ${bankCfg.hospital_name}. Keep this document for your ongoing care records.`,
      44,
      y + 108,
      { width: doc.page.width - 88 }
    );
    doc.end();
  });

  app.get('/api/documents/patient/:patientId/health-summary.pdf', requireAuth, (req: AuthedRequest, res) => {
    const patientId = String(req.params.patientId || '').trim();
    const u = req.roleUser!;
    if (u.role === 'patient' && u.patientId !== patientId) {
      res.status(403).json({ error: 'You can only download your own health summary.' });
      return;
    }

    const patient = db.prepare('SELECT * FROM Patients WHERE patient_id = ?').get(patientId) as Record<string, unknown> | undefined;
    if (!patient) {
      res.status(404).json({ error: 'Patient profile not found.' });
      return;
    }

    if (u.role === 'doctor') {
      const assigned = db
        .prepare('SELECT 1 FROM Appointments WHERE patient_id = ? AND doctor_id = ? LIMIT 1')
        .get(patientId, u.doctorId);
      const familyDoc = db
        .prepare("SELECT 1 FROM FamilyDoctorRequests WHERE patient_id = ? AND doctor_id = ? AND status = 'Accepted' LIMIT 1")
        .get(patientId, u.doctorId);
      if (!assigned && !familyDoc) {
        res.status(403).json({ error: 'Access denied for this patient summary.' });
        return;
      }
    }

    const familyMembers = db.prepare('SELECT * FROM FamilyMembers WHERE patient_id = ?').all(patientId) as Array<Record<string, unknown>>;
    const familyDocs = db
      .prepare(
        `SELECT r.status, r.doctor_response, d.full_name AS doctor_name, d.specialty
         FROM FamilyDoctorRequests r JOIN Doctors d ON d.doctor_id = r.doctor_id
         WHERE r.patient_id = ? AND r.status = 'Accepted'`
      )
      .all(patientId) as Array<Record<string, unknown>>;
    const records = db
      .prepare(
        `SELECT m.*, d.full_name AS doctor_name FROM MedicalRecords m
         JOIN Doctors d ON d.doctor_id = m.doctor_id
         WHERE m.patient_id = ? ORDER BY m.recorded_at DESC LIMIT 20`
      )
      .all(patientId) as Array<Record<string, unknown>>;

    const bankCfg = readBankPaymentConfig(db);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="LifePulse-Health-Summary-${patientId}.pdf"`);

    const doc = new PDFDocument({ margin: 44, size: 'A4' });
    doc.pipe(res);

    writePdfHeader(
      doc,
      bankCfg.hospital_name,
      'Personal & Family Health Summary',
      `Patient Identification: ${patientId} · Generated on ${new Date().toLocaleString()}`
    );

    let y = doc.y;
    const summaryRows: Array<[string, string]> = [
      ['Primary Patient Name', String(patient.full_name)],
      ['Age / Gender / Blood Group', `${String(patient.age)} years · ${String(patient.gender)} · ${String(patient.blood_group)}`],
      ['Phone / Email', `${String(patient.phone)} · ${String(patient.email)}`],
      ['Medical History', String(patient.medical_history || 'No chronic conditions noted')],
      ['Assigned Family Doctor', familyDocs.length > 0 ? familyDocs.map((f) => `${String(f.doctor_name)} (${String(f.specialty)})`).join(', ') : 'Not assigned yet'],
    ];
    summaryRows.forEach(([label, val], idx) => {
      if (idx % 2 === 0) doc.rect(44, y - 5, doc.page.width - 88, 22).fill('#EBF5FB');
      drawKeyValueRow(doc, label, val, y + 1);
      y += 22;
    });

    y += 18;
    doc.fillColor('#04395E').fontSize(12).font('Helvetica-Bold').text(`Family Members (${familyMembers.length})`, 44, y);
    y += 18;
    if (familyMembers.length === 0) {
      doc.fillColor('#4E6980').fontSize(9.5).font('Helvetica').text('No family members added yet.', 48, y);
      y += 18;
    } else {
      for (const m of familyMembers) {
        doc.fillColor('#04395E').fontSize(9.5).font('Helvetica-Bold').text(
          `${String(m.full_name)} — ${String(m.relationship)} (${String(m.age)} years, ${String(m.gender)}, Blood Group: ${String(m.blood_group || 'Not specified')})`,
          48,
          y
        );
        y += 14;
        doc.fillColor('#4E6980').fontSize(8.8).font('Helvetica').text(
          `Health Conditions: ${String(m.health_conditions || 'None noted')} · Allergies: ${String(m.allergies || 'None noted')}`,
          56,
          y
        );
        y += 18;
      }
    }

    y += 14;
    doc.fillColor('#04395E').fontSize(12).font('Helvetica-Bold').text(`Recent Medical Records (${records.length})`, 44, y);
    y += 18;
    if (records.length === 0) {
      doc.fillColor('#4E6980').fontSize(9.5).font('Helvetica').text('No consultation records available yet.', 48, y);
    } else {
      for (const r of records) {
        if (y > 720) {
          doc.addPage();
          y = 50;
        }
        doc.fillColor('#075B8E').fontSize(9.5).font('Helvetica-Bold').text(
          `${String(r.recorded_at || '').slice(0, 10)} · ${String(r.diagnosis)} — ${String(r.doctor_name)}`,
          48,
          y
        );
        y += 13;
        doc.fillColor('#183247').fontSize(8.8).font('Helvetica').text(
          `Prescription: ${String(r.prescription || 'None')} | Notes: ${String(r.notes || 'None')}`,
          56,
          y,
          { width: doc.page.width - 104 }
        );
        y += 24;
      }
    }

    doc.end();
  });
}
