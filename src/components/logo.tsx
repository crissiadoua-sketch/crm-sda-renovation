export function Logo({
  className = "",
  variant = "color",
  size = "lg",
}: {
  className?: string;
  variant?: "color" | "light";
  size?: "lg" | "md";
}) {
  const textSize = size === "lg" ? "text-5xl" : "text-3xl";

  const renovationColor = variant === "light" ? "text-white/70" : "text-brand-navy";

  if (variant === "light") {
    return (
      <div className={`flex flex-col ${className}`}>
        <div className={`${textSize} font-extrabold leading-none tracking-tight`}>
          <span className="text-brand-orange">S</span>
          <span className="text-white">DA</span>
        </div>
        <div className={`mt-1 text-xs font-semibold tracking-[0.35em] ${renovationColor}`}>
          RÉNOVATION
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${className}`}>
      <div className={`${textSize} font-extrabold leading-none tracking-tight`}>
        <span className="text-brand-orange">S</span>
        <span className="text-brand-blue-dark">DA</span>
      </div>
      <div className={`mt-1 text-xs font-semibold tracking-[0.35em] ${renovationColor}`}>
        RÉNOVATION
      </div>
    </div>
  );
}
