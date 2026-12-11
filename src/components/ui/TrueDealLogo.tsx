import Image from "next/image";

interface TrueDealLogoProps {
  size?: "xs" | "sm" | "md" | "lg";
  darkSurface?: boolean;
  priority?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TrueDealLogoProps["size"]>, string> = {
  xs: "h-6 w-auto",
  sm: "h-7 w-auto",
  md: "h-9 sm:h-10 w-auto",
  lg: "h-12 w-auto",
};

export function TrueDealLogo({
  size = "md",
  darkSurface = false,
  priority = false,
  className = "",
}: TrueDealLogoProps) {
  const img = (
    <Image
      src="/Logoo.png"
      alt="TrueDeal"
      width={416}
      height={132}
      priority={priority}
      className={`${SIZE_CLASSES[size]} object-contain select-none ${className}`.trim()}
    />
  );

  if (darkSurface) {
    return (
      <span className="inline-flex items-center justify-center rounded-xl bg-white/95 px-2.5 py-1 shadow-sm border border-white/20 shrink-0">
        {img}
      </span>
    );
  }

  return img;
}
