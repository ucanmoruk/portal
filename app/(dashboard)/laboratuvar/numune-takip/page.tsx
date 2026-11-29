import NumuneWorkspaceNotice from "@/components/NumuneWorkspaceNotice";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import NumuneKabulTable from "./NumuneKabulTable";
import Link from "@/components/NumuneWorkspaceLink";
import styles from "@/app/styles/table.module.css";

export const metadata = { title: "Numune Kabul" };

export default async function NumuneKabulPage() {
  await getServerSession(authOptions);

  return (
    <div className={styles.page} style={{ width: "100%", maxWidth: 1180 }}>
      <NumuneWorkspaceNotice />
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Numune Kabul</h1>
          <p className={styles.pageSubtitle}>
            Laboratuvara kabul edilen numunelerin takibi ve yönetimi.
          </p>
        </div>
        <Link href="/laboratuvar/numune-takip/mail-log" className={styles.addBtn}>Mail Gönderim Logları</Link>
      </div>
      <NumuneKabulTable />
    </div>
  );
}
