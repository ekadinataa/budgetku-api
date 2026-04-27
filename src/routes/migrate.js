import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { sendError } from '../utils/errors.js';
import { randomUUID } from 'crypto';

const router = Router();

const DEFAULT_PREFERENCES = {
  dark_mode: false,
  cycle_start: 1,
  page: 'dashboard',
};

/**
 * POST /api/migrate — Bulk import localStorage data into Supabase.
 * Accepts { wallets, transactions, budgets, categories } in request body.
 * Maps old string IDs to new UUIDs while preserving foreign key relationships.
 * Rejects migration if user already has data.
 */
router.post('/', async (req, res, next) => {
  try {
    const uid = req.user.uid;
    const { wallets, transactions, budgets, categories } = req.body;

    // Check if user already has data
    const { data: existingWallets } = await supabase
      .from('wallets')
      .select('id')
      .eq('user_id', uid)
      .limit(1);

    const { data: existingCats } = await supabase
      .from('categories')
      .select('id')
      .eq('user_id', uid)
      .limit(1);

    if (
      (existingWallets && existingWallets.length > 0) ||
      (existingCats && existingCats.length > 0)
    ) {
      return sendError(
        res,
        409,
        'MIGRATION_CONFLICT',
        'Migration can only be performed on an empty account. User already has data.'
      );
    }

    // Build ID mapping: old string ID → new UUID
    const walletIdMap = {};
    const categoryIdMap = {};

    // --- Wallets ---
    if (Array.isArray(wallets) && wallets.length > 0) {
      const walletRows = wallets.map((w) => {
        const newId = randomUUID();
        if (w.id) walletIdMap[w.id] = newId;
        return {
          id: newId,
          user_id: uid,
          name: w.name,
          type: w.type,
          balance: w.balance || 0,
          color: w.color,
          note: w.note || '',
        };
      });

      const { error } = await supabase.from('wallets').insert(walletRows);
      if (error) throw error;
    }

    // --- Categories ---
    if (Array.isArray(categories) && categories.length > 0) {
      const categoryRows = categories.map((c) => {
        const newId = randomUUID();
        if (c.id) categoryIdMap[c.id] = newId;
        return {
          id: newId,
          user_id: uid,
          name: c.name,
          section: c.section,
          color: c.color,
          is_default: c.isDefault || false,
        };
      });

      const { error } = await supabase.from('categories').insert(categoryRows);
      if (error) throw error;
    }

    // --- Transactions ---
    if (Array.isArray(transactions) && transactions.length > 0) {
      const txRows = transactions.map((tx) => ({
        id: randomUUID(),
        user_id: uid,
        date: tx.date,
        wallet_id: walletIdMap[tx.walletId] || tx.walletId,
        type: tx.type,
        category_id: tx.categoryId ? (categoryIdMap[tx.categoryId] || tx.categoryId) : null,
        amount: tx.amount,
        note: tx.note || '',
        tags: tx.tags || [],
        to_wallet_id: tx.toWalletId ? (walletIdMap[tx.toWalletId] || tx.toWalletId) : null,
      }));

      // Insert in batches of 500 to avoid payload limits
      for (let i = 0; i < txRows.length; i += 500) {
        const batch = txRows.slice(i, i + 500);
        const { error } = await supabase.from('transactions').insert(batch);
        if (error) throw error;
      }
    }

    // --- Budgets ---
    if (budgets && typeof budgets === 'object' && !Array.isArray(budgets)) {
      const budgetRows = Object.entries(budgets).map(([monthKey, data]) => {
        // Remap category IDs inside budget sections
        const remappedSections = {};
        if (data.sections) {
          for (const [sectionName, section] of Object.entries(data.sections)) {
            remappedSections[sectionName] = {
              total: section.total || 0,
              cats: Array.isArray(section.cats)
                ? section.cats.map((cat) => ({
                    id: categoryIdMap[cat.id] || cat.id,
                    amt: cat.amt,
                  }))
                : [],
            };
          }
        }

        return {
          user_id: uid,
          month_key: monthKey,
          total_income: data.totalIncome || 0,
          sections: remappedSections,
        };
      });

      if (budgetRows.length > 0) {
        const { error } = await supabase.from('budgets').insert(budgetRows);
        if (error) throw error;
      }
    }

    // --- Default preferences ---
    const { error: prefError } = await supabase
      .from('user_preferences')
      .upsert(
        { user_id: uid, ...DEFAULT_PREFERENCES },
        { onConflict: 'user_id' }
      );

    if (prefError) throw prefError;

    const importedCount =
      (Array.isArray(wallets) ? wallets.length : 0) +
      (Array.isArray(transactions) ? transactions.length : 0) +
      (Array.isArray(categories) ? categories.length : 0) +
      (budgets ? Object.keys(budgets).length : 0);

    res.json({ success: true, imported: importedCount, walletIdMap, categoryIdMap });
  } catch (error) {
    next(error);
  }
});

export default router;
