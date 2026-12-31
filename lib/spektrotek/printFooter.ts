import { KYS_REQUEST_COMPANIES } from "../kysRequestCompany";

const company = KYS_REQUEST_COMPANIES.Spektrotek;

// Chromium repeats the margin box alongside the @bottom-right page counter.
export const spektrotekFooter = `
  <style>
    .spektrotek-footer {
      margin-top: 24px;
      padding-top: 8px;
      border-top: 1px solid #d2d2d7;
      font: 10px/1.5 Arial, sans-serif;
      color: #40454d;
    }
    .spektrotek-footer a { color: inherit; text-decoration: none; }
    @media screen {
      .kys-request-form-paper:has(> .spektrotek-footer) {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        min-height: 297mm;
      }
      .spektrotek-footer { margin-top: auto; }
    }
    @page {
      margin-bottom: 30mm;
      @bottom-left {
        content: "${company.name}\\A ${company.address}\\A ${company.website} · ${company.email} · ${company.phone}";
        white-space: pre;
        font: 10px/1.5 Arial, sans-serif;
        color: #40454d;
      }
    }
    @media print { .spektrotek-footer { display: none; } }
  </style>
  <footer class="spektrotek-footer">
    <strong>${company.name}</strong>
    <div>${company.address}</div>
    <div><a href="https://${company.website}">${company.website}</a> · <a href="mailto:${company.email}">${company.email}</a> · ${company.phone}</div>
  </footer>`;
