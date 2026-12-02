import React, { useState } from "react";
import { convertUnit } from "@/utils/unitConverter";
import { useTranslation } from "@/lib/i18n";

interface InteractiveMeasurementProps {
  text: string;
  className?: string;
}

export function InteractiveMeasurement({ text, className }: InteractiveMeasurementProps) {
  const { t } = useTranslation();
  const [showAlternate, setShowAlternate] = useState(false);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setShowAlternate(!showAlternate);
  };

  const converted = convertUnit(text);
  const isInteractive = converted !== text;

  // Non-interactive fallback (e.g. text without convertible units like aromatics or prep-prefixed ingredients)
  if (!isInteractive) {
    const nonInteractiveClass = className ? className : "inline font-semibold text-primary";
    return <strong className={nonInteractiveClass}>{text}</strong>;
  }

  const interactiveClass = className
    ? `${className} cursor-pointer underline decoration-primary/40 decoration-dotted underline-offset-2 hover:opacity-90 transition-all active:scale-95 touch-manipulation`
    : "inline font-semibold text-primary underline decoration-primary/40 decoration-dotted underline-offset-4 hover:decoration-primary/80 transition-colors cursor-pointer active:opacity-80 touch-manipulation";

  return (
    <strong
      onClick={toggle}
      className={interactiveClass}
      title={t.heroCard.tapToConvertUnitsTitle}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setShowAlternate(!showAlternate);
        }
      }}
    >
      {showAlternate ? converted : text}
    </strong>
  );
}
