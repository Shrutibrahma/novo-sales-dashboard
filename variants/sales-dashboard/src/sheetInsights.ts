import { money, moneyFull, percent } from "./format";
import type { WorkbookSheet, WorkbookSheetRow } from "./types";

type Cell = string | number | boolean | null;

export type InsightTone = "good" | "bad" | "neutral" | "warn";
export type InsightFormat = "currency" | "count" | "percent" | "number";

export type InsightKpi = {
  label: string;
  value: string;
  detail: string;
  tone: InsightTone;
};

export type InsightBar = {
  label: string;
  value: number;
  detail?: string;
  tone?: InsightTone;
};

export type InsightChart = {
  title: string;
  subtitle: string;
  format: InsightFormat;
  rows: InsightBar[];
};

export type InsightBrief = {
  headline: string;
  summary: string;
  findings: string[];
  action: string;
  confidence: "High" | "Medium" | "Low";
};

export type SheetInsight = {
  title: string;
  subtitle: string;
  brief: InsightBrief;
  kpis: InsightKpi[];
  charts: InsightChart[];
};

type SalesTxn = {
  date: Date | null;
  month: string;
  company: string;
  value: number;
  channel: string;
};

type DealTxn = {
  date: Date | null;
  year: string;
  company: string;
  owner: string;
  source: string;
  profitCenter: string;
  potential: string;
  lostReason: string;
  value: number;
};

type ContactTxn = {
  date: Date | null;
  year: string;
  company: string;
  email: string;
  phone: string;
  state: string;
  country: string;
  valueStream: string;
  contactType: string;
};

type YearPoint = {
  year: string;
  value: number;
};

const MONTH_NAMES = new Set([
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
]);

export function buildSheetInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string, asOfDate?: string): SheetInsight {
  const rowSet = rows.length ? rows : sheet.rows;
  const asOf = asOfDate ? parseDate(asOfDate) : null;
  if (sheet.slug === "e-new-sales") return buildNewSalesInsight(sheet, rowSet, query, asOf);
  if (sheet.slug === "g-contact-list" || sheet.slug === "contact-list-nmfe") return buildContactInsight(sheet, rowSet, query, asOf);
  if (sheet.slug === "e-won" || sheet.slug === "f-lost" || sheet.slug === "won-nmfe" || sheet.slug === "lost-nmfe") {
    return buildDealInsight(sheet, rowSet, query, asOf);
  }
  if (sheet.slug === "sales-charting") return buildSalesChartingInsight(sheet, rowSet, query);
  if (sheet.slug === "valuestream-sales-breakdown" || sheet.slug === "new-nmfe-sales-breakdown" || sheet.slug === "nmfe-sales-breakdown") {
    return buildValueStreamInsight(sheet, rowSet, query);
  }
  return buildGenericInsight(sheet, rowSet, query);
}

export function formatInsightNumber(value: number, format: InsightFormat): string {
  if (format === "currency") return money(value);
  if (format === "percent") return percent(value);
  if (format === "count") return Math.round(value).toLocaleString();
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function buildNewSalesInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string, asOf: Date | null): SheetInsight {
  const txns = extractNewSales(sheet, rows, asOf);
  const total = sum(txns, row => row.value);
  const byMonth = sortGroups(group(txns, row => row.month, row => row.value));
  const byChannel = topGroups(group(txns, row => row.channel || "Unclassified", row => row.value), 8);
  const byCompany = topGroups(group(txns, row => row.company || "Unknown company", row => row.value), 10);
  const latest = last(byMonth);
  const prior = previous(byMonth);
  const change = latest && prior ? latest.value - prior.value : 0;
  const changePct = latest && prior && prior.value !== 0 ? change / prior.value : null;
  const identified = txns.filter(row => row.channel !== "Unclassified").length / Math.max(1, txns.length);
  const topCompany = byCompany[0];

  return {
    title: "New sales intelligence",
    subtitle: query ? "Metrics below are recalculated for the current search result." : "All monthly sales blocks are normalized into one transaction stream.",
    brief: {
      headline: `${topCompany?.label || "No single customer"} is the largest visible sales driver`,
      summary: latest
        ? `${displaySigned(change, "currency")} vs ${prior?.label || "the prior period"} in ${latest.label}; channel tagging is ${percent(identified)}.`
        : "No dated sales transactions were available for the selected view.",
      findings: [
        `${txns.length.toLocaleString()} real customer sales rows are included after removing totals, blanks, and future-dated rows.`,
        byChannel[0] ? `${byChannel[0].label} is the leading acquisition source at ${formatInsightNumber(byChannel[0].value, "currency")}.` : "No channel mix could be calculated.",
        topCompany ? `${topCompany.label} leads customer sales at ${formatInsightNumber(topCompany.value, "currency")}.` : "No customer concentration could be calculated.",
      ],
      action: latest && change < 0 ? "Review the newest-month drop and confirm whether late entries are still pending in the workbook." : "Use the channel and top-customer mix to focus next follow-up and campaign spend.",
      confidence: "High",
    },
    kpis: [
      { label: "Sales captured", value: moneyFull(total), detail: `${txns.length.toLocaleString()} sales transactions`, tone: "good" },
      { label: "Latest month", value: latest ? moneyFull(latest.value) : "n/a", detail: latest ? changeDetail(change, changePct, prior?.label, "currency") : "No dated sales found", tone: toneFromChange(change) },
      { label: "Average sale", value: moneyFull(total / Math.max(1, txns.length)), detail: "Mean transaction value", tone: "neutral" },
      { label: "Channel tagged", value: percent(identified), detail: "Paid, organic, repeat, referral, direct, called, or social", tone: identified >= 0.8 ? "good" : identified >= 0.5 ? "warn" : "bad" },
      { label: "Top customer", value: topCompany ? money(topCompany.value) : "n/a", detail: topCompany?.label || "No customer values", tone: "neutral" },
    ],
    charts: [
      { title: "Monthly sales trend", subtitle: "Green is up vs the previous month, red is down.", format: "currency", rows: withMovement(byMonth.slice(-18)) },
      { title: "Acquisition channel mix", subtitle: "Where sales were attributed inside the workbook.", format: "currency", rows: byChannel },
      { title: "Top customers by sales", subtitle: "Largest customer totals in the selected view.", format: "currency", rows: byCompany },
    ],
  };
}

function buildContactInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string, asOf: Date | null): SheetInsight {
  const contacts = extractContacts(sheet, rows, asOf);
  const companies = new Set(contacts.map(row => cleanKey(row.company)).filter(Boolean));
  const emailCoverage = contacts.filter(row => row.email.includes("@")).length / Math.max(1, contacts.length);
  const phoneCoverage = contacts.filter(row => row.phone).length / Math.max(1, contacts.length);
  const byYear = sortGroups(group(contacts, row => row.year, () => 1)).filter(row => row.label !== "Undated");
  const latest = last(byYear);
  const prior = previous(byYear);
  const change = latest && prior ? latest.value - prior.value : 0;
  const byState = topGroups(group(contacts, row => row.state || row.country || "Unknown", () => 1), 10);
  const byStream = topGroups(group(contacts, row => row.valueStream || row.contactType || "Unclassified", () => 1), 10);
  const byCompany = topGroups(group(contacts.filter(row => row.company), row => row.company, () => 1), 10);

  return {
    title: sheet.slug === "contact-list-nmfe" ? "NMFE contact intelligence" : "Contact intelligence",
    subtitle: query ? "Contact coverage is filtered to the current search." : "Contact list converted into coverage, geography, and value-stream signals.",
    brief: {
      headline: `${emailCoverage >= 0.9 ? "Contact data is follow-up ready" : "Contact data needs cleanup before outreach"}`,
      summary: `${contacts.length.toLocaleString()} usable contacts across ${companies.size.toLocaleString()} companies; email coverage is ${percent(emailCoverage)} and phone coverage is ${percent(phoneCoverage)}.`,
      findings: [
        byStream[0] ? `${byStream[0].label} is the largest value-stream segment with ${formatInsightNumber(byStream[0].value, "count")} contacts.` : "No value-stream segment could be calculated.",
        byState[0] ? `${byState[0].label} is the largest geography bucket with ${formatInsightNumber(byState[0].value, "count")} contacts.` : "No geography bucket could be calculated.",
        latest ? `${latest.label} added ${formatInsightNumber(latest.value, "count")} contacts, ${displaySigned(change, "count")} vs ${prior?.label || "prior year"}.` : "No dated contact history was available.",
      ],
      action: phoneCoverage < 0.75 ? "Prioritize phone enrichment before assigning high-volume calling tasks." : "Use geography and value-stream concentration to assign targeted account-development lists.",
      confidence: emailCoverage >= 0.85 ? "High" : "Medium",
    },
    kpis: [
      { label: "Contacts", value: contacts.length.toLocaleString(), detail: `${companies.size.toLocaleString()} unique companies`, tone: "neutral" },
      { label: "Email coverage", value: percent(emailCoverage), detail: "Contacts with usable email", tone: emailCoverage >= 0.8 ? "good" : emailCoverage >= 0.6 ? "warn" : "bad" },
      { label: "Phone coverage", value: percent(phoneCoverage), detail: "Contacts with work phone", tone: phoneCoverage >= 0.8 ? "good" : phoneCoverage >= 0.6 ? "warn" : "bad" },
      { label: "Latest year adds", value: latest ? latest.value.toLocaleString() : "n/a", detail: latest ? changeDetail(change, prior ? change / Math.max(1, prior.value) : null, prior?.label, "count") : "No contact dates found", tone: toneFromChange(change) },
      { label: "Largest account list", value: byCompany[0]?.value.toLocaleString() || "n/a", detail: byCompany[0]?.label || "No company values", tone: "neutral" },
    ],
    charts: [
      { title: "Contacts added by year", subtitle: "New contacts over time.", format: "count", rows: withMovement(byYear.slice(-12)) },
      { title: "Top states / countries", subtitle: "Where the contact base is concentrated.", format: "count", rows: byState },
      { title: "Value stream mix", subtitle: "How contacts map to commercial focus areas.", format: "count", rows: byStream },
    ],
  };
}

function buildDealInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string, asOf: Date | null): SheetInsight {
  const deals = extractDeals(sheet, rows, asOf);
  const isLost = sheet.slug.includes("lost") || sheet.name.toLowerCase().includes("lost");
  const total = sum(deals, row => row.value);
  const byYear = sortGroups(group(deals, row => row.year, row => row.value)).filter(row => row.label !== "Undated");
  const latest = last(byYear);
  const prior = previous(byYear);
  const change = latest && prior ? latest.value - prior.value : 0;
  const reasonCoverage = deals.filter(row => row.lostReason).length / Math.max(1, deals.length);
  const byOwner = topGroups(group(deals, row => row.owner || "Unassigned", row => row.value), 10);
  const byProfit = topGroups(group(deals, row => row.profitCenter || "Unclassified", row => row.value), 10);
  const thirdChart = isLost
    ? topGroups(group(deals, row => row.lostReason || "No reason captured", row => row.value), 10)
    : topGroups(group(deals, row => row.source || "Unclassified", row => row.value), 10);

  return {
    title: isLost ? "Lost deal intelligence" : "Won deal intelligence",
    subtitle: query ? "Deal metrics are filtered to the current search result." : "Full workbook tab summarized by value, owner, product area, and time.",
    brief: {
      headline: isLost ? "Loss exposure is concentrated by reason and profit center" : "Won value is concentrated by owner and source",
      summary: `${isLost ? "Lost" : "Won"} workbook value totals ${moneyFull(total)} across ${deals.length.toLocaleString()} records.`,
      findings: [
        byOwner[0] ? `${byOwner[0].label} owns the largest value bucket at ${formatInsightNumber(byOwner[0].value, "currency")}.` : "No owner concentration could be calculated.",
        byProfit[0] ? `${byProfit[0].label} is the leading profit center at ${formatInsightNumber(byProfit[0].value, "currency")}.` : "No profit-center concentration could be calculated.",
        isLost ? `${percent(reasonCoverage)} of lost records include a captured lost reason.` : (thirdChart[0] ? `${thirdChart[0].label} is the leading win source.` : "No win-source mix could be calculated."),
      ],
      action: isLost && reasonCoverage < 0.8 ? "Make lost-reason capture mandatory before using this for loss strategy." : "Use the concentration view to coach owners and protect the highest-value segments.",
      confidence: "High",
    },
    kpis: [
      { label: isLost ? "Lost value" : "Won value", value: moneyFull(total), detail: `${deals.length.toLocaleString()} records`, tone: isLost ? "bad" : "good" },
      { label: "Latest year", value: latest ? moneyFull(latest.value) : "n/a", detail: latest ? changeDetail(change, prior ? change / Math.max(1, prior.value) : null, prior?.label, "currency") : "No dated records found", tone: isLost ? inverseTone(change) : toneFromChange(change) },
      { label: "Average value", value: moneyFull(total / Math.max(1, deals.length)), detail: "Mean record value", tone: "neutral" },
      { label: isLost ? "Reason captured" : "Top owner share", value: isLost ? percent(reasonCoverage) : percent((byOwner[0]?.value || 0) / Math.max(1, total)), detail: isLost ? "Lost records with a reason" : byOwner[0]?.label || "No owner values", tone: isLost ? (reasonCoverage >= 0.8 ? "good" : reasonCoverage >= 0.5 ? "warn" : "bad") : "neutral" },
      { label: "Top profit center", value: byProfit[0] ? money(byProfit[0].value) : "n/a", detail: byProfit[0]?.label || "No profit center values", tone: "neutral" },
    ],
    charts: [
      { title: `${isLost ? "Lost" : "Won"} value by year`, subtitle: isLost ? "Red growth means more value was lost." : "Green growth means more value was won.", format: "currency", rows: withMovement(byYear.slice(-12), isLost) },
      { title: "Owner concentration", subtitle: "Value by sales owner.", format: "currency", rows: byOwner },
      { title: isLost ? "Lost reason exposure" : "Source mix", subtitle: isLost ? "Where lost value lacks or has explanation." : "Where wins originated.", format: "currency", rows: thirdChart },
      { title: "Profit center mix", subtitle: "Commercial value by product or service area.", format: "currency", rows: byProfit },
    ],
  };
}

function buildSalesChartingInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string): SheetInsight {
  const series = extractYearSeries(sheet, rows).filter(item => item.points.length >= 2);
  const novo = series.find(item => item.label.toLowerCase().includes("novo precision sales"));
  const nmfe = series.find(item => item.label.toLowerCase().includes("nmfe sales"));
  const unit = series.find(item => item.label.toLowerCase().includes("total units"));
  const selected = [novo, nmfe, unit].filter(Boolean) as Array<{ label: string; points: YearPoint[] }>;
  const primary = selected[0] || series[0];
  const primaryLatest = primary ? last(primary.points) : undefined;
  const primaryPrior = primary ? previous(primary.points) : undefined;
  const primaryChange = primaryLatest && primaryPrior ? primaryLatest.value - primaryPrior.value : 0;

  return {
    title: "Sales charting intelligence",
    subtitle: query ? "Series are recalculated for rows matching the search." : "Workbook charting ranges converted into year-over-year trend cards.",
    brief: {
      headline: primary ? `${primary.label} is the primary trend signal` : "No strong charting series was found",
      summary: primaryLatest ? `${primary.label} latest value is ${formatSeriesValue(primaryLatest.value, primary.label)}.` : "The selected charting sheet does not expose enough numeric trend points.",
      findings: selected.slice(0, 3).map(item => {
        const latestPoint = last(item.points);
        const priorPoint = previous(item.points);
        const delta = latestPoint && priorPoint ? latestPoint.value - priorPoint.value : 0;
        const format = item.label.toLowerCase().includes("unit") ? "count" : "currency";
        return latestPoint ? `${item.label}: ${formatFull(latestPoint.value, format)} latest, ${displaySigned(delta, format)} vs ${priorPoint?.year || "prior year"}.` : `${item.label}: no latest value.`;
      }),
      action: "Use this as a directional trend readout; formal actual-vs-budget requires signed target definitions.",
      confidence: selected.length ? "Medium" : "Low",
    },
    kpis: [
      { label: primary?.label || "Primary series", value: primaryLatest ? formatFull(primaryLatest.value, primary?.label.toLowerCase().includes("unit") ? "count" : "currency") : "n/a", detail: primaryLatest ? changeDetail(primaryChange, primaryPrior ? primaryChange / Math.max(1, primaryPrior.value) : null, primaryPrior?.year, primary?.label.toLowerCase().includes("unit") ? "count" : "currency") : "No year series found", tone: toneFromChange(primaryChange) },
      { label: "Novo Precision latest", value: latestSeriesValue(novo, "currency"), detail: latestSeriesDetail(novo, "currency"), tone: toneFromSeries(novo) },
      { label: "NMFE latest", value: latestSeriesValue(nmfe, "currency"), detail: latestSeriesDetail(nmfe, "currency"), tone: toneFromSeries(nmfe) },
      { label: "Unit trend", value: latestSeriesValue(unit, "count"), detail: latestSeriesDetail(unit, "count"), tone: toneFromSeries(unit) },
    ],
    charts: selected.slice(0, 3).map(item => ({
      title: item.label,
      subtitle: "Latest years from the workbook charting tab.",
      format: item.label.toLowerCase().includes("unit") ? "count" : "currency",
      rows: withMovement(item.points.slice(-12).map(point => ({ label: point.year, value: point.value }))),
    })),
  };
}

function buildValueStreamInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string): SheetInsight {
  const productIdx = 0;
  const totalIdx = sheet.columns.findIndex(column => normalize(column.header) === "totals" || normalize(column.header) === "total");
  const monthIndexes = sheet.columns
    .map((column, index) => ({ index, header: normalize(column.header) }))
    .filter(column => MONTH_NAMES.has(column.header))
    .map(column => column.index);
  const productRows: Array<{ year: string; product: string; total: number }> = [];
  let activeYear = "Unknown year";
  for (const row of dataRows(sheet, rows)) {
    const first = row.values[productIdx];
    const year = parseYear(first);
    const rowTotal = totalIdx >= 0 ? toNumber(row.values[totalIdx]) : monthIndexes.reduce((acc, index) => acc + (toNumber(row.values[index]) || 0), 0);
    if (year && !rowTotal) {
      activeYear = year;
      continue;
    }
    const product = text(first);
    if (product && rowTotal && !isRollupProduct(product)) productRows.push({ year: activeYear, product: cleanDisplayLabel(product), total: rowTotal });
  }
  const total = sum(productRows, row => row.total);
  const byYear = sortGroups(group(productRows, row => row.year, row => row.total)).filter(row => row.label !== "Unknown year");
  const byProduct = topGroups(group(productRows, row => row.product, row => row.total), 10);
  const latest = last(byYear);
  const prior = previous(byYear);
  const change = latest && prior ? latest.value - prior.value : 0;

  return {
    title: "Value-stream sales intelligence",
    subtitle: query ? "Value-stream math is filtered to the current search result." : "Product and month breakdown converted into ranked value-stream signals.",
    brief: {
      headline: byProduct[0] ? `${byProduct[0].label} is the leading value-stream driver` : "No value-stream driver was found",
      summary: latest ? `${latest.label} totals ${formatFull(latest.value, "number")}, ${displaySigned(change, "number")} vs ${prior?.label || "prior year"}.` : "No year trend could be calculated.",
      findings: [
        byProduct[0] ? `${byProduct[0].label} contributes ${formatFull(byProduct[0].value, "number")} in workbook units.` : "No product ranking could be calculated.",
        byProduct[1] ? `${byProduct[1].label} is the second-largest driver at ${formatFull(byProduct[1].value, "number")}.` : "No second driver was available.",
        `${productRows.length.toLocaleString()} product-year lines were interpreted; raw rows remain available below for audit.`,
      ],
      action: "Treat this as product-mix intelligence until Finance confirms whether the workbook values are revenue, units, or another internal measure.",
      confidence: "Medium",
    },
    kpis: [
      { label: "Interpreted total", value: formatFull(total, "number"), detail: `${productRows.length.toLocaleString()} product-year lines`, tone: "good" },
      { label: "Latest year", value: latest ? formatFull(latest.value, "number") : "n/a", detail: latest ? changeDetail(change, prior ? change / Math.max(1, prior.value) : null, prior?.label, "number") : "No year markers found", tone: toneFromChange(change) },
      { label: "Top product", value: byProduct[0] ? formatInsightNumber(byProduct[0].value, "number") : "n/a", detail: byProduct[0]?.label || "No product totals", tone: "neutral" },
      { label: "Product concentration", value: percent((byProduct[0]?.value || 0) / Math.max(1, total)), detail: "Share held by largest product row", tone: "neutral" },
    ],
    charts: [
      { title: "Trend by year", subtitle: "Year markers from the workbook.", format: "number", rows: withMovement(byYear.slice(-12)) },
      { title: "Top value streams / products", subtitle: "Ranked by workbook total.", format: "number", rows: byProduct },
    ],
  };
}

function buildGenericInsight(sheet: WorkbookSheet, rows: WorkbookSheetRow[], query: string): SheetInsight {
  const numericColumns = sheet.columns.map((column, index) => {
    const value = sum(dataRows(sheet, rows), row => toNumber(row.values[index]) || 0);
    return { label: column.header || column.letter, value };
  }).filter(row => row.value !== 0);
  const topNumeric = topGroups(numericColumns, 8);
  return {
    title: "Workbook tab intelligence",
    subtitle: query ? "Basic signals are filtered to the current search." : "Basic numeric profile for tabs that do not yet have a custom business parser.",
    brief: {
      headline: topNumeric[0] ? `${topNumeric[0].label} is the strongest numeric field` : "This tab has limited numeric signal",
      summary: "This sheet is visible and searchable, but it does not yet have a signed business parser.",
      findings: [
        topNumeric[0] ? `${topNumeric[0].label} leads at ${formatFull(topNumeric[0].value, "number")}.` : "No numeric fields were found.",
        `${dataRows(sheet, rows).length.toLocaleString()} visible non-empty rows are available for manual review.`,
        "No currency interpretation is applied because the tab meaning is not yet governed.",
      ],
      action: "Define the business meaning of this tab before promoting its metrics to leadership KPIs.",
      confidence: "Low",
    },
    kpis: [
      { label: "Numeric signal", value: formatFull(sum(topNumeric, row => row.value), "number"), detail: "Top numeric columns only", tone: "neutral" },
      { label: "Non-empty rows", value: dataRows(sheet, rows).length.toLocaleString(), detail: "Visible source rows", tone: "neutral" },
      { label: "Numeric fields", value: numericColumns.length.toLocaleString(), detail: "Columns with values", tone: "neutral" },
    ],
    charts: [
      { title: "Largest numeric columns", subtitle: "Quick scan until a custom parser is added.", format: "number", rows: topNumeric },
    ],
  };
}

