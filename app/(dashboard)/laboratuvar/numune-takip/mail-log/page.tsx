import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Link from "@/components/NumuneWorkspaceLink";
import styles from "@/app/styles/table.module.css";
import KabulMailLogTable from "./KabulMailLogTable";

export const metadata = { title: "Numune Kabul Mail Logları — ÜGD Portal" };

export default async function KabulMailLogPage() {
  await getServerSession(authOptions);
  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Numune Kabul Mail Logları</h1>
          <p className={styles.pageSubtitle}>“Bilgi gönder” ile müşterilere ve danışmanlara iletilen numune kabul bilgi maillerinin kaydı.</p>
        </div>
        <Link href="/laboratuvar/numune-takip" className={styles.addBtn}>Numune Kabul&apos;e dön</Link>
      </div>
      <KabulMailLogTable />
    </div>
  );
}
