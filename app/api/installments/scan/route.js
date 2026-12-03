import { NextResponse } from 'next/server';

export async function POST(request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: 'GEMINI_API_KEY belum diatur di server (.env / Vercel).' },
      { status: 503 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { fileBase64: rawFile, model = 'gemini-flash-latest' } = body;
    if (!rawFile) {
      return NextResponse.json({ ok: false, error: 'File PDF atau foto simulasi kosong.' }, { status: 400 });
    }

    const mimeMatch = String(rawFile).match(/^data:((?:image\/[a-zA-Z0-9.+-]+)|application\/pdf);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const base64Data = String(rawFile).replace(/^data:[^;]+;base64,/, '');
    const defaultStartMonth = new Date().toISOString().slice(0, 7);

    const prompt = `Kamu adalah analis kredit & KPR perbankan Indonesia. Baca file simulasi cicilan / tabel angsuran / kontrak dari bank atau leasing ini (PDF atau foto) dan ekstrak ke JSON valid dengan struktur persis berikut:
{
  "name": "nama cicilan singkat (misal: KPR Rumah BCA, Cicilan Mobil Avanza, SPayLater)",
  "lender": "nama bank / leasing / paylater (misal: BCA, Mandiri, BNI, BRI, FIF, ACC, Kredivo)",
  "principal": 0,
  "monthlyAmount": 0,
  "totalTenor": 12,
  "startMonth": "${defaultStartMonth}",
  "dueDay": 25,
  "hasFloating": false,
  "fixedMonths": 0,
  "fixedRatePct": 0,
  "floatingRatePct": 0,
  "floatingMonthlyAmount": 0,
  "note": "ringkasan singkat skema bunga / cicilan"
}
Aturan penting:
- principal, monthlyAmount, floatingMonthlyAmount wajib angka bulat Rupiah >= 0 tanpa titik/koma.
- totalTenor dan fixedMonths wajib dalam satuan BULAN (contoh: tenor 15 tahun = 180, fixed 3 tahun = 36).
- fixedRatePct dan floatingRatePct berupa angka persen per tahun (contoh: 4.5, 11.5). Jika tidak ada floating, isi hasFloating: false.
- Jika simulasi bank mencantumkan estimasi angsuran saat masa floating (misal "Angsuran Floating: Rp 8.950.000"), isi ke floatingMonthlyAmount. Jika tidak tercantum, isi 0.
- startMonth berformat YYYY-MM (gunakan ${defaultStartMonth} jika tidak tertulis di dokumen).`;

    const candidates = [
      model,
      'gemini-flash-latest',
      'gemini-2.5-flash',
      'gemini-flash-lite-latest',
      'gemini-2.0-flash',
    ].filter((v, i, arr) => v && arr.indexOf(v) === i);

    let parsed = null;
    let lastStatus = 500;
    let lastErrText = '';
    for (const m of candidates) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const gemRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      });

      if (!gemRes.ok) {
        lastStatus = gemRes.status;
        lastErrText = await gemRes.text().catch(() => '');
        if (![404, 429, 500, 502, 503, 504].includes(gemRes.status)) break;
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }

      const json = await gemRes.json().catch(() => null);
      const parts = json?.candidates?.[0]?.content?.parts || [];
      const rawText = parts.map((p) => p?.text || '').join('').trim();
      const cleaned = rawText.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      try {
        parsed = JSON.parse(cleaned);
        break;
      } catch {
        lastErrText = 'Format JSON dari AI tidak valid.';
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json(
        { ok: false, error: `Gagal membaca dokumen simulasi (${lastStatus}). ${lastErrText.slice(0, 140)}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      extracted: {
        name: String(parsed.name || '').trim(),
        lender: String(parsed.lender || '').trim(),
        principal: Math.max(0, Math.round(Number(parsed.principal) || 0)),
        monthlyAmount: Math.max(0, Math.round(Number(parsed.monthlyAmount) || 0)),
        totalTenor: Math.max(1, parseInt(parsed.totalTenor, 10) || 12),
        startMonth: /^\d{4}-\d{2}$/.test(String(parsed.startMonth || '')) ? String(parsed.startMonth) : defaultStartMonth,
        dueDay: Math.min(31, Math.max(1, parseInt(parsed.dueDay, 10) || 25)),
        hasFloating: Boolean(parsed.hasFloating),
        fixedMonths: Math.max(0, parseInt(parsed.fixedMonths, 10) || 0),
        fixedRatePct: Math.max(0, Number(parsed.fixedRatePct) || 0),
        floatingRatePct: Math.max(0, Number(parsed.floatingRatePct) || 0),
        floatingMonthlyAmount: Math.max(0, Math.round(Number(parsed.floatingMonthlyAmount) || 0)),
        note: String(parsed.note || '').trim(),
      },
    });
  } catch (err) {
    console.error('[installments/scan POST] Error:', err);
    return NextResponse.json({ ok: false, error: 'Gagal memproses file simulasi.' }, { status: 500 });
  }
}
