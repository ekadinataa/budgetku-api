import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { validate } from '../middleware/inputValidator.js';
import { sendError } from '../utils/errors.js';

const router = Router();

/**
 * GET /api/wallets — List all wallets for the authenticated user.
 */
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('wallets')
      .select('*')
      .eq('user_id', req.user.uid)
      .order('created_at', { ascending: true });

    if (error) throw error;

    // Map snake_case DB columns to camelCase for frontend
    const wallets = data.map((w) => ({
      id: w.id,
      name: w.name,
      type: w.type,
      balance: Number(w.balance),
      color: w.color,
      note: w.note || '',
    }));

    res.json(wallets);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/wallets — Create a new wallet.
 */
router.post('/', validate('wallet'), async (req, res, next) => {
  try {
    const { name, type, balance, color, note } = req.body;

    const { data, error } = await supabase
      .from('wallets')
      .insert({
        user_id: req.user.uid,
        name,
        type,
        balance,
        color,
        note: note || '',
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      id: data.id,
      name: data.name,
      type: data.type,
      balance: Number(data.balance),
      color: data.color,
      note: data.note || '',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/wallets/:id — Update a wallet. Verifies ownership via user_id filter.
 */
router.put('/:id', validate('wallet'), async (req, res, next) => {
  try {
    const { name, type, balance, color, note } = req.body;

    const { data, error } = await supabase
      .from('wallets')
      .update({
        name,
        type,
        balance,
        color,
        note: note || '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .eq('user_id', req.user.uid)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return sendError(res, 404, 'NOT_FOUND', 'Wallet not found');
      }
      throw error;
    }

    res.json({
      id: data.id,
      name: data.name,
      type: data.type,
      balance: Number(data.balance),
      color: data.color,
      note: data.note || '',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/wallets/:id — Delete a wallet. Verifies ownership via user_id filter.
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('wallets')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.uid)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return sendError(res, 404, 'NOT_FOUND', 'Wallet not found');
      }
      throw error;
    }

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export default router;
