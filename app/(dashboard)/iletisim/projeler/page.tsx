import { redirect } from "next/navigation";
import { getPortalUser } from "@/lib/portalYetki";
import { PROJE_MENU_KEY } from "@/lib/projeTypes";
import tableStyles from "@/app/styles/table.module.css";
import ProjelerClient from "./ProjelerClient";

export const metadata = { title: "Projeler" };

export default async function ProjelerPage() {
  const user = await getPortalUser();
  if (!user) redirect("/login");
  if (!user.can(PROJE_MENU_KEY)) redirect("/");
  return (
    <div className={tableStyles.page} style={{ maxWidth: "none" }}>
      <div className={tableStyles.pageHeader}>
        <div>
          <h1 className={tableStyles.pageTitle}>Projeler</h1>
          <p className={tableStyles.pageSubtitle}>Projeleri kaydedin, durumlarını izleyin ve detaylarını bölümler halinde tutun.</p>
        </div>
      </div>
      <ProjelerClient />
    </div>
  );
}
