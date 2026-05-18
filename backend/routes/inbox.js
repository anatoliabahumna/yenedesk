const express = require('express');
const {
  applyIngestion,
  getIngestionById,
  isExpired,
  listIngestions,
  markIngestionStatus,
  replaceDraftActions,
} = require('../lib/integrations/message-ingestions');
const { validate } = require('../validators/middleware');
const { ingestionIdParamsSchema, updateIngestionSchema } = require('../validators/inbox');

const router = express.Router();

function ensurePendingIngestion(id, res) {
  const ingestion = getIngestionById(id);

  if (!ingestion) {
    res.status(404).json({ error: 'Capture not found' });
    return null;
  }

  if (isExpired(ingestion) && ingestion.status === 'pending') {
    const expired = markIngestionStatus(ingestion.id, 'expired');
    res.status(409).json({
      error: 'Capture expired',
      ingestion: expired,
    });
    return null;
  }

  if (ingestion.status !== 'pending') {
    res.status(409).json({
      error: `Capture is already ${ingestion.status}`,
      ingestion,
    });
    return null;
  }

  return ingestion;
}

router.get('/', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    pending: listIngestions({ statuses: ['pending'], limit: 20 }),
    recent: listIngestions({ statuses: ['applied', 'cancelled', 'failed', 'expired'], limit: 12 }),
  });
});

router.patch('/:id', validate(updateIngestionSchema), (req, res) => {
  const { id } = req.params;
  const ingestion = ensurePendingIngestion(id, res);
  if (!ingestion) return;

  const updated = replaceDraftActions(ingestion.id, req.body.draft_actions);
  return res.json(updated);
});

router.post('/:id/confirm', validate(ingestionIdParamsSchema), (req, res) => {
  const { id } = req.params;
  const ingestion = ensurePendingIngestion(id, res);
  if (!ingestion) return;

  try {
    const result = applyIngestion(ingestion.id);
    return res.json({
      ...result.ingestion,
      enabledModule: result.enabledModule || null,
      enabledModules: result.enabledModules || [],
    });
  } catch (error) {
    const failed = markIngestionStatus(ingestion.id, 'failed', error.message);
    return res.status(422).json({
      error: 'Failed to apply capture',
      ingestion: failed,
    });
  }
});

router.post('/:id/cancel', validate(ingestionIdParamsSchema), (req, res) => {
  const { id } = req.params;
  const ingestion = ensurePendingIngestion(id, res);
  if (!ingestion) return;

  const cancelled = markIngestionStatus(ingestion.id, 'cancelled');
  return res.json(cancelled);
});

module.exports = router;
