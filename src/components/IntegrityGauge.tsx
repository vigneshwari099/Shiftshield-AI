import React from 'react';
import { VerificationOutcome } from '../shared/types';
import { calculateIntegrityMetrics } from '../shared/vhipEngine';

interface IntegrityGaugeProps {
  instructions?: Array<{ verificationStatus: VerificationOutcome }>;
  acknowledged?: number;
  total?: number;
  escalated?: number;
  blockedCount?: number;
  size?: 'sm' | 'md';
}

/**
 * Compact 180-degree semicircular handover integrity gauge.
 * Computed strictly from verified / total obligations.
 */
export const IntegrityGauge: React.FC<IntegrityGaugeProps> = ({
  instructions,
  acknowledged,
  total,
  escalated,
  blockedCount = 0,
  size = 'md',
}) => {
  const computed = instructions ? calculateIntegrityMetrics(instructions) : null;
  const resolvedTotal = total ?? computed?.total ?? 0;
  const resolvedAck = acknowledged ?? computed?.acknowledged ?? 0;
  const resolvedEsc = escalated ?? computed?.escalated ?? 0;

  const percentage =
    resolvedTotal > 0 ? Math.round((resolvedAck / resolvedTotal) * 100) : 0;
  const ratio = resolvedTotal > 0 ? Math.min(1, Math.max(0, resolvedAck / resolvedTotal)) : 0;

  const radius = 68;
  const semiCircumference = Math.PI * radius;
  const dashOffset = semiCircumference * (1 - ratio);

  const strokeColor =
    resolvedEsc > 0 || blockedCount > 0
      ? '#EF7777'
      : resolvedTotal > 0 && resolvedAck === resolvedTotal
        ? '#6BC69A'
        : '#DFA76E';

  const statusText =
    resolvedTotal === 0
      ? 'Not started'
      : resolvedEsc > 0
        ? `${resolvedEsc} escalated`
        : blockedCount > 0
          ? `${blockedCount} blocking`
          : resolvedAck === resolvedTotal
            ? 'All verified'
            : `${resolvedTotal - resolvedAck} remaining`;

  if (size === 'sm') {
    return (
      <div className="flex flex-col items-center shrink-0">
        <div className="relative w-[96px] h-[54px]">
          <svg
            width="96"
            height="54"
            viewBox="0 0 168 96"
            fill="none"
            aria-label={`Handover integrity ${percentage} percent, ${resolvedAck} of ${resolvedTotal} verified`}
            className="overflow-visible"
          >
            <path
              d="M 16 84 A 68 68 0 0 1 152 84"
              stroke="#2B3831"
              strokeWidth="11"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M 16 84 A 68 68 0 0 1 152 84"
              stroke={strokeColor}
              strokeWidth="11"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={semiCircumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-300"
            />
          </svg>
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center leading-none">
            <span className="text-sm font-semibold text-[#F4F2ED] tabular-nums">
              {resolvedTotal > 0 ? `${percentage}%` : '—'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center shrink-0">
      <div className="relative w-[168px] h-[96px]">
        <svg
          width="168"
          height="96"
          viewBox="0 0 168 96"
          fill="none"
          aria-label={`Handover integrity ${percentage} percent, ${resolvedAck} of ${resolvedTotal} verified`}
          className="overflow-visible"
        >
          <path
            d="M 16 84 A 68 68 0 0 1 152 84"
            stroke="#2B3831"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 16 84 A 68 68 0 0 1 152 84"
            stroke={strokeColor}
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={semiCircumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center leading-none">
          <span className="text-2xl font-semibold text-[#F4F2ED] tabular-nums">
            {resolvedTotal > 0 ? `${percentage}%` : '—'}
          </span>
          <span className="mt-1 text-xs text-[#A9B8B0] tabular-nums">
            {resolvedAck} of {resolvedTotal} verified
          </span>
        </div>
      </div>

      <p
        className={`mt-2 text-xs font-medium ${
          resolvedEsc > 0 || blockedCount > 0
            ? 'text-[#EF7777]'
            : resolvedTotal > 0 && resolvedAck === resolvedTotal
              ? 'text-[#6BC69A]'
              : 'text-[#DFA76E]'
        }`}
      >
        {statusText}
      </p>
    </div>
  );
};
