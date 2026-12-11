import { Router, Response } from 'express';
import { ObjectId } from 'mongodb';
import { AuthenticatedRequest, isAuthenticated } from '../middleware/auth';
import { db } from '../config/database';

const router = Router();

// The CSF route that makes a ticket for an ITRS request code, so its form accepts the code without
// checking it again. It trusts the call because it comes from this server's IP with ITRS_KEY.
// Called on port 5001 directly: through the CSF's nginx every caller looks like 127.0.0.1.
const CSF_TICKET_URL = process.env.CSF_TICKET_URL || 'http://192.168.110.141:5001/api/itrs/ticket';
const CSF_TIMEOUT_MS = 3000;

// Request codes are IT-/MM-/DM-/PM-<year>-<seq> (the counters collection).
const CODE = /^(IT|MM|DM|PM)-\d{4}-\d{1,6}$/;
const COLLECTIONS: Record<string, string> = {
  IT: 'requests',
  MM: 'multimedia_requests',
  DM: 'digital_media_requests',
  PM: 'print_materials_requests',
};

type CsfResult = { reached: boolean; status?: number; body?: unknown; reason?: string };

async function sendCodeToCsf(code: string): Promise<CsfResult> {
  const key = process.env.ITRS_KEY;
  if (!key) return { reached: false, reason: 'ITRS_KEY is not set in backend-ts/.env' };
  try {
    const res = await fetch(`${CSF_TICKET_URL}?${new URLSearchParams({ code })}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-ITRS-Key': key },
      signal: AbortSignal.timeout(CSF_TIMEOUT_MS),
    });
    const text = await res.text();
    let body: unknown;
    try { body = JSON.parse(text); } catch { body = undefined; }
    if (!res.ok) console.warn(`Rate: the CSF answered ${res.status} for ${code}`);
    return { reached: true, status: res.status, body };
  } catch (error) {
    console.warn(`Rate: could not reach the CSF for ${code}:`, (error as Error).message);
    return { reached: false, reason: 'The CSF did not answer' };
  }
}

// POST /api/rating/rate?code=IT-2026-0042: the Rate button was clicked. The code comes in the query
// string, not the body. Only the requester can rate, and only a finished (DONE) request; then this
// server sends the code to the CSF, which makes a ticket for it. The rating itself is made on the
// CSF's form, which sets RATED in the shared rating database (utils/ratingSync.ts).
router.post('/rate', isAuthenticated, async (req: AuthenticatedRequest, res: Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
  if (!CODE.test(code)) {
    res.status(400).json({ ok: false, message: 'Give a request code in the query string, e.g. ?code=IT-2026-0042.' });
    return;
  }

  try {
    const request = await db.collection(COLLECTIONS[code.slice(0, 2)]).findOne(
      { request_code: code, created_by: new ObjectId(req.user!.user_id) },
      { projection: { status: 1 } },
    );
    if (!request) {
      res.status(404).json({ ok: false, request_code: code, message: 'No request of yours has that code.' });
      return;
    }
    if (request.status === 'RATED') {
      res.status(409).json({ ok: false, request_code: code, status: 'RATED', message: 'This request was already rated.' });
      return;
    }
    if (request.status !== 'DONE') {
      res.status(409).json({ ok: false, request_code: code, status: request.status, message: 'Only a finished request can be rated.' });
      return;
    }

    const csf = await sendCodeToCsf(code);
    res.json({ ok: true, request_code: code, status: 'DONE', csf });
  } catch (error) {
    console.error('Rate request error:', error);
    res.status(500).json({ ok: false, message: 'Failed to start the rating' });
  }
});

export default router;
