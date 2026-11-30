import React from 'react';

interface ShiftShieldLogoProps {
  compact?: boolean;
}

export const ShiftShieldLogo: React.FC<ShiftShieldLogoProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width={compact ? 32 : 38}
        height={compact ? 32 : 38}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Architectural shield outline */}
        <path
          d="M20 3.2L6.5 8.6V19.1C6.5 27.6 12.2 34.4 20 37.2C27.8 34.4 33.5 27.6 33.5 19.1V8.6L20 3.2Z"
          fill="#232B28"
          stroke="#DCA46B"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        {/* Inner structural bevel */}
        <path
          d="M20 6.5L9.8 10.6V18.9C9.8 25.5 14.1 30.8 20 33.2C25.9 30.8 30.2 25.5 30.2 18.9V10.6L20 6.5Z"
          stroke="#35413A"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* Precision audio waveform integrated inside shield */}
        <path
          d="M12.5 20.5H15L17 15.2L19.6 25.4L22.2 13.8L24.5 22.8L26 20.5H27.8"
          stroke="#DCA46B"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="min-w-0 leading-tight">
        <div className="flex items-baseline gap-0.5 text-[18px] font-semibold tracking-tight whitespace-nowrap">
          <span className="text-[#F5F2EA]">Shift</span>
          <span className="text-[#DCA46B]">Shield</span>
        </div>
        {!compact && (
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] tracking-[0.14em] text-[#A5B2AA] whitespace-nowrap">
            <span>VOICE INTELLIGENCE</span>
            <span aria-hidden="true" className="text-[#35413A]">·</span>
            <span className="text-[#A5B2AA]/75">BY INNOVEXERA</span>
          </div>
        )}
      </div>
    </div>
  );
};
