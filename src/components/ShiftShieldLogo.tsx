import React from 'react';

interface ShiftShieldLogoProps {
  compact?: boolean;
  iconOnly?: boolean;
}

export const ShiftShieldLogo: React.FC<ShiftShieldLogoProps> = ({
  compact = false,
  iconOnly = false,
}) => {
  return (
    <div className="flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={compact ? 28 : 30}
        height={compact ? 28 : 30}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M20 3.5L7 8.8V19.1C7 27.3 12.5 34 20 36.8C27.5 34 33 27.3 33 19.1V8.8L20 3.5Z"
          fill="#151E19"
          stroke="#DFA76E"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M12.8 20.4H15.2L17.1 15.4L19.6 25.1L22.1 14.2L24.4 22.6L25.8 20.4H27.4"
          stroke="#DFA76E"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {!iconOnly && (
        <div className="flex items-baseline gap-1 text-[16px] font-semibold tracking-tight whitespace-nowrap">
          <span className="text-[#F4F2ED]">Shift</span>
          <span className="text-[#DFA76E]">Shield</span>
          <span className="text-[11px] font-medium text-[#A9B8B0]">AI</span>
        </div>
      )}
    </div>
  );
};
