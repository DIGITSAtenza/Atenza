import { escapeHtml as html } from '../../lib/reports'
import type { Report } from './types'

export function printable(report: Report) {
  const { organization, logo, title, event, headers, rows, generated, filename } = report
  const image = logo && /^https:\/\//i.test(logo) ? `<img height="42" referrerpolicy="no-referrer" src="${html(logo)}" alt="">` : ''
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${html(filename.replace(/\.pdf$/, ''))}</title>
    <style>@page{size:landscape;margin:14mm;@bottom-center{content:"Page " counter(page)}}
    body{font:12px system-ui;color:#211920}h1{color:#800020}table{width:100%;border-collapse:collapse}
    thead{display:table-header-group}th,td{padding:5px;border:1px solid #bbb;text-align:left;overflow-wrap:anywhere}
    tr{break-inside:avoid}th{background:#f7eef1}</style>
    <body>${image}<h2>${html(organization)}</h2><h1>${html(title)}</h1>
    ${event ? '<h3>' + html(event) + '</h3>' : ''}
    <p>${html(generated)} · ${rows.length} records</p>
    <table><thead><tr>${headers.map(h => '<th>' + html(h) + '</th>').join('')}</tr></thead>
    <tbody>${rows.map(row => '<tr>' + row.map(c => '<td>' + html(c) + '</td>').join('') + '</tr>').join('')}</tbody></table></body></html>`
}
