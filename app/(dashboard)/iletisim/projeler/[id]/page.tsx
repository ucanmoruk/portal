import { notFound, redirect } from "next/navigation";
import { getPortalUser } from "@/lib/portalYetki";
import { PROJE_MENU_KEY } from "@/lib/projeTypes";
import tableStyles from "@/app/styles/table.module.css";
import ProjeDetayClient from "../ProjeDetayClient";

export const metadata = { title: "Proje Detayı" };

export default async function ProjeDetayPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user) redirect("/login");
  if (!user.can(PROJE_MENU_KEY)) redirect("/");
  const projeId = Number((await params).id);
  if (!Number.isSafeInteger(projeId) || projeId <= 0) notFound();
  return (
    <div className={tableStyles.page} style={{ maxWidth: "none" }}>
      <ProjeDetayClient projeId={projeId} />
    </div>
  );
}
