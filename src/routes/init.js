import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { sendError } from '../utils/errors.js';

const router = Router();

const DEFAULT_PREFERENCES = {
  dark_mode: false,
  cycle_start: 1,
  page: 'dashboard',
};

const DEFAULT_CATEGORIES = [
  { name: 'Makanan & Minum', section: 'needs', color: '#F59E0B', is_default: true },
  { name: 'Transport', section: 'needs', color: '#3B82F6', is_default: true },
  { name: 'Utilitas', section: 'needs', color: '#8B5CF6', is_default: true },
  { name: 'Kesehatan', section: 'needs', color: '#EF4444', is_default: true },
  { name: 'Pendidikan', section: 'needs', color: '#06B6D4', is_default: true },
  { name: 'Belanja Bulanan', section: 'needs', color: '#EC4899', is_default: true },
  { name: 'Hiburan', section: 'wants', color: '#F97316', is_default: true },
  { name: 'Makan di Luar', section: 'wants', color: '#EAB308', is_default: true },
  { name: 'Fashion', section: 'wants', color: '#A855F7', is_default: true },
  { name: 'Langganan', section: 'wants', color: '#14B8A6', is_default: true },
  { name: 'Hobi', section: 'wants', color: '#64748B', is_default: true },
  { name: 'Dana Darurat', section: 'savings', color: '#22C55E', is_default: true },
  { name: 'Investasi', section: 'savings', color: '#10B981', is_default: true },
  { name: 'Dana Pensiun', section: 'savings', color: '#059669', is_default: true },
  { name: 'Gaji', section: 'income', color: '#6366F1', is_default: true },
  { name: 'Freelance', section: 'income', color: '#8B5CF6', is_default: true },
  { name: 'Hasil Investasi', section: 'income', color: '#10B981', is_default: true },
  { name: 'Lainnya', section: 'income', color: '#94A3B8', is_default: true },
];

/**
 * POST /api/init — Initialize a new user's data.
 * Checks if the user has any existing categories. If not, creates default
 * categories and default preferences.
 */
router.post('/', async (req, res, next) => {
  try {
    const uid = req.user.uid;

    // Check if user already has categories (proxy for "has data")
    const { data: existingCats, error: checkError } = await supabase
      .from('categories')
      .select('id')
      .eq('user_id', uid)
      .limit(1);

    if (checkError) throw checkError;

    if (existingCats && existingCats.length > 0) {
      return res.json({ initialized: false, message: 'User already has data' });
    }

    // Insert default categories
    const categoriesWithUser = DEFAULT_CATEGORIES.map((cat) => ({
      ...cat,
      user_id: uid,
    }));

    const { error: catError } = await supabase
      .from('categories')
      .insert(categoriesWithUser);

    if (catError) throw catError;

    // Insert default preferences
    const { error: prefError } = await supabase
      .from('user_preferences')
      .insert({
        user_id: uid,
        ...DEFAULT_PREFERENCES,
      });

    if (prefError) throw prefError;

    res.json({ initialized: true, message: 'Default data created' });
  } catch (error) {
    next(error);
  }
});

export default router;