function extractNewSales(sheet: WorkbookSheet, rows: WorkbookSheetRow[], asOf: Date | null): SalesTxn[] {
  const salesIndexes = sheet.columns
    .map((column, index) => ({ index, header: normalize(column.header) }))
    .filter(column => column.header === "sales" || column.header === "sales $")
    .map(column => column.index);
  const txns: SalesTxn[] = [];
  for (const salesIdx of salesIndexes) {
    const dateIdx = findNearbyHeader(sheet, salesIdx, ["date"], -4, 0);
    const companyIdx = findNearbyHeader(sheet, salesIdx, ["company"], -3, 1);
    const channelIndexes = findChannelIndexes(sheet, salesIdx);
    for (const row of dataRows(sheet, rows)) {
      const value = toNumber(row.values[salesIdx]);
      if (!value || value <= 0) continue;
      const date = dateIdx >= 0 ? parseDate(row.values[dateIdx]) : null;
      const company = companyIdx >= 0 ? text(row.values[companyIdx]) : "";
      const companyKey = cleanKey(company);
      if (!date || !companyKey || companyKey === "total" || companyKey === "totals" || companyKey === "grand total") continue;
      if (asOf && date.getTime() > asOf.getTime()) continue;
      const channel = channelIndexes
        .map(index => ({ label: titleCase(sheet.columns[index].header), value: Math.abs(toNumber(row.values[index]) || 0) }))
        .filter(item => item.value > 0)
        .sort((a, b) => b.value - a.value)[0]?.label || "Unclassified";
      txns.push({
        date,
        month: date ? monthKey(date) : "Undated",
        company,
        value,
        channel,
      });
    }
  }
  return txns;
}

function extractContacts(sheet: WorkbookSheet, rows: WorkbookSheetRow[], asOf: Date | null): ContactTxn[] {
  const companyIdx = findHeader(sheet, ["company"]);
  const emailIdx = findHeader(sheet, ["email"]);
  const phoneIdx = findHeader(sheet, ["phone work", "phone-work", "phone"]);
  const dateIdx = findHeader(sheet, ["first contact date"]);
  const stateIdx = findHeader(sheet, ["state province", "state/province", "state"]);
  const countryIdx = findHeader(sheet, ["country"]);
  const streamIdx = findHeader(sheet, ["value stream"]);
  const typeIdx = findHeader(sheet, ["type of contact"]);
  return dataRows(sheet, rows).map(row => {
    const date = dateIdx >= 0 ? parseDate(row.values[dateIdx]) : null;
    if (asOf && date && date.getTime() > asOf.getTime()) return null;
    return {
      date,
      year: date ? String(date.getUTCFullYear()) : "Undated",
      company: companyIdx >= 0 ? text(row.values[companyIdx]) : "",
      email: emailIdx >= 0 ? text(row.values[emailIdx]).toLowerCase() : "",
      phone: phoneIdx >= 0 ? text(row.values[phoneIdx]) : "",
      state: stateIdx >= 0 ? text(row.values[stateIdx]).toUpperCase() : "",
      country: countryIdx >= 0 ? text(row.values[countryIdx]) : "",
      valueStream: streamIdx >= 0 ? titleCase(row.values[streamIdx]) : "",
      contactType: typeIdx >= 0 ? titleCase(row.values[typeIdx]) : "",
    };
  }).filter(isPresent).filter(row => row.company || row.email || row.phone);
}

function extractDeals(sheet: WorkbookSheet, rows: WorkbookSheetRow[], asOf: Date | null): DealTxn[] {
  const dateIdx = findHeader(sheet, ["date"]);
  const companyIdx = findHeader(sheet, ["company name", "company"]);
  const ownerIdx = findHeader(sheet, ["owner"]);
  const sourceIdx = findHeader(sheet, ["source"]);
  const profitIdx = findHeader(sheet, ["profit center"]);
  const potentialIdx = findHeader(sheet, ["potential"]);
  const lostReasonIdx = findHeader(sheet, ["lost reason"]);
  const valueIdx = findHeader(sheet, ["total rev opportunity", "total revenue opportunity", "sales $", "value"]);
  return dataRows(sheet, rows).map(row => {
    const value = valueIdx >= 0 ? toNumber(row.values[valueIdx]) || 0 : 0;
    const date = dateIdx >= 0 ? parseDate(row.values[dateIdx]) : null;
    if (asOf && date && date.getTime() > asOf.getTime()) return null;
    return {
      date,
      year: date ? String(date.getUTCFullYear()) : "Undated",
      company: companyIdx >= 0 ? text(row.values[companyIdx]) : "",
      owner: ownerIdx >= 0 ? text(row.values[ownerIdx]) : "",
      source: sourceIdx >= 0 ? titleCase(row.values[sourceIdx]) : "",
      profitCenter: profitIdx >= 0 ? titleCase(row.values[profitIdx]) : "",
      potential: potentialIdx >= 0 ? titleCase(row.values[potentialIdx]) : "",
      lostReason: lostReasonIdx >= 0 ? titleCase(row.values[lostReasonIdx]) : "",
      value,
    };
  }).filter(isPresent).filter(row => row.value > 0);
}

