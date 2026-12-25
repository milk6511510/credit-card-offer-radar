import { AuthForm } from "../AuthForm";
import { AuthRouteIntro } from "../AuthRouteIntro";

export default async function AuthPage({ params }: { params: Promise<{ path: string }> }) {
  const { path } = await params;
  const mode = path === "sign-up" ? "sign-up" : "sign-in";
  const initialView = path === "forgot-password" || path === "reset-password" ? path : undefined;
  return (
    <main className="auth-route-shell">
      <AuthRouteIntro path={path} />
      <section className="auth-route-panel" aria-label="Account sign-in">
        <AuthForm initialMode={mode} initialView={initialView} />
      </section>
    </main>
  );
}
