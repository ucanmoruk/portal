import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";
import { ensureKysSchema } from "@/lib/kysStore";

export async function getKysOrderPurchase(orderId: number) {
  await ensureKysSchema();
  const pool = await cosmoPool;
  const result = await pool.request().input("ID", orderId).query(`
    SELECT p.ID, p.TalepNo, p.FirmaAdi, p.Durum FROM KysTalep o
    INNER JOIN KysTalep p ON p.ID=o.SatinAlmaTalepID AND p.Seri=o.Seri
    WHERE o.ID=@ID AND p.Durum<>'Silindi' AND p.TalepTuru<>'Sipariş'`);
  const row = result.recordset[0];
  return row ? { id: Number(row.ID), talepNo: String(row.TalepNo), firmaAdi: String(row.FirmaAdi || ""), durum: String(row.Durum) } : null;
}

export async function linkKysOrderPurchase(orderId: number, purchaseId: unknown) {
  if (purchaseId !== null && (!Number.isSafeInteger(purchaseId) || Number(purchaseId) <= 0)) {
    throw new Error("Geçerli bir satın alma seçin.");
  }
  await ensureKysSchema();
  const tx = await (await cosmoPool).transaction();
  await tx.begin();
  try {
    // Sabit sırada kilitleyerek eşzamanlı değişikliklere karşı iki kaydı da doğrula.
    const ids = [...new Set([orderId, ...(purchaseId === null ? [] : [Number(purchaseId)])])].sort((a, b) => a - b);
    const rows = new Map<number, { ID: number; Seri: string; TalepTuru: string; Durum: string }>();
    for (const id of ids) {
      const result = await tx.request().input("ID", id).query(hasMysqlConfig()
        ? "SELECT ID,Seri,TalepTuru,Durum FROM KysTalep WHERE ID=@ID FOR UPDATE"
        : "SELECT ID,Seri,TalepTuru,Durum FROM KysTalep WITH (UPDLOCK,HOLDLOCK) WHERE ID=@ID");
      if (result.recordset[0]) rows.set(id, result.recordset[0]);
    }
    const order = rows.get(orderId);
    if (!order || order.Durum === "Silindi" || order.TalepTuru !== "Sipariş" || !["Spektrotek", "Root"].includes(order.Seri)) {
      throw new Error("Eşleştirme yalnızca mevcut siparişler için yapılabilir.");
    }
    if (purchaseId !== null) {
      const purchase = rows.get(Number(purchaseId));
      if (!purchase || purchase.ID === orderId || purchase.Seri !== order.Seri || purchase.TalepTuru === "Sipariş" || ["İptal", "Silindi"].includes(purchase.Durum)) {
        throw new Error("Aynı seriden, iptal edilmemiş bir satın alma talebi seçin.");
      }
    }
    await tx.request().input("ID", orderId).input("PurchaseID", purchaseId === null ? null : Number(purchaseId))
      .query("UPDATE KysTalep SET SatinAlmaTalepID=@PurchaseID,UpdatedAt=GETDATE() WHERE ID=@ID");
    await tx.commit();
  } catch (error) { await tx.rollback(); throw error; }
}
