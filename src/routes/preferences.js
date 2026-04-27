import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { validate } from '../middleware/inputValidator.js';
import { sendError } from '../utils/errors.js';

const router = Router();

const DEFAULT_PREFERENCES = {
  darkMode: false,
  cycleStart: 1,
  page: 'dashboard',
};

/**
 * GET /api/preferences — Get user preferences. Returns defaults if not found.
 */
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', req.user.uid)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return res.json({ ...DEFAULT_PREFERENCES });
    }

    res.json({
      darkMode: data.dark_mode,
      cycleStart: data.cycle_start,
      page: data.page || 'dashboard',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/preferences — Update user preferences.
 * Uses upsert on the unique user_id constraint.
 */
router.put('/', validate('preference'), async (req, res, next) => {
  try {
    const { darkMode, cycleStart, page } = req.body;

    const { data, error } = await supabase
      .from('user_preferences')
      .upsert(
        {
          user_id: req.user.uid,
          dark_mode: darkMode,
          cycle_start: cycleStart,
          page,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select()
      .single();

    if (error) throw error;

    res.json({
      darkMode: data.dark_mode,
      cycleStart: data.cycle_start,
      page: data.page,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
