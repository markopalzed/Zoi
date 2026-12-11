import { Router, type NextFunction, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { placeOrRaiseBid, requestCashout } from '../ledger.ts';
import { cashoutSchema, placeBidSchema, validateBody } from '../security.ts';
import type { AuthRequest } from './auth.ts';

export function createMarketplaceWalletRouter(deps: {
  db: DatabaseSync;
  requireAuth: (req: AuthRequest, res: Response, next: NextFunction) => void;
  normalizeZambianPhone: (input: string) => string;
}) {
  const { db, requireAuth, normalizeZambianPhone } = deps;
  const router = Router();

  router.post('/marketplace/bid', requireAuth, validateBody(placeBidSchema), (req: AuthRequest, res) => {
    try {
      const { itemId, amountGbuzz } = req.body as { itemId: number; amountGbuzz: number };
      const result = placeOrRaiseBid(db, {
        userId: req.user!.id,
        itemId,
        amountGbuzz,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bid failed' });
    }
  });

  router.post('/wallet/cashout', requireAuth, validateBody(cashoutSchema), (req: AuthRequest, res) => {
    try {
      const { provider, phone, gbuzzAmount } = req.body as {
        provider?: 'MTN' | 'AIRTEL';
        phone?: string;
        gbuzzAmount: number;
      };
      const normPhone = normalizeZambianPhone(phone || req.user!.phone || '');
      const result = requestCashout(db, {
        userId: req.user!.id,
        provider: provider === 'AIRTEL' ? 'AIRTEL' : 'MTN',
        phone: normPhone,
        gbuzzAmount,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cash-out request failed' });
    }
  });

  return router;
}
