# etf-dash

[![Update ETF Data & Deploy Pages](https://github.com/hector6872/etf-dash/actions/workflows/update.yml/badge.svg?branch=main)](https://github.com/hector6872/etf-dash/actions/workflows/update.yml)
[![Last Data Update](https://img.shields.io/github/last-commit/hector6872/etf-dash/data?path=data.json&label=data%20updated&color=089981)](https://github.com/hector6872/etf-dash/commits/data/data.json)
[![Live Dashboard](https://img.shields.io/badge/dashboard-live-2962ff)](https://hector6872.github.io/etf-dash/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE.md)

Interactive vanilla HTML, CSS, and JavaScript dashboard (with **Auto / Light / Dark** theme) to compare the daily performance of **70 ETFs** (**36 US** + **34 European UCITS ETFs & Physical ETCs** across major indices, the 11 S&P 500 sectors, and thematic niches), automatically updated every trading day via GitHub Actions and hosted for free on GitHub Pages.

## Screenshots

<p align="center">
  <img src="./docs/v1.0.0-chart.jpg" alt="Interactive normalized return chart with docked tooltip — v1.0.0 with simulated data" width="32%" />
  <img src="./docs/v1.0.0-chart-focus.jpg" alt="Focused chart line with dimmed comparison series — v1.0.0 with simulated data" width="32%" />
  <img src="./docs/v1.0.0-table.jpg" alt="Sortable ETF heatmap table — v1.0.0 with simulated data" width="32%" />
</p>

<p align="center">
  <em>v1.0.0 — Screenshots shown with fake / simulated demo data for illustration purposes.</em>
</p>

## Features

- **Auto / Light / Dark theme** built with `color-scheme` and `light-dark()`, persisted in `localStorage`, synced across tabs, and reflected live in the Chart.js canvas.
- **US / EU / All market switcher** to browse US-domiciled ETFs (USD), European UCITS ETFs & Physical ETCs (EUR/USD), or both together.
- **Favorites:** Star any ETF directly in the table and filter by the `Favorites` category pill (with a live per-market count), persisted in `localStorage` and synced across tabs.
- **Persistent selections** stored in `localStorage` (active ETFs, favorites, market, category, timeframe, streak filters, table view, `Selected only` filter, and table sort order).
- **Normalized interactive chart (Base 0%)** powered by Chart.js with `1W`, `1M`, `3M`, `6M`, `1Y`, and `YTD` timeframes, plus quick actions (`Top 5 Best`, `Top 5 Worst`, `All`, `None`).
- **Line focus, hover highlight & multi-select:** Hover any chart line to highlight it; click a line or active chip to focus it and dim the rest; use `Shift` / `Ctrl` / `Cmd` + click to highlight multiple lines at once; click without a modifier to switch focus to a single line, or click empty chart space / press `Esc` to clear.
- **Non-blocking docked tooltip & crosshair:** Automatically docks to the opposite side of the cursor within the chart bounds so lines stay clickable, and switches to a full-height summary (pinned focused/hovered lines + at least the top 5 and bottom 5 performers) when many ETFs are plotted.
- **Streak filter** (`All` / `Rising ▲` / `Falling ▼`) to surface ETFs with `≥ 2`, `3`, `4`, `5`, or `7` consecutive rising or falling sessions.
- **Selected only filter:** Toggle `Selected only` (with a live selected count) in the table header to restrict the table to ETFs currently plotted on the chart, composable with category, search, and streak filters; automatically turns off when the selection becomes empty.
- **Export menus (chart & table):** Enabled whenever at least one ETF is selected, available next to the timeframe selector (chart) and next to `Selected only` (table) with three actions:
  - **Download screenshot (PNG):** High-DPI (2×) PNG capture of the chart card (legend chips, canvas, and active timeframe) or a clean table containing only the selected ETFs, respecting the active theme.
  - **Download JSON** & **Copy JSON to clipboard:** Exports or copies identical structured JSON — time-series `points: [{ date, returnPct }]` for the active timeframe from the chart, or full performance/momentum metrics for the selected ETFs from the table.
- **External ETF profiles & ISIN:** Each ticker includes an external link icon (`↗`) opening its full fund profile on **Yahoo Finance** (US ETFs) or **justETF** (EU UCITS ETFs & ETCs via ISIN), with the ISIN shown on hover and searchable from the quick search box.
- **Sortable Heatmap table & 52W Range view:** Switch between **Returns** (`1D %`, `1W %`, `1M %`, `3M %`, `6M %`, `1Y %`) and **52W Range** (52-week low/high position bar and `% from 52W High`), alongside current streak, a multi-timeframe **Momentum** regime badge (`Strong Bull` / `Bull` / `Neutral` / `Bear` / `Strong Bear`), and momentum-colored 12-month inline SVG sparklines.
- **Automated daily updates & deployment** Monday–Friday after US market close (`22:30 UTC`) via GitHub Actions and `actions/deploy-pages`.

## Tracked ETFs (70)

| Category | US (36) | EU UCITS / ETC (34) |
| --- | --- | --- |
| **Indices** | `SPY`, `QQQ`, `DIA`, `IWM`, `VTI`, `VT` | `SXR8`, `SXRV`, `SXRU`, `ZPRR`, `SXR4`, `SPYI` |
| **11 Sectors** | `XLK`, `XLF`, `XLV`, `XLY`, `XLP`, `XLI`, `XLE`, `XLB`, `XLU`, `XLRE`, `XLC` | `ZPDT`, `ZPDF`, `ZPDH`, `ZPDD`, `ZPDS`, `ZPDI`, `ZPDE`, `ZPDM`, `ZPDU`, `IQQ7`, `ZPDK` |
| **Tech & Future** | `SMH`, `HACK`, `AIQ`, `QTUM`, `IGV`, `BITQ`, `MAGS` | `VVSM`, `USPY`, `XAIX`, `QUTM`, `WTEJ`, `DAVV`, `MAGS` *(shared)* |
| **Defense & Space** | `ITA`, `UFO`, `JETS` | `DFEN`, `JEDI`, `TRYP` |
| **Energy & Materials** | `URA`, `XOP`, `TAN`, `REMX`, `GLD`, `SLV` | `URNU`, `IS0D`, `S0LR`, `VVMX`, `PPFB`, `PHAG` |
| **Health & Consumer** | `XBI`, `XRT`, `KRE` | `2B70`, `IUS2` |

## Momentum Score

The sortable **Momentum** column classifies each ETF's current trend in the browser (`app.js`) by combining four return horizons (`1M`, `3M`, `6M`, `1Y`) with higher weight on recent performance.

### Formula

Each return is first normalized into `(-1, +1)` with `tanh(ret / scale)` using the same per-timeframe reference scales as the table heatmap, preventing larger `1Y` moves from dominating shorter horizons:

| Horizon | Reference scale | Weight |
| --- | --- | --- |
| `1M %` | `10%` | `35%` |
| `3M %` | `18%` | `30%` |
| `6M %` | `25%` | `20%` |
| `1Y %` | `35%` | `15%` |

```text
score = round(100 × (0.35·tanh(ret1M / 10) + 0.30·tanh(ret3M / 18) + 0.20·tanh(ret6M / 25) + 0.15·tanh(ret1Y / 35)))
```

### Regimes

| Score range | Label | `12M Trend` sparkline color |
| --- | --- | --- |
| `≥ +45` | **Strong Bull** | Green (`--up`) |
| `+15` to `+44` | **Bull** | Green (`--up`) |
| `-14` to `+14` | **Neutral** | Muted (`--muted`) |
| `-44` to `-15` | **Bear** | Red (`--down`) |
| `≤ -45` | **Strong Bear** | Red (`--down`) |

Hovering over any Momentum badge displays the exact numeric score and horizon weights.

## Customization

- **Add or remove ETFs / categories:** Edit `CATEGORIES` and `ETF_DEFINITIONS` in `update_data.py`, then re-run `python update_data.py` to regenerate `data.json`.
- **Default charted ETFs:** On first visit (when no `localStorage` preference exists), the dashboard automatically selects the top 5 best-performing ETFs in the default market (`US`) for the active timeframe (`1Y`).

## Data Format (`data.json`)

```json
{
  "updated_at": "2026-12-20T23:14:26Z",
  "last_trading_date": "2026-12-18",
  "sessions": 252,
  "categories": ["All", "Indices", "11 Sectors", "..."],
  "dates": ["2025-12-19", "..."],
  "etfs": [
    {
      "ticker": "XLK",
      "isin": "US81369Y8030",
      "name": "Technology (SPDR)",
      "category": "11 Sectors",
      "market": "US",
      "currency": "USD",
      "prices": [218.0, "..."],
      "lastPrice": 270.12,
      "ret1D": 0.85,
      "ret1W": 1.94,
      "ret1M": 3.42,
      "ret3M": 8.15,
      "ret6M": 14.60,
      "ret1Y": 23.91,
      "streak": 3
    }
  ]
}
```

## Browser Persistence (`localStorage`)

- `color-scheme`: Stores `"light"` or `"dark"`; removed when set to `Auto` (follows OS preference).
- `etf-dash:prefs:v1`: Stores JSON with `selectedTickers`, `favorites`, `market`, `category`, `timeframe`, `streakDir`, `streakMin`, `tableView`, `selectedOnly`, `sortKey`, and `sortDir`.

## Local Development

```bash
# Start local preview server (default port 8000)
./dev.sh

# Refresh data.json and start local preview server
./dev.sh --update

# Custom port
./dev.sh 3000
```

Open `http://localhost:8000` in your browser. `./dev.sh` automatically creates `.venv` and installs `requirements.txt` if needed when updating `data.json`.

## Deploy to GitHub Pages

1. Push the repository to the `main` branch on GitHub (and make sure `main` is the repository's default branch).
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` deploys the static site (`index.html`, `styles.css`, `app.js`, `favicon.svg`, `.nojekyll`) combined with the latest `data.json` from the orphan `data` branch. Every Monday–Friday at `22:30 UTC`, the workflow refreshes `data.json` on the `data` branch (keeping `main` history clean) and redeploys automatically. You can also trigger **Update ETF Data & Deploy Pages** manually from the **Actions** tab.

## Disclaimer

> **For informational and educational purposes only — not financial, investment, tax, or legal advice.**
>
> Adjusted daily closing prices for US and European UCITS ETFs are updated automatically each trading day after market close. Data is automated and may contain errors, omissions, or inaccuracies. Past performance is not indicative of future results. Always verify data independently and do your own research before making investment decisions.

## License

This project is licensed under the MIT License — see the [LICENSE.md](./LICENSE.md) file for details.
