'use client';

import { useState } from 'react';
import { ArrowLeft, FileText, Inbox, Package, Wrench } from 'lucide-react';
import RequestDetail from '../talepler/RequestDetail';
import QuoteDetail from '../teklifler/QuoteDetail';
import OrderDetail from '../../kys/talep-listesi/[id]/TalepDetayClient';
import DialogFrame from './DialogFrame';
import shared from '../spektrotek.module.css';
import ui from './dialogs.module.css';

export type PreviewRecord = { kind: 'request' | 'quote' | 'order' | 'service'; id: string; service?: Record<string, unknown> };

export default function RecordDialog({ record, onClose }: { record: PreviewRecord | null; onClose: () => void }) {
  const [quoteView, setQuoteView] = useState<{ parent: string; id: string } | null>(null);
  if (!record) return null;
  const parent = `${record.kind}:${record.id}`;
  const innerQuote = quoteView?.parent === parent ? quoteView.id : null;
  const view = innerQuote ? 'quote' : record.kind;
  const names = { request: 'Talep detayı', quote: 'Teklif detayı', order: 'Sipariş detayı', service: 'Servis raporu' };
  const descriptions = { request: 'Talep bilgileri, sorumlular ve işlem geçmişi', quote: 'Teklif kalemleri, fiyatlar ve koşullar', order: 'Sipariş, satın alma eşleşmesi ve teslimat kayıtları', service: 'Cihaz bilgileri ve yapılan işlemler' };
  const icons = { request: Inbox, quote: FileText, order: Package, service: Wrench };
  const Icon = icons[view];
  const openQuote = (id: string) => setQuoteView({ parent, id });
  return <DialogFrame key={parent} title={names[view]} subtitle={descriptions[view]} icon={<Icon size={20}/>} labelId="record-dialog-title" onClose={onClose}>
    {innerQuote && record.kind === 'request' && <div className={ui.contextBar}><button className={shared.btn} onClick={() => setQuoteView(null)}><ArrowLeft size={14}/> Talebe dön</button><span>İlgili teklif</span></div>}
    <div className={ui.recordContent}>
      {record.kind === 'request' && !innerQuote && <RequestDetail key={record.id} id={record.id} embedded onQuoteOpen={openQuote}/>}
      {view === 'quote' && <QuoteDetail key={innerQuote || record.id} quoteId={innerQuote || record.id} embedded onQuoteChange={openQuote}/>}
      {record.kind === 'order' && <OrderDetail key={record.id} id={Number(record.id)} embedded/>}
      {record.kind === 'service' && <article className={ui.section}><div className={ui.sectionHeader}><h3>SR-{record.id}</h3><span>{String(record.service?.Device || 'Servis kaydı')}</span></div><dl className={ui.infoGrid}>{[['ReportDate','Rapor tarihi'],['SerialNo','Seri numarası'],['Technician','Teknisyen'],['WorkDone','Yapılan işlemler'],['Parts','Kullanılan parçalar']].map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{String(record.service?.[key] || '—')}</dd></div>)}</dl></article>}
    </div>
  </DialogFrame>;
}
