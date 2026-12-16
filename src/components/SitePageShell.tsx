import type { ReactNode } from "react";
import AlertaMeshLogo from "@/components/AlertaMeshLogo";
import SiteHeader, { useDashboardTheme } from "@/components/SiteHeader";
import "@/final-dashboard.css";

export default function SitePageShell({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useDashboardTheme();
  return (
    <div className="final-shell" data-theme={theme}>
      <a className="skip-link" href="#final-main">Saltar al contenido</a>
      <SiteHeader theme={theme} onThemeChange={setTheme} />
      <main id="final-main">{children}</main>
      <footer className="final-footer">
        <AlertaMeshLogo compact />
        <p>
          Sistema en etapa de validación experimental. En una emergencia real, contacta a los servicios oficiales: Bomberos 132 · Ambulancia 131 · Carabineros 133.
        </p>
        <span>UNIVERSIDAD AUTÓNOMA DE CHILE · 2026</span>
      </footer>
    </div>
  );
}
