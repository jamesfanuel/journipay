import { NextResponse } from 'next/server';
import { getUserFinancialPlan, upsertUserFinancialPlan } from '@/lib/server/financial-plans-service';

export async function GET(request) {
  try {
    const username = request.headers.get('x-auth-user');
    if (!username) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const plan = await getUserFinancialPlan(username);
    return NextResponse.json({ ok: true, plan });
  } catch (err) {
    console.error('[financial-plan GET] Error:', err);
    return NextResponse.json({ ok: false, error: 'Gagal memuat rencana keuangan' }, { status: 500 });
  }
}

async function handleUpsert(request, method) {
  try {
    const username = request.headers.get('x-auth-user');
    if (!username) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json().catch(() => ({}));
    const plan = await upsertUserFinancialPlan(username, body?.plan || body);
    return NextResponse.json({ ok: true, plan });
  } catch (err) {
    console.error(`[financial-plan ${method}] Error:`, err);
    return NextResponse.json({ ok: false, error: 'Gagal menyimpan rencana keuangan' }, { status: 500 });
  }
}

export async function POST(request) {
  return handleUpsert(request, 'POST');
}

export async function PUT(request) {
  return handleUpsert(request, 'PUT');
}
