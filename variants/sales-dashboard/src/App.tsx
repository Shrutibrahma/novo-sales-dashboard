import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ForecastChart, GroupedMonthlyChart, RankedBars, StackedStageBar, WorkbookMiniChart } from "./charts";
import { className, metric, money, moneyFull, percent, shortDate } from "./format";
import { buildSheetInsight, formatInsightNumber, type InsightBrief, type InsightChart, type SheetInsight } from "./sheetInsights";
import type { DashboardModel, Filters, Opportunity, WorkbookChart, WorkbookSheet, WorkbookSheetManifest, WorkbookSheetRow, WorkbookSheetSummary, WonRecord } from "./types";

const NAV = ["Dashboard", "Workbook", "Sheets", "Pipeline", "Forecast", "Orders", "Settings"] as const;
type Page = typeof NAV[number];

const DEFAULT_FILTERS: Filters = {
  query: "",
  owner: "",
  stage: "",
  tier: "",
  businessUnit: ""
};

export default function App() {
  const [model, setModel] = useState<DashboardModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<Page>("Dashboard");
  const [filters, setFilters] = useState<Filters>(() => {
    try {
      return { ...DEFAULT_FILTERS, ...JSON.parse(localStorage.getItem("novo.sales.filters") || "{}") };
    } catch {
      return DEFAULT_FILTERS;
    }
  });
  const [theme, setTheme] = useState(() => localStorage.getItem("novo.sales.theme") || "dark");
  const [selected, setSelected] = useState<Opportunity | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("novo.sales.theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("novo.sales.filters", JSON.stringify(filters));
  }, [filters]);

  useEffect(() => {
    fetch("/data/dashboard_model.json", { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`Dashboard model failed to load (${response.status})`);
        return response.json();
      })
      .then(setModel)
      .catch(err => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const filteredRecords = useMemo(() => {
    if (!model) return [];
    const query = filters.query.trim().toLowerCase();
    return model.pages.pipeline.records.filter(row => {
      if (filters.owner && row.owner !== filters.owner) return false;
      if (filters.stage && row.effectiveStage !== filters.stage) return false;
      if (filters.tier && row.tier !== filters.tier) return false;
      if (filters.businessUnit && row.businessUnit !== filters.businessUnit) return false;
      if (query && !row.company.toLowerCase().includes(query) && !String(row.id).includes(query)) return false;
      return true;
    });
  }, [filters, model]);

  if (error) return <ErrorState message={error} />;
  if (!model) return <LoadingState />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span>NP</span><strong>Novo Precision</strong></div>
        <nav aria-label="Dashboard pages">
          {NAV.map(item => (
            <button key={item} className={className("nav-item", page === item && "active")} onClick={() => setPage(item)}>
              {item}
            </button>
          ))}
        </nav>
        <div className="sidebar-meta">
          <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "Light theme" : "Dark theme"}</button>
          <span className="certified">Certified model</span>
        </div>
      </aside>

      <main>
        <Header model={model} page={page} />
        {page === "Dashboard" && <DashboardPage model={model} />}
        {page === "Workbook" && <WorkbookPage model={model} />}
        {page === "Sheets" && <SheetsPage asOfDate={model.meta.asOfDate} />}
        {page === "Pipeline" && <PipelinePage model={model} filters={filters} setFilters={setFilters} records={filteredRecords} onSelect={setSelected} />}
        {page === "Forecast" && <ForecastPage model={model} />}
        {page === "Orders" && <OrdersPage model={model} onSelect={id => {
          const match = model.pages.pipeline.records.find(row => row.id === id);
          if (match) setSelected(match);
        }} />}
        {page === "Settings" && <SettingsPage model={model} />}
      </main>

      {selected && <OpportunityDrawer record={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function Header({ model, page }: { model: DashboardModel; page: Page }) {
  return (
    <header className="topbar">
      <div>
        <p>{model.meta.modelName}</p>
        <h1>{page}</h1>
      </div>
      <div className="status-strip">
        <span>Last refreshed <strong>{model.meta.lastRefreshed.replace("T", " ")}</strong></span>
        <span>As of <strong>{model.meta.asOfDate}</strong></span>
        <span>Rule <strong>Value &gt; {moneyFull(model.meta.qualifyingFloor)}</strong></span>
        <span>Quality <strong>{model.pages.settings.validation.score}/100</strong></span>
      </div>
    </header>
  );
}

function DashboardPage({ model }: { model: DashboardModel }) {
  return (
    <section className="page-grid dashboard-layout">
      <KpiRail model={model} />
      <Panel title="Qualified Pipeline By Month" subtitle="Trend uses one fixed value scale across quoted, weighted, and won." wide>
        <GroupedMonthlyChart data={model.pages.dashboard.monthly} />
      </Panel>
      <Panel title="Stage Mix" subtitle="Part-to-whole by value, not a decorative pie.">
        <StackedStageBar data={model.pages.dashboard.stageMix} />
      </Panel>
      <Panel title="Rep Coverage" subtitle="Sorted by active open value.">
        <RankedBars data={model.pages.dashboard.repCoverage} />
      </Panel>
      <Panel title="Action Queue" subtitle="Expired, near-expiry, and large active opportunities.">
        <Queue rows={model.pages.dashboard.actionQueue} />
      </Panel>
      <Panel title="Outlier Opportunities" subtitle="Largest values annotated for review.">
        <Outliers rows={model.pages.dashboard.outliers} />
      </Panel>
    </section>
  );
}

function WorkbookPage({ model }: { model: DashboardModel }) {
  const workbook = model.pages.workbookDashboard;
  const [businessUnit, setBusinessUnit] = useState("");
  const [metricName, setMetricName] = useState("");
  const charts = workbook.charts.filter(chart => {
    if (businessUnit && chart.businessUnit !== businessUnit) return false;
    if (metricName && chart.metric !== metricName) return false;
    return true;
  });

  return (
    <section className="page-grid workbook-layout">
      <div className="callout"><strong>Workbook reconstruction:</strong> {workbook.chartCount} embedded charts read from the workbook's <code>{workbook.dashboardSheet}</code> sheet. Each card keeps the original source sheet and cell range.</div>
      <TrendSummary charts={workbook.charts} />
      <Panel title="Workbook Filters" subtitle="These filters apply only to the native workbook dashboard reconstruction.">
        <div className="filters workbook-filters">
          <label>Business<select value={businessUnit} onChange={e => setBusinessUnit(e.target.value)}><option value="">All</option>{workbook.businessUnits.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Metric<select value={metricName} onChange={e => setMetricName(e.target.value)}><option value="">All</option>{workbook.metrics.map(value => <option key={value}>{value}</option>)}</select></label>
          <button onClick={() => { setBusinessUnit(""); setMetricName(""); }}>Reset</button>
        </div>
      </Panel>
      <Panel title="Source Range Issues" subtitle="Warnings discovered while reading workbook chart definitions.">
        {workbook.issues.length === 0 ? <div className="empty small">No workbook chart source warnings.</div> : <div className="issue-list">{workbook.issues.map(issue => <div key={`${issue.code}-${issue.valueRange}`}><strong>{issue.severity}</strong><span>{issue.message}</span></div>)}</div>}
      </Panel>
      <Panel title="Native Sales Dashboard Charts" subtitle={`${charts.length} charts after workbook filters.`} wide>
        <div className="workbook-chart-grid">
          {charts.map(chart => <WorkbookChartCard chart={chart} key={chart.chartId} />)}
        </div>
      </Panel>
    </section>
  );
}

function TrendSummary({ charts }: { charts: WorkbookChart[] }) {
  const up = charts.filter(chart => chart.trend.direction === "up").length;
  const down = charts.filter(chart => chart.trend.direction === "down").length;
  const flat = charts.filter(chart => chart.trend.direction === "flat").length;
  const biggestUp = [...charts].filter(chart => chart.trend.changePct !== null).sort((a, b) => Number(b.trend.changePct) - Number(a.trend.changePct))[0];
  const biggestDown = [...charts].filter(chart => chart.trend.changePct !== null).sort((a, b) => Number(a.trend.changePct) - Number(b.trend.changePct))[0];
  return (
    <section className="trend-summary" aria-label="Workbook movement summary">
      <article className="up"><span>Increasing</span><strong>{up}</strong><small>latest vs prior point</small></article>
      <article className="down"><span>Decreasing</span><strong>{down}</strong><small>latest vs prior point</small></article>
      <article><span>Flat / new</span><strong>{flat}</strong><small>no movement or no prior</small></article>
      <article className="up"><span>Largest increase</span><strong>{biggestUp ? percent(Number(biggestUp.trend.changePct)) : "n/a"}</strong><small>{biggestUp?.title || "No prior data"}</small></article>
      <article className="down"><span>Largest decrease</span><strong>{biggestDown ? percent(Number(biggestDown.trend.changePct)) : "n/a"}</strong><small>{biggestDown?.title || "No prior data"}</small></article>
    </section>
  );
}

function WorkbookChartCard({ chart }: { chart: WorkbookChart }) {
  const trend = chart.trend;
  const changeLabel = trend.changeValue === null ? "No prior point" : `${trend.changeValue >= 0 ? "+" : ""}${moneyFull(trend.changeValue)}`;
  const percentLabel = trend.changePct === null ? "" : `${trend.changePct >= 0 ? "+" : ""}${percent(trend.changePct)}`;
  return (
    <article className={className("workbook-card", trend.direction)}>
      <header>
        <div><h3>{chart.title}</h3><p>{chart.businessUnit} | {chart.metric}</p></div>
        <strong>{trend.latestValue === null ? "n/a" : money(trend.latestValue)}</strong>
      </header>
      <div className="workbook-math">
        <div><span>Latest</span><strong>{trend.latestLabel || "n/a"}</strong></div>
        <div><span>Prior</span><strong>{trend.previousValue === null ? "n/a" : money(trend.previousValue)}</strong></div>
        <div><span>Change</span><strong>{changeLabel}</strong></div>
        <div><span>%</span><strong>{percentLabel || "n/a"}</strong></div>
      </div>
      <WorkbookMiniChart chart={chart} />
      <footer>
        <span>Total visible history: {money(chart.total)}</span>
        <span>{chart.sourceSheet}</span>
        <code>{chart.valueRange}</code>
        {chart.nullCount > 0 && <em>{chart.nullCount} blank/error points</em>}
      </footer>
    </article>
  );
}

const PRIORITY_SHEETS = [
  "E.  New Sales",
  "G. Contact List",
  "Contact List-NMFE",
  "E. Won",
  "F. Lost",
  "Sales Charting",
  "Valuestream Sales Breakdown",
  "New NMFE Sales Breakdown",
  "NMFE Sales Breakdown",
  "Lost Machining Jobs",
];

function SheetsPage({ asOfDate }: { asOfDate: string }) {
  const [manifest, setManifest] = useState<WorkbookSheetManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [sheet, setSheet] = useState<WorkbookSheet | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 50;

  useEffect(() => {
    fetch("/data/workbook_sheet_manifest.json", { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`Workbook sheet manifest failed to load (${response.status})`);
        return response.json();
      })
      .then((next: WorkbookSheetManifest) => {
        setManifest(next);
        const preferred = next.sheets.find(row => row.name === "E.  New Sales") || next.sheets[0];
        setSelectedSlug(preferred?.slug || "");
      })
      .catch(err => setManifestError(err instanceof Error ? err.message : String(err)));
  }, []);

  useEffect(() => {
    if (!selectedSlug) return;
    setSheet(null);
    setSheetError(null);
    setPage(0);
    fetch(`/data/sheets/${selectedSlug}.json`, { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`Workbook sheet ${selectedSlug} failed to load (${response.status})`);
        return response.json();
      })
      .then(setSheet)
      .catch(err => setSheetError(err instanceof Error ? err.message : String(err)));
  }, [selectedSlug]);

  const selectedSummary = manifest?.sheets.find(row => row.slug === selectedSlug) || null;
  const visibleRows = useMemo(() => {
    if (!sheet) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return sheet.rows;
    return sheet.rows.filter(row => String(row.rowNumber).includes(needle) || row.values.some(value => String(value ?? "").toLowerCase().includes(needle)));
  }, [query, sheet]);
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = visibleRows.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const insight = useMemo(() => sheet ? buildSheetInsight(sheet, visibleRows, query, asOfDate) : null, [asOfDate, query, sheet, visibleRows]);

  if (manifestError) return <ErrorState message={manifestError} />;
  if (!manifest) return <LoadingState />;

  return (
    <section className="page-grid sheets-layout">
      <div className="callout"><strong>Analyst agent:</strong> the selected workbook tab is interpreted into signals, risks, drivers, and next actions. Raw rows stay below only for proof.</div>
      <Panel title="Sheet Navigator" subtitle="Choose a source tab. The app loads one tab at a time, interprets it, then keeps the raw rows below for audit." wide>
        <div className="sheet-controls">
          <label>Workbook sheet<select value={selectedSlug} onChange={e => setSelectedSlug(e.target.value)}>{manifest.sheets.map(row => <option key={row.slug} value={row.slug}>{row.name}</option>)}</select></label>
          <label>Search within sheet<input value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder="company, email, row number, value..." /></label>
        </div>
        <div className="priority-sheets">
          {PRIORITY_SHEETS.map(name => {
            const match = manifest.sheets.find(row => row.name === name);
            if (!match) return null;
            return <button key={match.slug} className={className(selectedSlug === match.slug && "active")} onClick={() => setSelectedSlug(match.slug)}>{name}</button>;
          })}
        </div>
      </Panel>
      {insight && <SheetIntelligence insight={insight} />}
      {!insight && selectedSummary && <Panel title="Building Sheet Intelligence" subtitle={`${selectedSummary.name} is loading.`} wide><div className="empty">Loading sheet analytics...</div></Panel>}
      <Panel title="Audit Table" subtitle={selectedSummary ? `${selectedSummary.name}: source rows for manual verification and spot checks.` : "Select a sheet."} wide>
        {sheetError && <div className="empty">{sheetError}</div>}
        {!sheet && !sheetError && <div className="empty">Loading sheet...</div>}
        {sheet && (
          <>
            <SheetTable sheet={sheet} rows={pageRows} />
            <div className="pager">
              <button disabled={safePage === 0} onClick={() => setPage(Math.max(0, safePage - 1))}>Prev</button>
              <span>Page {safePage + 1} of {pageCount} | rows {safePage * pageSize + 1}-{Math.min(visibleRows.length, safePage * pageSize + pageRows.length)} of {visibleRows.length}</span>
              <button disabled={safePage >= pageCount - 1} onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}>Next</button>
            </div>
          </>
        )}
      </Panel>
    </section>
  );
}

function SheetIntelligence({ insight }: { insight: SheetInsight }) {
  return (
    <section className="sheet-intelligence">
      <div className="insight-heading">
        <div>
          <span>Analyst Agent</span>
          <h2>{insight.title}</h2>
          <p>{insight.subtitle}</p>
        </div>
      </div>
      <AnalystBriefCard brief={insight.brief} />
      <div className="insight-kpis">
        {insight.kpis.map(kpi => (
          <article className={className("insight-kpi", `tone-${kpi.tone}`)} key={kpi.label}>
            <span>{kpi.label}</span>
            <strong>{kpi.value}</strong>
            <small>{kpi.detail}</small>
          </article>
        ))}
      </div>
      <div className="insight-chart-grid">
        {insight.charts.map(chart => <InsightBarPanel chart={chart} key={chart.title} />)}
      </div>
    </section>
  );
}

function AnalystBriefCard({ brief }: { brief: InsightBrief }) {
  return (
    <article className="agent-brief">
      <header>
        <div>
          <span>Readout</span>
          <h3>{brief.headline}</h3>
        </div>
        <strong>{brief.confidence} confidence</strong>
      </header>
      <p>{brief.summary}</p>
      <div className="agent-findings">
        {brief.findings.map(finding => <span key={finding}>{finding}</span>)}
      </div>
      <footer><span>Recommended action</span><strong>{brief.action}</strong></footer>
    </article>
  );
}

function InsightBarPanel({ chart }: { chart: InsightChart }) {
  const max = Math.max(1, ...chart.rows.map(row => Math.abs(row.value)));
  return (
    <article className="insight-chart">
      <header>
        <h3>{chart.title}</h3>
        <p>{chart.subtitle}</p>
      </header>
      <div className="insight-bars">
        {chart.rows.length === 0 && <div className="empty small">No chartable values in this view.</div>}
        {chart.rows.map(row => (
          <div className={className("insight-bar-row", row.tone && `tone-${row.tone}`)} key={`${chart.title}-${row.label}`}>
            <span>{row.label}</span>
            <div className="bar-track"><i style={{ width: `${Math.max(3, Math.abs(row.value) / max * 100)}%` }} /></div>
            <strong>{formatInsightNumber(row.value, chart.format)}</strong>
            {row.detail && <em>{row.detail}</em>}
          </div>
        ))}
      </div>
    </article>
  );
}

function SheetSummaryCard({ sheet, visibleCount }: { sheet: WorkbookSheetSummary; visibleCount: number }) {
  return (
    <Panel title="Sheet Summary" subtitle="Basic math and structure from the workbook export.">
      <div className="sheet-summary">
        <article><span>Rows</span><strong>{sheet.rowCount.toLocaleString()}</strong><small>{sheet.nonEmptyRows.toLocaleString()} non-empty</small></article>
        <article><span>Columns</span><strong>{sheet.columnCount.toLocaleString()}</strong><small>header row {sheet.headerRow ?? "not detected"}</small></article>
        <article><span>Visible rows</span><strong>{visibleCount.toLocaleString()}</strong><small>after search</small></article>
        <article><span>Numeric cells</span><strong>{sheet.numericCells.toLocaleString()}</strong><small>{money(sheet.numericTotal)} raw total</small></article>
      </div>
    </Panel>
  );
}

function SheetTable({ sheet, rows }: { sheet: WorkbookSheet; rows: WorkbookSheetRow[] }) {
  const minWidth = Math.max(980, sheet.columns.length * 124 + 88);
  return (
    <div className="sheet-table-wrap">
      <table className="sheet-table" style={{ minWidth }}>
        <thead>
          <tr>
            <th className="row-num">Row</th>
            {sheet.columns.map(column => <th key={column.key}><span>{column.letter}</span>{column.header && <em>{column.header}</em>}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.rowNumber} className={row.rowNumber === sheet.headerRow ? "header-source-row" : undefined}>
              <td className="row-num">{row.rowNumber}</td>
              {sheet.columns.map((column, index) => {
                const value = row.values[index];
                return <td key={column.key} className={className(value == null && "blank", typeof value === "number" && "numeric")}>{formatSheetCell(value)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatSheetCell(value: string | number | boolean | null) {
  if (value == null || value === "") return "";
  if (typeof value === "number") return Math.abs(value) >= 1000 ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(value);
  return String(value);
}

function KpiRail({ model }: { model: DashboardModel }) {
  return (
    <section className="kpi-grid" aria-label="Certified KPI summary">
      {model.kpis.slice(0, 7).map(kpi => (
        <article className="kpi" key={kpi.id}>
          <span>{kpi.label}</span>
          <strong>{metric(kpi.value, kpi.format)}</strong>
          <small>{kpi.target == null ? "No signed target" : `Target ${metric(kpi.target, kpi.format)}`}</small>
          <em>{kpi.owner}</em>
        </article>
      ))}
    </section>
  );
}

function PipelinePage({
  model,
  filters,
  setFilters,
  records,
  onSelect
}: {
  model: DashboardModel;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  records: Opportunity[];
  onSelect: (record: Opportunity) => void;
}) {
  return (
    <section className="page-grid pipeline-layout">
      <Panel title="Global Filters" subtitle="Filter state persists while navigating between pages." wide>
        <div className="filters">
          <label>Search<input value={filters.query} onChange={e => setFilters({ ...filters, query: e.target.value })} placeholder="company or ID" /></label>
          <label>Owner<select value={filters.owner} onChange={e => setFilters({ ...filters, owner: e.target.value })}><option value="">All</option>{model.pages.pipeline.filters.owners.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Stage<select value={filters.stage} onChange={e => setFilters({ ...filters, stage: e.target.value })}><option value="">All</option>{model.pages.pipeline.filters.stages.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Tier<select value={filters.tier} onChange={e => setFilters({ ...filters, tier: e.target.value })}><option value="">All</option>{model.pages.pipeline.filters.tiers.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Business<select value={filters.businessUnit} onChange={e => setFilters({ ...filters, businessUnit: e.target.value })}><option value="">All</option>{model.pages.pipeline.filters.businessUnits.map(value => <option key={value}>{value}</option>)}</select></label>
          <button onClick={() => exportPipelineCsv(records, model)}>Export CSV</button>
          <button onClick={() => setFilters(DEFAULT_FILTERS)}>Reset</button>
        </div>
      </Panel>
      <Panel title="Transaction Detail" subtitle={`${records.length} records after filters; every row keeps source sheet and source row.`} wide>
        {records.length === 0 ? <EmptyState /> : <OpportunityTable rows={records} onSelect={onSelect} />}
      </Panel>
    </section>
  );
}

function ForecastPage({ model }: { model: DashboardModel }) {
  const probability = model.pages.forecast.probabilityModel;
  return (
    <section className="page-grid forecast-layout">
      <KpiRail model={model} />
      <Panel title="Forecast Engine" subtitle="Booked won plus weighted active open; expired value is separated for review.">
        <ForecastChart data={model.pages.forecast.forecastByMonth} />
      </Panel>
      <Panel title="Probability Model" subtitle="Governed in config, not duplicated across dashboard tabs.">
        <div className="definition-list">
          {Object.entries(probability).map(([key, value]) => (
            <div key={key}><span>{key}</span><strong>{typeof value === "object" ? "See overrides" : `${value}%`}</strong></div>
          ))}
        </div>
      </Panel>
      <Panel title="Potential Mix" subtitle="Active open value by workbook potential.">
        <RankedBars data={model.pages.forecast.potentialMix} />
      </Panel>
      <Panel title="Forecast Risk" subtitle="Issues that can move the forecast materially.">
        <div className="risk-grid">
          <article><span>Expired review</span><strong>{money(model.pages.forecast.risk.expiredValue)}</strong><small>{model.pages.forecast.risk.expiredCount} records</small></article>
          <article><span>Tier 1 active</span><strong>{model.pages.forecast.risk.tier1ActiveCount}</strong><small>large-deal sensitivity</small></article>
          <article><span>Open weighted</span><strong>{money(model.pages.forecast.risk.openWeightedValue)}</strong><small>probability adjusted</small></article>
        </div>
      </Panel>
    </section>
  );
}

function OrdersPage({ model, onSelect }: { model: DashboardModel; onSelect: (id: number) => void }) {
  return (
    <section className="page-grid">
      <div className="callout"><strong>Guardrail:</strong> {model.pages.orders.limitation}</div>
      <Panel title="Won Records By Owner" subtitle="Workbook-derived won records, sorted by value.">
        <RankedBars data={model.pages.orders.byOwner} valueLabel="records" />
      </Panel>
      <Panel title="Won Record Detail" subtitle="These are not ERP order numbers." wide>
        <WonTable rows={model.pages.orders.records} onSelect={onSelect} />
      </Panel>
    </section>
  );
}

function SettingsPage({ model }: { model: DashboardModel }) {
  return (
    <section className="page-grid">
      <Panel title="Data Dictionary" subtitle="Metric definitions, owners, formulas, grain, and latency." wide>
        <table className="data-table">
          <thead><tr><th>Metric</th><th>Owner</th><th>Definition</th><th>Formula</th></tr></thead>
          <tbody>{model.metricDefinitions.map(row => <tr key={row.id}><td>{row.label}</td><td>{row.owner}</td><td>{row.definition}</td><td><code>{row.formula}</code></td></tr>)}</tbody>
        </table>
      </Panel>
      <Panel title="Validation" subtitle="No blank-screen failures; issues are explicit.">
        <div className="validation">
          <strong className={model.pages.settings.validation.status === "pass" ? "pass" : "fail"}>{model.pages.settings.validation.status.toUpperCase()}</strong>
          <span>{model.pages.settings.validation.score}/100 score</span>
          <span>{model.pages.settings.validation.criticalIssues} critical</span>
          <span>{model.pages.settings.validation.warnings} warnings</span>
        </div>
        <div className="check-grid">{model.pages.settings.validation.checks.map(check => <span key={check}>{check.replace(/_/g, " ")}</span>)}</div>
      </Panel>
      <Panel title="Reconciliation" subtitle="Dashboard totals reconciled back to workbook sheets." wide>
        <table className="data-table compact">
          <thead><tr><th>Sheet</th><th>Rows scanned</th><th>Qualified</th><th>Included</th><th>Value</th></tr></thead>
          <tbody>{Object.entries(model.pages.settings.sourceAudit.sheets).map(([sheet, row]) => <tr key={sheet}><td>{sheet}</td><td>{row.rowsScanned}</td><td>{row.qualifiedOverFloor}</td><td>{row.includedInYear}</td><td>{money(row.valueIncluded)}</td></tr>)}</tbody>
        </table>
      </Panel>
      <Panel title="Guardrails" subtitle="Rules enforced before visualizing anything.">
        <ul className="rules">{model.pages.settings.rules.map(rule => <li key={rule}>{rule}</li>)}</ul>
      </Panel>
      <Panel title="Workbook Dashboard Extraction" subtitle="Coverage from the workbook's embedded Sales Dashboard charts.">
        <div className="definition-list">
          <div><span>Charts extracted</span><strong>{model.pages.workbookDashboard.chartCount}</strong></div>
          <div><span>Business views</span><strong>{model.pages.workbookDashboard.businessUnits.join(", ")}</strong></div>
          <div><span>Metrics</span><strong>{model.pages.workbookDashboard.metrics.length}</strong></div>
          <div><span>Warnings</span><strong>{model.pages.workbookDashboard.issues.length}</strong></div>
        </div>
      </Panel>
    </section>
  );
}

function Panel({ title, subtitle, children, wide = false }: { title: string; subtitle: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={className("panel", wide && "wide")}>
      <header><div><h2>{title}</h2><p>{subtitle}</p></div></header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

function Queue({ rows }: { rows: Opportunity[] }) {
  return <div className="queue-list">{rows.slice(0, 8).map(row => <div key={row.id}><strong>{row.company}</strong><span>Q{row.id} | {money(row.value)} | {row.effectiveStage} | row {row.sourceRow}</span><em>{row.daysToExpiry < 0 ? "expired" : `${row.daysToExpiry}d`}</em></div>)}</div>;
}

function Outliers({ rows }: { rows: Opportunity[] }) {
  return <div className="outliers">{rows.map(row => <div key={row.id}><span>{row.company}</span><strong>{money(row.value)}</strong><small>{row.owner} | {row.effectiveStage}</small></div>)}</div>;
}

function OpportunityTable({ rows, onSelect }: { rows: Opportunity[]; onSelect: (record: Opportunity) => void }) {
  return (
    <table className="data-table">
      <thead><tr><th>ID</th><th>Company</th><th>Date</th><th>Value</th><th>Business</th><th>Tier</th><th>Owner</th><th>Stage</th><th>Probability</th><th>Weighted</th><th>Source</th></tr></thead>
      <tbody>{rows.map(row => (
        <tr key={row.id} onClick={() => onSelect(row)}>
          <td><code>Q{row.id}</code></td><td><strong>{row.company}</strong></td><td>{shortDate(row.quoteDate)}</td><td className="num">{moneyFull(row.value)}</td><td>{row.businessUnit}</td><td>{row.tier}</td><td>{row.owner}</td><td><StageBadge stage={row.effectiveStage} /></td><td>{row.closeProbability}%</td><td className="num">{moneyFull(row.weightedValue)}</td><td>{row.sourceSheet} #{row.sourceRow}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function WonTable({ rows, onSelect }: { rows: WonRecord[]; onSelect: (id: number) => void }) {
  return (
    <table className="data-table">
      <thead><tr><th>Record</th><th>Company</th><th>Value</th><th>Owner</th><th>Date</th><th>Status</th><th>Source</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.recordId} onClick={() => onSelect(row.opportunityId)}><td><code>{row.recordId}</code></td><td>{row.company}</td><td className="num">{moneyFull(row.value)}</td><td>{row.owner}</td><td>{shortDate(row.quoteDate)}</td><td>{row.status}</td><td>{row.sourceSheet} #{row.sourceRow}</td></tr>)}</tbody>
    </table>
  );
}

function StageBadge({ stage }: { stage: Opportunity["effectiveStage"] }) {
  return <span className={className("badge", stage.toLowerCase())}>{stage}</span>;
}

function OpportunityDrawer({ record, onClose }: { record: Opportunity; onClose: () => void }) {
  return (
    <div className="drawer-layer" role="dialog" aria-modal="true">
      <button className="scrim" onClick={onClose} aria-label="Close detail drawer" />
      <aside className="drawer">
        <header><div><p>Opportunity Detail</p><h2>{record.company}</h2></div><button onClick={onClose}>Close</button></header>
        <dl>
          <dt>ID</dt><dd>Q{record.id}</dd>
          <dt>Value</dt><dd>{moneyFull(record.value)}</dd>
          <dt>Weighted</dt><dd>{moneyFull(record.weightedValue)} at {record.closeProbability}%</dd>
          <dt>Stage</dt><dd>{record.effectiveStage}</dd>
          <dt>Owner</dt><dd>{record.owner}</dd>
          <dt>Business</dt><dd>{record.businessUnit}</dd>
          <dt>Business rule</dt><dd>{record.businessUnitSource || "Not loaded"}</dd>
          <dt>Source</dt><dd>{record.sourceSheet} row {record.sourceRow}</dd>
          <dt>Date / Expiry</dt><dd>{record.quoteDate} / {record.expiresOn}</dd>
          <dt>Product</dt><dd>{record.product || record.profitCenter || "Not loaded"}</dd>
          <dt>Profit center</dt><dd>{record.profitCenter || "Not loaded"}</dd>
          <dt>Project type</dt><dd>{record.projectType || "Not loaded"}</dd>
          <dt>Contact</dt><dd>{record.contact || "Not loaded"}</dd>
          <dt>Location</dt><dd>{[record.state, record.country].filter(Boolean).join(", ") || "Not loaded"}</dd>
          <dt>Source type</dt><dd>{record.source || "Not loaded"}</dd>
        </dl>
        <p className="notes">{record.notes}</p>
      </aside>
    </div>
  );
}

function exportPipelineCsv(records: Opportunity[], model: DashboardModel) {
  const rows = [
    ["ID", "Company", "QuoteDate", "Value", "BusinessUnit", "Tier", "Owner", "Stage", "CloseProbability", "WeightedValue", "Product", "ProfitCenter", "ProjectType", "Contact", "State", "Country", "Source", "SourceSheet", "SourceRow"],
    ...records.map(row => [row.id, row.company, row.quoteDate, row.value, row.businessUnit, row.tier, row.owner, row.effectiveStage, row.closeProbability, row.weightedValue, row.product, row.profitCenter, row.projectType, row.contact, row.state, row.country, row.source, row.sourceSheet, row.sourceRow])
  ];
  const csv = rows.map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `novo_sales_pipeline_${model.meta.asOfDate}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function EmptyState() {
  return <div className="empty">No records match these filters. Reset filters or widen the criteria.</div>;
}

function ErrorState({ message }: { message: string }) {
  return <div className="center-state"><h1>Dashboard data did not load</h1><p>{message}</p></div>;
}

function LoadingState() {
  return <div className="center-state"><h1>Novo Sales OS</h1><p>Loading certified dashboard model...</p></div>;
}
