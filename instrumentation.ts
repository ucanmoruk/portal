// Next.js instrumentation — her server runtime'ı başlarken BİR KEZ çalışır.
// Node.js soket guard'ını (EPIPE/ECONNRESET yutma) kurar. process.on Edge
// Runtime'da olmadığından guard'ı DİNAMİK import ile yüklüyoruz — böylece edge
// bundle'ında process.on statik analizi tetiklenmez (uyarı çıkmaz).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { installSocketGuard } = await import("./lib/socketGuard");
  installSocketGuard();
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startNotificationWorker } = await import("./lib/customerRequestNotifications");
    startNotificationWorker();
    const { startPaymentReportWorker } = await import("./lib/paymentReportWorker");
    startPaymentReportWorker();
    const { startKysTelegramWorker } = await import("./lib/kysTelegramWorker");
    startKysTelegramWorker();
    const { startKysCalendarWorker } = await import("./lib/kysCalendarWorker");
    startKysCalendarWorker();
  }
}
