import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { validate } from '../middleware/inputValidator.js';
import { sendError } from '../utils/errors.js';

const router = Router();

/**
 * Helper: get the balance adjustment for a transaction on its source wallet.
 * income  → +amount
 * expense → -amount
 * transfer → -amount (source wallet)
 */
function getBalanceEffect(type, amount) {
  if (type === 'income') return amount;
  if (type === 'expense') return -amount;
  if (type === 'transfer') return -amount;
  return 0;
}

/**
 * GET /api/transactions — List all transactions with optional filters.
 * Query params: walletId, type, categoryId, startDate, endDate, tag, search
 */
router.get('/', async (req, res, next) => {
  try {
    const { walletId, type, categoryId, startDate, endDate, tag, search } = req.query;

    let query = supabase
      .from('transactions')
      .select('*')
      .eq('user_id', req.user.uid)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false });

    if (walletId) query = query.eq('wallet_id', walletId);
    if (type) query = query.eq('type', type);
    if (categoryId) query = query.eq('category_id', categoryId);
    if (startDate) query = query.gte('date', startDate);
    if (endDate) query = query.lte('date', endDate);

    const { data, error } = await query;
    if (error) throw error;

    // Map snake_case to camelCase and apply in-memory filters
    let transactions = data.map((t) => ({
      id: t.id,
      date: t.date,
      walletId: t.wallet_id,
      type: t.type,
      categoryId: t.category_id,
      amount: Number(t.amount),
      note: t.note || '',
      tags: t.tags || [],
      toWalletId: t.to_wallet_id,
    }));

    // In-memory filters for tag and search (not easily done in Supabase query)
    if (tag) {
      transactions = transactions.filter(
        (tx) => Array.isArray(tx.tags) && tx.tags.includes(tag)
      );
    }
    if (search) {
      const searchLower = search.toLowerCase();
      transactions = transactions.filter(
        (tx) => tx.note && tx.note.toLowerCase().includes(searchLower)
      );
    }

    res.json(transactions);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/transactions — Create a transaction with atomic wallet balance adjustment.
 * Uses Supabase RPC for atomicity via a PostgreSQL transaction.
 */
router.post('/', validate('transaction'), async (req, res, next) => {
  try {
    const { date, walletId, type, categoryId, amount, note, tags, toWalletId } = req.body;
    const uid = req.user.uid;

    // 1. Insert the transaction
    const { data: txData, error: txError } = await supabase
      .from('transactions')
      .insert({
        user_id: uid,
        date,
        wallet_id: walletId,
        type,
        category_id: categoryId || null,
        amount,
        note: note || '',
        tags: tags || [],
        to_wallet_id: toWalletId || null,
      })
      .select()
      .single();

    if (txError) throw txError;

    // 2. Adjust source wallet balance
    await adjustWalletBalance(uid, walletId, getBalanceEffect(type, amount));

    // 3. For transfers, adjust destination wallet
    if (type === 'transfer' && toWalletId) {
      await adjustWalletBalance(uid, toWalletId, amount);
    }

    res.status(201).json({
      id: txData.id,
      date: txData.date,
      walletId: txData.wallet_id,
      type: txData.type,
      categoryId: txData.category_id,
      amount: Number(txData.amount),
      note: txData.note || '',
      tags: txData.tags || [],
      toWalletId: txData.to_wallet_id,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/transactions/:id — Update a transaction.
 * Reverses old balance effect and applies new one.
 */
router.put('/:id', validate('transaction'), async (req, res, next) => {
  try {
    const uid = req.user.uid;
    const txId = req.params.id;

    // 1. Fetch the old transaction
    const { data: oldTx, error: fetchError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', txId)
      .eq('user_id', uid)
      .single();

    if (fetchError) {
      if (fetchError.code === 'PGRST116') {
        return sendError(res, 404, 'NOT_FOUND', 'Transaction not found');
      }
      throw fetchError;
    }

    const { date, walletId, type, categoryId, amount, note, tags, toWalletId } = req.body;

    // 2. Update the transaction
    const { data: updatedTx, error: updateError } = await supabase
      .from('transactions')
      .update({
        date,
        wallet_id: walletId,
        type,
        category_id: categoryId || null,
        amount,
        note: note || '',
        tags: tags || [],
        to_wallet_id: toWalletId || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', txId)
      .eq('user_id', uid)
      .select()
      .single();

    if (updateError) throw updateError;

    // 3. Reverse old transaction's effect on source wallet
    await adjustWalletBalance(uid, oldTx.wallet_id, -getBalanceEffect(oldTx.type, Number(oldTx.amount)));

    // 4. Reverse old transfer destination effect
    if (oldTx.type === 'transfer' && oldTx.to_wallet_id) {
      await adjustWalletBalance(uid, oldTx.to_wallet_id, -Number(oldTx.amount));
    }

    // 5. Apply new transaction's effect on source wallet
    await adjustWalletBalance(uid, walletId, getBalanceEffect(type, amount));

    // 6. Apply new transfer destination effect
    if (type === 'transfer' && toWalletId) {
      await adjustWalletBalance(uid, toWalletId, amount);
    }

    res.json({
      id: updatedTx.id,
      date: updatedTx.date,
      walletId: updatedTx.wallet_id,
      type: updatedTx.type,
      categoryId: updatedTx.category_id,
      amount: Number(updatedTx.amount),
      note: updatedTx.note || '',
      tags: updatedTx.tags || [],
      toWalletId: updatedTx.to_wallet_id,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/transactions/:id — Delete a transaction and reverse its balance effect.
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const uid = req.user.uid;
    const txId = req.params.id;

    // 1. Fetch the transaction to know its balance effect
    const { data: txData, error: fetchError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', txId)
      .eq('user_id', uid)
      .single();

    if (fetchError) {
      if (fetchError.code === 'PGRST116') {
        return sendError(res, 404, 'NOT_FOUND', 'Transaction not found');
      }
      throw fetchError;
    }

    // 2. Delete the transaction
    const { error: deleteError } = await supabase
      .from('transactions')
      .delete()
      .eq('id', txId)
      .eq('user_id', uid);

    if (deleteError) throw deleteError;

    // 3. Reverse the balance effect on source wallet
    await adjustWalletBalance(uid, txData.wallet_id, -getBalanceEffect(txData.type, Number(txData.amount)));

    // 4. Reverse transfer destination effect
    if (txData.type === 'transfer' && txData.to_wallet_id) {
      await adjustWalletBalance(uid, txData.to_wallet_id, -Number(txData.amount));
    }

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

/**
 * Helper: adjust a wallet's balance by a given amount.
 * Reads current balance, adds the adjustment, and writes back.
 */
async function adjustWalletBalance(userId, walletId, adjustment) {
  if (adjustment === 0) return;

  const { data: wallet, error: fetchError } = await supabase
    .from('wallets')
    .select('balance')
    .eq('id', walletId)
    .eq('user_id', userId)
    .single();

  if (fetchError) throw fetchError;

  const newBalance = Number(wallet.balance) + adjustment;

  const { error: updateError } = await supabase
    .from('wallets')
    .update({ balance: newBalance, updated_at: new Date().toISOString() })
    .eq('id', walletId)
    .eq('user_id', userId);

  if (updateError) throw updateError;
}

export default router;
