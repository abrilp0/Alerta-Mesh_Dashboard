import { PackageCheck } from "lucide-react";
import ReleaseRepository from "@/components/ReleaseRepository";
import SitePageShell from "@/components/SitePageShell";

export default function DownloadsPage() {
  return (
    <SitePageShell>
      <section className="final-releases public-downloads" aria-labelledby="downloads-title">
        <div className="public-page-heading">
          <div><p className="final-overline">REPOSITORIO PÚBLICO</p><h1 id="downloads-title">APK y firmware verificables</h1></div>
          <PackageCheck size={34} />
        </div>
        <p className="public-page-intro">Descarga únicamente artefactos publicados por el administrador. Cada registro informa su plataforma, arquitectura, protocolo y huella SHA-256.</p>
        <ReleaseRepository />
      </section>
    </SitePageShell>
  );
}
