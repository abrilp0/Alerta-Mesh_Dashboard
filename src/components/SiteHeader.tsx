import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { ArrowRight, Clock3, KeyRound, Menu, X } from "lucide-react";
import AlertaMeshLogo from "@/components/AlertaMeshLogo";

export type DashboardTheme = "intelligence" | "tactical" | "daylight";

export const dashboardThemes: { id: DashboardTheme; label: string }[] = [
  { id: "intelligence", label: "NOC" },
  { id: "tactical", label: "TÁCTICO" },
  { id: "daylight", label: "DIURNO" },
];

export function useDashboardTheme() {
  const [theme, setTheme] = useState<DashboardTheme>(() => {
    const saved = window.localStorage.getItem("alerta-mesh-theme");
    return dashboardThemes.some(item => item.id === saved)
      ? (saved as DashboardTheme)
      : "intelligence";
  });
  useEffect(() => {
    window.localStorage.setItem("alerta-mesh-theme", theme);
  }, [theme]);
  return { theme, setTheme };
}

export default function SiteHeader({
  theme,
  onThemeChange,
}: {
  theme: DashboardTheme;
  onThemeChange: (theme: DashboardTheme) => void;
}) {
  const [now, setNow] = useState(new Date());
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  const home = location.pathname === "/";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => setNavOpen(false), [location.pathname]);

  const homeLink = (hash: string) => (home ? `#${hash}` : `/#${hash}`);

  return (
    <header className="final-header">
      <div className="final-brand-cluster">
        <Link to="/" className="final-brand" aria-label="Alerta Mesh, página principal">
          <AlertaMeshLogo />
        </Link>
        <div className="university-brand">
          <img
            src="/images/universidad-autonoma-chile.png"
            alt="Universidad Autónoma de Chile"
          />
        </div>
      </div>
      <button
        className="final-nav-toggle"
        onClick={() => setNavOpen(value => !value)}
        aria-expanded={navOpen}
        aria-controls="final-navigation"
        aria-label={navOpen ? "Cerrar navegación" : "Abrir navegación"}
      >
        {navOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      <nav
        id="final-navigation"
        className={`final-navigation ${navOpen ? "is-open" : ""}`}
        aria-label="Navegación principal"
        onClick={() => setNavOpen(false)}
      >
        <a href={homeLink("equipo")}>Equipo</a>
        <a href={homeLink("proyecto")}>Proyecto</a>
        <a href={homeLink("campo")}>Campo TRL3</a>
        <a href={homeLink("sistema")}>Sistema</a>
        <Link to="/simulador" aria-current={location.pathname === "/simulador" ? "page" : undefined}>
          Simulador
        </Link>
        <Link to="/red" aria-current={location.pathname === "/red" ? "page" : undefined}>
          Red y chat
        </Link>
        <Link to="/descargas" aria-current={location.pathname === "/descargas" ? "page" : undefined}>
          Descargas
        </Link>
      </nav>
      <div className="final-header-actions">
        <div className="final-theme-switch" aria-label="Tema visual">
          {dashboardThemes.map(item => (
            <button
              key={item.id}
              className={theme === item.id ? "is-active" : ""}
              onClick={() => onThemeChange(item.id)}
              aria-pressed={theme === item.id}
              title={`Activar tema ${item.label.toLocaleLowerCase("es")}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="final-clock" title="Hora local">
          <Clock3 size={15} />
          <span>{now.toLocaleTimeString("es-CL", { hour12: false })}</span>
        </div>
        <Link to="/consola" className="final-console-link">
          <KeyRound size={15} />
          <span>Consola C2</span>
          <ArrowRight size={14} />
        </Link>
      </div>
    </header>
  );
}
