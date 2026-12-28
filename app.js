(() => {
    "use strict";

    const THEME_KEY = "color-scheme";
    const PREFS_KEY = "etf-dash:prefs:v1";
    const FAVORITES_CATEGORY = "Favorites";
    const VALID_TIMEFRAMES = new Set(["1W", "1M", "3M", "6M", "YTD", "1Y"]);
    const VALID_MARKETS = new Set(["US", "EU", "ALL"]);
    const VALID_STREAK_DIRS = new Set(["all", "up", "down"]);
    const VALID_STREAK_MINS = new Set([2, 3, 4, 5, 7]);
    const VALID_TABLE_VIEWS = new Set(["returns", "range52w"]);
    const RETURNS_SORT_KEYS = new Set(["ret1D", "ret1W", "ret1M", "ret3M", "ret6M", "ret1Y"]);
    const RANGE52W_SORT_KEYS = new Set(["range52wPos", "fromHigh52w"]);
    const VALID_SORT_KEYS = new Set(["ticker", "name", "category", "lastPrice", "ret1D", "ret1W", "ret1M", "ret3M", "ret6M", "ret1Y", "range52wPos", "fromHigh52w", "streak", "momentum"]);
    const DARK_MQL = window.matchMedia("(prefers-color-scheme: dark)");

    const LINE_COLORS = [
        "#2962ff", // cobalt blue
        "#f97316", // vivid orange
        "#089981", // emerald teal
        "#e11d48", // crimson
        "#a855f7", // purple
        "#0891b2", // cyan
        "#ca8a04", // ochre gold
        "#ec4899", // magenta pink
        "#65a30d", // olive lime
        "#6366f1", // indigo
        "#b45309", // burnt sienna
        "#64748b"  // slate
    ];

    const COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

    let CATEGORIES = ["All"];
    let TRADING_DATES = [];
    let DATA_LAST_TRADING_DATE = "";
    let ETF_DATA = [];
    const ETF_MAP = new Map();
    const ROW_MAP = new Map();
    const TICKER_COLOR_SLOTS = new Map();

    const state = {
        theme: "auto", // 'auto' | 'light' | 'dark'
        market: "US", // 'US' | 'EU' | 'ALL'
        category: "All",
        timeframe: "1Y",
        search: "",
        streakDir: "all", // 'all' | 'up' | 'down'
        streakMin: 2,
        tableView: "returns", // 'returns' | 'range52w'
        selectedOnly: false,
        selectedTickers: new Set(),
        favorites: new Set(),
        highlightedTickers: new Set(),
        hoveredTicker: null,
        sortKey: "ret1Y",
        sortDir: "descending" // 'ascending' | 'descending'
    };

    let chartInstance = null;

    /* ======================================================================
       Theme (auto / light / dark)
       ====================================================================== */

    function getStoredTheme() {
        try {
            const saved = localStorage.getItem(THEME_KEY);
            if (saved === "light" || saved === "dark") return saved;
        } catch {
            // Storage blocked; fall back to system
        }
        return "auto";
    }

    function getEffectiveScheme() {
        if (state.theme === "light" || state.theme === "dark") return state.theme;
        return DARK_MQL.matches ? "dark" : "light";
    }

    function applyTheme(theme, { persist = true } = {}) {
        state.theme = theme === "light" || theme === "dark" ? theme : "auto";

        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
            meta.content = state.theme === "auto" ? "light dark" : state.theme;
        }

        if (persist) {
            try {
                if (state.theme === "auto") {
                    localStorage.removeItem(THEME_KEY);
                } else {
                    localStorage.setItem(THEME_KEY, state.theme);
                }
            } catch {
                // Ignore storage errors
            }
        }

        updateThemeButtons();
        syncChartTheme();
    }

    function updateThemeButtons() {
        const autoHint = DARK_MQL.matches ? "dark" : "light";
        document.querySelectorAll(".theme-btn").forEach(btn => {
            const active = btn.dataset.theme === state.theme;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", String(active));
            if (btn.dataset.theme === "auto") {
                btn.title = `Auto (system: ${autoHint})`;
            }
        });
    }

    function hexWithAlpha(hex, alpha) {
        const clean = hex.replace("#", "");
        const num = parseInt(clean, 16);
        const r = (num >> 16) & 255;
        const g = (num >> 8) & 255;
        const b = num & 255;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function getChartPalette() {
        const isDark = getEffectiveScheme() === "dark";
        return {
            gridColor: isDark ? "rgba(42, 46, 57, 0.35)" : "rgba(148, 163, 184, 0.25)",
            zeroLineColor: isDark ? "rgba(255, 255, 255, 0.35)" : "rgba(15, 23, 42, 0.35)",
            crosshairColor: isDark ? "rgba(209, 212, 220, 0.28)" : "rgba(15, 23, 42, 0.22)",
            tickColor: isDark ? "#9499a8" : "#64748b"
        };
    }

    function applyDatasetHighlight(dataset, baseColor) {
        const hasHighlight = state.highlightedTickers.size > 0;
        const isHighlighted = state.highlightedTickers.has(dataset.label);
        const isHovered = state.hoveredTicker === dataset.label;
        const isDark = getEffectiveScheme() === "dark";
        if (isHovered) {
            dataset.borderColor = baseColor;
            dataset.backgroundColor = baseColor;
            dataset.borderWidth = isHighlighted ? 3.5 : 3;
            dataset.pointHoverRadius = 5.5;
            dataset.order = -2;
        } else if (!hasHighlight) {
            dataset.borderColor = baseColor;
            dataset.backgroundColor = baseColor;
            dataset.borderWidth = 1.5;
            dataset.pointHoverRadius = 4;
            dataset.order = 0;
        } else if (isHighlighted) {
            dataset.borderColor = baseColor;
            dataset.backgroundColor = baseColor;
            dataset.borderWidth = 3;
            dataset.pointHoverRadius = 5.5;
            dataset.order = -1;
        } else {
            const dim = hexWithAlpha(baseColor, isDark ? 0.22 : 0.25);
            dataset.borderColor = dim;
            dataset.backgroundColor = dim;
            dataset.borderWidth = 1.2;
            dataset.pointHoverRadius = 3;
            dataset.order = 0;
        }
    }

    function syncTickerColors() {
        for (const ticker of Array.from(TICKER_COLOR_SLOTS.keys())) {
            if (!state.selectedTickers.has(ticker)) {
                TICKER_COLOR_SLOTS.delete(ticker);
            }
        }

        const usage = new Array(LINE_COLORS.length).fill(0);
        for (const slot of TICKER_COLOR_SLOTS.values()) {
            usage[slot] += 1;
        }

        for (const ticker of state.selectedTickers) {
            if (TICKER_COLOR_SLOTS.has(ticker)) continue;
            let bestSlot = 0;
            for (let i = 1; i < usage.length; i++) {
                if (usage[i] < usage[bestSlot]) {
                    bestSlot = i;
                }
            }
            TICKER_COLOR_SLOTS.set(ticker, bestSlot);
            usage[bestSlot] += 1;
        }
    }

    function getTickerColor(ticker) {
        const slot = TICKER_COLOR_SLOTS.get(ticker);
        return LINE_COLORS[slot !== undefined ? slot : 0];
    }

    function syncDatasetHighlights(chart = chartInstance) {
        if (!chart) return;
        for (const ds of chart.data.datasets) {
            applyDatasetHighlight(ds, getTickerColor(ds.label));
        }
        chart.update("none");
        if (chart.tooltip && chart.tooltip.opacity > 0) {
            renderExternalTooltip({ chart, tooltip: chart.tooltip });
        }
    }

    function applyHighlightsToChart() {
        syncDatasetHighlights();
        renderActiveChips();
    }

    function selectHighlightedTicker(ticker, { additive = false } = {}) {
        if (!ticker || !state.selectedTickers.has(ticker)) {
            if (!additive) clearHighlightedTickers();
            return;
        }

        if (additive) {
            if (state.highlightedTickers.has(ticker)) {
                state.highlightedTickers.delete(ticker);
            } else {
                state.highlightedTickers.add(ticker);
            }
        } else if (state.highlightedTickers.size === 1 && state.highlightedTickers.has(ticker)) {
            state.highlightedTickers.clear();
        } else {
            state.highlightedTickers.clear();
            state.highlightedTickers.add(ticker);
        }

        applyHighlightsToChart();
    }

    function clearHighlightedTickers() {
        if (state.highlightedTickers.size === 0) return;
        state.highlightedTickers.clear();
        applyHighlightsToChart();
    }

    function syncChartTheme() {
        if (!chartInstance) return;
        const p = getChartPalette();
        const opts = chartInstance.options;

        opts.scales.x.grid.color = p.gridColor;
        opts.scales.x.ticks.color = p.tickColor;

        opts.scales.y.grid.color = ctx => (ctx.tick.value === 0 ? p.zeroLineColor : p.gridColor);
        opts.scales.y.ticks.color = p.tickColor;

        if (state.highlightedTickers.size > 0) {
            for (const ds of chartInstance.data.datasets) {
                applyDatasetHighlight(ds, getTickerColor(ds.label));
            }
        }

        chartInstance.update("none");
    }

    /* ======================================================================
       Preferences persistence (localStorage)
       ====================================================================== */

    function loadStoredPrefs() {
        try {
            const raw = localStorage.getItem(PREFS_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === "object" ? parsed : null;
        } catch {
            return null;
        }
    }

    function savePrefs() {
        try {
            const payload = {
                selectedTickers: Array.from(state.selectedTickers),
                favorites: Array.from(state.favorites),
                market: state.market,
                category: state.category,
                timeframe: state.timeframe,
                streakDir: state.streakDir,
                streakMin: state.streakMin,
                tableView: state.tableView,
                selectedOnly: state.selectedOnly,
                sortKey: state.sortKey,
                sortDir: state.sortDir
            };
            localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
        } catch {
            // Ignore storage errors
        }
    }

    function applyStoredPrefs(prefs) {
        if (prefs) {
            if (VALID_MARKETS.has(prefs.market)) {
                state.market = prefs.market;
            }
            if (typeof prefs.category === "string" && CATEGORIES.includes(prefs.category)) {
                state.category = prefs.category;
            }
            if (VALID_TIMEFRAMES.has(prefs.timeframe)) {
                state.timeframe = prefs.timeframe;
            }
            if (VALID_STREAK_DIRS.has(prefs.streakDir)) {
                state.streakDir = prefs.streakDir;
            }
            if (VALID_STREAK_MINS.has(prefs.streakMin)) {
                state.streakMin = prefs.streakMin;
            }
            if (VALID_TABLE_VIEWS.has(prefs.tableView)) {
                state.tableView = prefs.tableView;
            }
            if (typeof prefs.selectedOnly === "boolean") {
                state.selectedOnly = prefs.selectedOnly;
            }
            if (VALID_SORT_KEYS.has(prefs.sortKey)) {
                state.sortKey = prefs.sortKey;
            }
            if (prefs.sortDir === "ascending" || prefs.sortDir === "descending") {
                state.sortDir = prefs.sortDir;
            }
        }

        reconcileSortKeyForView();

        if (prefs && Array.isArray(prefs.selectedTickers)) {
            state.selectedTickers = new Set(prefs.selectedTickers.filter(t => ETF_MAP.has(t)));
        } else {
            const topDefaults = getTopTickers("best", 5);
            state.selectedTickers = new Set(
                topDefaults.length > 0 ? topDefaults : ETF_DATA.slice(0, 5).map(e => e.ticker)
            );
        }

        if (prefs && Array.isArray(prefs.favorites)) {
            state.favorites = new Set(prefs.favorites.filter(t => ETF_MAP.has(t)));
        } else {
            state.favorites = new Set();
        }

        reconcileSelectedOnly();
    }

    function reconcileSortKeyForView() {
        if (state.tableView === "range52w" && RETURNS_SORT_KEYS.has(state.sortKey)) {
            state.sortKey = "fromHigh52w";
            state.sortDir = "descending";
        } else if (state.tableView === "returns" && RANGE52W_SORT_KEYS.has(state.sortKey)) {
            state.sortKey = "ret1Y";
            state.sortDir = "descending";
        }
    }

    function reconcileSelectedOnly() {
        if (state.selectedOnly && state.selectedTickers.size === 0) {
            state.selectedOnly = false;
            return true;
        }
        return false;
    }

    function onSelectionChanged() {
        const turnedOffSelectedOnly = reconcileSelectedOnly();
        savePrefs();
        renderChart();
        if (state.selectedOnly || turnedOffSelectedOnly) {
            applyFilterAndSort();
        } else {
            updateRowSelectionStyles();
        }
    }

    function syncSelectedOnlyButton() {
        const btn = document.getElementById("btnSelectedOnly");
        const count = state.selectedTickers.size;
        if (btn) {
            btn.classList.toggle("is-active", state.selectedOnly);
            btn.classList.toggle("has-selected", count > 0);
            btn.setAttribute("aria-pressed", String(state.selectedOnly));
            const countEl = document.getElementById("selectedOnlyCount");
            if (countEl) {
                countEl.textContent = count > 0 ? String(count) : "";
                countEl.hidden = count === 0;
            }
        }

        const hasSelected = count > 0;
        const exportControls = [
            { btnId: "btnExport", menuId: "exportMenu", scope: "table" },
            { btnId: "btnChartExport", menuId: "chartExportMenu", scope: "chart" }
        ];
        for (const { btnId, menuId, scope } of exportControls) {
            const exportBtn = document.getElementById(btnId);
            if (!exportBtn) continue;
            exportBtn.disabled = !hasSelected || exportBusy;
            exportBtn.title = hasSelected
                ? `Export ${scope} for ${count} selected ETF${count === 1 ? "" : "s"}`
                : "Select at least one ETF to export";
            if (!hasSelected) {
                const exportMenu = document.getElementById(menuId);
                if (exportMenu && exportMenu.matches(":popover-open")) {
                    exportMenu.hidePopover();
                }
            }
        }
    }

    function syncFilterControlsUI() {
        syncSelectedOnlyButton();

        document.querySelectorAll(".market-btn").forEach(b => {
            const active = b.dataset.market === state.market;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", String(active));
        });

        document.querySelectorAll(".tf-btn").forEach(b => {
            const active = b.dataset.tf === state.timeframe;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", String(active));
        });

        document.querySelectorAll(".sdir-btn").forEach(b => {
            const active = b.dataset.dir === state.streakDir;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", String(active));
        });

        document.querySelectorAll(".smin-btn").forEach(b => {
            const active = parseInt(b.dataset.min, 10) === state.streakMin;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", String(active));
        });

        document.querySelectorAll(".view-btn").forEach(b => {
            const active = b.dataset.view === state.tableView;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", String(active));
        });

        const table = document.getElementById("etfTable");
        table.dataset.view = state.tableView;
        for (const header of table.tHead.rows[0].cells) {
            if (header.dataset.sort === state.sortKey) {
                header.setAttribute("aria-sort", state.sortDir);
            } else {
                header.removeAttribute("aria-sort");
            }
        }
    }

    /* ======================================================================
       Formatting & helpers
       ====================================================================== */

    function formatDate(isoDate) {
        const [y, m, d] = isoDate.split("-");
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return `${months[parseInt(m, 10) - 1]} ${parseInt(d, 10)}, ${y}`;
    }

    function getStartIndex(tf) {
        const len = TRADING_DATES.length;
        if (len === 0) return 0;
        switch (tf) {
            case "1W": return Math.max(0, len - 6);
            case "1M": return Math.max(0, len - 22);
            case "3M": return Math.max(0, len - 63);
            case "6M": return Math.max(0, len - 126);
            case "YTD": {
                const currentYearPrefix = `${TRADING_DATES[len - 1].slice(0, 4)}-`;
                const ytdIdx = TRADING_DATES.findIndex(d => d.startsWith(currentYearPrefix));
                return ytdIdx >= 0 ? ytdIdx : 0;
            }
            case "1Y":
            default: return 0;
        }
    }

    function formatPct(val) {
        const sign = val > 0 ? "+" : "";
        return `${sign}${val.toFixed(2)}%`;
    }

    function formatPrice(val, currency = "USD") {
        const symbol = currency === "EUR" ? "€" : "$";
        return `${symbol}${val.toFixed(2)}`;
    }

    function formatRangePrice(val, currency = "USD") {
        const symbol = currency === "EUR" ? "€" : "$";
        if (val >= 100) return `${symbol}${Math.round(val)}`;
        if (val >= 10) return `${symbol}${val.toFixed(1)}`;
        return `${symbol}${val.toFixed(2)}`;
    }

    function formatFromHigh(val) {
        if (Math.abs(val) < 0.05) return "0.0%";
        return `${val.toFixed(1)}%`;
    }

    function compute52WRange(prices, lastPrice) {
        if (!prices || prices.length === 0) {
            return {
                low52w: lastPrice,
                high52w: lastPrice,
                low52wDate: "",
                high52wDate: "",
                range52wPos: 50,
                fromHigh52w: 0,
                fromLow52w: 0
            };
        }

        let low = prices[0];
        let high = prices[0];
        let lowIdx = 0;
        let highIdx = 0;
        for (let i = 1; i < prices.length; i++) {
            if (prices[i] < low) {
                low = prices[i];
                lowIdx = i;
            }
            if (prices[i] > high) {
                high = prices[i];
                highIdx = i;
            }
        }

        const effectiveLow = Math.min(low, lastPrice);
        const effectiveHigh = Math.max(high, lastPrice);
        const span = effectiveHigh - effectiveLow;
        const pos = span > 0
            ? Math.max(0, Math.min(100, Number((((lastPrice - effectiveLow) / span) * 100).toFixed(1))))
            : 50;
        const fromHigh = effectiveHigh > 0
            ? Number((((lastPrice / effectiveHigh) - 1) * 100).toFixed(2))
            : 0;
        const fromLow = effectiveLow > 0
            ? Number((((lastPrice / effectiveLow) - 1) * 100).toFixed(2))
            : 0;

        return {
            low52w: effectiveLow,
            high52w: effectiveHigh,
            low52wDate: TRADING_DATES[lowIdx] || "",
            high52wDate: TRADING_DATES[highIdx] || "",
            range52wPos: pos,
            fromHigh52w: fromHigh,
            fromLow52w: fromLow
        };
    }

    function createRange52WMarkup(etf) {
        const lowLabel = formatRangePrice(etf.low52w, etf.currency);
        const highLabel = formatRangePrice(etf.high52w, etf.currency);
        const lowFull = formatPrice(etf.low52w, etf.currency);
        const highFull = formatPrice(etf.high52w, etf.currency);
        const lastFull = formatPrice(etf.lastPrice, etf.currency);
        const lowDate = etf.low52wDate ? ` (${formatDate(etf.low52wDate)})` : "";
        const highDate = etf.high52wDate ? ` (${formatDate(etf.high52wDate)})` : "";
        const tooltip = `52W Low: ${lowFull}${lowDate} · Last: ${lastFull} (${Math.round(etf.range52wPos)}% of range, +${etf.fromLow52w.toFixed(1)}% from low) · 52W High: ${highFull}${highDate}`;
        const ariaLabel = `${etf.ticker} 52-week range ${lowFull} to ${highFull}, currently ${Math.round(etf.range52wPos)}% of range`;
        return `
            <div class="range-52w" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${etf.range52wPos}" aria-label="${ariaLabel}" title="${tooltip}">
                <span class="range-52w-bound range-52w-bound--low">${lowLabel}</span>
                <div class="range-52w-track" style="--pos: ${etf.range52wPos}%">
                    <div class="range-52w-fill"></div>
                    <div class="range-52w-dot"></div>
                </div>
                <span class="range-52w-bound range-52w-bound--high">${highLabel}</span>
            </div>
        `;
    }

    function getHeatmapStyle(val, scale = 15) {
        const intensity = Math.min(Math.abs(val) / scale, 1);
        const alpha = (0.10 + intensity * 0.28).toFixed(2);
        if (val > 0) {
            return `background-color: rgba(8, 153, 129, ${alpha}); color: var(--up-text);`;
        }
        if (val < 0) {
            return `background-color: rgba(242, 54, 69, ${alpha}); color: var(--down-text);`;
        }
        return `background-color: transparent; color: var(--text);`;
    }

    /**
     * Multi-timeframe momentum score in [-100, +100].
     * Each return is normalized via tanh(ret / scale) using the heatmap scales
     * (1M: 10%, 3M: 18%, 6M: 25%, 1Y: 35%) so 1Y moves don't swamp recent turns,
     * then combined with recency-weighted coefficients (35% / 30% / 20% / 15%).
     */
    function computeMomentumScore(ret1M, ret3M, ret6M, ret1Y) {
        const n1M = Math.tanh(ret1M / 10);
        const n3M = Math.tanh(ret3M / 18);
        const n6M = Math.tanh(ret6M / 25);
        const n1Y = Math.tanh(ret1Y / 35);
        return Math.round((0.35 * n1M + 0.30 * n3M + 0.20 * n6M + 0.15 * n1Y) * 100);
    }

    function getMomentumRegime(score) {
        if (score >= 45) return { key: "strong-bull", label: "Strong Bull", tone: "up" };
        if (score >= 15) return { key: "bull", label: "Bull", tone: "up" };
        if (score > -15) return { key: "neutral", label: "Neutral", tone: "neutral" };
        if (score > -45) return { key: "bear", label: "Bear", tone: "down" };
        return { key: "strong-bear", label: "Strong Bear", tone: "down" };
    }

    function getMomentumBadge(score) {
        const regime = getMomentumRegime(score);
        const signed = score > 0 ? `+${score}` : `${score}`;
        const title = `Momentum score: ${signed} (35% 1M, 30% 3M, 20% 6M, 15% 1Y)`;
        return `<span class="trend-badge trend-badge--${regime.key}" title="${title}">${regime.label}</span>`;
    }

    function createSparklineSVG(prices, tone = "neutral") {
        const width = 100;
        const height = 26;
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        const range = max - min || 1;

        const sampled = [];
        for (let i = 0; i < prices.length; i += 4) sampled.push(prices[i]);
        sampled.push(prices[prices.length - 1]);

        const points = sampled.map((p, i) => {
            const x = (i / (sampled.length - 1)) * width;
            const y = height - ((p - min) / range) * (height - 4) - 2;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(" ");

        const stroke = tone === "up" ? "var(--up)" : tone === "down" ? "var(--down)" : "var(--muted)";
        return `
            <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="sparkline-svg" aria-hidden="true">
                <polyline fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${points}" />
            </svg>
        `;
    }

    function getStreakBadge(streak) {
        if (streak > 0) {
            return `<span class="streak-badge streak-badge--up">+${streak}d</span>`;
        }
        if (streak < 0) {
            return `<span class="streak-badge streak-badge--down">${streak}d</span>`;
        }
        return `<span class="streak-badge">0d</span>`;
    }

    /* ======================================================================
       Rendering
       ====================================================================== */

    function countMarketFavorites() {
        let count = 0;
        for (const ticker of state.favorites) {
            const etf = ETF_MAP.get(ticker);
            if (etf && matchesMarket(etf)) count++;
        }
        return count;
    }

    function renderCategoryFilters() {
        const container = document.getElementById("categoryFilters");
        const focusedCat = container.contains(document.activeElement)
            ? document.activeElement.dataset?.cat || null
            : null;
        const favCount = countMarketFavorites();
        container.innerHTML = CATEGORIES.map(cat => {
            const active = state.category === cat;
            if (cat === FAVORITES_CATEGORY) {
                const cls = [
                    "pill-btn",
                    "pill-btn--fav",
                    active ? "is-active" : "",
                    favCount > 0 ? "has-favs" : ""
                ].filter(Boolean).join(" ");
                return `
                    <button type="button" data-cat="${cat}" aria-pressed="${active}" class="${cls}">
                        <svg class="star-svg" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                        </svg>
                        ${cat}${favCount > 0 ? `<span class="pill-count">${favCount}</span>` : ""}
                    </button>
                `;
            }
            return `
                <button type="button" data-cat="${cat}" aria-pressed="${active}" class="pill-btn${active ? " is-active" : ""}">
                    ${cat}
                </button>
            `;
        }).join("");

        container.querySelectorAll(".pill-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                state.category = btn.dataset.cat;
                savePrefs();
                renderCategoryFilters();
                applyFilterAndSort();
            });
        });

        if (focusedCat) {
            const match = container.querySelector(`.pill-btn[data-cat="${CSS.escape(focusedCat)}"]`);
            if (match) match.focus({ preventScroll: true });
        }
    }

    function renderActiveChips() {
        const container = document.getElementById("activeChips");
        const activeEl = container.contains(document.activeElement) ? document.activeElement : null;
        const focusedHighlight = activeEl?.dataset?.highlight || null;
        const removeButtonsBefore = activeEl?.dataset?.remove
            ? Array.from(container.querySelectorAll("[data-remove]"))
            : null;
        const focusedRemoveIdx = removeButtonsBefore ? removeButtonsBefore.indexOf(activeEl) : -1;

        if (state.selectedTickers.size === 0) {
            container.innerHTML = `<span class="chips-empty">No ETFs selected. Click a row in the table to add one.</span>`;
            if (activeEl) {
                document.getElementById("btnTop5")?.focus({ preventScroll: true });
            }
            return;
        }

        const startIdx = getStartIndex(state.timeframe);
        const hasHighlight = state.highlightedTickers.size > 0;
        container.innerHTML = Array.from(state.selectedTickers).map(ticker => {
            const etf = ETF_MAP.get(ticker);
            if (!etf) return "";
            const periodRet = ((etf.lastPrice / etf.prices[startIdx]) - 1) * 100;
            const retCls = periodRet >= 0 ? "chip-ret--up" : "chip-ret--down";
            const isHighlighted = state.highlightedTickers.has(ticker);
            const hlCls = hasHighlight
                ? (isHighlighted ? " is-highlighted" : " is-dimmed")
                : "";
            const color = getTickerColor(ticker);
            return `
                <div class="chip-btn${hlCls}" style="--chip-color: ${color}">
                    <button type="button" data-highlight="${ticker}" aria-pressed="${isHighlighted}" class="chip-select" title="Click to focus · Shift/Ctrl+Click to multi-select">
                        <span class="chip-dot" style="background-color: ${color}"></span>
                        <span class="chip-ticker">${ticker}</span>
                        <span class="chip-ret ${retCls}">${formatPct(periodRet)}</span>
                    </button>
                    <button type="button" data-remove="${ticker}" aria-label="Remove ${ticker} from chart" class="chip-remove">&times;</button>
                </div>
            `;
        }).join("");

        container.querySelectorAll("[data-highlight]").forEach(btn => {
            btn.addEventListener("click", e => {
                const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                selectHighlightedTicker(btn.dataset.highlight, { additive });
            });
        });

        container.querySelectorAll("[data-remove]").forEach(btn => {
            btn.addEventListener("click", () => toggleTicker(btn.dataset.remove));
        });

        if (focusedHighlight) {
            const match = container.querySelector(`[data-highlight="${CSS.escape(focusedHighlight)}"]`);
            if (match) match.focus({ preventScroll: true });
        } else if (focusedRemoveIdx >= 0) {
            const nextButtons = container.querySelectorAll("[data-remove]");
            if (nextButtons.length > 0) {
                nextButtons[Math.min(focusedRemoveIdx, nextButtons.length - 1)].focus({ preventScroll: true });
            }
        }
    }

    const TOOLTIP_MIN_SIDE_COUNT = 5;
    const TOOLTIP_ROW_PX = 18;
    const TOOLTIP_CHROME_PX = 42;
    const TOOLTIP_MORE_PX = 20;
    const TOOLTIP_PINNED_GAP_PX = 9;

    const crosshairPlugin = {
        id: "crosshair",
        afterDatasetsDraw(chart) {
            const active = chart.tooltip?.getActiveElements?.();
            if (!active || !active.length) return;
            const x = active[0].element?.x;
            if (x == null) return;
            const { top, bottom } = chart.chartArea;
            const { ctx } = chart;
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 1;
            ctx.strokeStyle = getChartPalette().crosshairColor;
            ctx.moveTo(x, top);
            ctx.lineTo(x, bottom);
            ctx.stroke();
            ctx.restore();
        }
    };

    function renderTooltipRow(dp, { isFocused = false, isHovered = false, isDimmed = false } = {}) {
        const ticker = dp.dataset.label;
        const val = dp.parsed.y;
        const color = TICKER_COLOR_SLOTS.has(ticker) ? getTickerColor(ticker) : dp.dataset.borderColor;
        const cls = [
            "chart-tooltip-row",
            isFocused ? "is-focused" : "",
            isHovered ? "is-hovered" : "",
            isDimmed ? "is-dimmed" : ""
        ].filter(Boolean).join(" ");
        const valCls = val > 0 ? "chart-tooltip-val--up" : val < 0 ? "chart-tooltip-val--down" : "";
        const marker = isFocused ? "▸" : isHovered ? "•" : "";
        return `
            <div class="${cls}">
                <span class="chart-tooltip-swatch" style="background-color:${color}"></span>
                <span class="chart-tooltip-ticker">${marker ? `<span class="chart-tooltip-marker">${marker}</span>` : ""}${ticker}</span>
                <span class="chart-tooltip-val ${valCls}">${formatPct(val)}</span>
            </div>
        `;
    }

    function renderExternalTooltip({ chart, tooltip }) {
        const tooltipEl = document.getElementById("chartTooltip");
        if (!tooltipEl) return;

        if (tooltip.opacity === 0 || !tooltip.dataPoints || tooltip.dataPoints.length === 0) {
            tooltipEl.hidden = true;
            return;
        }

        const sorted = [...tooltip.dataPoints].sort((a, b) => b.parsed.y - a.parsed.y);
        const total = sorted.length;
        const title = tooltip.title?.[0] ?? "";
        const highlighted = state.highlightedTickers;
        const hasHighlight = highlighted.size > 0;
        const hovered = state.hoveredTicker;

        const inset = 8;
        const { left, right, top, bottom } = chart.chartArea;
        const availableHeight = Math.max(200, Math.floor(bottom - top - inset * 2));
        const maxAllRows = Math.max(
            TOOLTIP_MIN_SIDE_COUNT * 2,
            Math.floor((availableHeight - TOOLTIP_CHROME_PX) / TOOLTIP_ROW_PX)
        );

        let bodyHTML = "";
        let isTruncated = false;

        if (total <= maxAllRows) {
            bodyHTML = `<div class="chart-tooltip-section">${sorted.map(dp => {
                const ticker = dp.dataset.label;
                const isFocused = highlighted.has(ticker);
                return renderTooltipRow(dp, {
                    isFocused,
                    isHovered: ticker === hovered && !isFocused,
                    isDimmed: hasHighlight && !isFocused && ticker !== hovered
                });
            }).join("")}</div>`;
        } else {
            const pinnedAll = [];
            const pinnedTickers = new Set();
            for (const dp of sorted) {
                if (highlighted.has(dp.dataset.label)) {
                    pinnedAll.push(dp);
                    pinnedTickers.add(dp.dataset.label);
                }
            }
            if (hovered && !pinnedTickers.has(hovered)) {
                const dp = sorted.find(d => d.dataset.label === hovered);
                if (dp) {
                    pinnedAll.push(dp);
                    pinnedTickers.add(hovered);
                }
            }

            const maxPinned = Math.max(2, maxAllRows - TOOLTIP_MIN_SIDE_COUNT * 2 - 1);
            let pinned = pinnedAll;
            let extraPinnedCount = 0;
            if (pinnedAll.length > maxPinned) {
                pinned = pinnedAll.slice(0, maxPinned);
                if (hovered && pinnedTickers.has(hovered) && !pinned.some(d => d.dataset.label === hovered)) {
                    const hoveredDp = pinnedAll.find(d => d.dataset.label === hovered);
                    if (hoveredDp) pinned[pinned.length - 1] = hoveredDp;
                }
                extraPinnedCount = pinnedAll.length - pinned.length;
            }

            const remaining = sorted.filter(d => !pinnedTickers.has(d.dataset.label));
            const pinnedRows = pinned.length + (extraPinnedCount > 0 ? 1 : 0);
            const pinnedPx = pinnedRows > 0 ? pinnedRows * TOOLTIP_ROW_PX + TOOLTIP_PINNED_GAP_PX : 0;
            const listBudgetPx = availableHeight - TOOLTIP_CHROME_PX - pinnedPx - TOOLTIP_MORE_PX;
            const slots = Math.max(TOOLTIP_MIN_SIDE_COUNT * 2, Math.floor(listBudgetPx / TOOLTIP_ROW_PX));
            const topCount = Math.max(TOOLTIP_MIN_SIDE_COUNT, Math.ceil(slots / 2));
            const bottomCount = Math.max(TOOLTIP_MIN_SIDE_COUNT, Math.floor(slots / 2));

            if (pinned.length > 0) {
                bodyHTML += `<div class="chart-tooltip-section chart-tooltip-section--pinned">${pinned.map(dp => {
                    const ticker = dp.dataset.label;
                    const isFocused = highlighted.has(ticker);
                    return renderTooltipRow(dp, {
                        isFocused,
                        isHovered: ticker === hovered && !isFocused
                    });
                }).join("")}${extraPinnedCount > 0 ? `<div class="chart-tooltip-more">+${extraPinnedCount} selected</div>` : ""}</div>`;
            }

            const dimOthers = hasHighlight;
            bodyHTML += `<div class="chart-tooltip-section chart-tooltip-section--list">`;
            if (remaining.length <= topCount + bottomCount) {
                bodyHTML += remaining.map(dp => renderTooltipRow(dp, { isDimmed: dimOthers })).join("");
            } else {
                isTruncated = true;
                const topItems = remaining.slice(0, topCount);
                const bottomItems = remaining.slice(-bottomCount);
                const hiddenCount = remaining.length - topItems.length - bottomItems.length;
                bodyHTML += topItems.map(dp => renderTooltipRow(dp, { isDimmed: dimOthers })).join("");
                bodyHTML += `<div class="chart-tooltip-more">··· +${hiddenCount} more</div>`;
                bodyHTML += bottomItems.map(dp => renderTooltipRow(dp, { isDimmed: dimOthers })).join("");
            }
            bodyHTML += `</div>`;
        }

        tooltipEl.innerHTML = `
            <div class="chart-tooltip-header">
                <span class="chart-tooltip-date">${title}</span>
                ${isTruncated ? `<span class="chart-tooltip-count">${total} ETFs</span>` : ""}
            </div>
            ${bodyHTML}
        `;

        const midX = (left + right) / 2;
        const dockRight = tooltip.caretX < midX;

        tooltipEl.style.top = `${Math.round(top + inset)}px`;
        tooltipEl.style.maxHeight = `${availableHeight}px`;
        tooltipEl.style.height = isTruncated ? `${availableHeight}px` : "";
        if (dockRight) {
            tooltipEl.style.left = "auto";
            tooltipEl.style.right = `${Math.round(chart.width - right + inset)}px`;
        } else {
            tooltipEl.style.right = "auto";
            tooltipEl.style.left = `${Math.round(left + inset)}px`;
        }
        tooltipEl.hidden = false;
    }

    function findNearestChartTicker(event, chart) {
        if (event.x == null || event.y == null) return null;
        const nearest = chart.getElementsAtEventForMode(event, "nearest", { intersect: false }, true);
        if (!nearest.length) return null;
        const hit = nearest[0];
        const dist = Math.hypot(event.x - hit.element.x, event.y - hit.element.y);
        if (dist > 18) return null;
        return chart.data.datasets[hit.datasetIndex]?.label ?? null;
    }

    function renderChart() {
        if (TRADING_DATES.length === 0) return;

        for (const t of state.highlightedTickers) {
            if (!state.selectedTickers.has(t)) state.highlightedTickers.delete(t);
        }
        if (state.hoveredTicker && !state.selectedTickers.has(state.hoveredTicker)) {
            state.hoveredTicker = null;
        }

        syncTickerColors();

        const startIdx = getStartIndex(state.timeframe);
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const labels = TRADING_DATES.slice(startIdx).map(d => {
            const [, m, day] = d.split("-");
            return `${months[parseInt(m, 10) - 1]} ${parseInt(day, 10)}`;
        });

        const datasets = Array.from(state.selectedTickers)
            .map(ticker => ETF_MAP.get(ticker))
            .filter(Boolean)
            .map(etf => {
                const color = getTickerColor(etf.ticker);
                const base = etf.prices[startIdx];
                const data = etf.prices.slice(startIdx).map(p => Number((((p / base) - 1) * 100).toFixed(2)));
                const ds = {
                    label: etf.ticker,
                    data,
                    borderColor: color,
                    backgroundColor: color,
                    borderWidth: 1.5,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    tension: 0.15,
                    order: 0
                };
                applyDatasetHighlight(ds, color);
                return ds;
            });

        renderActiveChips();

        const canvas = document.getElementById("mainChart");
        const ctx = canvas.getContext("2d");
        if (chartInstance) {
            chartInstance.data.labels = labels;
            chartInstance.data.datasets = datasets;
            chartInstance.update();
            const tooltipEl = document.getElementById("chartTooltip");
            if (tooltipEl && datasets.length === 0) tooltipEl.hidden = true;
            return;
        }

        canvas.addEventListener("mouseleave", () => {
            if (state.hoveredTicker !== null) {
                state.hoveredTicker = null;
                syncDatasetHighlights();
            }
            const tooltipEl = document.getElementById("chartTooltip");
            if (tooltipEl) tooltipEl.hidden = true;
        });

        const p = getChartPalette();
        chartInstance = new Chart(ctx, {
            type: "line",
            data: { labels, datasets },
            plugins: [crosshairPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: "index",
                    intersect: false
                },
                onHover: (event, _elements, chart) => {
                    const hit = findNearestChartTicker(event, chart);
                    chart.canvas.style.cursor = hit ? "pointer" : "";
                    if (state.hoveredTicker !== hit) {
                        state.hoveredTicker = hit;
                        syncDatasetHighlights(chart);
                    }
                },
                onClick: (event, _elements, chart) => {
                    const hit = findNearestChartTicker(event, chart);
                    const native = event.native;
                    const additive = Boolean(native && (native.shiftKey || native.ctrlKey || native.metaKey));
                    selectHighlightedTicker(hit, { additive });
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        enabled: false,
                        external: renderExternalTooltip
                    }
                },
                scales: {
                    x: {
                        grid: { color: p.gridColor, drawBorder: false },
                        ticks: {
                            color: p.tickColor,
                            font: { family: "Inter", size: 11 },
                            maxTicksLimit: 8,
                            callback(value, index) {
                                if (index === 0) return "";
                                return this.getLabelForValue(value);
                            }
                        }
                    },
                    y: {
                        position: "right",
                        grid: {
                            color: c => (c.tick.value === 0 ? p.zeroLineColor : p.gridColor),
                            lineWidth: c => (c.tick.value === 0 ? 1.2 : 1)
                        },
                        ticks: {
                            color: p.tickColor,
                            font: { family: "JetBrains Mono", size: 11 },
                            callback: val => `${val > 0 ? "+" : ""}${val}%`
                        }
                    }
                }
            }
        });
    }

    /* ======================================================================
       Table filtering & sorting
       ====================================================================== */

    function matchesMarket(etf) {
        if (state.market === "ALL") return true;
        if (Array.isArray(etf.markets)) return etf.markets.includes(state.market);
        return (etf.market || "US") === state.market;
    }

    function getPeriodReturn(etf, startIdx) {
        const startPrice = etf.prices?.[startIdx];
        return startPrice ? (etf.lastPrice / startPrice) - 1 : null;
    }

    function getTopTickers(direction = "best", count = 5) {
        const startIdx = getStartIndex(state.timeframe);
        const pool = ETF_DATA.filter(etf => matchesMarket(etf) && getPeriodReturn(etf, startIdx) !== null);
        const sorted = [...pool].sort((a, b) => {
            const diff = getPeriodReturn(b, startIdx) - getPeriodReturn(a, startIdx);
            return direction === "worst" ? -diff : diff;
        });
        return sorted.slice(0, count).map(e => e.ticker);
    }

    function matchesFilters(etf) {
        if (!matchesMarket(etf)) return false;
        if (state.selectedOnly && !state.selectedTickers.has(etf.ticker)) return false;
        const q = state.search.trim().toLowerCase();
        const matchCat = state.category === "All"
            ? true
            : state.category === FAVORITES_CATEGORY
                ? state.favorites.has(etf.ticker)
                : etf.category === state.category;
        const matchSearch = !q
            || etf.ticker.toLowerCase().includes(q)
            || etf.name.toLowerCase().includes(q)
            || (etf.isin && etf.isin.toLowerCase().includes(q));
        let matchStreak = true;
        if (state.streakDir === "up") {
            matchStreak = etf.streak >= state.streakMin;
        } else if (state.streakDir === "down") {
            matchStreak = etf.streak <= -state.streakMin;
        }
        return matchCat && matchSearch && matchStreak;
    }

    function compareETFs(a, b) {
        const factor = state.sortDir === "ascending" ? 1 : -1;
        const va = a[state.sortKey];
        const vb = b[state.sortKey];
        if (typeof va === "string") {
            return factor * COLLATOR.compare(va, vb);
        }
        return factor * (va - vb);
    }

    function getExternalInfo(etf) {
        if ((etf.market || "US") === "EU") {
            const url = etf.isin
                ? `https://www.justetf.com/en/etf-profile.html?isin=${encodeURIComponent(etf.isin)}`
                : `https://www.justetf.com/en/find-etf.html?query=${encodeURIComponent(etf.ticker)}`;
            return { url, provider: "justETF" };
        }
        return {
            url: `https://finance.yahoo.com/quote/${encodeURIComponent(etf.ticker)}/`,
            provider: "Yahoo Finance",
        };
    }

    function buildTableRows() {
        const tbody = document.getElementById("etfTableBody");
        tbody.innerHTML = "";
        ROW_MAP.clear();

        for (const etf of ETF_DATA) {
            const tr = document.createElement("tr");
            tr.dataset.ticker = etf.ticker;
            const isFav = state.favorites.has(etf.ticker);
            const isSelected = state.selectedTickers.has(etf.ticker);
            const ext = getExternalInfo(etf);
            const isinTitle = etf.isin ? `ISIN: ${etf.isin}` : "";
            const extTitle = `Open on ${ext.provider}${etf.isin ? ` · ISIN: ${etf.isin}` : ""}`;
            tr.innerHTML = `
                <td class="td-fav">
                    <button
                        type="button"
                        class="fav-btn${isFav ? " is-active" : ""}"
                        data-fav="${etf.ticker}"
                        aria-pressed="${isFav}"
                        aria-label="${isFav ? `Remove ${etf.ticker} from favorites` : `Add ${etf.ticker} to favorites`}"
                        title="${isFav ? "Remove from favorites" : "Add to favorites"}"
                    >
                        <svg class="star-svg" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                        </svg>
                    </button>
                </td>
                <td class="td-ticker">
                    <div class="ticker-cell">
                        <button
                            type="button"
                            class="ticker-code ticker-toggle"
                            aria-pressed="${isSelected}"
                            aria-label="${etf.ticker} — ${etf.name}"
                            ${isinTitle ? `title="${isinTitle}"` : ""}
                        >${etf.ticker}</button>
                        <a
                            class="ticker-ext-link"
                            href="${ext.url}"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Open ${etf.ticker} on ${ext.provider} (opens in new tab)"
                            title="${extTitle}"
                        >
                            <svg class="ext-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 17L17 7M9 7h8v8"/>
                            </svg>
                        </a>
                    </div>
                </td>
                <td class="td-name">${etf.name}</td>
                <td><span class="cat-badge">${etf.category}</span></td>
                <td class="td-right td-price" data-value="${etf.lastPrice}">${formatPrice(etf.lastPrice, etf.currency)}</td>
                <td class="td-right td-pct col-returns" data-value="${etf.ret1D}" style="${getHeatmapStyle(etf.ret1D, 3)}">${formatPct(etf.ret1D)}</td>
                <td class="td-right td-pct col-returns" data-value="${etf.ret1W}" style="${getHeatmapStyle(etf.ret1W, 6)}">${formatPct(etf.ret1W)}</td>
                <td class="td-right td-pct col-returns" data-value="${etf.ret1M}" style="${getHeatmapStyle(etf.ret1M, 10)}">${formatPct(etf.ret1M)}</td>
                <td class="td-right td-pct col-returns" data-value="${etf.ret3M}" style="${getHeatmapStyle(etf.ret3M, 18)}">${formatPct(etf.ret3M)}</td>
                <td class="td-right td-pct col-returns" data-value="${etf.ret6M}" style="${getHeatmapStyle(etf.ret6M, 25)}">${formatPct(etf.ret6M)}</td>
                <td class="td-right td-pct td-pct--strong col-returns" data-value="${etf.ret1Y}" style="${getHeatmapStyle(etf.ret1Y, 35)}">${formatPct(etf.ret1Y)}</td>
                <td class="td-range52w col-range52w" data-value="${etf.range52wPos}">${createRange52WMarkup(etf)}</td>
                <td class="td-right td-from-high col-range52w${Math.abs(etf.fromHigh52w) < 0.05 ? " td-from-high--ath" : ""}" data-value="${etf.fromHigh52w}">${formatFromHigh(etf.fromHigh52w)}</td>
                <td class="td-center" data-value="${etf.streak}">${getStreakBadge(etf.streak)}</td>
                <td class="td-center" data-value="${etf.momentum}">${getMomentumBadge(etf.momentum)}</td>
                <td class="td-sparkline">${createSparklineSVG(etf.prices, getMomentumRegime(etf.momentum).tone)}</td>
            `;

            const favBtn = tr.querySelector(".fav-btn");
            favBtn.addEventListener("click", e => {
                e.stopPropagation();
                toggleFavorite(etf.ticker);
            });

            const tickerBtn = tr.querySelector(".ticker-toggle");
            tickerBtn.addEventListener("click", e => {
                e.stopPropagation();
                toggleTicker(etf.ticker);
            });

            const extLink = tr.querySelector(".ticker-ext-link");
            extLink.addEventListener("click", e => {
                e.stopPropagation();
            });

            tr.addEventListener("click", () => toggleTicker(etf.ticker));
            ROW_MAP.set(etf.ticker, tr);
            tbody.appendChild(tr);
        }
    }

    function updateRowFavoriteStyles() {
        for (const etf of ETF_DATA) {
            const tr = ROW_MAP.get(etf.ticker);
            if (!tr) continue;
            const btn = tr.querySelector(".fav-btn");
            if (!btn) continue;
            const isFav = state.favorites.has(etf.ticker);
            btn.classList.toggle("is-active", isFav);
            btn.setAttribute("aria-pressed", String(isFav));
            btn.setAttribute(
                "aria-label",
                isFav ? `Remove ${etf.ticker} from favorites` : `Add ${etf.ticker} to favorites`
            );
            btn.title = isFav ? "Remove from favorites" : "Add to favorites";
        }
    }

    function toggleFavorite(ticker) {
        if (state.favorites.has(ticker)) {
            state.favorites.delete(ticker);
        } else {
            state.favorites.add(ticker);
        }
        savePrefs();
        updateRowFavoriteStyles();
        renderCategoryFilters();
        if (state.category === FAVORITES_CATEGORY) {
            applyFilterAndSort();
        }
    }

    function updateRowSelectionStyles() {
        syncSelectedOnlyButton();
        for (const etf of ETF_DATA) {
            const tr = ROW_MAP.get(etf.ticker);
            if (!tr) continue;
            const isSelected = state.selectedTickers.has(etf.ticker);
            tr.classList.toggle("is-selected", isSelected);
            const tickerBtn = tr.querySelector(".ticker-toggle");
            if (tickerBtn) {
                tickerBtn.setAttribute("aria-pressed", String(isSelected));
            }
        }
    }

    function applyFilterAndSort() {
        const tbody = document.getElementById("etfTableBody");
        const ordered = [...ETF_DATA].sort(compareETFs);
        let visibleCount = 0;

        for (const etf of ordered) {
            const tr = ROW_MAP.get(etf.ticker);
            if (!tr) continue;
            const visible = matchesFilters(etf);
            tr.hidden = !visible;
            if (visible) visibleCount++;
            if (typeof tbody.moveBefore === "function") {
                tbody.moveBefore(tr, null);
            } else {
                tbody.appendChild(tr);
            }
        }

        updateRowSelectionStyles();
        const emptyStateEl = document.getElementById("emptyState");
        if (visibleCount === 0) {
            if (state.selectedOnly && state.selectedTickers.size === 0) {
                emptyStateEl.textContent = 'No ETFs selected. Turn off "Selected only" or use Top 5 Best / Worst to select ETFs.';
            } else if (state.category === FAVORITES_CATEGORY && countMarketFavorites() === 0) {
                emptyStateEl.textContent = "No favorite ETFs yet. Click the star next to any ETF to save it here.";
            } else {
                emptyStateEl.textContent = "No ETFs match your search or selected filters.";
            }
        }
        emptyStateEl.hidden = visibleCount > 0;
        document.getElementById("tableCount").textContent = `Showing ${visibleCount} ticker${visibleCount === 1 ? "" : "s"}`;
    }

    function sortByHeaderButton(button) {
        const table = document.getElementById("etfTable");
        const th = button.closest("th");
        if (!th) return;

        const key = th.dataset.sort;
        const currentSort = th.getAttribute("aria-sort");
        let nextDir;
        if (currentSort === "ascending") {
            nextDir = "descending";
        } else if (currentSort === "descending") {
            nextDir = "ascending";
        } else {
            nextDir = th.dataset.type === "string" ? "ascending" : "descending";
        }

        for (const header of table.tHead.rows[0].cells) {
            header.removeAttribute("aria-sort");
        }
        th.setAttribute("aria-sort", nextDir);

        state.sortKey = key;
        state.sortDir = nextDir;
        savePrefs();
        applyFilterAndSort();

        document.getElementById("sortStatus").textContent = `Sorted by ${button.textContent.trim()}, ${nextDir}`;
    }

    function toggleTicker(ticker) {
        if (state.selectedTickers.has(ticker)) {
            state.selectedTickers.delete(ticker);
        } else {
            state.selectedTickers.add(ticker);
        }
        onSelectionChanged();
    }

    /* ======================================================================
       Export (Selected ETFs: PNG table screenshot, JSON download, Clipboard)
       ====================================================================== */

    const MODERN_SCREENSHOT_CDN = "https://cdn.jsdelivr.net/npm/modern-screenshot@4.6.7/dist/index.mjs";
    let modernScreenshotPromise = null;
    let exportBusy = false;
    const exportFeedbackTimers = new Map();

    function loadModernScreenshot() {
        if (!modernScreenshotPromise) {
            modernScreenshotPromise = import(MODERN_SCREENSHOT_CDN);
        }
        return modernScreenshotPromise;
    }

    function getSelectedETFs() {
        return ETF_DATA.filter(etf => state.selectedTickers.has(etf.ticker)).sort(compareETFs);
    }

    function getExportFileStamp() {
        return DATA_LAST_TRADING_DATE || new Date().toISOString().slice(0, 10);
    }

    function buildSelectedExportJSON() {
        const selected = getSelectedETFs();
        const payload = {
            exportedAt: new Date().toISOString(),
            lastTradingDate: DATA_LAST_TRADING_DATE || null,
            timeframe: state.timeframe,
            sort: { key: state.sortKey, direction: state.sortDir },
            count: selected.length,
            etfs: selected.map(etf => {
                const entry = {
                    ticker: etf.ticker,
                    name: etf.name,
                    category: etf.category,
                    market: etf.market || "US",
                    currency: etf.currency || "USD",
                    lastPrice: etf.lastPrice,
                    ret1D: etf.ret1D,
                    ret1W: etf.ret1W,
                    ret1M: etf.ret1M,
                    ret3M: etf.ret3M,
                    ret6M: etf.ret6M,
                    ret1Y: etf.ret1Y,
                    low52w: etf.low52w,
                    high52w: etf.high52w,
                    range52wPos: etf.range52wPos,
                    fromHigh52w: etf.fromHigh52w,
                    streak: etf.streak,
                    momentum: etf.momentum,
                    momentumRegime: getMomentumRegime(etf.momentum).label,
                    favorite: state.favorites.has(etf.ticker)
                };
                if (etf.isin) entry.isin = etf.isin;
                return entry;
            })
        };
        return JSON.stringify(payload, null, 2);
    }

    function buildChartExportJSON() {
        const startIdx = getStartIndex(state.timeframe);
        const dates = TRADING_DATES.slice(startIdx);
        const selected = Array.from(state.selectedTickers)
            .map(ticker => ETF_MAP.get(ticker))
            .filter(Boolean);
        const payload = {
            exportedAt: new Date().toISOString(),
            lastTradingDate: DATA_LAST_TRADING_DATE || null,
            timeframe: state.timeframe,
            count: selected.length,
            series: selected.map(etf => {
                const base = etf.prices[startIdx];
                const slice = etf.prices.slice(startIdx);
                const points = slice.map((price, idx) => ({
                    date: dates[idx],
                    returnPct: Number((((price / base) - 1) * 100).toFixed(2))
                }));
                const entry = {
                    ticker: etf.ticker,
                    name: etf.name,
                    category: etf.category,
                    market: etf.market || "US",
                    currency: etf.currency || "USD",
                    lastPrice: etf.lastPrice,
                    periodReturn: points.length > 0 ? points[points.length - 1].returnPct : 0,
                    points
                };
                if (etf.isin) entry.isin = etf.isin;
                return entry;
            })
        };
        return JSON.stringify(payload, null, 2);
    }

    function announceExportStatus(message) {
        const statusEl = document.getElementById("exportStatus");
        if (statusEl) {
            statusEl.textContent = "";
            requestAnimationFrame(() => {
                statusEl.textContent = message;
            });
        }
    }

    function flashExportFeedback(btnId, labelId, label, statusMessage) {
        const btn = document.getElementById(btnId);
        const labelEl = document.getElementById(labelId);
        const prevTimer = exportFeedbackTimers.get(btnId);
        if (prevTimer) {
            clearTimeout(prevTimer);
            exportFeedbackTimers.delete(btnId);
        }
        if (btn && labelEl) {
            labelEl.textContent = label;
            btn.classList.add("is-feedback");
            const timer = setTimeout(() => {
                if (!exportBusy) {
                    labelEl.textContent = "Export";
                }
                btn.classList.remove("is-feedback");
                exportFeedbackTimers.delete(btnId);
            }, 1800);
            exportFeedbackTimers.set(btnId, timer);
        }
        if (statusMessage) {
            announceExportStatus(statusMessage);
        }
    }

    function triggerDownload(href, filename) {
        const link = document.createElement("a");
        link.href = href;
        link.download = filename;
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    function downloadJSONString(json, filename, btnId, labelId, statusMessage) {
        const blob = new Blob([json], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        try {
            triggerDownload(url, filename);
            flashExportFeedback(btnId, labelId, "JSON saved", statusMessage);
        } finally {
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    }

    async function copyTextToClipboard(text, btnId, labelId, statusMessage) {
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement("textarea");
                ta.value = text;
                ta.setAttribute("readonly", "");
                ta.style.position = "fixed";
                ta.style.left = "-9999px";
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand("copy");
                ta.remove();
                if (!ok) throw new Error("Copy command failed");
            }
            flashExportFeedback(btnId, labelId, "Copied", statusMessage);
        } catch (err) {
            console.error("Failed to copy JSON:", err);
            announceExportStatus("Could not copy JSON to clipboard.");
        }
    }

    function exportSelectedJSON() {
        if (state.selectedTickers.size === 0) return;
        downloadJSONString(
            buildSelectedExportJSON(),
            `etf-dash-selected-${getExportFileStamp()}.json`,
            "btnExport",
            "exportBtnLabel",
            `Downloaded JSON for ${state.selectedTickers.size} selected ETFs.`
        );
    }

    async function copySelectedJSON() {
        if (state.selectedTickers.size === 0) return;
        await copyTextToClipboard(
            buildSelectedExportJSON(),
            "btnExport",
            "exportBtnLabel",
            `Copied JSON for ${state.selectedTickers.size} selected ETFs to clipboard.`
        );
    }

    function exportChartJSON() {
        if (state.selectedTickers.size === 0) return;
        downloadJSONString(
            buildChartExportJSON(),
            `etf-dash-chart-${state.timeframe}-${getExportFileStamp()}.json`,
            "btnChartExport",
            "chartExportBtnLabel",
            `Downloaded chart JSON (${state.timeframe}) for ${state.selectedTickers.size} selected ETFs.`
        );
    }

    async function copyChartJSON() {
        if (state.selectedTickers.size === 0) return;
        await copyTextToClipboard(
            buildChartExportJSON(),
            "btnChartExport",
            "chartExportBtnLabel",
            `Copied chart JSON (${state.timeframe}) for ${state.selectedTickers.size} selected ETFs to clipboard.`
        );
    }

    async function exportSelectedScreenshot() {
        const selected = getSelectedETFs();
        if (selected.length === 0 || exportBusy) return;

        const labelEl = document.getElementById("exportBtnLabel");
        exportBusy = true;
        syncSelectedOnlyButton();
        if (labelEl) labelEl.textContent = "Capturing…";

        const stage = document.createElement("div");
        stage.className = "export-capture-stage";
        stage.setAttribute("aria-hidden", "true");

        try {
            const card = document.createElement("div");
            card.className = "export-capture-card";

            const liveTable = document.getElementById("etfTable");
            const tableClone = document.createElement("table");
            tableClone.className = "etf-table";
            tableClone.dataset.view = liveTable.dataset.view || "returns";

            const theadClone = liveTable.tHead.cloneNode(true);
            for (const sortBtn of theadClone.querySelectorAll("button")) {
                sortBtn.removeAttribute("commandfor");
                sortBtn.removeAttribute("command");
            }
            tableClone.appendChild(theadClone);

            const tbodyClone = document.createElement("tbody");
            for (const etf of selected) {
                const liveRow = ROW_MAP.get(etf.ticker);
                if (!liveRow) continue;
                const rowClone = liveRow.cloneNode(true);
                rowClone.hidden = false;
                rowClone.classList.remove("is-selected");
                tbodyClone.appendChild(rowClone);
            }
            tableClone.appendChild(tbodyClone);
            card.appendChild(tableClone);
            stage.appendChild(card);
            document.body.appendChild(stage);

            if (document.fonts && document.fonts.ready) {
                await document.fonts.ready;
            }
            await new Promise(resolve => requestAnimationFrame(resolve));

            const { domToPng } = await loadModernScreenshot();
            const bgColor = getComputedStyle(card).backgroundColor;
            const dataUrl = await domToPng(card, {
                scale: 2,
                backgroundColor: bgColor
            });

            triggerDownload(dataUrl, `etf-dash-selected-${getExportFileStamp()}.png`);
            flashExportFeedback("btnExport", "exportBtnLabel", "PNG saved", `Downloaded table screenshot for ${selected.length} selected ETFs.`);
        } catch (err) {
            console.error("Failed to capture table screenshot:", err);
            announceExportStatus("Could not capture table screenshot.");
            if (labelEl) labelEl.textContent = "Export";
        } finally {
            stage.remove();
            exportBusy = false;
            syncSelectedOnlyButton();
            if (labelEl && !exportFeedbackTimers.has("btnExport")) {
                labelEl.textContent = "Export";
            }
        }
    }

    async function exportChartScreenshot() {
        const count = state.selectedTickers.size;
        const liveCard = document.getElementById("chartCard");
        const liveCanvas = document.getElementById("mainChart");
        if (count === 0 || !liveCard || !liveCanvas || exportBusy) return;

        const labelEl = document.getElementById("chartExportBtnLabel");
        exportBusy = true;
        syncSelectedOnlyButton();
        if (labelEl) labelEl.textContent = "Capturing…";

        const stage = document.createElement("div");
        stage.className = "export-capture-stage";
        stage.setAttribute("aria-hidden", "true");

        try {
            const cardClone = liveCard.cloneNode(true);
            cardClone.classList.add("export-capture-chart");
            cardClone.style.width = `${Math.round(liveCard.getBoundingClientRect().width)}px`;

            // Remove interactive chrome & tooltip from the captured image
            cardClone.querySelector("#chartTooltip")?.remove();
            cardClone.querySelector("#btnChartExport")?.remove();
            cardClone.querySelector("#chartExportMenu")?.remove();
            cardClone.querySelectorAll(".chip-remove").forEach(el => el.remove());

            // Replace cloned blank canvas with a crisp raster snapshot of the live Chart.js canvas
            const clonedCanvas = cardClone.querySelector("canvas");
            let chartImg = null;
            if (clonedCanvas) {
                chartImg = document.createElement("img");
                chartImg.className = "chart-canvas-img";
                chartImg.alt = "";
                chartImg.src = liveCanvas.toDataURL("image/png");
                clonedCanvas.replaceWith(chartImg);
            }

            // Strip duplicate IDs inside off-screen clone
            cardClone.removeAttribute("id");
            cardClone.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));

            stage.appendChild(cardClone);
            document.body.appendChild(stage);

            if (chartImg && typeof chartImg.decode === "function") {
                await chartImg.decode().catch(() => {});
            }
            if (document.fonts && document.fonts.ready) {
                await document.fonts.ready;
            }
            await new Promise(resolve => requestAnimationFrame(resolve));

            const { domToPng } = await loadModernScreenshot();
            const bgColor = getComputedStyle(cardClone).backgroundColor;
            const dataUrl = await domToPng(cardClone, {
                scale: 2,
                backgroundColor: bgColor
            });

            triggerDownload(dataUrl, `etf-dash-chart-${state.timeframe}-${getExportFileStamp()}.png`);
            flashExportFeedback(
                "btnChartExport",
                "chartExportBtnLabel",
                "PNG saved",
                `Downloaded chart screenshot (${state.timeframe}) for ${count} selected ETFs.`
            );
        } catch (err) {
            console.error("Failed to capture chart screenshot:", err);
            announceExportStatus("Could not capture chart screenshot.");
            if (labelEl) labelEl.textContent = "Export";
        } finally {
            stage.remove();
            exportBusy = false;
            syncSelectedOnlyButton();
            if (labelEl && !exportFeedbackTimers.has("btnChartExport")) {
                labelEl.textContent = "Export";
            }
        }
    }

    function positionExportMenuFallback(trigger, menu) {
        const rect = trigger.getBoundingClientRect();
        const menuRect = menu.getBoundingClientRect();
        const gap = 6;
        const margin = 8;

        let left = rect.right - menuRect.width;
        left = Math.max(margin, Math.min(left, window.innerWidth - menuRect.width - margin));

        let top = rect.bottom + gap;
        if (top + menuRect.height > window.innerHeight - margin && rect.top - gap - menuRect.height >= margin) {
            top = rect.top - gap - menuRect.height;
        }
        top = Math.max(margin, top);

        menu.style.left = `${Math.round(left)}px`;
        menu.style.top = `${Math.round(top)}px`;
    }

    function bindExportMenu({ triggerId, menuId, onAction }) {
        const trigger = document.getElementById(triggerId);
        const menu = document.getElementById(menuId);
        if (!trigger || !menu) return;

        const group = menu.querySelector('[focusgroup~="menu"]');
        if (!group) return;

        // Invoker commands fallback: use popovertarget when commandfor is unsupported
        if (!("commandForElement" in HTMLButtonElement.prototype)) {
            trigger.setAttribute("popovertarget", menuId);
        }

        const getMenuItems = () =>
            Array.from(group.querySelectorAll("button.export-menu-item"))
                .filter(item => !item.disabled && item.getAttribute("aria-disabled") !== "true");

        // Focusgroup fallback for browsers without native focusgroup support
        if (!("focusGroup" in HTMLElement.prototype)) {
            group.setAttribute("role", "menu");
            group.querySelectorAll("button:not([role])").forEach(item => {
                item.setAttribute("role", "menuitem");
            });
            group.addEventListener("keydown", event => {
                if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
                const items = getMenuItems();
                const current = items.indexOf(document.activeElement);
                if (current < 0 || items.length === 0) return;
                const next = event.key === "Home"
                    ? 0
                    : event.key === "End"
                        ? items.length - 1
                        : (current + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
                event.preventDefault();
                event.stopImmediatePropagation();
                items[next].focus({ preventScroll: true });
            }, true);
        }

        const supportsAnchorPos = typeof CSS !== "undefined" && typeof CSS.supports === "function"
            && CSS.supports("position-area: block-end");

        let pointerPressed = false;
        let enterOnOpen = false;

        trigger.addEventListener("pointerdown", () => {
            pointerPressed = true;
        });

        trigger.addEventListener("click", () => {
            if (!pointerPressed) {
                enterOnOpen = true;
            }
        });

        trigger.addEventListener("keydown", event => {
            if (event.key === "ArrowDown") {
                event.preventDefault();
                if (menu.matches(":popover-open")) {
                    const first = getMenuItems()[0];
                    if (first) first.focus({ preventScroll: true });
                } else {
                    enterOnOpen = true;
                    trigger.click();
                }
            }
        });

        menu.addEventListener("toggle", event => {
            const isOpen = event.newState === "open";
            trigger.setAttribute("aria-expanded", String(isOpen));
            if (isOpen) {
                if (!supportsAnchorPos) {
                    positionExportMenuFallback(trigger, menu);
                }
                if (enterOnOpen) {
                    const first = getMenuItems()[0];
                    if (first) first.focus({ preventScroll: true });
                } else if (pointerPressed) {
                    trigger.focus({ preventScroll: true });
                }
            }
            pointerPressed = false;
            enterOnOpen = false;
        });

        // Hover follows focus on menu items
        group.addEventListener("pointermove", event => {
            const item = event.target.closest("button.export-menu-item");
            if (!item || item.disabled || document.activeElement === item) return;
            item.focus({ preventScroll: true });
        });

        // Escape & Tab handling inside menu
        menu.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                if (menu.matches(":popover-open")) {
                    menu.hidePopover();
                }
                trigger.focus({ preventScroll: true });
            } else if (event.key === "Tab") {
                if (menu.matches(":popover-open")) {
                    menu.hidePopover();
                }
            }
        });

        // Close when focus moves outside trigger and menu
        document.addEventListener("focusin", event => {
            if (!menu.matches(":popover-open")) return;
            if (!menu.contains(event.target) && event.target !== trigger) {
                menu.hidePopover();
            }
        });

        // Menu item activation
        group.addEventListener("click", event => {
            const item = event.target.closest("button.export-menu-item");
            if (!item || item.disabled) return;
            const action = item.dataset.export;
            if (menu.matches(":popover-open")) {
                menu.hidePopover();
            }
            trigger.focus({ preventScroll: true });
            onAction(action);
        });
    }

    function initExportMenu() {
        // Conditional Popover API polyfill for older browsers
        if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
            import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
        }

        bindExportMenu({
            triggerId: "btnExport",
            menuId: "exportMenu",
            onAction: action => {
                if (action === "screenshot") exportSelectedScreenshot();
                else if (action === "json") exportSelectedJSON();
                else if (action === "copy") copySelectedJSON();
            }
        });

        bindExportMenu({
            triggerId: "btnChartExport",
            menuId: "chartExportMenu",
            onAction: action => {
                if (action === "screenshot") exportChartScreenshot();
                else if (action === "json") exportChartJSON();
                else if (action === "copy") copyChartJSON();
            }
        });
    }

    /* ======================================================================
       Events & Initialization
       ====================================================================== */

    function initEvents() {
        // Theme switcher (auto / light / dark)
        document.querySelectorAll(".theme-btn").forEach(btn => {
            btn.addEventListener("click", () => applyTheme(btn.dataset.theme));
        });

        DARK_MQL.addEventListener("change", () => {
            updateThemeButtons();
            if (state.theme === "auto") syncChartTheme();
        });

        window.addEventListener("storage", e => {
            if (e.key === THEME_KEY) {
                applyTheme(getStoredTheme(), { persist: false });
            } else if (e.key === PREFS_KEY && ETF_DATA.length > 0) {
                applyStoredPrefs(loadStoredPrefs());
                syncFilterControlsUI();
                updateRowFavoriteStyles();
                renderCategoryFilters();
                applyFilterAndSort();
                renderChart();
            }
        });

        // Market selector (US / EU / All)
        document.querySelectorAll(".market-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const nextMarket = btn.dataset.market;
                if (!VALID_MARKETS.has(nextMarket) || nextMarket === state.market) return;
                state.market = nextMarket;
                let selectionChanged = false;
                for (const ticker of Array.from(state.selectedTickers)) {
                    const etf = ETF_MAP.get(ticker);
                    if (!etf || !matchesMarket(etf)) {
                        state.selectedTickers.delete(ticker);
                        selectionChanged = true;
                    }
                }
                reconcileSelectedOnly();
                syncFilterControlsUI();
                savePrefs();
                renderCategoryFilters();
                applyFilterAndSort();
                if (selectionChanged) renderChart();
            });
        });

        // Timeframe selector
        document.querySelectorAll(".tf-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                state.timeframe = btn.dataset.tf;
                syncFilterControlsUI();
                savePrefs();
                renderChart();
            });
        });

        // Search input
        const searchInput = document.getElementById("searchInput");
        const searchClear = document.getElementById("searchClear");
        searchInput.addEventListener("input", e => {
            state.search = e.target.value;
            searchClear.hidden = state.search.length === 0;
            applyFilterAndSort();
        });
        searchClear.addEventListener("click", () => {
            searchInput.value = "";
            state.search = "";
            searchClear.hidden = true;
            applyFilterAndSort();
            searchInput.focus();
        });

        // Streak direction
        document.querySelectorAll(".sdir-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                state.streakDir = btn.dataset.dir;
                syncFilterControlsUI();
                savePrefs();
                applyFilterAndSort();
            });
        });

        // Streak min days
        document.querySelectorAll(".smin-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                state.streakMin = parseInt(btn.dataset.min, 10);
                syncFilterControlsUI();
                savePrefs();
                applyFilterAndSort();
            });
        });

        // Table view mode (Returns vs 52W Range)
        document.querySelectorAll(".view-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const nextView = btn.dataset.view;
                if (!VALID_TABLE_VIEWS.has(nextView) || nextView === state.tableView) return;
                state.tableView = nextView;
                reconcileSortKeyForView();
                syncFilterControlsUI();
                savePrefs();
                applyFilterAndSort();
            });
        });

        // Selected only filter
        document.getElementById("btnSelectedOnly").addEventListener("click", () => {
            state.selectedOnly = !state.selectedOnly;
            syncSelectedOnlyButton();
            savePrefs();
            applyFilterAndSort();
        });

        // Top 5 / Bottom 5 / Clear
        document.getElementById("btnTop5").addEventListener("click", () => {
            state.selectedTickers = new Set(getTopTickers("best", 5));
            onSelectionChanged();
        });

        document.getElementById("btnBottom5").addEventListener("click", () => {
            state.selectedTickers = new Set(getTopTickers("worst", 5));
            onSelectionChanged();
        });

        document.getElementById("btnSelectAll").addEventListener("click", () => {
            const visible = ETF_DATA.filter(matchesFilters);
            state.selectedTickers = new Set(visible.map(e => e.ticker));
            onSelectionChanged();
        });

        document.getElementById("btnClear").addEventListener("click", () => {
            state.selectedTickers.clear();
            onSelectionChanged();
        });

        // Clear line highlight on Escape
        window.addEventListener("keydown", e => {
            if (e.key === "Escape" && state.highlightedTickers.size > 0) {
                clearHighlightedTickers();
            }
        });

        // Sortable table (Invoker Commands + click fallback)
        const table = document.getElementById("etfTable");
        table.addEventListener("command", event => {
            if (event.command === "--sort" && event.source) {
                sortByHeaderButton(event.source);
            }
        });
        if (!("commandForElement" in HTMLButtonElement.prototype)) {
            for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
                button.addEventListener("click", () => sortByHeaderButton(button));
            }
        }

        // Export selected ETFs dropdown menu
        initExportMenu();
    }

    async function loadData() {
        const metaEl = document.getElementById("dataMeta");
        const errorBanner = document.getElementById("errorBanner");

        try {
            const res = await fetch("./data.json", { cache: "no-cache" });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const payload = await res.json();

            const rawCategories = Array.isArray(payload.categories) && payload.categories.length > 0
                ? payload.categories
                : ["All"];
            if (rawCategories.includes(FAVORITES_CATEGORY)) {
                CATEGORIES = [...rawCategories];
            } else {
                const allIdx = rawCategories.indexOf("All");
                CATEGORIES = allIdx >= 0
                    ? [...rawCategories.slice(0, allIdx + 1), FAVORITES_CATEGORY, ...rawCategories.slice(allIdx + 1)]
                    : [FAVORITES_CATEGORY, ...rawCategories];
            }
            TRADING_DATES = payload.dates || [];
            DATA_LAST_TRADING_DATE = payload.last_trading_date || "";
            const idx1W = getStartIndex("1W");
            const idx3M = getStartIndex("3M");
            const idx6M = getStartIndex("6M");
            ETF_DATA = (payload.etfs || []).map(etf => {
                const prices = etf.prices || [];
                const last = etf.lastPrice;
                const ret1W = typeof etf.ret1W === "number"
                    ? etf.ret1W
                    : (prices[idx1W] ? Number((((last / prices[idx1W]) - 1) * 100).toFixed(2)) : 0);
                const ret3M = typeof etf.ret3M === "number"
                    ? etf.ret3M
                    : (prices[idx3M] ? Number((((last / prices[idx3M]) - 1) * 100).toFixed(2)) : 0);
                const ret6M = typeof etf.ret6M === "number"
                    ? etf.ret6M
                    : (prices[idx6M] ? Number((((last / prices[idx6M]) - 1) * 100).toFixed(2)) : 0);
                const momentum = computeMomentumScore(etf.ret1M, ret3M, ret6M, etf.ret1Y);
                const range52w = compute52WRange(prices, last);
                return {
                    ...etf,
                    ret1W,
                    ret3M,
                    ret6M,
                    momentum,
                    ...range52w
                };
            });

            ETF_MAP.clear();
            for (const etf of ETF_DATA) ETF_MAP.set(etf.ticker, etf);

            applyStoredPrefs(loadStoredPrefs());
            syncFilterControlsUI();

            const lastDateLabel = payload.last_trading_date ? formatDate(payload.last_trading_date) : "—";
            const sessions = payload.sessions || TRADING_DATES.length;
            metaEl.innerHTML = `
                <span class="status-dot status-dot--ok"></span>
                Last close: ${lastDateLabel} · ${sessions} sessions · Real data (Yahoo Finance)
            `;

            renderCategoryFilters();
            buildTableRows();
            applyFilterAndSort();
            renderChart();
        } catch (err) {
            console.error("Error loading data.json:", err);
            metaEl.innerHTML = `
                <span class="status-dot status-dot--error"></span>
                Failed to load data.json
            `;
            errorBanner.hidden = false;
            errorBanner.innerHTML = `
                Could not load <code>data.json</code> (${err.message}).
                If you opened <code>index.html</code> directly as a local file, serve the folder with
                <code>python3 -m http.server 8000</code> and open <code>http://localhost:8000</code>.
            `;
        }
    }

    window.addEventListener("DOMContentLoaded", () => {
        applyTheme(getStoredTheme(), { persist: false });
        initEvents();
        loadData();
    });
})();
