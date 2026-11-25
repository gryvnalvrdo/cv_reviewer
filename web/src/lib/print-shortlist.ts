export interface PrintableShortlistItem {
  nama: string;
  score: number;
  stageLabel: string;
  platformLabel: string;
  lokasi: string;
  pengalaman: string;
  pendidikan: string;
  gaji: string;
  phone?: string;
  summary?: string;
  highlights?: string[];
}

export function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildShortlistPrintHtml(input: {
  companyName: string;
  jobTitle: string;
  jobLocation?: string;
  generatedAtLabel?: string;
  items: PrintableShortlistItem[];
}): string {
  const company = escapeHtml(input.companyName || "Tim HR Perusahaan");
  const title = escapeHtml(input.jobTitle || "Posisi Lowongan");
  const location = escapeHtml(input.jobLocation || "");
  const dateLabel = escapeHtml(
    input.generatedAtLabel ||
      new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
  );

  const tableRows = input.items
    .map(
      (item, idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td>
          <strong>${escapeHtml(item.nama)}</strong>
          ${
            item.phone
              ? `<div class="sub">${escapeHtml(item.phone)}</div>`
              : ""
          }
        </td>
        <td class="num"><strong>${Math.round(item.score)}%</strong></td>
        <td>${escapeHtml(item.stageLabel)}</td>
        <td>${escapeHtml(item.lokasi || "-")}</td>
        <td>${escapeHtml(item.pengalaman || "-")}</td>
        <td>${escapeHtml(item.gaji || "-")}</td>
      </tr>`
    )
    .join("");

  const detailCards = input.items
    .map((item, idx) => {
      const highlights = (item.highlights || [])
        .map((h) => `<span class="chip">${escapeHtml(h)}</span>`)
        .join("");

      return `
      <article class="card">
        <div class="card-head">
          <div>
            <div class="cand-title">#${idx + 1} · ${escapeHtml(item.nama)}</div>
            <div class="cand-meta">
              ${escapeHtml(item.platformLabel)} · ${escapeHtml(item.stageLabel)}
              ${item.lokasi ? ` · ${escapeHtml(item.lokasi)}` : ""}
              ${item.pengalaman ? ` · ${escapeHtml(item.pengalaman)}` : ""}
            </div>
          </div>
          <div class="score-badge">Skor ${Math.round(item.score)}%</div>
        </div>
        <div class="card-grid">
          <div>
            <span class="label">Pendidikan</span>
            <p>${escapeHtml(item.pendidikan || "-")}</p>
          </div>
          <div>
            <span class="label">Ekspektasi Gaji</span>
            <p>${escapeHtml(item.gaji || "Tidak dicantumkan")}</p>
          </div>
        </div>
        ${
          item.summary
            ? `<div class="summary"><span class="label">Ringkasan Profil</span><p>${escapeHtml(
                item.summary
              )}</p></div>`
            : ""
        }
        ${highlights ? `<div class="chips">${highlights}</div>` : ""}
      </article>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Shortlist - ${title}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: #18181b;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.5;
    }
    .doc-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      border-bottom: 2px solid #18181b;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .kicker {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #52525b;
      margin-bottom: 4px;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #09090b;
    }
    .meta-right {
      text-align: right;
      font-size: 11px;
      color: #52525b;
    }
    .section-title {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #3f3f46;
      margin: 18px 0 8px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
      font-size: 11px;
    }
    th, td {
      border: 1px solid #e4e4e7;
      padding: 7px 9px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f4f4f5;
      color: #3f3f46;
      font-weight: 600;
      font-size: 10px;
      text-transform: uppercase;
    }
    td.num, th.num {
      text-align: center;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .sub {
      font-size: 10px;
      color: #71717a;
      margin-top: 2px;
    }
    .card {
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      border-bottom: 1px solid #f4f4f5;
      padding-bottom: 8px;
      margin-bottom: 8px;
    }
    .cand-title {
      font-size: 13px;
      font-weight: 700;
      color: #09090b;
    }
    .cand-meta {
      font-size: 11px;
      color: #52525b;
      margin-top: 2px;
    }
    .score-badge {
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .card-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 8px;
    }
    .label {
      display: block;
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      color: #71717a;
      margin-bottom: 2px;
    }
    p {
      margin: 0;
      color: #27272a;
      white-space: pre-line;
    }
    .summary {
      background: #fafafa;
      border: 1px solid #f4f4f5;
      border-radius: 6px;
      padding: 7px 9px;
      margin-bottom: 8px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .chip {
      border: 1px solid #e4e4e7;
      background: #fafafa;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 10px;
      color: #27272a;
    }
    .print-toolbar {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 12px;
    }
    .print-btn {
      border: 1px solid #18181b;
      background: #18181b;
      color: #ffffff;
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { padding: 0; }
      .print-toolbar { display: none; }
    }
  </style>
</head>
<body>
  <div class="doc-head">
    <div>
      <div class="kicker">${company} · Ringkasan Shortlist</div>
      <h1>${title}${location ? ` (${location})` : ""}</h1>
    </div>
    <div class="meta-right">
      <div><strong>${input.items.length} Kandidat Shortlist</strong></div>
      <div>Dicetak ${dateLabel}</div>
    </div>
  </div>

  <div class="section-title">Perbandingan Ringkas</div>
  <table>
    <thead>
      <tr>
        <th class="num">#</th>
        <th>Nama Kandidat</th>
        <th class="num">Skor</th>
        <th>Tahap</th>
        <th>Domisili</th>
        <th>Pengalaman</th>
        <th>Ekspektasi Gaji</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows}
    </tbody>
  </table>

  <div class="section-title">Profil Detail Kandidat</div>
  ${detailCards}
</body>
</html>`;
}

export function openShortlistPrintWindow(input: {
  companyName: string;
  jobTitle: string;
  jobLocation?: string;
  items: PrintableShortlistItem[];
}): boolean {
  if (typeof window === "undefined" || input.items.length === 0) return false;
  const popup = window.open("", "_blank", "width=980,height=780");
  if (!popup) return false;
  const html = buildShortlistPrintHtml(input);
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => {
    try {
      popup.print();
    } catch {}
  }, 250);
  return true;
}
