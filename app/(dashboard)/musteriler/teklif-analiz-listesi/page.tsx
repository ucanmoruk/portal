import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import styles from "@/app/styles/table.module.css";
import TeklifAnalizClient from "./TeklifAnalizClient";

export const metadata = { title: "Teklif - Analiz Listesi" };

export default async function TeklifAnalizListesiPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Teklif - Analiz Listesi</h1>
          <p className={styles.pageSubtitle}>Tekliflerde yer alan tüm hizmetler ve fiyatlar. Bir analizi aratarak daha önce hangi firmalara kaç paraya verildiğini görün.</p>
        </div>
      </div>
      <TeklifAnalizClient />
    </div>
  );
}
