#!/usr/bin/env python3
"""
Downloads daily adjusted closing prices (last 12 months / ~252 trading sessions)
for US ETFs using yfinance and generates data.json for the dashboard.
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
    # Major Indices
    {"ticker": "SPY", "name": "S&P 500", "category": "Indices"},
    {"ticker": "QQQ", "name": "Nasdaq 100", "category": "Indices"},
    {"ticker": "DIA", "name": "Dow Jones 30", "category": "Indices"},
    {"ticker": "IWM", "name": "Russell 2000 (Small Cap)", "category": "Indices"},
    {"ticker": "VTI", "name": "US Total Market", "category": "Indices"},
    {"ticker": "VT", "name": "Total World Stock", "category": "Indices"},
    # 11 S&P 500 Sectors
    {"ticker": "XLK", "name": "Technology (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLF", "name": "Financials (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLV", "name": "Health Care (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLY", "name": "Consumer Discretionary", "category": "11 Sectors"},
    {"ticker": "XLP", "name": "Consumer Staples", "category": "11 Sectors"},
    {"ticker": "XLI", "name": "Industrials (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLE", "name": "Energy (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLB", "name": "Materials (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLU", "name": "Utilities (SPDR)", "category": "11 Sectors"},
    {"ticker": "XLRE", "name": "Real Estate (REITs)", "category": "11 Sectors"},
    {"ticker": "XLC", "name": "Communication Services", "category": "11 Sectors"},
    # Tech & Future
    {"ticker": "SMH", "name": "Semiconductors", "category": "Tech & Future"},
    {"ticker": "HACK", "name": "Cybersecurity", "category": "Tech & Future"},
    {"ticker": "AIQ", "name": "AI & Big Data", "category": "Tech & Future"},
    {"ticker": "QTUM", "name": "Quantum Computing", "category": "Tech & Future"},
    {"ticker": "IGV", "name": "Software & Cloud", "category": "Tech & Future"},
    {"ticker": "BITQ", "name": "Blockchain & Crypto", "category": "Tech & Future"},
    # Defense & Space
    {"ticker": "ITA", "name": "Aerospace & Defense", "category": "Defense & Space"},
    {"ticker": "UFO", "name": "Space & Rockets", "category": "Defense & Space"},
    {"ticker": "JETS", "name": "Global Airlines", "category": "Defense & Space"},
    # Energy & Materials
    {"ticker": "URA", "name": "Uranium & Nuclear", "category": "Energy & Materials"},
    {"ticker": "XOP", "name": "Oil & Gas Exploration", "category": "Energy & Materials"},
    {"ticker": "TAN", "name": "Solar Energy", "category": "Energy & Materials"},
    {"ticker": "REMX", "name": "Rare Earth Metals", "category": "Energy & Materials"},
    {"ticker": "GLD", "name": "Physical Gold", "category": "Energy & Materials"},
    {"ticker": "SLV", "name": "Physical Silver", "category": "Energy & Materials"},
    # Health & Consumer
    {"ticker": "XBI", "name": "Biotechnology", "category": "Health & Consumer"},
    {"ticker": "XRT", "name": "Retail", "category": "Health & Consumer"},
    {"ticker": "KRE", "name": "Regional Banks", "category": "Health & Consumer"},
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
    tickers = [d["ticker"] for d in ETF_DEFINITIONS]
    print(f"Downloading {len(tickers)} US ETFs from Yahoo Finance...")

    close_df = fetch_close_prices(tickers)
    dates = [d.strftime("%Y-%m-%d") for d in close_df.index]

    etfs_out = []
    skipped = []

    for meta in ETF_DEFINITIONS:
        ticker = meta["ticker"]
        if ticker not in close_df.columns:
            skipped.append(ticker)
            continue

        series = close_df[ticker].ffill().bfill()
        if series.isna().any() or len(series) < 2:
            skipped.append(ticker)
            continue

        prices = [round(float(v), 2) for v in series.tolist()]
        last_price = prices[-1]
        prev_price = prices[-2]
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
        streak = compute_streak(prices)

        etfs_out.append(
            {
                "ticker": ticker,
                "name": meta["name"],
                "category": meta["category"],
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
