import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { validate } from '../middleware/inputValidator.js';
import { sendError } from '../utils/errors.js';

const router = Router();

/**
 * GET /api/budgets — List all monthly budgets for the authenticated user.
 */
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('budgets')
      .select('*')
      .eq('user_id', req.user.uid);

    if (error) throw error;

    // Return as object keyed by month_key (matching frontend expectation)
    const budgets = {};
    data.forEach((row) => {
      budgets[row.month_key] = {
        totalIncome: Number(row.total_income),
        sections: row.sections,
      };
    });

    res.json(budgets);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/budgets/:monthKey — Get budget for a specific month.
 * Returns an empty default if not found.
 */
router.get('/:monthKey', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('budgets')
      .select('*')
      .eq('user_id', req.user.uid)
      .eq('month_key', req.params.monthKey)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return res.json({
        totalIncome: 0,
        sections: {
          needs: { total: 0, cats: [] },
          wants: { total: 0, cats: [] },
          savings: { total: 0, cats: [] },
        },
      });
    }

    res.json({
      totalIncome: Number(data.total_income),
      sections: data.sections,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/budgets/:monthKey — Create or update budget for a specific month.
 * Uses upsert on the (user_id, month_key) unique constraint.
 */
router.put('/:monthKey', validate('budget'), async (req, res, next) => {
  try {
    const { totalIncome, sections } = req.body;

    const { data, error } = await supabase
      .from('budgets')
      .upsert(
        {
          user_id: req.user.uid,
          month_key: req.params.monthKey,
          total_income: totalIncome,
          sections,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,month_key' }
      )
      .select()
      .single();

    if (error) throw error;

    res.json({
      totalIncome: Number(data.total_income),
      sections: data.sections,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
