import React from "react";

export interface ArchitecturalClocheIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
  className?: string;
  terracottaColor?: string;
  brassColor?: string;
}

export const ArchitecturalClocheIcon: React.FC<ArchitecturalClocheIconProps> = ({
  size = 48,
  className = "",
  terracottaColor = "#C2410C",
  brassColor = "#F59E0B",
  ...props
}) => {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      role="img"
      aria-label="The Architectural M Cloche"
      className={className}
      {...props}
    >
      <title>The Architectural M Cloche</title>
      <desc>
        A terracotta architectural letter M integrated into a cloche, topped by a brass ring finial.
      </desc>

      <g transform="translate(256, 260) scale(1.38) translate(-256, -246)">
        {/* Terracotta Architectural Linework */}
        <g
          fill="none"
          stroke={terracottaColor}
          strokeWidth={11}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Hemispherical Cloche Dome */}
          <path d="M148 326C148 244 195 178 256 178C317 178 364 244 364 326" />

          {/* Left Specular Reflection Arc */}
          <path d="M170 286C175 254 188 226 205 211" strokeWidth={8} opacity={0.8} />

          {/* Upright Architectural Lettermark M */}
          <path strokeWidth={13} d="M190 325V224L256 321L322 224V325" />

          {/* Serving Platter Baseline */}
          <path d="M124 326H388" />

          {/* Serving Platter Lower Tray Base */}
          <path
            d="M132 326L153 345C160 351 168 354 180 354H332C344 354 352 351 359 345L380 326"
            strokeWidth={9.5}
          />
        </g>

        {/* Brass Gold Finial Handle */}
        <g
          fill="none"
          stroke={brassColor}
          strokeWidth={10}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M256 164V177" />
          <circle cx={256} cy={150} r={14} />
        </g>
      </g>
    </svg>
  );
};

export default ArchitecturalClocheIcon;
