import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import SuperOwnerAiControlCenter from "@/components/SuperOwnerAiControlCenter";

export const dynamic = "force-dynamic";

export default async function SuperOwnerAiControlPage() {
  const gate = await requireAdmin();
  if (gate.response || !gate.admin || gate.admin.role !== "owner") redirect("/");
  return <SuperOwnerAiControlCenter />;
}
