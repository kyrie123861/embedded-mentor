import type { CapabilityDimension, CapabilitySnapshot } from "@/types/models";

export function CapabilityBarList({
  dimensions,
  selectedDimension,
  onSelectDimension,
}: {
  dimensions: CapabilityDimension[];
  selectedDimension?: string;
  onSelectDimension?: (dim: CapabilityDimension["dimension"]) => void;
}) {
  return (
    <div className="space-y-4">
      {dimensions.map((item) => {
        const untested = item.score === null;
        const score = item.score ?? 0;
        const isWeak = !untested && score < 60;
        const barColor = untested
          ? "var(--border-default)"
          : isWeak
          ? "var(--accent)"
          : score >= 80
          ? "var(--status-pass)"
          : "var(--text-primary)";

        return (
          <div
            key={item.dimension}
            onClick={() => onSelectDimension?.(item.dimension)}
            className={`space-y-1.5 ${
              onSelectDimension ? "cursor-pointer rounded-[2px] p-1 -m-1 hover:bg-[var(--bg-subtle)]" : ""
            } ${selectedDimension === item.dimension ? "bg-[var(--accent-soft)]" : ""}`}
          >
            <div className="flex items-center justify-between text-[14px]">
              <span className="font-medium text-[var(--text-primary)]">
                {item.dimension}
                {item.cardCount > 0 && (
                  <span className="font-mono-data ml-2 text-[13px] text-[var(--text-muted)]">
                    ({item.cardCount} 卡)
                  </span>
                )}
              </span>
              <div className="flex items-center gap-3 font-mono-data text-[13px]">
                {untested ? (
                  <span className="text-[var(--text-muted)]">未测评</span>
                ) : (
                  <>
                    <span
                      style={{
                        color:
                          item.delta > 0
                            ? "var(--status-pass)"
                            : item.delta < 0
                            ? "var(--status-fail)"
                            : "var(--text-muted)",
                      }}
                    >
                      {item.delta > 0 ? `+${item.delta}` : item.delta}
                    </span>
                    <span className="w-10 text-right font-semibold text-[var(--text-primary)]">
                      {score}%
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden bg-[var(--bg-subtle)]">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: untested ? "0%" : `${Math.max(4, Math.min(100, score))}%`,
                  backgroundColor: barColor,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CapabilityTrendChart({ snapshots }: { snapshots: CapabilitySnapshot[] }) {
  if (snapshots.length === 0) return null;

  const points = snapshots.map((snap) => {
    const valid = snap.dimensions.filter(
      (d): d is CapabilityDimension & { score: number } => d.score !== null
    );
    const avg =
      valid.length > 0
        ? Math.round(valid.reduce((a, b) => a + b.score, 0) / valid.length)
        : 0;
    return { date: snap.date, avg };
  });

  const width = 460;
  const height = 165;
  const padX = 36;
  const padY = 24;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const minY = 0;
  const maxY = 100;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1 ? width / 2 : padX + (idx / (points.length - 1)) * innerW;
    const y = padY + innerH - ((p.avg - minY) / (maxY - minY)) * innerH;
    return { ...p, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full">
        {[25, 50, 75, 100].map((val) => {
          const y = padY + innerH - ((val - minY) / (maxY - minY)) * innerH;
          return (
            <g key={val}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="var(--border-default)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={4}
                y={y + 4}
                fill="var(--text-muted)"
                fontSize="13"
                fontFamily="var(--font-mono)"
              >
                {val}
              </text>
            </g>
          );
        })}

        <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={polylinePoints} />

        {coords.map((c) => (
          <g key={c.date}>
            <circle
              cx={c.x}
              cy={c.y}
              r="4"
              fill="var(--bg-surface)"
              stroke="var(--accent)"
              strokeWidth="2"
            />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="13"
              fontFamily="var(--font-mono)"
            >
              {c.avg}%
            </text>
            <text
              x={c.x}
              y={height - 3}
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="13"
              fontFamily="var(--font-mono)"
            >
              {c.date}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
