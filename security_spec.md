# Firestore Security Specification (Phase 0)

## Data Invariants
1. A patient cannot read or list another patient's `/patients/{patientId}` or `/queue/{queueId}` document.
2. Self-registering users in `/users/{uid}` may only assign `role == 'patient'`; only an administrator can create `'doctor'` or `'admin'` roles.
3. Doctors can only read and update `/queue/{queueId}` and `/emergencies/{emergencyId}` records where `assignedDoctorId == request.auth.uid`.
4. Only administrators can create doctor profiles in `/doctors/{doctorId}` and `/doctor_accounts/{doctorId}`.
5. Every write must satisfy strict `keys().hasAll(...)` + `keys().hasOnly(...)` schema validation, bounded string lengths, regex-checked IDs (`^[a-zA-Z0-9_\-]+$`), and server `request.time` timestamps.
6. Queue documents in terminal states (`Completed`, `Cancelled`) cannot be mutated by non-admins.
7. Passwords are never stored in Firestore.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Privilege Escalation**: Patient creates `/users/{uid}` with `role: "doctor"` or `role: "admin"`.
2. **Role Mutation**: Existing patient updates `/users/{uid}` changing `role` to `"doctor"`.
3. **Cross-Patient PII Read**: Patient A queries `get` or `list` on `/patients/{patientB}`.
4. **Cross-Patient Queue Scrape**: Patient A lists `/queue` without `where('patientUid', '==', uid)`.
5. **Unauthorized Doctor Creation**: Patient attempts `create` on `/doctors/DOC-FAKE`.
6. **Doctor Cross-Assignment Hijack**: Doctor A updates `/queue/{q}` assigned to Doctor B.
7. **Shadow Ghost Field**: User includes `isVerified: true` or `password: "123"` on `/patients/{uid}`.
8. **ID Poisoning**: Client writes to `/queue/` with a 500-char non-alphanumeric ID.
9. **Terminal State Replay**: Client changes a `Completed` queue item back to `Waiting`.
10. **Client Clock Spoofing**: Client sets `timestamp` to a past client date instead of `request.time`.
11. **Doctor Capacity Tampering**: Patient alters `maxCapacity` or `availabilityStatus` on `/doctors/{id}`.
12. **Emergency PII Leak**: Ordinary patient calls `get` or `list` on `/emergencies`.
