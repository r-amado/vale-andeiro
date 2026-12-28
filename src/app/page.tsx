import { cookies } from "next/headers";
import { LoginForm } from "@/components/LoginForm";
import { ModeloShell } from "@/components/ModeloShell";
import { SESSION_COOKIE, getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const request = new Request("http://local/", {
    headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
  });
  const user = await getSessionUser(request);
  if (!user) return <LoginForm />;
  return <ModeloShell email={user.email} admin={user.role === "admin"} />;
}
