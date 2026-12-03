import { NextResponse } from 'next/server';
import { listUserInstallments, replaceUserInstallments } from '@/lib/server/installments-service';

export async function GET(request) {
  try {
    const username = request.headers.get('x-auth-user');
    if (!username) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const installments = await listUserInstallments(username);
    return NextResponse.json({ ok: true, installments });
  } catch (err) {
    console.error('[installments GET] Error:', err);
    return NextResponse.json({ ok: false, error: 'Gagal memuat catatan cicilan' }, { status: 500 });
  }
}

async function handleSave(request, method) {
  try {
    const username = request.headers.get('x-auth-user');
    if (!username) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json().catch(() => ({}));
    const installments = await replaceUserInstallments(username, body?.installments);
    return NextResponse.json({ ok: true, installments });
  } catch (err) {
    console.error(`[installments ${method}] Error:`, err);
    return NextResponse.json({ ok: false, error: 'Gagal menyimpan catatan cicilan' }, { status: 500 });
  }
}

export async function POST(request) {
  return handleSave(request, 'POST');
}

export async function PUT(request) {
  return handleSave(request, 'PUT');
}
