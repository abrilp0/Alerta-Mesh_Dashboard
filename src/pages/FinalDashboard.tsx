import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  Network,
  RadioTower,
  Server,
  ShieldCheck,
  Smartphone,
  TerminalSquare,
  UsersRound,
} from "lucide-react";
import AlertaMeshLogo from "@/components/AlertaMeshLogo";
import ExperimentalWorkspace from "@/components/ExperimentalWorkspace";
import ReleaseRepository from "@/components/ReleaseRepository";
import SiteHeader, { useDashboardTheme } from "@/components/SiteHeader";
import { trpc } from "@/providers/trpc";
import "@/final-dashboard.css";

const tickerItems = [
  "FONDEF IDEA I+D 2027",
  "CAMPO EXPERIMENTAL TRL3",
  "CAMPUS ALAMEDA · TALCA",
  "YERBAS BUENAS + PUTAGÁN · VILLA ALEGRE",
  "DATOS KML / EXCEL / GEOJSON",
  "META DE PROYECTO · TRL6",
];

const generalObjective = "Desarrollar mediante co-creación, diseño participativo y experimentación científico-tecnológica y ciudadana, un sistema sociotécnico integrado de comunicación para emergencias y desastres que permita hacer progresar Alerta Mesh desde TRL 3 hasta TRL 6. Para ello se constituirá una gobernanza colaborativa, se instalará un campo abierto de pruebas en Yerbas Buenas y Putagán —comuna de Villa Alegre— y se desarrollarán e integrarán el firmware abierto multiterminal, el supernodo modular y autónomo, la aplicación móvil y el dashboard local. El proyecto concluirá con protocolos de operación, evidencia experimental y un paquete de transferencia que facilite su evaluación y eventual adopción por instituciones públicas y organizaciones comunitarias.";

const specificObjectives = [
  {
    title: "Gobernanza, participación y co-creación",
    text: "Constituir y operar un Comité de Gobernanza, Participación y Co-creación, de carácter interdisciplinario e interinstitucional, integrado por investigadores de ciencias sociales, comunicación e ingeniería, funcionarios municipales, representantes de Bomberos y líderes comunitarios de Yerbas Buenas y Villa Alegre. Este comité orientará la toma de decisiones, la priorización de requerimientos, la gestión de riesgos y la validación de avances. Otras instituciones podrán incorporarse a actividades específicas mediante acuerdos formales, sin ampliar por ello el alcance de los pilotos comprometidos.",
  },
  {
    title: "Campo abierto e integración tecnológica",
    text: "Establecer y operar un campo abierto de experimentación científico-tecnológica y ciudadana en Yerbas Buenas y Putagán, que comprenda la instalación y puesta en marcha de una malla inicial de nodos Alerta Mesh y la aplicación de metodologías de co-creación para diseñar, desarrollar e integrar el firmware abierto multiterminal, modular y autónomo, la aplicación móvil y el dashboard local, considerando requisitos funcionales, radioeléctricos, energéticos, de seguridad, usabilidad y protección de datos.",
  },
  {
    title: "Demostración, evaluación y transferencia",
    text: "Ejecutar pruebas controladas y demostraciones territoriales del sistema sociotécnico integrado y su impacto económico, social y medioambiental, contrastando las hipótesis científico-tecnológicas y ajustando los modelos tecnológicos y de operación a partir de indicadores de entrega, latencia, concurrencia, cobertura, autonomía, recuperación, seguridad y usabilidad. Sobre esa base, se verificarán las condiciones requeridas para TRL 6 y se generarán el paquete de transferencia, los convenios de colaboración, la estrategia de protección y el análisis de mercado necesarios para su eventual adopción y escalamiento, incluyendo la evaluación de viabilidad de una futura empresa spin-off o start-up de base tecnológica que valorice los resultados obtenidos.",
  },
];

