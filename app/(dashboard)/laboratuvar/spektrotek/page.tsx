import Link from 'next/link';
import type { CSSProperties } from 'react';
import dashboard from '../../page.module.css';
import { getDashboardStats } from '@/lib/spektrotek/dashboardActions';
import styles from './spektrotek.module.css';

export const metadata = { title: 'Spektrotek — Özet' };

export default async function SpektrotekDashboard({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { year: yearStr } = await searchParams;
  const currentYear = new Date().getFullYear();
  const selectedYear = yearStr ? parseInt(yearStr) : currentYear;

  const stats = await getDashboardStats(selectedYear);

  const fmt = (val: number, currency = 'TRY') => {
    const map: Record<string, string> = { TL: 'TRY', 'TURK LIRASI': 'TRY', DOLAR: 'USD', EURO: 'EUR', STERLIN: 'GBP' };
    const c = map[currency.toUpperCase()] ?? currency;
    try {
      return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(val);
    } catch {
      return `${val.toLocaleString('tr-TR')} ${currency}`;
    }
  };

  return (
    <div className={`${dashboard.page} ${styles.dashboardPage}`}>
      <div className={dashboard.heroGrid}>
        <div className={dashboard.welcomeBanner}>
          <div>
            <span className={dashboard.eyebrow}>Spektrotek · Operasyon merkezi</span>
            <h1 className={dashboard.welcomeTitle}>Genel bakış</h1>
            <p className={dashboard.welcomeSubtitle}>Talepler, teklifler ve satış performansını tek ekrandan izleyin.</p>
          </div>
          <span className={dashboard.welcomeBadge}>{selectedYear} yılı</span>
        </div>
        <div className={dashboard.commandPanel}>
          <span className={dashboard.commandLabel}>Rapor dönemi</span>
          <strong>{selectedYear}</strong>
          <div className={styles.yearPicker} aria-label="Rapor yılı">
            {[currentYear, currentYear - 1].map(year => <Link key={year} href={`/laboratuvar/spektrotek?year=${year}`} aria-current={selectedYear === year ? 'page' : undefined} className={`${styles.yearBtn} ${selectedYear === year ? styles.yearBtnActive : ''}`}>{year}</Link>)}
          </div>
        </div>
      </div>

      <div className={dashboard.statsGrid}>
        {[
          {label:'Yeni talepler',value:stats.newRequestsCount,hint:'Açılmayı bekleyen',color:'#0071e3'},
          {label:'Teklif iletilenler',value:stats.quoteSentCount,hint:'Cevap bekleyen',color:'#ff9f0a'},
          {label:'Onaylanan teklifler',value:stats.approvedQuotesCount,hint:'Toplam adet',color:'#30d158'},
          {label:'Toplam satış (TRY)',value:fmt(stats.totalApprovedValueTRY),hint:`USD ${stats.rates?.USD?.toFixed(2)} · EUR ${stats.rates?.EUR?.toFixed(2)}`,color:'#af52de'},
        ].map(stat => <div key={stat.label} className={dashboard.statCard} style={{'--stat-color':stat.color} as CSSProperties}>
          <div className={dashboard.statIcon} style={{background:`${stat.color}15`,color:stat.color}}>#</div>
          <div className={`${dashboard.statBody} ${styles.statBody}`}>
            <span className={dashboard.statValue}>{stat.value}</span>
            <span className={dashboard.statLabel}>{stat.label}</span>
            <span className={dashboard.statSub}>{stat.hint}</span>
          </div>
        </div>)}
      </div>

      {/* Alt satır */}
      <div className={styles.grid2}>
        {/* Son Aktiviteler */}
        <div className={styles.contentCard}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>Son Aktiviteler</h3>
            <Link href="/laboratuvar/spektrotek/talepler" className={styles.cardLink}>Tümü →</Link>
          </div>
          {stats.recentActivity.length === 0 ? (
            <p className={styles.empty}>Henüz aktivite yok.</p>
          ) : (
            <ul className={styles.activityList}>
              {stats.recentActivity.map((a, i) => (
                <li
                  key={a.id}
                  className={styles.activityItem}
                  style={{ borderBottom: i < stats.recentActivity.length - 1 ? '1px solid var(--color-border-light)' : 'none' }}
                >
                  <div className={styles.activityDot} />
                  <div className={styles.activityBody}>
                    <div className={styles.activityTop}>
                      <span className={styles.activityTitle}>{a.type} #{a.id}</span>
                      <span className={styles.activityDate}>{new Date(a.date).toLocaleDateString('tr-TR')}</span>
                    </div>
                    <p className={styles.activitySubject}>{a.subject}</p>
                    <p className={styles.activityMeta}>{a.customerName} · {a.user}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Sağ kolon */}
        <div className={styles.rightCol}>
          <div className={styles.contentCard}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>En Çok Satan Ürünler</h3>
            </div>
            {stats.topProducts.length === 0 ? (
              <p className={styles.empty}>Veri yok.</p>
            ) : (
              <ul className={styles.barList}>
                {stats.topProducts.map((p, i) => {
                  const max = Math.max(...stats.topProducts.map(x => x.totalValue));
                  const pct = max ? (p.totalValue / max) * 100 : 0;
                  return (
                    <li key={i} className={styles.barItem}>
                      <div className={styles.barLabels}>
                        <span className={styles.barName}>{p.name}</span>
                        <span className={styles.barAmt}>{fmt(p.totalValue)}</span>
                      </div>
                      <div className={styles.barTrack}>
                        <div className={styles.barFill} style={{ width: `${pct}%` }} />
                      </div>
                      <p className={styles.barHint}>{p.count} adet</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={styles.contentCard}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>En Yüksek Cirolu Satışlar</h3>
            </div>
            {stats.highestPricedSales.length === 0 ? (
              <p className={styles.empty}>Veri yok.</p>
            ) : (
              <ul className={styles.saleList}>
                {stats.highestPricedSales.map((s, i) => (
                  <li
                    key={i}
                    className={styles.saleItem}
                    style={{ borderBottom: i < stats.highestPricedSales.length - 1 ? '1px solid var(--color-border-light)' : 'none' }}
                  >
                    <div>
                      <p className={styles.saleName}>{s.customerName}</p>
                      <p className={styles.saleMeta}>Teklif #{s.quoteNo}</p>
                    </div>
                    <span className={styles.saleAmt}>{fmt(s.total, s.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Aylık Grafik */}
      <div className={styles.contentCard}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>Aylık Talep Grafiği</h3>
        </div>
        <div className={styles.barChart}>
          {stats.monthlyRequestCounts.map((m, i) => {
            const max = Math.max(...stats.monthlyRequestCounts.map(x => x.count)) || 1;
            const h = (m.count / max) * 100;
            return (
              <div key={i} className={styles.barCol}>
                <div className={styles.barColInner}>
                  {m.count > 0 && <span className={styles.barColLabel}>{m.count}</span>}
                  <div className={styles.barColFill} style={{ height: `${h}%` }} />
                </div>
                <span className={styles.barColMonth}>{m.month.substring(0, 3)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
