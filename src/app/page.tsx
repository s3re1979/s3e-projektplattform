import { redirect } from "next/navigation";
import { getCurrentUser, isManager } from "@/lib/auth";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/passwort");
  redirect(isManager(user) ? "/dashboard" : "/app");
}
