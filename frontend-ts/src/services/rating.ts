// The CSF's feedback form. Override with VITE_RATING_SYSTEM_URL in frontend-ts/.env if it moves.
const RATING_URL = import.meta.env.VITE_RATING_SYSTEM_URL || 'http://192.168.110.141/create-feedback';

// Opens the client satisfaction (rating) form for a finished request in a new tab. The CSF fills its
// queue number field from `code`, so the client doesn't have to type the request code; it checks the
// code against the shared rating database (deploy/RATING_DB.md). The other parameters are for the CSF
// to use if it needs them.
export function openRating(requestId: string, requestCode: string, type: string) {
  const params = new URLSearchParams({ code: requestCode, request_code: requestCode, request_id: requestId, type });
  window.open(`${RATING_URL}?${params}`, '_blank');
}
