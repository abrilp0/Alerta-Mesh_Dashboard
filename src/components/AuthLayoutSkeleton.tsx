export function AuthLayoutSkeleton() {
  return (
    <div
      className="min-h-dvh bg-[#050810] text-[#e8eef7] grid place-items-center"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 font-mono text-xs uppercase tracking-[0.18em]">
        <span className="size-2 rounded-full bg-cyan-300 animate-pulse" />
        Verificando sesión segura…
      </div>
    </div>
  );
}
