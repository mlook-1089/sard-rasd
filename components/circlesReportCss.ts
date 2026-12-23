// شكل جداول «الحضور» و«الإجمالي» داخل تقرير الحلقات
export const REPORT_CSS = `
        .sr-info { padding: 12px 14px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #0C4A4D, #146B6C); margin-bottom: 12px; }
        .sr-info .t { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
        .sr-info .t span { font-size: 13px; font-weight: 800; }
        .sr-info .t small { font-size: 11.5px; font-weight: 600; opacity: .72; }
        .sr-info .ks { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
        .sr-info .ks > div { text-align: center; padding: 0 4px; }
        .sr-info .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .sr-info .ks b { display: block; font-size: 22px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .sr-info .ks small { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .sr-info .pg { margin-top: 11px; height: 6px; border-radius: 6px; background: rgba(255,255,255,.16); overflow: hidden; }
        .sr-info .pg i { display: block; height: 100%; background: #4BE08A; border-radius: 6px; }
        .at-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 10px; }
        .at-top h1 { margin: 0; font-size: 19px; font-weight: 800; color: var(--ink); }
        .sr-xl { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 13px; border-radius: 12px; background: var(--card); border: 1.5px solid color-mix(in srgb, var(--ok) 30%, var(--line)); color: var(--ok); font-weight: 800; font-size: 13px; text-decoration: none; white-space: nowrap; }
        .cr-card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; overflow: clip; box-shadow: var(--shadow); margin-top: 12px; }
        .cr-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .cr-table thead tr { background: var(--brand); }
        .cr-table th { position: sticky; top: 0; z-index: 2; background: var(--brand); color: rgba(255,255,255,.82); font-size: 11.5px; font-weight: 700; padding: 10px 6px; text-align: center; white-space: nowrap; cursor: pointer; user-select: none; }
        .cr-table th:first-child, .cr-table td:first-child { text-align: start; padding-inline-start: 12px; }
        .cr-table th.ch { cursor: default; width: 1%; }
        .cr-table td { padding: 10px 6px; border-bottom: 1px solid var(--line); text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
        .cr-table tbody tr.cr-row { cursor: pointer; }
        .cr-table tbody tr.cr-row.z { background: color-mix(in srgb, var(--brand) 5%, var(--card)); }
        .at-n { display: flex; align-items: center; gap: 9px; }
        .at-n i { flex: none; min-width: 16px; font-style: normal; font-size: 12.5px; font-weight: 800; color: var(--ink3); text-align: center; }
        .at-n i.top { color: var(--gold); font-size: 14px; }
        .at-n b { display: block; font-weight: 800; color: var(--ink); }
        .at-n small { display: block; font-size: 11.5px; color: var(--ink3); font-weight: 600; margin-top: 1px; }
        .cr-table td.zero { color: var(--ink3); opacity: .6; }
        .cr-table td.ch { width: 1%; color: var(--ink3); opacity: .55; padding-inline: 2px 10px; }
        .cr-table tr.on td.ch svg { transform: rotate(-90deg); }
        .at-more td { background: color-mix(in srgb, var(--brand) 4%, var(--card)); padding: 10px 14px 12px; text-align: start; font-weight: 600; font-size: 13.5px; }
        .at-more dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 7px 12px; }
        .at-more dt { font-weight: 800; } .at-more dd { margin: 0; color: var(--ink); line-height: 1.75; }
        .at-more dd span { white-space: nowrap; } .at-more dd em { font-style: normal; color: var(--ink3); font-size: 12px; margin-inline-start: 4px; }
        .st-sort { display: inline-block; margin-inline-start: 2px; font-size: 8px; opacity: .45; }
        .st-sort.on { opacity: 1; color: var(--gold-bright, #f5d27a); }
        @media (max-width: 640px) {
          .cr-table th { font-size: 10.5px; padding: 9px 3px; }
          .cr-table td { padding: 9px 3px; font-size: 13.5px; }
          .at-more td { padding: 10px 12px 12px; }
        }
      `;
