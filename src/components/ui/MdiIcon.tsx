interface MdiIconProps {
  path: string;
  className?: string;
  title?: string;
}

export function MdiIcon({ path, className = "h-4 w-4", title }: MdiIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      className={className}
    >
      {title ? <title>{title}</title> : null}
      <path d={path} />
    </svg>
  );
}