export default function FinalDashboard() {
  const { theme, setTheme } = useDashboardTheme();
  const [missionOpen, setMissionOpen] = useState(true);
  const mapQuery = trpc.map.active.useQuery(undefined, { retry: false });

  return (
    <div className="final-shell" data-theme={theme}>
      <a className="skip-link" href="#final-main">Saltar al contenido</a>
      <SiteHeader theme={theme} onThemeChange={setTheme} />
      <div className="final-ticker" aria-label="Resumen del proyecto y campo experimental">
        <div className="final-ticker-track">
          {[...tickerItems, ...tickerItems].map((item, index) => (
            <span key={`${item}-${index}`}><i />{item}</span>
          ))}
        </div>
      </div>

      <main id="final-main">
        <section className="final-team" id="equipo" aria-labelledby="team-title">
          <div className="team-heading">
            <UsersRound size={28} />
            <p className="final-overline">EQUIPO INTERDISCIPLINARIO</p>
            <h1 id="team-title">Investigación aplicada para comunicar cuando falla la infraestructura</h1>
          </div>
          <div className="team-copy">
            <p>
              Somos un grupo interdisciplinario de investigadores de ingeniería y ciencias sociales, especializado en investigación aplicada de tecnologías de información y comunicación. En Alerta Mesh participamos psicólogos, ingenieros informáticos, eléctricos y medioambientales, trabajadores sociales y sociólogos.
            </p>
            <p>
              Trabajamos para que instituciones del Estado, familias y organizaciones ciudadanas dispongan de un sistema de comunicación descentralizado y gratuito basado en LoRa y BLE. La co-creación con municipios, Bomberos y comunidades orienta las decisiones técnicas, los protocolos de uso y la validación territorial.
            </p>
            <div className="team-disciplines" aria-label="Disciplinas participantes">
              <span>Ingeniería y firmware</span><span>Ciencias sociales</span><span>Psicología y usabilidad</span><span>Trabajo social</span><span>Gestión de emergencias</span><span>Medioambiente y territorio</span>
            </div>
          </div>
        </section>

        <section className="final-project" id="proyecto" aria-labelledby="project-title">
          <div className="final-section-heading">
            <div>
              <p className="final-overline">FORMULACIÓN FONDEF IDEA I+D 2027</p>
              <h2 id="project-title">Objetivos y alcance del proyecto</h2>
            </div>
            <p>Proyecto Temático · Línea IV “Productividad, educación y seguridad” · Ámbito 4.3.e · Área estratégica TIC.</p>
          </div>
          <div className="project-register">
            <article className="project-general">
              <span>OBJETIVO GENERAL</span>
              <p>{generalObjective}</p>
              <small>Texto consultado en el formulario de postulación. Se corrigió editorialmente la concordancia final “organizaciones comunitarias”; no se alteró el alcance.</small>
            </article>
            <div className="project-specific">
              {specificObjectives.map((objective, index) => (
                <details key={objective.title} open={index === 0}>
                  <summary><span>0{index + 1}</span><strong>{objective.title}</strong><ChevronDown size={17} /></summary>
                  <p>{objective.text}</p>
                </details>
              ))}
            </div>
          </div>
          <div className="fondef-scope">
            <div><span>PILOTOS COMPROMETIDOS</span><strong>Yerbas Buenas y Putagán</strong><p>Comuna de Villa Alegre, con gobernanza interinstitucional y participación comunitaria.</p></div>
            <div><span>SISTEMA SOCIOTÉCNICO</span><strong>Alerta, mensajería y coordinación</strong><p>Debe mantener funciones esenciales sin Internet, red celular ni servicios externos en la nube; complementa, no reemplaza, los medios institucionales.</p></div>
            <div><span>RUTA DE TRABAJO</span><strong>Co-crear, integrar, probar y transferir</strong><p>Gobernanza, desarrollo, pruebas controladas, demostraciones participativas y paquete de transferencia.</p></div>
          </div>
          <div className="project-targets" role="note">
            <ShieldCheck size={20} />
            <div><strong>Metas del prototipo final, no resultados acreditados actualmente</strong><p>PDR ≥90 % · cobertura en 90 % de los puntos definidos · ACK mediano &lt;60 segundos · autonomía &gt;72 horas con funciones esenciales, verificada en tres ciclos independientes.</p></div>
          </div>
          <div className="protocol-links">
            <a href="https://meshtastic.org/" target="_blank" rel="noreferrer"><RadioTower size={21} /><span><strong>Meshtastic</strong><small>Documentación y comunidad del protocolo</small></span><ExternalLink size={16} /></a>
            <a href="https://meshcore.io/" target="_blank" rel="noreferrer"><Network size={21} /><span><strong>MeshCore</strong><small>Plataforma y recursos de red mesh</small></span><ExternalLink size={16} /></a>
          </div>
        </section>

        <section className="final-mission" aria-labelledby="mission-title">
          <div className="mission-index">AM / 03</div>
          <div className="mission-copy">
            <p className="final-overline">PUESTO DE MANDO · EVIDENCIA EXPERIMENTAL</p>
            <h2 id="mission-title">Campo de experimentación <span>TRL3</span></h2>
            {missionOpen && <p className="mission-description">Visualización integrada de nodos WisBlock, recorridos de prueba y áreas del Campus Alameda. El KML original se conserva como respaldo documental y el administrador puede activar un nuevo dataset mediante Excel.</p>}
          </div>
          <div className="mission-actions">
            <div className={`service-beacon ${mapQuery.error ? "is-warning" : ""}`}><i /><span>{mapQuery.isLoading ? "CONECTANDO DATOS" : mapQuery.error ? "MAPA DISPONIBLE · API SIN CONEXIÓN" : "SERVICIO DE DATOS CONECTADO"}</span></div>
            <button className="mission-collapse" onClick={() => setMissionOpen(value => !value)} aria-expanded={missionOpen}>
              {missionOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}{missionOpen ? "Contraer resumen" : "Ampliar resumen"}
            </button>
          </div>
          <div className="trl-gauge" aria-label="Nivel actual TRL 3, meta TRL 6">
            <div className="trl-gauge-heading"><span>NIVEL ACTUAL</span><strong>TRL <b>3</b><small>/ 6 META</small></strong></div>
            <div className="trl-gauge-bars" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map(level => <i key={level} className={level <= 3 ? "is-reached" : ""} />)}</div>
            <small>EXPERIMENTAL · NO OPERACIÓN RUTINARIA</small>
          </div>
        </section>

        <section className="final-field" id="campo" aria-labelledby="field-title">
          <div className="final-section-heading">
            <div><p className="final-overline">03 / CARTOGRAFÍA DEL ENSAYO</p><h2 id="field-title">Campus Alameda · nodos y pruebas</h2></div>
            <p>Coordenadas WGS84, distancias geodésicas Haversine y actualización administrada mediante libros Excel validados.</p>
          </div>
          <ExperimentalWorkspace />
        </section>

        <section className="final-system" id="sistema" aria-labelledby="system-title">
          <div className="final-section-heading">
            <div><p className="final-overline">04 / ARQUITECTURA SOCIOTÉCNICA</p><h2 id="system-title">Herramientas abiertas para diseñar, conectar y operar</h2></div>
            <p>La madurez se evalúa por integración y evidencia, no por la cantidad de pantallas o funciones declaradas.</p>
          </div>
          <div className="system-register">
            <article>
              <div className="system-register-top"><span>01</span><Smartphone size={21} /></div>
              <p>SIMULACIÓN DE INSTALACIÓN</p><h3>Diseño territorial de la malla</h3>
              <ul><li>Nodos, enlaces y radios circulares aproximados</li><li>Distancia, área geométrica y conectividad teórica</li><li>Escenarios JSON importables y exportables</li></ul>
              <small>SIMULACIÓN GEOMÉTRICA · NO MEDICIÓN RADIOELÉCTRICA</small>
              <Link to="/simulador">ABRIR SIMULADOR PÚBLICO <ArrowRight size={13} /></Link>
            </article>
            <article>
              <div className="system-register-top"><span>02</span><Server size={21} /></div>
              <p>RASPBERRY, SERVIDOR Y CHAT</p><h3>Gateway y comunicaciones persistentes</h3>
              <ul><li>Guía de conexión y credenciales administradas</li><li>Mensajes, canales, prioridades y estados ACK</li><li>Historial real con filtros y exportación CSV</li></ul>
              <small>RETIRO POR GATEWAY NO EQUIVALE A RECEPCIÓN EN DESTINO</small>
              <Link to="/red">CONECTAR Y ABRIR CHAT <ArrowRight size={13} /></Link>
            </article>
            <article>
              <div className="system-register-top"><span>03</span><TerminalSquare size={21} /></div>
              <p>COORDINACIÓN Y DISTRIBUCIÓN</p><h3>Consola C2 y repositorio</h3>
              <ul><li>Incidentes, nodos, mensajes y bitácora auditable</li><li>APK y firmware con versión, plataforma y SHA-256</li><li>Publicación y descarga controladas</li></ul>
              <Link to="/consola">ACCEDER COMO OPERADOR <ArrowRight size={13} /></Link>
            </article>
          </div>
        </section>

        <section className="final-releases" id="descargas" aria-labelledby="releases-title">
          <div className="final-section-heading">
            <div><p className="final-overline">05 / DISTRIBUCIÓN VERIFICABLE</p><h2 id="releases-title">APK y firmware</h2></div>
            <p>Solo se publican versiones autorizadas por el administrador. Cada archivo conserva nombre, versión, plataforma y SHA-256.</p>
          </div>
          <ReleaseRepository />
        </section>
      </main>

      <footer className="final-footer">
        <AlertaMeshLogo compact />
        <p>Sistema en etapa de validación experimental. En una emergencia real, contacta a los servicios oficiales: Bomberos 132 · Ambulancia 131 · Carabineros 133.</p>
        <span><FileCheck2 size={12} /> UNIVERSIDAD AUTÓNOMA DE CHILE · 2026</span>
      </footer>
    </div>
  );
}
