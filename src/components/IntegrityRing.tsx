import React from 'react';

interface IntegrityRingProps {
  acknowledged: number;
  total: number;
  escalated?: number;
  size?: number;
}

/**
 * Integrity Ring computed strictly from acknowledged / total critical instructions.
 * Clearly communicates that completion indicates communication acknowledgment only,
 * never equipment safety certification.
 */
export const IntegrityRing: React.FC<IntegrityRingProps> = ({
  acknowledged,
  total,
  escalated = 0,
  size = 88,
}) => {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.min(1, Math.max(0, acknowledged / total)) : 0;
  const dashOffset = circumference * (1 - ratio);

  const ringColor =
    escalated > 0
      ? '#EF7777'
      : total > 0 && acknowledged === total
        ? '#79C6A3'
        : '#DCA46B';

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#35413A"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center font-mono-tech tabular-nums">
          <span className="text-base font-semibold text-[#F5F2EA]">
            {acknowledged}/{total}
          </span>
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-sm font-medium text-[#F5F2EA]">Handover Integrity Progress</p>
        <p className="mt-0.5 text-xs text-[#A5B2AA] tabular-nums">
          {total === 0
            ? 'No confirmed critical instructions yet.'
            : `${acknowledged} of ${total} instruction(s) acknowledged${
                escalated > 0 ? ` · ${escalated} escalated` : ''
              }`}
        </p>
        <p className="mt-1 text-[11px] text-[#A5B2AA]/80">
          Tracks communication acknowledgment only; not equipment safety certification.
        </p>
      </div>
    </div>
  );
};
