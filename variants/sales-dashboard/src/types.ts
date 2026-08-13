export type MetricFormat = "currency" | "percent" | "count" | "score";

export type KPI = {
  id: string;
  label: string;
  value: number;
  format: MetricFormat;
  definition: string;
  owner: string;
  target: number | null;
};

export type MetricDefinition = {
  id: string;
  label: string;
  owner: string;
  grain: string;
  definition: string;
  formula: string;
  format: MetricFormat;
  latency: string;
};

export type Opportunity = {
  id: number;
  company: string;
  quoteDate: string;
  value: number;
  currency: string;
  owner: string;
  sourceStage: "Open" | "Won" | "Lost";
  effectiveStage: "Open" | "Won" | "Lost" | "Expired";
  businessUnit: string;
  businessUnitSource: string;
  potential: "High" | "Medium" | "Low";
  product: string;
  profitCenter: string;
  projectType: string;
  source: string;
  contact: string;
  state: string;
  country: string;
  notes: string;
  sourceWorkbook: string;
  sourceSheet: string;
  sourceRow: number;
  tier: "Tier 1" | "Tier 2" | "Tier 3";
  expiresOn: string;
  daysToExpiry: number;
  closeProbability: number;
  weightedValue: number;
};

export type GroupRow = {
  label: string;
  count: number;
  value: number;
  weightedValue?: number;
};

export type MonthRow = {
  month: string;
  quoted: number;
  weighted: number;
  won: number;
  lost: number;
  count: number;
};

export type ForecastMonth = {
  month: string;
  bookedWon: number;
  weightedOpen: number;
  expired: number;
};

export type WorkbookPoint = {
  label: string;
  period: string | null;
  value: number | null;
};

export type WorkbookChart = {
  chartId: string;
  title: string;
  businessUnit: string;
  metric: string;
  sourceSheet: string;
  categoryRange: string;
  valueRange: string;
  pointCount: number;
  nullCount: number;
  total: number;
  trend: {
    latestLabel: string;
    latestValue: number | null;
    previousLabel: string;
    previousValue: number | null;
    changeValue: number | null;
    changePct: number | null;
    direction: "up" | "down" | "flat";
    validPointCount: number;
  };
  points: WorkbookPoint[];
};

export type WorkbookDashboardIssue = {
  severity: "critical" | "warning";
  code: string;
  message: string;
  chartIds?: string[];
  valueRange?: string;
};

export type WorkbookDashboard = {
  dashboardSheet: string;
  chartCount: number;
  businessUnits: string[];
  metrics: string[];
  charts: WorkbookChart[];
  issues: WorkbookDashboardIssue[];
};

export type WorkbookSheetSummary = {
  name: string;
  slug: string;
  rowCount: number;
  columnCount: number;
  headerRow: number | null;
  nonEmptyRows: number;
  nonEmptyCells: number;
  numericCells: number;
  numericTotal: number;
  textCells: number;
  dateCells: number;
};

export type WorkbookSheetManifest = {
  workbook: string;
  sheetCount: number;
  sheets: WorkbookSheetSummary[];
};

export type WorkbookSheetColumn = {
  key: string;
  letter: string;
  header: string;
  label: string;
};

export type WorkbookSheetRow = {
  rowNumber: number;
  values: Array<string | number | boolean | null>;
  nonEmptyCount: number;
};

export type WorkbookSheet = WorkbookSheetSummary & {
  columns: WorkbookSheetColumn[];
  rows: WorkbookSheetRow[];
};

export type WonRecord = {
  recordId: string;
  opportunityId: number;
  company: string;
  value: number;
  owner: string;
  quoteDate: string;
  status: string;
  sourceSheet: string;
  sourceRow: number;
  workbookDerived: boolean;
};

export type ValidationReport = {
  status: "pass" | "fail";
  score: number;
  criticalIssues: number;
  warnings: number;
  issues: Array<Record<string, unknown>>;
  checks: string[];
};

export type SourceAudit = {
  workbook: string;
  sheets: Record<string, {
    rowsScanned: number;
    qualifiedOverFloor: number;
    includedInYear: number;
    valueIncluded: number;
    blankOrInvalid: number;
  }>;
  missingSheets: string[];
};

export type DashboardModel = {
  meta: {
    modelName: string;
    contractVersion: string;
    year: number;
    asOfDate: string;
    lastRefreshed: string;
    currency: string;
    qualifyingFloor: number;
    quoteValidityDays: number;
    recordCount: number;
    latency: string;
    certification: string;
  };
  metricDefinitions: MetricDefinition[];
  kpis: KPI[];
  pages: {
    dashboard: {
      monthly: MonthRow[];
      stageMix: GroupRow[];
      repCoverage: GroupRow[];
      actionQueue: Opportunity[];
      outliers: Opportunity[];
      workbookCoverage: {
        chartCount: number;
        businessUnitCount: number;
        metricCount: number;
        issueCount: number;
      };
    };
    workbookDashboard: WorkbookDashboard;
    pipeline: {
      records: Opportunity[];
      filters: {
        owners: string[];
        stages: string[];
        tiers: string[];
        businessUnits: string[];
      };
    };
    forecast: {
      forecastByMonth: ForecastMonth[];
      probabilityModel: Record<string, unknown>;
      potentialMix: GroupRow[];
      risk: {
        expiredValue: number;
        expiredCount: number;
        tier1ActiveCount: number;
        openWeightedValue: number;
      };
    };
    orders: {
      records: WonRecord[];
      byMonth: MonthRow[];
      byOwner: GroupRow[];
      limitation: string;
    };
    settings: {
      sourceAudit: SourceAudit;
      validation: ValidationReport;
      targets: Record<string, unknown>;
      rules: string[];
    };
  };
};

export type Filters = {
  query: string;
  owner: string;
  stage: string;
  tier: string;
  businessUnit: string;
};
