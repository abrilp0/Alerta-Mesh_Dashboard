export function AlertaMeshMark({ size = 40 }: { size?: number }) {
  return (
    <img
      className="alerta-mesh-mark"
      src="/images/alerta-mesh-logo.png"
      width={Math.round(size * 1.36)}
      height={size}
      alt="Alerta Mesh"
    />
  );
}

export default function AlertaMeshLogo({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <span className={`alerta-mesh-logo ${compact ? "is-compact" : ""}`}>
      <AlertaMeshMark size={compact ? 32 : 42} />
      <span className="alerta-mesh-wordmark">
        <small>comunicación de emergencia descentralizada</small>
      </span>
    </span>
  );
}
