import { redirect } from "next/navigation";
import { getCurrentUser, isManager } from "@/lib/auth";
import Dashboard from "./Dashboard";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/passwort");
  if (!isManager(user)) redirect("/app");
  return <Dashboard me={user} />;
}