function extractYearSeries(sheet: WorkbookSheet, rows: WorkbookSheetRow[]) {
  return sheet.columns
    .map((column, index) => ({ index, label: column.header || column.letter, header: normalize(column.header) }))
    .filter(column => column.header.includes("sales") || column.header.includes("budget") || column.header.includes("unit"))
    .map(column => {
      const yearIdx = findYearIndex(rows, column.index);
      const points = dataRows(sheet, rows).map(row => {
        const year = yearIdx >= 0 ? parseYear(row.values[yearIdx]) : null;
        const value = toNumber(row.values[column.index]);
        return year && value !== null ? { year, value } : null;
      }).filter(Boolean) as YearPoint[];
      const deduped = Array.from(new Map(points.map(point => [point.year, point])).values())
        .sort((a, b) => Number(a.year.slice(0, 4)) - Number(b.year.slice(0, 4)));
      return { label: column.label, points: deduped };
    });
}

function findYearIndex(rows: WorkbookSheetRow[], valueIdx: number): number {
  const candidates = [valueIdx - 1, valueIdx - 2, valueIdx - 3].filter(index => index >= 0);
  let best = -1;
  let bestCount = 0;
  for (const index of candidates) {
    const count = rows.filter(row => parseYear(row.values[index])).length;
    if (count > bestCount) {
      best = index;
      bestCount = count;
    }
  }
  return bestCount >= 2 ? best : -1;
}

function dataRows(sheet: WorkbookSheet, rows: WorkbookSheetRow[]): WorkbookSheetRow[] {
  return rows.filter(row => row.rowNumber !== sheet.headerRow && row.nonEmptyCount > 0);
}

function findHeader(sheet: WorkbookSheet, candidates: string[]): number {
  const normalized = candidates.map(normalize);
  return sheet.columns.findIndex(column => normalized.includes(normalize(column.header)) || normalized.includes(normalize(column.label)));
}

function findNearbyHeader(sheet: WorkbookSheet, origin: number, candidates: string[], left: number, right: number): number {
  const normalized = candidates.map(normalize);
  for (let index = Math.max(0, origin + left); index <= Math.min(sheet.columns.length - 1, origin + right); index += 1) {
    if (normalized.includes(normalize(sheet.columns[index].header))) return index;
  }
  return -1;
}

function findChannelIndexes(sheet: WorkbookSheet, salesIdx: number): number[] {
  const channelNames = new Set(["paid", "organic", "direct", "referral", "repeat", "called", "social"]);
  const indexes: number[] = [];
  for (let index = salesIdx + 1; index < Math.min(sheet.columns.length, salesIdx + 10); index += 1) {
    const header = normalize(sheet.columns[index].header);
    if (header === "date") break;
    if (channelNames.has(header)) indexes.push(index);
  }
  return indexes;
}

function group<T>(rows: T[], labeler: (row: T) => string, valuer: (row: T) => number): InsightBar[] {
  const map = new Map<string, { label: string; value: number; count: number }>();
  for (const row of rows) {
    const label = labeler(row) || "Unclassified";
    const current = map.get(label) || { label, value: 0, count: 0 };
    current.value += valuer(row);
    current.count += 1;
    map.set(label, current);
  }
  return Array.from(map.values()).map(row => ({ label: displayLabel(row.label), value: row.value, detail: `${row.count.toLocaleString()} records` }));
}

function topGroups(rows: InsightBar[], count: number): InsightBar[] {
  return [...rows].sort((a, b) => b.value - a.value).slice(0, count);
}

function sortGroups(rows: InsightBar[]): InsightBar[] {
  return [...rows].sort((a, b) => sortableLabel(a.label) - sortableLabel(b.label));
}

