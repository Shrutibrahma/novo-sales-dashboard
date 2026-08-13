import type { MetricFormat } from "./types";

export function money(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return "$" + (value / 1_000_000).toFixed(2) + "M";
  if (abs >= 1_000) return "$" + Math.round(value / 1_000).toLocaleString() + "K";
  return "$" + Math.round(value).toLocaleString();
}

export function moneyFull(value: number): string {
  return value.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function percent(value: number): string {
  return (value * 100).toFixed(1) + "%";
}

export function metric(value: number, format: MetricFormat): string {
  if (format === "currency") return money(value);
  if (format === "percent") return percent(value);
  if (format === "score") return Math.round(value) + "/100";
  return Math.round(value).toLocaleString();
}

export function shortDate(value: string): string {
  const date = new Date(value + "T00:00:00");
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function className(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
