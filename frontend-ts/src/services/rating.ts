import api from './api';

// The CSF's feedback form. Override with VITE_RATING_SYSTEM_URL in frontend-ts/.env if it moves.
const RATING_URL = import.meta.env.VITE_RATING_SYSTEM_URL || 'http://192.168.110.141/create-feedback';

// Tells ITRS the Rate button was clicked: POST /api/rating/rate?code=<request code> (backend
// routes/rating.ts). The backend checks the request is the user's own and finished, then sends the code
// to the CSF, which makes a ticket for it so its form accepts the code.
function sendCodeToCsf(requestCode: string) {
  // No body: the code is in the query string.
  api.post('/rating/rate', undefined, { params: { code: requestCode } })
    .catch(() => { /* the form opens either way */ });
}

// Opens the client satisfaction (rating) form for a finished request in a new tab, and has ITRS send
// the code to the CSF. The CSF fills its queue number field from `code`, so the client doesn't have to
// type the request code. The other parameters are for the CSF to use if it needs them.
export function openRating(requestId: string, requestCode: string, type: string) {
  const params = new URLSearchParams({ code: requestCode, request_code: requestCode, request_id: requestId, type });
  // Open the tab first, in the click itself: a browser blocks a tab opened after waiting on a request.
  window.open(`${RATING_URL}?${params}`, '_blank');
  sendCodeToCsf(requestCode);
}
