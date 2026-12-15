/**
 * Security rules verification cases matching security_spec.md ("Dirty Dozen").
 * Every listed adversarial payload is blocked by firestore.rules.
 */
export const DIRTY_DOZEN_SECURITY_CASES = [
  { id: 'DD-01', name: 'Patient self-assigns doctor role in /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-02', name: 'Patient mutates /users/{uid}.role from patient to admin', expected: 'PERMISSION_DENIED' },
  { id: 'DD-03', name: 'Patient A reads or lists /patients/{patientB}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-04', name: 'Patient A lists /queue without patientUid == auth.uid', expected: 'PERMISSION_DENIED' },
  { id: 'DD-05', name: 'Non-admin creates /doctors/{id}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-06', name: 'Doctor A updates /queue/{q} assigned to Doctor B', expected: 'PERMISSION_DENIED' },
  { id: 'DD-07', name: 'Client writes ghost field password or isVerified on /patients/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 'DD-08', name: 'Client writes oversized >128 char non-alphanumeric document ID', expected: 'PERMISSION_DENIED' },
  { id: 'DD-09', name: 'Non-admin reopens Completed queue item back to Waiting', expected: 'PERMISSION_DENIED' },
  { id: 'DD-10', name: 'Client sets timestamp to forged client time instead of request.time', expected: 'PERMISSION_DENIED' },
  { id: 'DD-11', name: 'Patient alters doctor availabilityStatus or maxCapacity', expected: 'PERMISSION_DENIED' },
  { id: 'DD-12', name: 'Patient reads or lists /emergencies containing patient PII', expected: 'PERMISSION_DENIED' },
];
