import { NextResponse } from 'next/server';

async function fetchYahooLastPrice(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CatatStruk/2.0)',
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const meta = json?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (!Number.isFinite(price) || price <= 0) return null;
    return {
      price,
      currency: String(meta?.currency || 'USD').toUpperCase(),
      symbol: String(meta?.symbol || symbol),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const type = String(searchParams.get('type') || 'stock').toLowerCase();
  const rawSymbol = String(searchParams.get('symbol') || '').trim().toUpperCase();

  try {
    if (type === 'bitcoin') {
      // Try Yahoo BTC-IDR directly first, then BTC-USD * USDIDR=X, then CoinGecko public API
      let idrPerBtc = 0;
      let source = 'Yahoo Finance Live (BTC/IDR)';
      const btcIdr = await fetchYahooLastPrice('BTC-IDR');
      if (btcIdr?.price > 0) {
        idrPerBtc = Math.round(btcIdr.price);
      } else {
        const [btcUsd, fxQuote] = await Promise.all([
          fetchYahooLastPrice('BTC-USD'),
          fetchYahooLastPrice('USDIDR=X'),
        ]);
        if (btcUsd?.price > 0 && fxQuote?.price > 0) {
          idrPerBtc = Math.round(btcUsd.price * fxQuote.price);
          source = 'Yahoo Finance Spot (BTC-USD × USD/IDR)';
        }
      }

      if (!(idrPerBtc > 0)) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const cgRes = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=idr', {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          });
          clearTimeout(timer);
          if (cgRes.ok) {
            const cgJson = await cgRes.json().catch(() => null);
            const val = Number(cgJson?.bitcoin?.idr);
            if (Number.isFinite(val) && val > 0) {
              idrPerBtc = Math.round(val);
              source = 'CoinGecko Live (BTC/IDR)';
            }
          }
        } catch { }
      }

      if (!(idrPerBtc > 0)) {
        return NextResponse.json({
          ok: false,
          fallbackManual: true,
          error: 'Harga Bitcoin live tidak tersedia saat ini. Silakan input harga manual per BTC.',
        });
      }

      return NextResponse.json({
        ok: true,
        type: 'bitcoin',
        symbol: 'BTC/IDR',
        unit: 'BTC',
        price: idrPerBtc,
        currency: 'IDR',
        source,
      });
    }

    if (type === 'gold') {
      const [goldQuote, fxQuote] = await Promise.all([
        fetchYahooLastPrice('GC=F'),
        fetchYahooLastPrice('USDIDR=X'),
      ]);
      if (!goldQuote || !fxQuote) {
        return NextResponse.json({
          ok: false,
          fallbackManual: true,
          error: 'Harga emas live tidak tersedia saat ini. Silakan input harga manual per gram.',
        });
      }
      // 1 troy ounce = 31.1034768 grams
      const idrPerGram = Math.round((goldQuote.price / 31.1034768) * fxQuote.price);
      return NextResponse.json({
        ok: true,
        type: 'gold',
        symbol: 'XAU/IDR',
        unit: 'gram',
        price: idrPerGram,
        currency: 'IDR',
        source: 'Yahoo Finance Spot (GC=F × USD/IDR)',
      });
    }

    if (type === 'stock') {
      if (!rawSymbol) {
        return NextResponse.json({ ok: false, fallbackManual: true, error: 'Masukkan kode ticker saham (cth: BBCA).' }, { status: 400 });
      }
      // Auto-try IDX suffix .JK for standard 4-letter Indonesian tickers
      const candidate = rawSymbol.includes('.') ? rawSymbol : (/^[A-Z]{4}$/.test(rawSymbol) ? `${rawSymbol}.JK` : rawSymbol);
      let quote = await fetchYahooLastPrice(candidate);
      if (!quote && candidate !== rawSymbol) {
        quote = await fetchYahooLastPrice(rawSymbol);
      }
      if (!quote) {
        return NextResponse.json({
          ok: false,
          fallbackManual: true,
          error: `Harga saham ${rawSymbol} gagal diambil dari API publik. Silakan input harga manual.`,
        });
      }

      let priceIdr = quote.price;
      if (quote.currency === 'USD') {
        const fx = await fetchYahooLastPrice('USDIDR=X');
        if (fx?.price) {
          priceIdr = Math.round(quote.price * fx.price);
        }
      } else {
        priceIdr = Math.round(quote.price);
      }

      return NextResponse.json({
        ok: true,
        type: 'stock',
        symbol: quote.symbol,
        unit: quote.symbol.endsWith('.JK') ? 'lembar' : 'share',
        price: priceIdr,
        rawPrice: quote.price,
        rawCurrency: quote.currency,
        currency: 'IDR',
        source: 'Yahoo Finance Live',
      });
    }

    return NextResponse.json({
      ok: false,
      fallbackManual: true,
      error: 'Jenis aset ini menggunakan input harga manual.',
    });
  } catch {
    return NextResponse.json({
      ok: false,
      fallbackManual: true,
      error: 'Gagal mengambil harga live. Gunakan input manual.',
    });
  }
}
