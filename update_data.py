#!/usr/bin/env python3
"""
Downloads daily adjusted closing prices (last 12 months / ~252 trading sessions)
for US and European (UCITS / ETC) ETFs using yfinance and generates data.json
for the dashboard.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import yfinance as yf

CATEGORIES = [
    "All",
    "Indices",
    "11 Sectors",
    "Tech & Future",
    "Defense & Space",
    "Energy & Materials",
    "Health & Consumer",
]

ETF_DEFINITIONS = [
    # ------------------------------------------------------------------
    # US-domiciled ETFs (35)
    # ------------------------------------------------------------------
    # Major Indices
    {"ticker": "SPY", "name": "S&P 500", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "QQQ", "name": "Nasdaq 100", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "DIA", "name": "Dow Jones 30", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "IWM", "name": "Russell 2000 (Small Cap)", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "VTI", "name": "US Total Market", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "VT", "name": "Total World Stock", "category": "Indices", "market": "US", "currency": "USD"},
    # 11 S&P 500 Sectors
    {"ticker": "XLK", "name": "Technology (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLF", "name": "Financials (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLV", "name": "Health Care (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLY", "name": "Consumer Discretionary", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLP", "name": "Consumer Staples", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLI", "name": "Industrials (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLE", "name": "Energy (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLB", "name": "Materials (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLU", "name": "Utilities (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLRE", "name": "Real Estate (REITs)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLC", "name": "Communication Services", "category": "11 Sectors", "market": "US", "currency": "USD"},
    # Tech & Future
    {"ticker": "SMH", "name": "Semiconductors", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "HACK", "name": "Cybersecurity", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "AIQ", "name": "AI & Big Data", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "QTUM", "name": "Quantum Computing", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "IGV", "name": "Software & Cloud", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "BITQ", "name": "Blockchain & Crypto", "category": "Tech & Future", "market": "US", "currency": "USD"},
    # Defense & Space
    {"ticker": "ITA", "name": "Aerospace & Defense", "category": "Defense & Space", "market": "US", "currency": "USD"},
    {"ticker": "UFO", "name": "Space & Rockets", "category": "Defense & Space", "market": "US", "currency": "USD"},
    {"ticker": "JETS", "name": "Global Airlines", "category": "Defense & Space", "market": "US", "currency": "USD"},
    # Energy & Materials
    {"ticker": "URA", "name": "Uranium & Nuclear", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "XOP", "name": "Oil & Gas Exploration", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "TAN", "name": "Solar Energy", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "REMX", "name": "Rare Earth Metals", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "GLD", "name": "Physical Gold", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "SLV", "name": "Physical Silver", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    # Health & Consumer
    {"ticker": "XBI", "name": "Biotechnology", "category": "Health & Consumer", "market": "US", "currency": "USD"},
    {"ticker": "XRT", "name": "Retail", "category": "Health & Consumer", "market": "US", "currency": "USD"},
    {"ticker": "KRE", "name": "Regional Banks", "category": "Health & Consumer", "market": "US", "currency": "USD"},
    # ------------------------------------------------------------------
    # European UCITS ETFs & Physical ETCs (34)
    # ------------------------------------------------------------------
    # Major Indices
    {"ticker": "SXR8", "symbol": "SXR8.DE", "name": "S&P 500 (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SXRV", "symbol": "SXRV.DE", "name": "Nasdaq 100 (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SXRU", "symbol": "SXRU.DE", "name": "Dow Jones 30 (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPRR", "symbol": "ZPRR.DE", "name": "Russell 2000 Small Cap (SPDR UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SXR4", "symbol": "SXR4.DE", "name": "MSCI USA (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SPYI", "symbol": "SPYI.DE", "name": "MSCI ACWI IMI World (SPDR UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    # 11 S&P 500 Sectors
    {"ticker": "ZPDT", "symbol": "ZPDT.DE", "name": "US Technology (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDF", "symbol": "ZPDF.DE", "name": "US Financials (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDH", "symbol": "ZPDH.DE", "name": "US Health Care (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDD", "symbol": "ZPDD.DE", "name": "US Consumer Discretionary (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDS", "symbol": "ZPDS.DE", "name": "US Consumer Staples (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDI", "symbol": "ZPDI.DE", "name": "US Industrials (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDE", "symbol": "ZPDE.DE", "name": "US Energy (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDM", "symbol": "ZPDM.DE", "name": "US Materials (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDU", "symbol": "ZPDU.DE", "name": "US Utilities (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "IQQ7", "symbol": "IQQ7.DE", "name": "US Property Yield / REITs (iShares UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDK", "symbol": "ZPDK.DE", "name": "US Comm. Services (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    # Tech & Future
    {"ticker": "VVSM", "symbol": "VVSM.DE", "name": "Semiconductors (VanEck UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "USPY", "symbol": "USPY.DE", "name": "Cybersecurity (L&G UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "XAIX", "symbol": "XAIX.DE", "name": "AI & Big Data (Xtrackers UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "QUTM", "symbol": "QUTM.DE", "name": "Quantum Computing (VanEck UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "WTEJ", "symbol": "WTEJ.DE", "name": "Cloud Computing (WisdomTree UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "DAVV", "symbol": "DAVV.DE", "name": "Crypto & Blockchain (VanEck UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    # Defense & Space
    {"ticker": "DFEN", "symbol": "DFEN.DE", "name": "Global Defense (VanEck UCITS)", "category": "Defense & Space", "market": "EU", "currency": "EUR"},
    {"ticker": "JEDI", "symbol": "JEDI.DE", "name": "Space Innovators (VanEck UCITS)", "category": "Defense & Space", "market": "EU", "currency": "EUR"},
    {"ticker": "TRYP", "symbol": "TRYP.L", "name": "Global Travel & Airlines (HANetf UCITS)", "category": "Defense & Space", "market": "EU", "currency": "USD"},
    # Energy & Materials
    {"ticker": "URNU", "symbol": "URNU.DE", "name": "Uranium & Nuclear (Global X UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "IS0D", "symbol": "IS0D.DE", "name": "Oil & Gas Exploration (iShares UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "S0LR", "symbol": "S0LR.DE", "name": "Solar Energy (Invesco UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "VVMX", "symbol": "VVMX.DE", "name": "Rare Earth Metals (VanEck UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "PPFB", "symbol": "PPFB.DE", "name": "Physical Gold (iShares ETC)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "PHAG", "symbol": "PHAG.AS", "name": "Physical Silver (WisdomTree ETC)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    # Health & Consumer
    {"ticker": "2B70", "symbol": "2B70.DE", "name": "US Biotechnology (iShares UCITS)", "category": "Health & Consumer", "market": "EU", "currency": "EUR"},
    {"ticker": "IUS2", "symbol": "IUS2.DE", "name": "US Banks (iShares UCITS)", "category": "Health & Consumer", "market": "EU", "currency": "EUR"},
]

TRADING_DAYS_TARGET = 252
OUTPUT_PATH = Path(__file__).resolve().parent / "data.json"


def compute_streak(prices: list[float]) -> int:
    """Compute the current consecutive streak (+N up days, -N down days)."""
    streak = 0
    for i in range(len(prices) - 1, 0, -1):
        diff = prices[i] - prices[i - 1]
        if streak == 0:
            if diff > 0:
                streak = 1
            elif diff < 0:
                streak = -1
            else:
                break
        elif streak > 0 and diff > 0:
            streak += 1
        elif streak < 0 and diff < 0:
            streak -= 1
        else:
            break
    return streak


def fetch_close_prices(tickers: list[str]) -> pd.DataFrame:
    """Download adjusted daily closing prices (~13 months to guarantee 252 sessions)."""
    raw = yf.download(
        tickers=tickers,
        period="13mo",
        interval="1d",
        auto_adjust=True,
        progress=False,
        threads=True,
    )

    if raw.empty:
        raise RuntimeError("yfinance returned no data.")

    if isinstance(raw.columns, pd.MultiIndex):
        close = raw["Close"]
    else:
        close = raw[["Close"]].rename(columns={"Close": tickers[0]})

    close.index = pd.to_datetime(close.index).tz_localize(None)
    close = close.dropna(how="all").sort_index()

    if len(close) > TRADING_DAYS_TARGET:
        close = close.iloc[-TRADING_DAYS_TARGET:]

    return close


def main() -> int:
    symbols = [d.get("symbol", d["ticker"]) for d in ETF_DEFINITIONS]
    print(f"Downloading {len(symbols)} US & EU ETFs from Yahoo Finance...")

    close_df = fetch_close_prices(symbols)
    dates = [d.strftime("%Y-%m-%d") for d in close_df.index]

    etfs_out = []
    skipped = []

    for meta in ETF_DEFINITIONS:
        ticker = meta["ticker"]
        symbol = meta.get("symbol", ticker)
        if symbol not in close_df.columns:
            skipped.append(symbol)
            continue

        raw_series = close_df[symbol].dropna()
        if len(raw_series) < 2:
            skipped.append(symbol)
            continue

        series = close_df[symbol].ffill().bfill()
        if series.isna().any() or len(series) < 2:
            skipped.append(symbol)
            continue

        prices = [round(float(v), 2) for v in series.tolist()]
        actual_prices = [round(float(v), 2) for v in raw_series.tolist()]
        last_price = actual_prices[-1]
        prev_price = actual_prices[-2]
        price_1w = prices[max(0, len(prices) - 6)]
        price_1m = prices[max(0, len(prices) - 22)]
        price_3m = prices[max(0, len(prices) - 63)]
        price_6m = prices[max(0, len(prices) - 126)]
        price_1y = prices[0]

        ret_1d = round(((last_price / prev_price) - 1) * 100, 2)
        ret_1w = round(((last_price / price_1w) - 1) * 100, 2)
        ret_1m = round(((last_price / price_1m) - 1) * 100, 2)
        ret_3m = round(((last_price / price_3m) - 1) * 100, 2)
        ret_6m = round(((last_price / price_6m) - 1) * 100, 2)
        ret_1y = round(((last_price / price_1y) - 1) * 100, 2)
        streak = compute_streak(actual_prices)

        etfs_out.append(
            {
                "ticker": ticker,
                "name": meta["name"],
                "category": meta["category"],
                "market": meta["market"],
                "currency": meta["currency"],
                "prices": prices,
                "lastPrice": last_price,
                "ret1D": ret_1d,
                "ret1W": ret_1w,
                "ret1M": ret_1m,
                "ret3M": ret_3m,
                "ret6M": ret_6m,
                "ret1Y": ret_1y,
                "streak": streak,
            }
        )

    if not etfs_out:
        print("Error: no valid ETF data could be retrieved.", file=sys.stderr)
        return 1

    payload = {
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "last_trading_date": dates[-1],
        "sessions": len(dates),
        "categories": CATEGORIES,
        "etfs": etfs_out,
        "dates": dates,
    }

    OUTPUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    print(f"Saved {OUTPUT_PATH.name} with {len(etfs_out)} ETFs and {len(dates)} sessions (latest: {dates[-1]}).")
    if skipped:
        print(f"Warning: skipped tickers due to missing data: {', '.join(skipped)}", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
