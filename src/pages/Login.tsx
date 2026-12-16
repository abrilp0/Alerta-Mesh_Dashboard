import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertaMeshMark } from "@/components/AlertaMeshLogo";
import { trpc } from "@/providers/trpc";
import "@/auth-access.css";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const setupToken = useMemo(
    () => new URLSearchParams(window.location.hash.slice(1)).get("setup") ?? "",
    [],
  );
  const status = trpc.emailAuth.status.useQuery(undefined, {
    retry: false,
    staleTime: 30_000,
  });
  const configured = status.data?.configured ?? false;
  const isSetup = Boolean(setupToken) && !configured;

  const onSuccess = () => {
    window.location.replace("/consola#releases");
  };
  const onError = (mutationError: { message: string }) =>
    setError(mutationError.message);
  const login = trpc.emailAuth.login.useMutation({ onSuccess, onError });
  const setup = trpc.emailAuth.setup.useMutation({ onSuccess, onError });
  const isPending = login.isPending || setup.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (isSetup) {
      if (password !== confirmation) {
        setError("Las contraseñas no coinciden.");
        return;
      }
      setup.mutate({ email, password, setupToken });
      return;
    }
    login.mutate({ email, password });
  }

  return (
    <main className="auth-access">
      <Link className="auth-access-back" to="/consola">
        <ArrowLeft size={17} /> Volver a la Consola C2
      </Link>
      <section className="auth-access-card" aria-labelledby="auth-access-title">
        <div className="auth-access-brand">
          <AlertaMeshMark size={54} />
          <span>CONSOLA C2 · ACCESO OPERATIVO</span>
        </div>
        <div className="auth-access-heading">
          <span className="auth-access-shield" aria-hidden="true">
            <ShieldCheck size={23} />
          </span>
          <div>
            <h1 id="auth-access-title">
              {isSetup ? "Configura tu acceso" : "Acceso de administrador"}
            </h1>
            <p>
              {isSetup
                ? "Registra tu correo y crea una contraseña. La clave inicial quedará inutilizada al terminar."
                : "Ingresa con tu correo para gestionar APK, firmware, mapas y operación."}
            </p>
          </div>
        </div>

        {!configured && !isSetup && !status.isLoading && (
          <p className="auth-access-notice" role="status">
            El acceso por correo todavía no está configurado. Abre el enlace
            privado de activación para registrar al administrador.
          </p>
        )}
        {configured && setupToken && (
          <p className="auth-access-notice" role="status">
            La configuración inicial ya se completó. Ingresa con tu correo y
            contraseña.
          </p>
        )}
        {status.isError && (
          <p className="auth-access-error" role="alert">
            No se pudo comprobar el acceso por correo. Recarga la página antes
            de continuar.
          </p>
        )}

        <form className="auth-access-form" onSubmit={submit}>
          <label htmlFor="email">Correo electrónico</label>
          <div className="auth-access-input">
            <Mail size={18} aria-hidden="true" />
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="tu-correo@ejemplo.cl"
              required
              maxLength={320}
              disabled={isPending}
            />
          </div>

          <label htmlFor="password">Contraseña</label>
          <div className="auth-access-input">
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={isSetup ? "new-password" : "current-password"}
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder={isSetup ? "Mínimo 12 caracteres" : "Tu contraseña"}
              required
              minLength={isSetup ? 12 : 1}
              maxLength={128}
              disabled={isPending}
            />
          </div>

          {isSetup && (
            <>
              <label htmlFor="confirmation">Confirmar contraseña</label>
              <div className="auth-access-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  id="confirmation"
                  name="confirmation"
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={event => setConfirmation(event.target.value)}
                  placeholder="Repite la contraseña"
                  required
                  minLength={12}
                  maxLength={128}
                  disabled={isPending}
                />
              </div>
            </>
          )}

          {error && (
            <p className="auth-access-error" role="alert" aria-live="assertive">
              {error}
            </p>
          )}

          <Button
            className="auth-access-submit"
            type="submit"
            size="lg"
            disabled={
              isPending ||
              status.isLoading ||
              status.isError ||
              (!configured && !isSetup)
            }
          >
            {isPending ? (
              <LoaderCircle className="animate-spin" size={18} />
            ) : (
              <KeyRound size={18} />
            )}
            {isPending
              ? "Comprobando acceso…"
              : isSetup
                ? "Crear acceso de administrador"
                : "Ingresar con correo"}
          </Button>
        </form>

        <p className="auth-access-privacy">
          Tu contraseña se almacena cifrada. La consulta pública de mapas,
          simulador y descargas no requiere sesión.
        </p>
      </section>
    </main>
  );
}
