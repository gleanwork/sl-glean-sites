interface SkeletonProps {
  className?: string;
}

export default function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse-gentle rounded-md bg-surface-tertiary ${className}`}
    />
  );
}
