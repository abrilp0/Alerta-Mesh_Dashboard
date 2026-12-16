import { ArrowLeft, Waypoints } from "lucide-react";
import { Link } from "react-router";

export default function NotFound() {
  return (
    <main className="not-found">
      <Waypoints size={34} aria-hidden="true" />
      <p>ALERTA MESH · RUTA NO DISPONIBLE</p>
      <h1>404</h1>
      <h2>No encontramos esta página</h2>
      <p>
        La dirección puede haber cambiado o no existir. Vuelve al portal para
        consultar las versiones publicadas de la aplicación.
      </p>
      <Link className="button-primary" to="/">
        <ArrowLeft size={17} aria-hidden="true" />
        Volver al portal
      </Link>
    </main>
  );
}