function withMovement(rows: InsightBar[], inverse = false): InsightBar[] {
  return rows.map((row, index) => {
    const previous = index > 0 ? rows[index - 1].value : null;
    if (previous === null || previous === row.value) return { ...row, tone: "neutral" };
    const up = row.value > previous;
    return { ...row, tone: inverse ? (up ? "bad" : "good") : (up ? "good" : "bad") };
  });
}

function latestSeriesValue(series: { points: YearPoint[] } | undefined, format: InsightFormat): string {
  const latest = series ? last(series.points) : undefined;
  if (!latest) return "n/a";
  return formatFull(latest.value, format);
}

function latestSeriesDetail(series: { points: YearPoint[] } | undefined, format: InsightFormat): string {
  const latest = series ? last(series.points) : undefined;
  const prior = series ? previous(series.points) : undefined;
  if (!latest) return "No series found";
  if (!prior) return `${latest.year}, no prior year`;
  const change = latest.value - prior.value;
  return changeDetail(change, change / Math.max(1, prior.value), prior.year, format);
}

function toneFromSeries(series: { points: YearPoint[] } | undefined): InsightTone {
  const latest = series ? last(series.points) : undefined;
  const prior = series ? previous(series.points) : undefined;
  if (!latest || !prior) return "neutral";
  return toneFromChange(latest.value - prior.value);
}

function changeDetail(change: number, changePct: number | null, priorLabel?: string, format: InsightFormat = "currency"): string {
  const pct = changePct === null ? "" : `, ${changePct >= 0 ? "+" : ""}${percent(changePct)}`;
  return `${displaySigned(change, format)}${pct} vs ${priorLabel || "prior period"}`;
}

function displaySigned(value: number, format: InsightFormat): string {
  const formatted = formatFull(Math.abs(value), format);
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

function formatFull(value: number, format: InsightFormat): string {
  if (format === "currency") return moneyFull(value);
  if (format === "percent") return percent(value);
  if (format === "count") return Math.round(value).toLocaleString();
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function formatSeriesValue(value: number, label: string): string {
  return formatFull(value, label.toLowerCase().includes("unit") ? "count" : "currency");
}

function toneFromChange(change: number): InsightTone {
  if (change > 0) return "good";
  if (change < 0) return "bad";
  return "neutral";
}

function inverseTone(change: number): InsightTone {
  if (change > 0) return "bad";
  if (change < 0) return "good";
  return "neutral";
}

function sum<T>(rows: T[], valuer: (row: T) => number): number {
  return rows.reduce((acc, row) => acc + valuer(row), 0);
}

function last<T>(rows: T[]): T | undefined {
  return rows[rows.length - 1];
}

function previous<T>(rows: T[]): T | undefined {
  return rows[rows.length - 2];
}

function isPresent<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

function toNumber(value: Cell): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[$,%\s,]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDate(value: Cell): Date | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  const isoDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const usDate = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  let date: Date;
  if (isoDate) {
    date = new Date(Date.UTC(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]), 12));
  } else if (usDate) {
    const year = Number(usDate[3]) < 100 ? 2000 + Number(usDate[3]) : Number(usDate[3]);
    date = new Date(Date.UTC(year, Number(usDate[1]) - 1, Number(usDate[2]), 12));
  } else {
    date = new Date(raw);
  }
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function parseYear(value: Cell): string | null {
  if (typeof value === "number" && value >= 1900 && value <= 2100) return String(Math.trunc(value));
  if (typeof value !== "string") return null;
  const match = value.match(/(19|20)\d{2}/);
  return match ? match[0] : null;
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function displayLabel(label: string): string {
  if (/^\d{4}-\d{2}$/.test(label)) {
    const [year, month] = label.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  }
  return cleanDisplayLabel(label);
}

function sortableLabel(label: string): number {
  const parsed = Date.parse(label);
  if (!Number.isNaN(parsed)) return parsed;
  const monthMatch = label.match(/^([A-Za-z]{3}) (\d{4})$/);
  if (monthMatch) return Date.parse(`${monthMatch[1]} 1, ${monthMatch[2]}`);
  const year = parseYear(label);
  if (year) return Number(year);
  return Number.MAX_SAFE_INTEGER;
}

function normalize(value: Cell): string {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function text(value: Cell): string {
  return String(value ?? "").trim();
}

function cleanKey(value: string): string {
  return normalize(value);
}

function titleCase(value: Cell): string {
  return text(value).toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
}

function isRollupProduct(label: string): boolean {
  const key = normalize(label.replace(/\$/g, ""));
  return key === "product" || key === "total" || key === "total sales" || key.startsWith("of ");
}

function cleanDisplayLabel(label: string): string {
  const cleaned = label.replace(/\$/g, "").replace(/\s+/g, " ").trim();
  return cleaned.replace(/^of\b/i, "Value of");
}
