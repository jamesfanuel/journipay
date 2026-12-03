import { NextResponse } from 'next/server';
import { isDevDummyMode, resetDevUserStore } from '@/lib/server/dev-dummy-store';

export async function POST(request) {
  if (!isDevDummyMode()) {
    return NextResponse.json({ ok: false, error: 'Only available in dev mode' }, { status: 403 });
  }
  const username = request.headers.get('x-auth-user') || 'dev_user';
  const fresh = resetDevUserStore(username);
  return NextResponse.json({
    ok: true,
    mode: 'dev-dummy',
    counts: {
      transactions: fresh.transactions.length,
      wallets: fresh.wallets.length,
      installments: fresh.installments.length,
      itineraries: fresh.itineraries.length,
    },
  });
}
