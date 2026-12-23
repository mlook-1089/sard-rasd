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
        .cr-table .at-more td { background: color-mix(in srgb, var(--brand) 4%, var(--card)); padding: 2px 14px 4px; text-align: start; }
        .at-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); column-gap: 28px; }
        .at-list li { display: flex; align-items: center; gap: 8px; min-height: 40px; border-bottom: 1px solid var(--line); font-size: 13.5px; }
        .at-list .n { flex: 1; min-width: 0; font-weight: 700; color: var(--ink); }
        .at-list .tm { flex: none; height: 40px; min-width: 52px; padding: 0 6px; border: 0; background: none; font: inherit; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--ink2); cursor: pointer; text-decoration: underline; text-decoration-color: var(--ink3); text-decoration-thickness: 1px; text-underline-offset: 4px; }
        .at-list .s { flex: none; min-width: 58px; font-size: 12.5px; font-weight: 800; color: var(--ink3); }
        .at-list .s::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: currentColor; margin-inline-end: 6px; }
        .at-list .present .s { color: var(--ok); } .at-list .late .s { color: var(--warn); } .at-list .absent .s { color: var(--bad); }
        .at-ov { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 20px; background: rgba(0,20,35,.45); }
        .at-box { width: 100%; max-width: 320px; background: var(--card); border-radius: 18px; padding: 18px; text-align: center; }
        .at-box p { margin: 2px 0 16px; font-size: 15px; font-weight: 700; color: var(--ink2); line-height: 1.7; } .at-box p b { color: var(--ink); }
        .at-box input[type=time] { width: 100%; height: 48px; box-sizing: border-box; font-size: 20px; font-weight: 800; text-align: center; margin-bottom: 14px; }
        .at-acts { display: flex; gap: 8px; } .at-acts .u-btn { flex: 1; min-height: 44px; }
        .st-sort { display: inline-block; margin-inline-start: 2px; font-size: 8px; opacity: .45; }
        .st-sort.on { opacity: 1; color: var(--gold-bright, #f5d27a); }
        @media (max-width: 640px) {
          .cr-table th { font-size: 10.5px; padding: 9px 3px; }
          .cr-table td { padding: 9px 3px; font-size: 13.5px; }
          .cr-table .at-more td { padding: 2px 12px 4px; }
        }
      `;
