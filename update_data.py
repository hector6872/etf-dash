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
    # US-domiciled ETFs (36)
    # ------------------------------------------------------------------
    # Major Indices
    {"ticker": "SPY", "isin": "US78462F1030", "name": "S&P 500", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "QQQ", "isin": "US46090E1038", "name": "Nasdaq 100", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "DIA", "isin": "US78467X1090", "name": "Dow Jones 30", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "IWM", "isin": "US4642876555", "name": "Russell 2000 (Small Cap)", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "VTI", "isin": "US9229087690", "name": "US Total Market", "category": "Indices", "market": "US", "currency": "USD"},
    {"ticker": "VT", "isin": "US9220427424", "name": "Total World Stock", "category": "Indices", "market": "US", "currency": "USD"},
    # 11 S&P 500 Sectors
    {"ticker": "XLK", "isin": "US81369Y8030", "name": "Technology (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLF", "isin": "US81369Y6059", "name": "Financials (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLV", "isin": "US81369Y2090", "name": "Health Care (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLY", "isin": "US81369Y4070", "name": "Consumer Discretionary", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLP", "isin": "US81369Y3080", "name": "Consumer Staples", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLI", "isin": "US81369Y7040", "name": "Industrials (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLE", "isin": "US81369Y5069", "name": "Energy (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLB", "isin": "US81369Y1001", "name": "Materials (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLU", "isin": "US81369Y8865", "name": "Utilities (SPDR)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLRE", "isin": "US81369Y8600", "name": "Real Estate (REITs)", "category": "11 Sectors", "market": "US", "currency": "USD"},
    {"ticker": "XLC", "isin": "US81369Y8527", "name": "Communication Services", "category": "11 Sectors", "market": "US", "currency": "USD"},
    # Tech & Future
    {"ticker": "SMH", "isin": "US92189F6768", "name": "Semiconductors", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "HACK", "isin": "US0321086649", "name": "Cybersecurity", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "AIQ", "isin": "US37954Y6326", "name": "AI & Big Data", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "QTUM", "isin": "US26922A4206", "name": "Quantum Computing", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "IGV", "isin": "US4642875151", "name": "Software & Cloud", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "BITQ", "isin": "US09175C1036", "name": "Blockchain & Crypto", "category": "Tech & Future", "market": "US", "currency": "USD"},
    {"ticker": "MAGS", "isin": "US53656G4982", "name": "Magnificent Seven", "category": "Tech & Future", "market": "US", "markets": ["US", "EU"], "currency": "USD"},
    # Defense & Space
    {"ticker": "ITA", "isin": "US4642887602", "name": "Aerospace & Defense", "category": "Defense & Space", "market": "US", "currency": "USD"},
    {"ticker": "UFO", "isin": "US74280R2058", "name": "Space & Rockets", "category": "Defense & Space", "market": "US", "currency": "USD"},
    {"ticker": "JETS", "isin": "US26922A8421", "name": "Global Airlines", "category": "Defense & Space", "market": "US", "currency": "USD"},
    # Energy & Materials
    {"ticker": "URA", "isin": "US37954Y8710", "name": "Uranium & Nuclear", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "XOP", "isin": "US78468R5569", "name": "Oil & Gas Exploration", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "TAN", "isin": "US46138G7060", "name": "Solar Energy", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "REMX", "isin": "US92189H8051", "name": "Rare Earth Metals", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "GLD", "isin": "US78463V1070", "name": "Physical Gold", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    {"ticker": "SLV", "isin": "US46428Q1094", "name": "Physical Silver", "category": "Energy & Materials", "market": "US", "currency": "USD"},
    # Health & Consumer
    {"ticker": "XBI", "isin": "US78464A8707", "name": "Biotechnology", "category": "Health & Consumer", "market": "US", "currency": "USD"},
    {"ticker": "XRT", "isin": "US78464A7147", "name": "Retail", "category": "Health & Consumer", "market": "US", "currency": "USD"},
    {"ticker": "KRE", "isin": "US78464A6982", "name": "Regional Banks", "category": "Health & Consumer", "market": "US", "currency": "USD"},
    # ------------------------------------------------------------------
    # European UCITS ETFs & Physical ETCs (34)
    # ------------------------------------------------------------------
    # Major Indices
    {"ticker": "SXR8", "symbol": "SXR8.DE", "isin": "IE00B5BMR087", "name": "S&P 500 (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SXRV", "symbol": "SXRV.DE", "isin": "IE00B53SZB19", "name": "Nasdaq 100 (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SXRU", "symbol": "SXRU.DE", "isin": "IE00B53L4350", "name": "Dow Jones 30 (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPRR", "symbol": "ZPRR.DE", "isin": "IE00BJ38QD84", "name": "Russell 2000 Small Cap (SPDR UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SXR4", "symbol": "SXR4.DE", "isin": "IE00B52SFT06", "name": "MSCI USA (iShares UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    {"ticker": "SPYI", "symbol": "SPYI.DE", "isin": "IE00B3YLTY66", "name": "MSCI ACWI IMI World (SPDR UCITS)", "category": "Indices", "market": "EU", "currency": "EUR"},
    # 11 S&P 500 Sectors
    {"ticker": "ZPDT", "symbol": "ZPDT.DE", "isin": "IE00BWBXM948", "name": "US Technology (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDF", "symbol": "ZPDF.DE", "isin": "IE00BWBXM500", "name": "US Financials (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDH", "symbol": "ZPDH.DE", "isin": "IE00BWBXM617", "name": "US Health Care (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDD", "symbol": "ZPDD.DE", "isin": "IE00BWBXM278", "name": "US Consumer Discretionary (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDS", "symbol": "ZPDS.DE", "isin": "IE00BWBXM385", "name": "US Consumer Staples (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDI", "symbol": "ZPDI.DE", "isin": "IE00BWBXM724", "name": "US Industrials (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDE", "symbol": "ZPDE.DE", "isin": "IE00BWBXM492", "name": "US Energy (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDM", "symbol": "ZPDM.DE", "isin": "IE00BWBXM831", "name": "US Materials (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDU", "symbol": "ZPDU.DE", "isin": "IE00BWBXMB69", "name": "US Utilities (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "IQQ7", "symbol": "IQQ7.DE", "isin": "IE00B1FZSF77", "name": "US Property Yield / REITs (iShares UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    {"ticker": "ZPDK", "symbol": "ZPDK.DE", "isin": "IE00BFWFPX50", "name": "US Comm. Services (SPDR UCITS)", "category": "11 Sectors", "market": "EU", "currency": "EUR"},
    # Tech & Future
    {"ticker": "VVSM", "symbol": "VVSM.DE", "isin": "IE00BMC38736", "name": "Semiconductors (VanEck UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "USPY", "symbol": "USPY.DE", "isin": "IE00BYPLS672", "name": "Cybersecurity (L&G UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "XAIX", "symbol": "XAIX.DE", "isin": "IE00BGV5VN51", "name": "AI & Big Data (Xtrackers UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "QUTM", "symbol": "QUTM.DE", "isin": "IE0007Y8Y157", "name": "Quantum Computing (VanEck UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "WTEJ", "symbol": "WTEJ.DE", "isin": "IE00BJGWQN72", "name": "Cloud Computing (WisdomTree UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    {"ticker": "DAVV", "symbol": "DAVV.DE", "isin": "IE00BMDKNW35", "name": "Crypto & Blockchain (VanEck UCITS)", "category": "Tech & Future", "market": "EU", "currency": "EUR"},
    # Defense & Space
    {"ticker": "DFEN", "symbol": "DFEN.DE", "isin": "IE000YYE6WK5", "name": "Global Defense (VanEck UCITS)", "category": "Defense & Space", "market": "EU", "currency": "EUR"},
    {"ticker": "JEDI", "symbol": "JEDI.DE", "isin": "IE000YU9K6K2", "name": "Space Innovators (VanEck UCITS)", "category": "Defense & Space", "market": "EU", "currency": "EUR"},
    {"ticker": "TRYP", "symbol": "TRYP.L", "isin": "IE00BMFNW783", "name": "Global Travel & Airlines (HANetf UCITS)", "category": "Defense & Space", "market": "EU", "currency": "USD"},
    # Energy & Materials
    {"ticker": "URNU", "symbol": "URNU.DE", "isin": "IE000NDWFGA5", "name": "Uranium & Nuclear (Global X UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "IS0D", "symbol": "IS0D.DE", "isin": "IE00B6R51Z18", "name": "Oil & Gas Exploration (iShares UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "S0LR", "symbol": "S0LR.DE", "isin": "IE00BM8QRZ79", "name": "Solar Energy (Invesco UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "VVMX", "symbol": "VVMX.DE", "isin": "IE0002PG6CA6", "name": "Rare Earth Metals (VanEck UCITS)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "PPFB", "symbol": "PPFB.DE", "isin": "IE00B4ND3602", "name": "Physical Gold (iShares ETC)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    {"ticker": "PHAG", "symbol": "PHAG.AS", "isin": "JE00B1VS3333", "name": "Physical Silver (WisdomTree ETC)", "category": "Energy & Materials", "market": "EU", "currency": "EUR"},
    # Health & Consumer
    {"ticker": "2B70", "symbol": "2B70.DE", "isin": "IE00BYXG2H39", "name": "US Biotechnology (iShares UCITS)", "category": "Health & Consumer", "market": "EU", "currency": "EUR"},
    {"ticker": "IUS2", "symbol": "IUS2.DE", "isin": "IE00BD3V0B10", "name": "US Banks (iShares UCITS)", "category": "Health & Consumer", "market": "EU", "currency": "EUR"},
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

        entry = {
            "ticker": ticker,
            "isin": meta["isin"],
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
        if "markets" in meta:
            entry["markets"] = meta["markets"]
        etfs_out.append(entry)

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
