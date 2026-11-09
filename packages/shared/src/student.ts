/** Verification results contain no roster entries or expected identity values. */
export type StudentMismatchReason = 'name_mismatch' | 'not_found' | 'ambiguous' | 'unavailable';
export type StudentVerificationResult =
  | { status: 'verified' | 'pending'; message: string }
  | { status: 'mismatch'; reason: StudentMismatchReason; message: string };
