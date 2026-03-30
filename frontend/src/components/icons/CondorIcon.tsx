import Image from "next/image";

interface CondorIconProps {
  className?: string;
  size?: number;
}

export function CondorIcon({ className = "", size = 48 }: CondorIconProps) {
  return (
    <Image
      src="/condor-logo.webp"
      alt="Condor AI"
      width={size}
      height={size}
      className={`rounded-2xl ${className}`}
      priority
    />
  );
}
