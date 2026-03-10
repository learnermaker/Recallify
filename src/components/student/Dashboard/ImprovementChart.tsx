import type { ImprovementTrend } from '@/services/confidenceTracker';

interface ImprovementChartProps {
  trends: ImprovementTrend[];
}

export default function ImprovementChart({ trends }: ImprovementChartProps) {
  if (trends.length < 2) {
    return (
      <div className="rounded-xl bg-dark-card border border-dark-border p-4 text-center">
        <p className="text-surface-400 text-sm">
          Complete a few more sessions to see your improvement trend here.
        </p>
      </div>
    );
  }

  // Take last 7 data points
  const data = trends.slice(-7);
  const maxScore = Math.max(...data.map((d) => d.averageScore), 0.01);

  const width = 320;
  const height = 140;
  const padX = 36;
  const padTop = 12;
  const padBottom = 28;
  const chartW = width - padX - 8;
  const chartH = height - padTop - padBottom;

  const points = data.map((d, i) => ({
    x: padX + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW),
    y: padTop + chartH - (d.averageScore / maxScore) * chartH,
    label: d.date.slice(5), // MM-DD
    score: d.averageScore,
  }));

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

  // Gradient fill area
  const areaPath = [
    `M ${points[0].x},${padTop + chartH}`,
    ...points.map((p) => `L ${p.x},${p.y}`),
    `L ${points[points.length - 1].x},${padTop + chartH}`,
    'Z',
  ].join(' ');

  // Compute improvement message
  const first = data[0].averageScore;
  const last = data[data.length - 1].averageScore;
  const improvementPct = first > 0 ? Math.round(((last - first) / first) * 100) : 0;

  return (
    <div className="rounded-xl bg-dark-card border border-dark-border p-4">
      {improvementPct > 0 && (
        <p className="text-xs text-success-400 font-medium mb-3">
          You've improved {improvementPct}% recently — great momentum!
        </p>
      )}
      {improvementPct === 0 && last > 0 && (
        <p className="text-xs text-surface-400 font-medium mb-3">
          Staying steady — consistency is key!
        </p>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label="Improvement trend chart showing your mastery scores over recent days"
      >
        <defs>
          <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary-400)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--color-primary-400)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Y-axis labels */}
        {[0, 0.5, 1].map((frac) => {
          const y = padTop + chartH - frac * chartH;
          const label = Math.round(frac * maxScore * 100);
          return (
            <g key={frac}>
              <line
                x1={padX}
                y1={y}
                x2={padX + chartW}
                y2={y}
                stroke="var(--color-dark-border)"
                strokeWidth="1"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-surface-500"
                fontSize="9"
              >
                {label}%
              </text>
            </g>
          );
        })}

        {/* Area fill */}
        <path d={areaPath} fill="url(#chartGrad)" />

        {/* Line */}
        <polyline
          points={polyline}
          fill="none"
          stroke="var(--color-primary-400)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data points */}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r="3"
            fill="var(--color-dark-bg)"
            stroke="var(--color-primary-400)"
            strokeWidth="2"
          />
        ))}

        {/* X-axis labels */}
        {points.map((p, i) => (
          <text
            key={i}
            x={p.x}
            y={height - 6}
            textAnchor="middle"
            className="fill-surface-500"
            fontSize="8"
          >
            {p.label}
          </text>
        ))}
      </svg>
    </div>
  );
}
