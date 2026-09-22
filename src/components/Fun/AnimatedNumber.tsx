import type React from "react";
import NumberFlow, { type Format } from "@number-flow/react";

// NumberFlow's default transform timing is 900ms, which reads as lag when the
// value is driven by the cursor: every mousemove restarts a near second long
// roll, so the digits never catch up. durationMs lets a scrubbing caller ask for
// a short roll while ordinary live updates keep the slower default.
const AnimatedNumber: React.FC<{
  value: number;
  format?: Format;
  prefix?: string;
  suffix?: string;
  className?: string;
  durationMs?: number;
  onAnimationsFinish?: () => void;
}> = ({ value, format, prefix, suffix, className, durationMs, onAnimationsFinish }) => {
  const timing = durationMs
    ? {
        transformTiming: { duration: durationMs, easing: 'ease-out' },
        spinTiming: { duration: durationMs, easing: 'ease-out' },
        opacityTiming: { duration: Math.max(1, Math.round(durationMs / 2)), easing: 'ease-out' },
      }
    : {};

  return (
    <span className={className} style={{ whiteSpace: 'pre', '--number-flow-mask-width': '0px' } as React.CSSProperties}>
      {prefix}
      <NumberFlow
        value={Number.isFinite(value) ? value : 0}
        format={format}
        {...timing}
        onAnimationsFinish={onAnimationsFinish}
      />
      {suffix}
    </span>
  );
};

export default AnimatedNumber;
