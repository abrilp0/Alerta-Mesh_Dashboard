import { MapPinned } from "lucide-react";
import MeshSimulator from "@/components/MeshSimulator";
import SitePageShell from "@/components/SitePageShell";

export default function SimulatorPage() {
  return (
    <SitePageShell>
      <section className="public-page-heading">
        <div><p className="final-overline">SIMULADOR PÚBLICO DE INSTALACIÓN</p><h1>Diseña un escenario mesh sobre el territorio</h1></div>
        <MapPinned size={34} />
      </section>
      <div className="public-tool-workspace">
        <MeshSimulator publicMode />
      </div>
      <p className="public-tool-footnote">Puedes importar y exportar escenarios JSON en este navegador. El modo público no guarda datos en el servidor ni modifica la consola operativa.</p>
    </SitePageShell>
  );
}
