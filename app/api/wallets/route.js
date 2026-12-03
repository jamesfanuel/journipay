import { NextResponse } from 'next/server';
import { listUserWallets, replaceUserWallets } from '@/lib/server/wallets-service';

export async function GET(request) {
  try {
    const username = request.headers.get('x-auth-user');
    if (!username) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const wallets = await listUserWallets(username);
    return NextResponse.json({ ok: true, wallets });
  } catch (err) {
    console.error('[wallets GET] Error:', err);
    return NextResponse.json({ ok: false, error: 'Gagal memuat dompet digital' }, { status: 500 });
  }
}

async function handleSave(request, method) {
  try {
    const username = request.headers.get('x-auth-user');
    if (!username) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json().catch(() => ({}));
    const wallets = await replaceUserWallets(username, body?.wallets);
    return NextResponse.json({ ok: true, wallets });
  } catch (err) {
    console.error(`[wallets ${method}] Error:`, err);
    return NextResponse.json({ ok: false, error: 'Gagal menyimpan dompet digital' }, { status: 500 });
  }
}

export async function POST(request) {
  return handleSave(request, 'POST');
}

export async function PUT(request) {
  return handleSave(request, 'PUT');
}
