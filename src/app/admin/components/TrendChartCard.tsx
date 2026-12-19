"use client";

import { useState } from "react";
import { TrendingUp } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

export interface DailyTrendPoint {
  date: string;
  conversations: number;
  messages: number;
  newUsers: number;
}

type TrendMetric = "messages" | "conversations" | "newUsers";

interface TrendChartCardProps {
  series: DailyTrendPoint[];
}

const METRIC_OPTIONS: ReadonlyArray<{
  id: TrendMetric;
  labelKey:
    | "adminTrendMetricMessages"
    | "adminTrendMetricConversations"
    | "adminTrendMetricNewUsers";
  barClass: string;
}> = [
  { id: "messages", labelKey: "adminTrendMetricMessages", barClass: "fill-(--accent)" },
  {
    id: "conversations",
    labelKey: "adminTrendMetricConversations",
    barClass: "fill-(--success)",
  },
  { id: "newUsers", labelKey: "adminTrendMetricNewUsers", barClass: "fill-(--warning)" },
];

const CHART_WIDTH = 560;
const CHART_HEIGHT = 176;
const PAD_LEFT = 36;
const PAD_RIGHT = 12;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PLOT_W = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

function shortDateLabel(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function TrendChartCard({ series }: TrendChartCardProps) {
  const { t } = useLanguage();
  const [metric, setMetric] = useState<TrendMetric>("messages");

  const activeMeta = METRIC_OPTIONS.find((m) => m.id === metric) ?? METRIC_OPTIONS[0];
  const values = series.map((pt) => pt[metric]);
  const maxValue = Math.max(1, ...values);
  const stepX = series.length > 0 ? PLOT_W / series.length : PLOT_W;
  const barWidth = Math.max(12, Math.min(40, stepX * 0.56));
  const midTick = Math.round(maxValue / 2);

  return (
    <section
      aria-label={t("adminTrendTitle")}
      className="p-5 rounded-xl bg-(--raised) border border-(--line)"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <TrendingUp aria-hidden="true" className="w-4 h-4 text-(--accent)" />
          <h3 className="text-sm font-semibold text-(--text)">{t("adminTrendTitle")}</h3>
        </div>
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-(--surface) border border-(--line)">
          {METRIC_OPTIONS.map((opt) => {
            const isActive = metric === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setMetric(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                  isActive
                    ? "bg-(--soft) text-(--accent) border border-(--accent)/30"
                    : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
                }`}
              >
                {t(opt.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="w-full">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label={`${t("adminTrendTitle")}: ${t(activeMeta.labelKey)}`}
          className="w-full h-44"
        >
          {/* Horizontal grid lines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = PAD_TOP + PLOT_H * (1 - ratio);
            const tickLabel =
              ratio === 0 ? "0" : ratio === 0.5 ? String(midTick) : String(maxValue);
            return (
              <g key={ratio}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y2={y}
                  className="stroke-(--line)"
                  strokeWidth={1}
                  strokeDasharray={ratio === 0 ? undefined : "4 4"}
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-(--muted) text-xs"
                >
                  {tickLabel}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {series.map((point, idx) => {
            const value = point[metric];
            const ratio = maxValue > 0 ? value / maxValue : 0;
            const height = value > 0 ? Math.max(4, ratio * PLOT_H) : 2;
            const x = PAD_LEFT + stepX * idx + (stepX - barWidth) / 2;
            const y = PAD_TOP + PLOT_H - height;
            return (
              <g key={point.date}>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={height}
                  rx={4}
                  className={value > 0 ? activeMeta.barClass : "fill-(--line)"}
                >
                  <title>{`${point.date}: ${value}`}</title>
                </rect>
                {value > 0 && (
                  <text
                    x={x + barWidth / 2}
                    y={Math.max(10, y - 4)}
                    textAnchor="middle"
                    className="fill-(--text) text-xs font-medium"
                  >
                    {value}
                  </text>
                )}
                <text
                  x={x + barWidth / 2}
                  y={CHART_HEIGHT - 8}
                  textAnchor="middle"
                  className="fill-(--muted) text-xs"
                >
                  {shortDateLabel(point.date)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Screen-reader data table for full accessibility */}
      <table className="sr-only">
        <caption>{`${t("adminTrendTitle")} — ${t(activeMeta.labelKey)}`}</caption>
        <thead>
          <tr>
            <th>{t("adminTrendDateCol")}</th>
            <th>{t("adminTrendValueCol")}</th>
          </tr>
        </thead>
        <tbody>
          {series.map((pt) => (
            <tr key={pt.date}>
              <td>{pt.date}</td>
              <td>{pt[metric]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
