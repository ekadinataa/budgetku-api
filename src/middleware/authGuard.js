import { sendError } from '../utils/errors.js';

/**
 * Auth guard middleware.
 * Extracts Bearer token from Authorization header, verifies it by
 * calling Supabase Auth's getUser endpoint, and attaches { uid, email }
 * to req.user.
 * Returns 401 on missing, malformed, expired, or invalid tokens.
 */
export default async function authGuard(req, res, next) {
  const header = req.headers.authorization;

  if (!header) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Authorization header is required');
  }

  if (!header.startsWith('Bearer ') || header.split(' ').length !== 2) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Authorization header must be in the format: Bearer <token>');
  }

  const token = header.split(' ')[1];

  if (!token) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Authorization header must be in the format: Bearer <token>');
  }

  // Read env vars at request time (not module load time)
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    console.error('SUPABASE_URL or SUPABASE_ANON_KEY not configured');
    return sendError(res, 500, 'CONFIG_ERROR', 'Server authentication is not configured');
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'apikey': anonKey,
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        return sendError(res, 401, 'TOKEN_EXPIRED', 'Your session has expired. Please log in again.');
      }
      return sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
    }

    const user = await response.json();

    if (!user || !user.id) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
    }

    req.user = { uid: user.id, email: user.email };
    next();
  } catch (error) {
    console.error('Auth guard error:', error.message);
    return sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
  }
}
