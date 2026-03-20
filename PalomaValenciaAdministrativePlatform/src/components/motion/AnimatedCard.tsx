"use client";

import { motion, useReducedMotion } from "framer-motion";

interface AnimatedCardProps {
  children: React.ReactNode;
  index?: number;
  className?: string;
}

export function AnimatedCard({ children, index = 0, className }: AnimatedCardProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.3,
        delay: Math.min(index * 0.05, 0.25),
        ease: "easeOut",
      }}
      className={`hover:-translate-y-1 transition-transform duration-200 ${className || ""}`}
    >
      {children}
    </motion.div>
  );
}
