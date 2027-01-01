"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import styles from "./Sidebar.module.css";
import { useSidebar } from "./SidebarProvider";
import { DEVICE_PROCEDURE_PAGES, isDeviceProcedurePath } from '@/lib/kysDeviceNavigation';

interface NavItem {
  label: string;
  href: string;
  menuKey: string;
  section?: string;
}

interface NavGroup {
  id: string;
  menuKey: string;
  label: string;
  icon: React.ReactNode;
  items: NavItem[];
}

interface Props {
  allowedKeys: string[] | null; // null = admin (her şey), [] = hiçbiri, [...] = sadece bunlar
  isAdmin: boolean;
}

const navGroups: NavGroup[] = [
  {
    id: "ugd",
    menuKey: "ugd",
    label: "ÜGD Detayları",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path fillRule="evenodd" d="M2 4.25A2.25 2.25 0 0 1 4.25 2h11.5A2.25 2.25 0 0 1 18 4.25v8.5A2.25 2.25 0 0 1 15.75 15h-3.105a3.501 3.501 0 0 0 1.1 1.677A.75.75 0 0 1 13.26 18H6.74a.75.75 0 0 1-.484-1.323A3.501 3.501 0 0 0 7.355 15H4.25A2.25 2.25 0 0 1 2 12.75v-8.5Zm1.5 0a.75.75 0 0 1 .75-.75h11.5a.75.75 0 0 1 .75.75v7.5a.75.75 0 0 1-.75.75H4.25a.75.75 0 0 1-.75-.75v-7.5Z" clipRule="evenodd" />
      </svg>
    ),
    items: [
      { label: "Ürün Listesi",  href: "/ugd/urun-listesi",  menuKey: "ugd.urun-listesi"  },
      { label: "Formül Hammadde Listesi", href: "/ugd/formul-hammadde-listesi", menuKey: "ugd.formul-hammadde-listesi" },
      { label: "Cosing",        href: "/ugd/cosing",         menuKey: "ugd.cosing"         },
      { label: "Yönetmelik",    href: "/ugd/yonetmelik",     menuKey: "ugd.yonetmelik"     },
      { label: "Firma Listesi", href: "/ugd/firma-listesi",  menuKey: "ugd.firma-listesi"  },
      { label: "Müşteri Listesi", href: "/ugd/musteri-listesi", menuKey: "ugd.musteri-listesi" },
      { label: "Teklif Listesi", href: "/ugd/teklif-listesi", menuKey: "ugd.teklif-listesi" },
      { label: "Hizmet Listesi", href: "/ugd/hizmet-listesi", menuKey: "ugd.hizmet-listesi" },
    ],
  },
  {
    id: "musteriler",
    menuKey: "musteriler",
    label: "Müşteriler",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path d="M7 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM14.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.615 16.428a1.224 1.224 0 0 1-.569-1.175 6.002 6.002 0 0 1 11.908 0 1.224 1.224 0 0 1-.569 1.175A9.953 9.953 0 0 1 7 18a9.953 9.953 0 0 1-5.385-1.572ZM14.5 16h-.106c.07-.297.088-.611.048-.933a7.47 7.47 0 0 0-1.588-3.755 4.502 4.502 0 0 1 5.874 2.636.818.818 0 0 1-.36.98A7.465 7.465 0 0 1 14.5 16Z" />
      </svg>
    ),
    items: [
      { label: "Müşteri Listesi",  href: "/musteriler/musteri-listesi",  menuKey: "musteriler.musteri-listesi"  },
      { label: "Teklif Listesi",   href: "/musteriler/teklif-listesi",   menuKey: "musteriler.teklif-listesi"   },
      { label: "Teklif - Analiz Listesi", href: "/musteriler/teklif-analiz-listesi", menuKey: "musteriler.teklif-analiz-listesi" },
      { label: "Proforma Listesi", href: "/musteriler/proforma-listesi", menuKey: "musteriler.proforma-listesi" },
      { label: "Fatura Takip",     href: "/musteriler/fatura-takip",     menuKey: "musteriler.fatura-takip"     },
      { label: "Analiz Talepleri", href: "/musteriler/analiz-talepleri", menuKey: "musteriler.analiz-talepleri" },
      { label: "Destek Talepleri", href: "/musteriler/destek-talepleri", menuKey: "musteriler.destek-talepleri" },
      { label: "Belge Yükle",      href: "/musteriler/belge-yukle",      menuKey: "musteriler.belge-yukle"      },
      { label: "Yüklenmiş Belgeler", href: "/musteriler/yuklenmis-belgeler", menuKey: "musteriler.yuklenmis-belgeler" },
    ],
  },
  {
    id: "laboratuvar",
    menuKey: "laboratuvar",
    label: "Laboratuvar",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path fillRule="evenodd" d="M7 2a1 1 0 0 0-1 1v5.172a3 3 0 0 1-.879 2.12L3.293 12.12A1 1 0 0 0 4 13.828h12a1 1 0 0 0 .707-1.707L14.88 10.293A3 3 0 0 1 14 8.172V3a1 1 0 0 0-1-1H7Zm1 1.5h4v4.672a4.5 4.5 0 0 0 1.318 3.182l.65.646H6.032l.65-.646A4.5 4.5 0 0 0 8 7.172V3.5ZM7.25 15a.75.75 0 0 0 0 1.5h5.5a.75.75 0 0 0 0-1.5h-5.5Z" clipRule="evenodd" />
      </svg>
    ),
    items: [
      { label: "Numune Kabul",      href: "/laboratuvar/numune-takip",     menuKey: "laboratuvar.numune-takip"     },
      { label: "Numune Takip",      href: "/laboratuvar/numune-takip-lab", menuKey: "laboratuvar.numune-takip-lab" },
      { label: "Rapor Takip",       href: "/laboratuvar/rapor-takip",      menuKey: "laboratuvar.rapor-takip"      },
      { label: "Hizmet Listesi",    href: "/laboratuvar/hizmet-listesi",   menuKey: "laboratuvar.hizmet-listesi"   },
      { label: "Hizmet Paketleri",  href: "/laboratuvar/hizmet-paketleri", menuKey: "laboratuvar.hizmet-paketleri" },
      { label: "Sonuç Girişi",      href: "/laboratuvar/sonuc-giris",      menuKey: "laboratuvar.sonuc-giris"      },
      { label: "Analiz - Numune Listesi", href: "/laboratuvar/analiz-numune-listesi", menuKey: "laboratuvar.analiz-numune-listesi" },
    ],
  },
  {
    id: "kys",
    menuKey: "laboratuvar.kys",
    label: "KYS",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path fillRule="evenodd" d="M4.5 2A2.5 2.5 0 0 0 2 4.5v11A2.5 2.5 0 0 0 4.5 18h11a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 15.268 4.73L12.647 2.11A2.5 2.5 0 0 0 10.379 1H4.5Zm1.75 6a.75.75 0 0 0 0 1.5h8a.75.75 0 0 0 0-1.5h-8Zm0 3.5a.75.75 0 0 0 0 1.5h5a.75.75 0 0 0 0-1.5h-5Z" clipRule="evenodd" />
      </svg>
    ),
    items: [
      { label: "Doküman Yönetimi", href: "/laboratuvar/kys/dokuman-yonetimi", menuKey: "laboratuvar.kys.dokuman-yonetimi" },
      { label: "Dış Kaynaklı Doküman", href: "/laboratuvar/kys/dis-kaynakli-dokuman", menuKey: "laboratuvar.kys.dis-kaynakli-dokuman" },
      ...DEVICE_PROCEDURE_PAGES.map(page=>({label:page.label,href:`/laboratuvar/kys/${page.module}`,menuKey:page.menuKey,section:'cihaz-proseduru'})),
      { label: "Yeterlilik Testleri", href: "/laboratuvar/kys/yeterlilik-testleri", menuKey: "laboratuvar.kys.yeterlilik-testleri" },
      { label: "Toplantı Karar ve Takip", href: "/laboratuvar/kys/toplanti-kararlari", menuKey: "laboratuvar.kys.toplanti-kararlari" },
      { label: "Yazılım Doğrulama", href: "/laboratuvar/kys/yazilim-dogrulama", menuKey: "laboratuvar.kys.yazilim-dogrulama" },
      { label: "Validasyon / Verifikasyon", href: "/laboratuvar/kys/validasyon", menuKey: "eurolab.validasyon" },
      { label: "QC Kartları", href: "/laboratuvar/kys/qc-kartlar", menuKey: "eurolab.qc-kartlar" },
      { label: "Stok Listesi", href: "/laboratuvar/kys/stok-listesi", menuKey: "laboratuvar.kys.stok-listesi" },
      { label: "Ürün Listesi", href: "/laboratuvar/kys/urun-listesi", menuKey: "laboratuvar.kys.urun-listesi" },
      { label: "Stok Ekle / Düş", href: "/laboratuvar/kys/stok-hareketleri", menuKey: "laboratuvar.kys.stok-hareketleri" },
      { label: "Son Kullanım Listesi", href: "/laboratuvar/kys/son-kullanim", menuKey: "laboratuvar.kys.son-kullanim" },
      { label: "Talep Listesi", href: "/laboratuvar/kys/talep-listesi", menuKey: "laboratuvar.kys.talep-listesi" },
      { label: "Tedarikçi Listesi", href: "/laboratuvar/kys/tedarikci-listesi", menuKey: "laboratuvar.kys.tedarikci-listesi" },
      { label: "Satın Alma Geçmişi", href: "/laboratuvar/kys/satin-alma-gecmisi", menuKey: "laboratuvar.kys.satin-alma-gecmisi" },
      {label:"Sipariş Listesi",href:"/laboratuvar/kys/siparis-listesi",menuKey:"laboratuvar.kys.talep-listesi"},
    ],
  },
  {
    id: "iletisim",
    menuKey: "laboratuvar.kys",
    label: "İletişim",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16" aria-hidden>
        <path d="M2 4.75A2.75 2.75 0 0 1 4.75 2h10.5A2.75 2.75 0 0 1 18 4.75v6.5A2.75 2.75 0 0 1 15.25 14H9l-3.6 3a.75.75 0 0 1-1.23-.576V14.4A2.75 2.75 0 0 1 2 11.75v-7Z" />
      </svg>
    ),
    items: [
      { label: "İç İletişim", href: "/laboratuvar/kys/iletisim", menuKey: "laboratuvar.kys" },
      { label: "Müşteri Takip", href: "/musteriler/notlar", menuKey: "musteriler.notlar" },
      { label: "CRM Agent", href: "/iletisim/crm-agent", menuKey: "musteriler.notlar" },
      { label: "AI Satış Asistanı", href: "/iletisim/crm", menuKey: "iletisim.crm" },
      { label: "Müşteri Talep", href: "/iletisim/musteri-talep", menuKey: "iletisim.musteri-talep" },
      { label: "Spektrotek Talep", href: "/iletisim/spektrotek-talep", menuKey: "iletisim.spektrotek-talep" },
      { label: "Unique Talep", href: "/iletisim/unique-talep", menuKey: "iletisim.unique-talep" },
      { label: "Projeler", href: "/iletisim/projeler", menuKey: "iletisim.projeler" },
    ],
  },
  {
    id: "spektrotek",
    menuKey: "spektrotek",
    label: "Spektrotek",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path fillRule="evenodd" d="M6.75 2a.75.75 0 0 0 0 1.5H7v4.379l-3.68 6.133A2.625 2.625 0 0 0 5.57 18h8.86a2.625 2.625 0 0 0 2.25-3.988L13 7.879V3.5h.25a.75.75 0 0 0 0-1.5h-6.5Zm1.75 6.087V3.5h3v4.587c0 .136.037.27.107.386L13.123 11H6.877l1.516-2.527a.75.75 0 0 0 .107-.386ZM5.43 14.784 6.8 12.5h6.4l1.37 2.284A1.125 1.125 0 0 1 13.605 16.5h-7.21a1.125 1.125 0 0 1-.965-1.716Z" clipRule="evenodd" />
      </svg>
    ),
    items: [
      { label: "Dashboard",   href: "/laboratuvar/spektrotek",           menuKey: "spektrotek.ozet"      },
      { label: "Talepler",     href: "/laboratuvar/spektrotek/talepler",  menuKey: "spektrotek.talepler"  },
      { label: "Teklifler",    href: "/laboratuvar/spektrotek/teklifler", menuKey: "spektrotek.teklifler" },
      { label: "Teklif Detayları", href: "/laboratuvar/spektrotek/teklif-detaylari", menuKey: "spektrotek.teklif-detaylari" },
      { label: "Müşteriler",   href: "/laboratuvar/spektrotek/musteriler", menuKey: "spektrotek.musteriler" },
      { label: "Ürünler",      href: "/laboratuvar/spektrotek/urunler",    menuKey: "spektrotek.urunler"    },
      { label: "Faturalar",    href: "/laboratuvar/spektrotek/faturalar",  menuKey: "spektrotek.faturalar"  },
      { label: "Satın Alma",   href: "/laboratuvar/spektrotek/satin-alma", menuKey: "spektrotek.satin-alma" },
      { label: "Servis",       href: "/laboratuvar/spektrotek/servis",     menuKey: "spektrotek.servis"     },
    ],
  },
  {
    id: "root-kozmetik",
    menuKey: "laboratuvar.root-kozmetik",
    label: "Root Kozmetik",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path fillRule="evenodd" d="M9.664 1.319a.75.75 0 0 1 .672 0 41.059 41.059 0 0 1 8.198 5.424.75.75 0 0 1-.254 1.285 31.372 31.372 0 0 0-7.86 3.83.75.75 0 0 1-.84 0 31.508 31.508 0 0 0-2.08-1.287V9.394c0-.244.116-.463.302-.592a35.504 35.504 0 0 1 3.305-2.033.75.75 0 0 0-.714-1.319 37 37 0 0 0-3.446 2.12A2.216 2.216 0 0 0 6 9.393v.38a31.293 31.293 0 0 0-4.28-1.746.75.75 0 0 1-.254-1.285 41.059 41.059 0 0 1 8.198-5.424ZM6 11.459a29.848 29.848 0 0 0-2.455-1.158 41.029 41.029 0 0 0-.39 3.114.75.75 0 0 0 .419.74c.528.256 1.046.53 1.554.82-.21.324-.455.63-.739.914a.75.75 0 1 0 1.06 1.06c.37-.369.69-.77.96-1.193a26.61 26.61 0 0 1 3.095 2.348.75.75 0 0 0 .992 0 26.547 26.547 0 0 1 5.93-3.95.75.75 0 0 0 .42-.739 41.053 41.053 0 0 0-.39-3.114 29.925 29.925 0 0 0-5.199 2.801 2.25 2.25 0 0 1-2.514 0c-.41-.275-.826-.541-1.247-.798Z" clipRule="evenodd" />
      </svg>
    ),
    items: [
      { label: "Numune Kabul", href: "/laboratuvar/root-kozmetik/numune-takip", menuKey: "laboratuvar.numune-takip" },
      { label: "Numune Takip", href: "/laboratuvar/root-kozmetik/numune-takip-lab", menuKey: "laboratuvar.numune-takip-lab" },
      { label: "Rapor Takip", href: "/laboratuvar/root-kozmetik/rapor-takip", menuKey: "laboratuvar.rapor-takip" },
      { label: "Analiz - Numune Listesi", href: "/laboratuvar/root-kozmetik/analiz-numune-listesi", menuKey: "laboratuvar.analiz-numune-listesi" },
      { label: "Teklif Listesi", href: "/laboratuvar/root-kozmetik/teklif-listesi", menuKey: "laboratuvar.root-kozmetik.teklif-listesi" },
      { label: "Ürün Listesi", href: "/laboratuvar/root-kozmetik/urun-listesi", menuKey: "laboratuvar.root-kozmetik.urun-listesi" },
    ],
  },
  {
    id: "eurolab",
    menuKey: "eurolab",
    label: "Eurolab",
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
        <path fillRule="evenodd" d="M4 2a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H4Zm1 2h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm2 3a1 1 0 1 1 2 0 1 1 0 0 1-2 0Zm4 0a1 1 0 1 1 2 0 1 1 0 0 1-2 0ZM7 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm4 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm-4 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm4 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" clipRule="evenodd" />
      </svg>
    ),
    items: [
      { label: "Metotlar",            href: "/laboratuvar/eurolab/metotlar",            menuKey: "eurolab.metotlar" },
      { label: "Validasyon",          href: "/laboratuvar/eurolab/validasyon",          menuKey: "eurolab.validasyon" },
      { label: "QC Kartlar",          href: "/laboratuvar/eurolab/qc-kartlar",          menuKey: "eurolab.qc-kartlar" },
      { label: "Envanter",            href: "/laboratuvar/eurolab/envanter",            menuKey: "eurolab.envanter" },
      { label: "Hamveri",             href: "/laboratuvar/eurolab/hamveri",             menuKey: "eurolab.hamveri" },
      { label: "Hamveri Talimatları", href: "/laboratuvar/eurolab/hamveri/talimatlar", menuKey: "eurolab.hamveri-talimatlar" },
      { label: "Gereklilik Görselleri", href: "/laboratuvar/eurolab/hamveri/gereklilik-gorselleri", menuKey: "eurolab.gereklilik-gorselleri" },
      { label: "Ölçüm Belirsizliği", href: "/laboratuvar/eurolab/olcum-belirsizligi", menuKey: "eurolab.olcum-belirsizligi" },
      { label: "Raporlar",            href: "/laboratuvar/eurolab/raporlar" ,           menuKey: "eurolab.raporlar" },
    ],
  },
];

