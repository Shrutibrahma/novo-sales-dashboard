import { money } from "./format";
import type { ForecastMonth, GroupRow, MonthRow, WorkbookChart } from "./types";

const COLORS = {
  quoted: "#2f6df6",
  weighted: "#0f9bb5",
  won: "#11a36a",
  lost: "#dc394b",
  expired: "#667085",
  open: "#d89027",
  flat: "#64748b",
  grid: "var(--grid)",
  text: "var(--muted)"
};

type BarSeries = {
  key: keyof MonthRow;
  label: string;
  color: string;
};

export function GroupedMonthlyChart({ data }: { data: MonthRow[] }) {
  const series: BarSeries[] = [
    { key: "quoted", label: "Quoted", color: COLORS.quoted },
    { key: "weighted", label: "Weighted", color: COLORS.weighted },
    { key: "won", label: "Won", color: COLORS.won }
  ];
  const rows = data.filter(row => row.quoted || row.weighted || row.won);
  const max = Math.max(1, ...rows.flatMap(row => series.map(item => Number(row[item.key]))));
  const width = 920;
  const height = 270;
  const pad = { l: 70, r: 20, t: 18, b: 36 };
  const chartW = width - pad.l - pad.r;
  const chartH = height - pad.t - pad.b;
  const groupW = chartW / Math.max(1, rows.length);
  const barW = Math.min(22, groupW / 4.5);

  return (
    <figure className="chart-figure">
      <div className="legend">{series.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>)}</div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly quoted, weighted, and won value">
        {[0, .25, .5, .75, 1].map(tick => {
          const y = pad.t + chartH - chartH * tick;
          return <g key={tick}><line x1={pad.l} y1={y} x2={width - pad.r} y2={y} stroke={COLORS.grid} /><text x={8} y={y + 4}>{money(max * tick)}</text></g>;
        })}
        {rows.map((row, i) => {
          const baseX = pad.l + i * groupW + groupW / 2 - (series.length * barW) / 2;
          return (
            <g key={row.month}>
              {series.map((item, j) => {
                const value = Number(row[item.key]);
                const h = chartH * value / max;
                const x = baseX + j * barW;
                const y = pad.t + chartH - h;
                return <rect key={item.key} x={x} y={y} width={barW - 3} height={h} rx={4} fill={item.color}><title>{item.label} {row.month}: {money(value)}</title></rect>;
              })}
              <text x={pad.l + i * groupW + groupW / 2 - 12} y={height - 10}>{row.month}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function ForecastChart({ data }: { data: ForecastMonth[] }) {
  const max = Math.max(1, ...data.map(row => row.bookedWon + row.weightedOpen + row.expired));
  const width = 920;
  const height = 270;
  const pad = { l: 70, r: 20, t: 18, b: 36 };
  const chartW = width - pad.l - pad.r;
  const chartH = height - pad.t - pad.b;
  const groupW = chartW / Math.max(1, data.length);
  const keys: Array<{ key: keyof ForecastMonth; label: string; color: string }> = [
    { key: "bookedWon", label: "Booked won", color: COLORS.won },
    { key: "weightedOpen", label: "Weighted open", color: COLORS.weighted },
    { key: "expired", label: "Expired review", color: COLORS.expired }
  ];

  return (
    <figure className="chart-figure">
      <div className="legend">{keys.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>)}</div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Forecast by month">
        {[0, .25, .5, .75, 1].map(tick => {
          const y = pad.t + chartH - chartH * tick;
          return <g key={tick}><line x1={pad.l} y1={y} x2={width - pad.r} y2={y} stroke={COLORS.grid} /><text x={8} y={y + 4}>{money(max * tick)}</text></g>;
        })}
        {data.map((row, i) => {
          const barW = Math.min(44, groupW * .5);
          const x = pad.l + i * groupW + groupW / 2 - barW / 2;
          let y = pad.t + chartH;
          return (
            <g key={row.month}>
              {keys.map(item => {
                const value = Number(row[item.key]);
                const h = chartH * value / max;
                y -= h;
                return <rect key={item.key} x={x} y={y} width={barW} height={h} fill={item.color}><title>{item.label} {row.month}: {money(value)}</title></rect>;
              })}
              <text x={x + 5} y={height - 10}>{row.month}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function StackedStageBar({ data }: { data: GroupRow[] }) {
  const total = data.reduce((sum, row) => sum + row.value, 0) || 1;
  const colors: Record<string, string> = { Open: COLORS.open, Won: COLORS.won, Lost: COLORS.lost, Expired: COLORS.expired };
  return (
    <div className="stacked">
      <div className="stacked-bar" aria-label="Stage mix by value">
        {data.map(row => <span key={row.label} style={{ width: `${row.value / total * 100}%`, background: colors[row.label] || COLORS.expired }} title={`${row.label}: ${money(row.value)}`} />)}
      </div>
      <div className="stage-list">
        {data.map(row => (
          <div key={row.label} className="stage-row">
            <span><i style={{ background: colors[row.label] || COLORS.expired }} />{row.label}</span>
            <strong>{money(row.value)}</strong>
            <em>{row.count}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RankedBars({ data, valueLabel = "value" }: { data: GroupRow[]; valueLabel?: string }) {
  const max = Math.max(1, ...data.map(row => row.value));
  return (
    <div className="ranked-bars">
      {data.map(row => (
        <div className="rank-row" key={row.label}>
          <span>{row.label}</span>
          <strong>{money(row.value)}</strong>
          <div><i style={{ width: `${Math.max(2, row.value / max * 100)}%` }} /></div>
          <em>{row.count} {valueLabel === "records" ? "records" : ""}</em>
        </div>
      ))}
    </div>
  );
}

export function WorkbookMiniChart({ chart }: { chart: WorkbookChart }) {
  const points = chart.points.filter(point => point.value !== null);
  const max = Math.max(1, ...points.map(point => Number(point.value)));
  const visible = points.slice(-18);
  const width = 520;
  const height = 168;
  const pad = { l: 44, r: 8, t: 10, b: 28 };
  const chartW = width - pad.l - pad.r;
  const chartH = height - pad.t - pad.b;
  const groupW = chartW / Math.max(1, visible.length);
  const barW = Math.max(4, Math.min(18, groupW * .58));

  return (
    <svg className="mini-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={chart.title}>
      {[0, .5, 1].map(tick => {
        const y = pad.t + chartH - chartH * tick;
        return <g key={tick}><line x1={pad.l} y1={y} x2={width - pad.r} y2={y} stroke={COLORS.grid} /><text x={4} y={y + 4}>{money(max * tick)}</text></g>;
      })}
      {visible.map((point, i) => {
        const value = Number(point.value);
        const previous = i > 0 ? visible[i - 1].value : null;
        const color = previous === null ? COLORS.flat : value > Number(previous) ? COLORS.won : value < Number(previous) ? COLORS.lost : COLORS.flat;
        const h = chartH * value / max;
        const x = pad.l + i * groupW + groupW / 2 - barW / 2;
        const y = pad.t + chartH - h;
        const showLabel = i === 0 || i === visible.length - 1 || i % 6 === 0;
        return (
          <g key={`${point.label}-${i}`}>
            <rect x={x} y={y} width={barW} height={h} rx={3} fill={color}><title>{point.label}: {money(value)}</title></rect>
            {showLabel && <text x={x - 4} y={height - 8}>{point.label.slice(0, 3)}</text>}
          </g>
        );
      })}
    </svg>
  );
}
