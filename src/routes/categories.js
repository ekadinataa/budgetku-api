import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { validate } from '../middleware/inputValidator.js';
import { sendError } from '../utils/errors.js';

const router = Router();

/**
 * GET /api/categories — List all categories for the authenticated user.
 * Ordered by section then name.
 */
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', req.user.uid)
      .order('section', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw error;

    const categories = data.map((c) => ({
      id: c.id,
      name: c.name,
      section: c.section,
      color: c.color,
      isDefault: c.is_default || false,
    }));

    res.json(categories);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/categories — Create a new category.
 */
router.post('/', validate('category'), async (req, res, next) => {
  try {
    const { name, section, color } = req.body;

    const { data, error } = await supabase
      .from('categories')
      .insert({
        user_id: req.user.uid,
        name,
        section,
        color,
        is_default: false,
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      id: data.id,
      name: data.name,
      section: data.section,
      color: data.color,
      isDefault: data.is_default || false,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/categories/:id — Update a category.
 */
router.put('/:id', validate('category'), async (req, res, next) => {
  try {
    const { name, section, color } = req.body;

    const { data, error } = await supabase
      .from('categories')
      .update({ name, section, color })
      .eq('id', req.params.id)
      .eq('user_id', req.user.uid)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return sendError(res, 404, 'NOT_FOUND', 'Category not found');
      }
      throw error;
    }

    res.json({
      id: data.id,
      name: data.name,
      section: data.section,
      color: data.color,
      isDefault: data.is_default || false,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/categories/:id — Delete a category.
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('categories')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.uid)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return sendError(res, 404, 'NOT_FOUND', 'Category not found');
      }
      throw error;
    }

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export default router;