/** Laboratuvar grubundan sonra — üst düzey (tek satır) menü */
const topLevelAfterLaboratuvar: NavItem[] = [];

/** Gezilen sayfaya ait tek bir accordion grubu (üst menü linkleri hariç). */
function groupIdForPath(path: string): string | null {
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/laboratuvar/kys/laboratuvar-birimleri")) return "admin";
  if (path.startsWith("/laboratuvar/numune-form")) return "laboratuvar";
  if (path === "/laboratuvar/kys/iletisim" || path.startsWith("/laboratuvar/kys/iletisim/")) return "iletisim";
  if (path.startsWith("/laboratuvar/kys")) return "kys";
  if (path.startsWith("/laboratuvar/spektrotek")) return "spektrotek";
  if (path.startsWith("/laboratuvar/root-kozmetik")) return "root-kozmetik";
  if (path.startsWith("/laboratuvar/eurolab")) return "eurolab";
  for (const g of navGroups) {
    if (g.items.some(item => path === item.href || path.startsWith(`${item.href}/`))) return g.id;
  }
  return null;
}

function openGroupsForPath(path: string): string[] {
  const id = groupIdForPath(path);
  return id ? [id] : [];
}

export default function Sidebar({ allowedKeys, isAdmin }: Props) {
  const pathname = usePathname();
  const { isOpen, close, isCollapsed, toggleCollapsed } = useSidebar();
  const [mounted, setMounted] = useState(false);
  const [openGroups, setOpenGroups] = useState<string[]>(() => openGroupsForPath(pathname));
  const [deviceProcedureOpen,setDeviceProcedureOpen] = useState(()=>isDeviceProcedurePath(pathname));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpenGroups(openGroupsForPath(pathname));
    setDeviceProcedureOpen(isDeviceProcedurePath(pathname));
    close(); // Sayfa değişince mobilde sidebar kapat
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // null = admin (kısıtlama yok), [] = hiçbir şey, [...] = sadece listedekiler
  const allowed = allowedKeys !== null ? new Set(allowedKeys) : null;
  const canSee  = (key: string) => allowed === null || allowed.has(key) || (key === "laboratuvar.kys" && Array.from(allowed).some(item => item.startsWith("laboratuvar.kys.")));

  const toggleGroup = (id: string) =>
    { if (isCollapsed) { toggleCollapsed(); setOpenGroups([id]); } else setOpenGroups(prev => (prev.length === 1 && prev[0] === id ? [] : [id])); }

  const isGroupActive = (group: NavGroup) =>
    group.items.some(item => pathname.startsWith(item.href));

  return (
    <>
      {/* Mobil overlay */}
      {isOpen && (
        <div className={styles.overlay} onClick={close} aria-hidden="true" />
      )}
    <aside className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ""} ${isCollapsed ? styles.collapsed : ""}`} data-dashboard-sidebar>
      {/* Logo */}
      <div className={styles.brand}>
        <div className={styles.brandIcon}>
          <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
            <path d="M9.5 3A6.5 6.5 0 0 1 16 9.5c0 1.61-.59 3.09-1.56 4.23l.27.27h.79l5 5-1.5 1.5-5-5v-.79l-.27-.27A6.516 6.516 0 0 1 9.5 16 6.5 6.5 0 0 1 3 9.5 6.5 6.5 0 0 1 9.5 3m0 2C7 5 5 7 5 9.5S7 14 9.5 14 14 12 14 9.5 12 5 9.5 5z"/>
          </svg>
        </div>
        <div className={styles.brandText}>
          <span className={styles.brandName}>Online Portal</span>
          <span className={styles.brandSub}>Laboratuvar Sistemi</span>
        </div>
        <button className={styles.collapseButton} onClick={toggleCollapsed} aria-label={isCollapsed ? "Menüyü genişlet" : "Menüyü daralt"} aria-expanded={!isCollapsed} title={isCollapsed ? "Menüyü genişlet" : "Menüyü daralt"}><Menu size={18} /></button>
      </div>

      <div className={styles.divider} />

      <nav className={styles.nav}>
        {mounted && canSee("dashboard") && (
          <Link href="/" className={`${styles.navLink} ${pathname === "/" ? styles.navLinkActive : ""}`}>
            <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
              <path fillRule="evenodd" d="M9.293 2.293a1 1 0 0 1 1.414 0l7 7A1 1 0 0 1 17 11h-1v6a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-6H3a1 1 0 0 1-.707-1.707l7-7Z" clipRule="evenodd" />
            </svg>
            <span>Dashboard</span>
          </Link>
        )}

        {mounted && canSee("formul-kontrol") && (
          <Link
            href="/ugd/formul-kontrol"
            className={`${styles.navLink} ${
              pathname.startsWith("/ugd/formul-kontrol") ? styles.navLinkActive : ""
            }`}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
              <path fillRule="evenodd" d="M4.5 2A2.5 2.5 0 0 0 2 4.5v11A2.5 2.5 0 0 0 4.5 18h11a2.5 2.5 0 0 0 2.5-2.5V7.621a2.5 2.5 0 0 0-.732-1.768l-2.621-2.621A2.5 2.5 0 0 0 12.379 2H4.5Zm4.75 5.75a.75.75 0 0 0-1.5 0v1.5h-1.5a.75.75 0 0 0 0 1.5h1.5v1.5a.75.75 0 0 0 1.5 0v-1.5h1.5a.75.75 0 0 0 0-1.5h-1.5v-1.5Zm3.25 4.5a.75.75 0 1 0 0 1.5h1.5a.75.75 0 0 0 0-1.5h-1.5Z" clipRule="evenodd" />
            </svg>
            <span>Formül Kontrol</span>
          </Link>
        )}

        {/* Gruplar — yetki filtrelidir */}
        {mounted && navGroups.map(group => {
          // Üst anahtar grup başlığını, alt anahtarlar yalnız kendi sayfalarını açar.
          const visibleItems = group.items.filter(item => canSee(item.menuKey) || (item.section==='cihaz-proseduru' && canSee(`laboratuvar.kys.${item.href.split('/').pop()}`)));
          const groupVisible = canSee(group.menuKey) || visibleItems.length > 0;
          if (!groupVisible) return null;

          const isOpen  = openGroups.includes(group.id);
          const active  = isGroupActive(group);

          return (
            <Fragment key={group.id}>
            <div className={styles.navGroup}>
              <button
                className={`${styles.navGroupHeader} ${active ? styles.navGroupHeaderActive : ""}`}
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                title={group.label}
              >
                <span className={styles.navGroupHeaderLeft}>
                  {group.icon}
                  <span>{group.label}</span>
                </span>
                <svg className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`} viewBox="0 0 20 20" fill="currentColor" width="14" height="14">
                  <path fillRule="evenodd" d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                </svg>
              </button>

              {isOpen && visibleItems.length > 0 && (
                <div className={styles.navGroupItems}>
                  {group.id==='kys' && visibleItems.some(item=>item.section==='cihaz-proseduru') && <div className={styles.nestedGroup}>
                    <button className={`${styles.navSubLink} ${styles.nestedHeader} ${isDeviceProcedurePath(pathname)?styles.navSubLinkActive:''}`} aria-expanded={deviceProcedureOpen} aria-controls="device-procedure-links" onClick={()=>setDeviceProcedureOpen(open=>!open)}>
                      <span className={styles.navSubDot}/><span>Cihaz Prosedürü</span>
                      <svg className={`${styles.chevron} ${deviceProcedureOpen?styles.chevronOpen:''}`} viewBox="0 0 20 20" fill="currentColor" width="14" height="14" aria-hidden><path d="m5 7 5 5 5-5"/></svg>
                    </button>
                    {deviceProcedureOpen?<div id="device-procedure-links" className={styles.nestedLinks}>{visibleItems.filter(item=>item.section==='cihaz-proseduru').map(item=><Link key={item.href} href={item.href} className={`${styles.navSubLink} ${pathname===item.href||pathname.startsWith(item.href+'/')?styles.navSubLinkActive:''}`}><span className={styles.navSubDot}/>{item.label}</Link>)}</div>:null}
                  </div>}
                  {visibleItems.filter(item=>!item.section).map(item => {
                    const isActive = item.href === "/laboratuvar/spektrotek"
                      ? pathname === item.href
                      : pathname === item.href || pathname.startsWith(item.href + "/");
                    return (
                      <Link key={item.href} href={item.href}
                        className={`${styles.navSubLink} ${isActive ? styles.navSubLinkActive : ""}`}
                      >
                        <span className={styles.navSubDot} />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              )}

            </div>
            </Fragment>
          );
        })}

        {mounted && topLevelAfterLaboratuvar.filter(item => canSee(item.menuKey)).map(item => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
            >
              <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16" aria-hidden>
                <path fillRule="evenodd" d="M4.5 2A2.5 2.5 0 0 0 2 4.5v11A2.5 2.5 0 0 0 4.5 18h11a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 15.268 4.73L12.647 2.11A2.5 2.5 0 0 0 10.379 1H4.5Zm1.75 6a.75.75 0 0 0 0 1.5h8a.75.75 0 0 0 0-1.5h-8Zm0 3.5a.75.75 0 0 0 0 1.5h5a.75.75 0 0 0 0-1.5h-5Z" clipRule="evenodd" />
              </svg>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* ── Admin — sadece isAdmin kullanıcısında görünür ── */}
      {isAdmin && (
        <>
          <div className={styles.divider} style={{ marginTop: "auto", marginBottom: 8 }} />
          <nav className={styles.nav} style={{ paddingBottom: 12 }}>
            <div className={styles.navGroup}>
              <button
                className={`${styles.navGroupHeader} ${pathname.startsWith("/admin") || pathname.startsWith("/laboratuvar/kys/laboratuvar-birimleri") ? styles.navGroupHeaderActive : ""}`}
                onClick={() => toggleGroup("admin")}
                aria-expanded={openGroups.includes("admin")}
                title="Admin"
              >
                <span className={styles.navGroupHeaderLeft}>
                  <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
                    <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 5Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" />
                  </svg>
                  <span>Admin</span>
                </span>
                <svg className={`${styles.chevron} ${openGroups.includes("admin") ? styles.chevronOpen : ""}`} viewBox="0 0 20 20" fill="currentColor" width="14" height="14">
                  <path fillRule="evenodd" d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                </svg>
              </button>

              {openGroups.includes("admin") && (
                <div className={styles.navGroupItems}>
                  <Link href="/admin/yetki-listesi"
                    className={`${styles.navSubLink} ${pathname.startsWith("/admin/yetki-listesi") ? styles.navSubLinkActive : ""}`}
                  >
                    <span className={styles.navSubDot} />
                    Yetki Listesi
                  </Link>
                  <Link href="/admin/kullanici-listesi"
                    className={`${styles.navSubLink} ${pathname.startsWith("/admin/kullanici-listesi") ? styles.navSubLinkActive : ""}`}
                  >
                    <span className={styles.navSubDot} />
                    Kullanıcı Listesi
                  </Link>
                  <Link href="/laboratuvar/kys/laboratuvar-birimleri"
                    className={`${styles.navSubLink} ${pathname.startsWith("/laboratuvar/kys/laboratuvar-birimleri") ? styles.navSubLinkActive : ""}`}
                  >
                    <span className={styles.navSubDot} />
                    Laboratuvar Birimleri
                  </Link>
                  <Link href="/admin/muhasebe"
                    className={`${styles.navSubLink} ${pathname.startsWith("/admin/muhasebe") ? styles.navSubLinkActive : ""}`}
                  >
                    <span className={styles.navSubDot} />
                    Muhasebe
                  </Link>
                  <Link href="/admin/finans"
                    className={`${styles.navSubLink} ${pathname.startsWith("/admin/finans") ? styles.navSubLinkActive : ""}`}
                  >
                    <span className={styles.navSubDot} />
                    Finans
                  </Link>
                  <Link href="/admin/ayarlar"
                    className={`${styles.navSubLink} ${pathname === "/admin/ayarlar" ? styles.navSubLinkActive : ""}`}
                  >
                    <span className={styles.navSubDot} />
                    Ayarlar
                  </Link>
                  <Link href="/admin/ayarlar/telegram"
                    className={`${styles.navSubLink} ${pathname.startsWith("/admin/ayarlar/telegram") ? styles.navSubLinkActive : ""}`}
                    style={{ paddingLeft: 36 }}
                  >
                    <span className={styles.navSubDot} />
                    Telegram Bildirimleri
                  </Link>
                  <Link href="/admin/ayarlar/otomasyonlar"
                    className={`${styles.navSubLink} ${pathname.startsWith("/admin/ayarlar/otomasyonlar") ? styles.navSubLinkActive : ""}`}
                    style={{ paddingLeft: 36 }}
                  >
                    <span className={styles.navSubDot} />
                    Otomasyonlar
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </>
      )}
    </aside>
    </>
  );
}
