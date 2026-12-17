import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import StampApp from "./StampApp";

export default async function AppPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/passwort");
  return <StampApp name={user.name} />;
}
