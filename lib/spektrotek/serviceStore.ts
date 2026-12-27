import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cosmoPool } from '@/lib/db';
import { ensureCustomerWorkspace, readCustomer } from './customerWorkspace';
import { serviceReportDocument, type ServiceRecord } from './serviceReport';

export async function readService(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  await ensureCustomerWorkspace();
  const result = await (await cosmoPool).request().input('ID', id).query('SELECT * FROM SktCrmService WHERE ID=@ID');
  const row = result.recordset[0];
  if (!row) return null;
  const customer = await readCustomer(Number(row.CustomerID));
  if (!customer) return null;
  const report = {...row, ID:Number(row.ID), CustomerID:Number(row.CustomerID), ReportDate: row.ReportDate instanceof Date ? row.ReportDate.toISOString().slice(0,10) : String(row.ReportDate).slice(0,10)} as ServiceRecord;
  return {report, customer};
}
export async function servicePdf(data: NonNullable<Awaited<ReturnType<typeof readService>>>) {
  const logo = await readFile(path.join(process.cwd(), 'public', 'spektrotek-logo.png'));
  const { renderHtmlToPdf } = await import('@/lib/chromiumPdf');
  return renderHtmlToPdf(serviceReportDocument(data.report,data.customer,`data:image/png;base64,${logo.toString('base64')}`));
}
