// تنسيق موحّد لتقرير الطالب الواحد (المدير، المشرف، المعلم)
export const SDX_CSS = `        .sdx-h { position: relative; overflow: hidden; padding: 12px 14px 10px; border-radius: 16px; color: #fff; background: linear-gradient(135deg, #082B45 0%, #0B3B5C 55%, #12507A 100%); box-shadow: 0 10px 30px rgba(11,59,92,.18); display: grid; gap: 8px; margin-bottom: 10px; }
        .sdx-h::after { content: ""; position: absolute; inset-inline-start: -60px; top: -60px; width: 180px; height: 180px; border-radius: 50%; background: radial-gradient(circle, rgba(232,192,104,.16), transparent 70%); pointer-events: none; }
        .sdx-top { display: flex; align-items: center; gap: 12px; }
        .sdx-id { flex: 1; min-width: 0; }
        .sdx-id small { display: none; font-size: 11.5px; font-weight: 800; color: #E8C068; }
        .sdx-id h2 { margin: 0 0 5px; font-size: 17px; font-weight: 800; color: #fff; line-height: 1.3; }
        .sdx-tags { display: flex; flex-wrap: wrap; gap: 5px; }
        .sdx-tags span { display: inline-flex; align-items: baseline; gap: 4px; padding: 2px 7px; border-radius: 7px; background: rgba(255,255,255,.10); font-size: 10.5px; font-weight: 700; color: rgba(255,255,255,.92); }
        .sdx-tags b { font-weight: 600; opacity: .65; }
        .sdx-ring { width: 58px; height: 58px; flex-shrink: 0; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(#E8C068 var(--p), rgba(255,255,255,.14) 0); }
        .sdx-ring > div { width: 46px; height: 46px; border-radius: 50%; background: #0A3552; display: grid; place-items: center; align-content: center; text-align: center; line-height: 1.1; }
        .sdx-ring strong { font-size: 11.5px; font-weight: 900; } .sdx-ring span { display: block; font-size: 7.5px; opacity: .7; font-weight: 700; }
        .sdx-pct { flex-shrink: 0; text-align: center; padding-inline-start: 12px; border-inline-start: 1px solid rgba(255,255,255,.14); line-height: 1.1; }
        .sdx-pct strong { display: block; font-size: 24px; font-weight: 900; color: #E8C068; font-variant-numeric: tabular-nums; }
        .sdx-pct span { font-size: 10.5px; font-weight: 700; opacity: .7; }
        .sdx-ks { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid rgba(255,255,255,.14); padding-top: 7px; }
        .sdx-ks > div { text-align: center; display: grid; gap: 1px; }
        .sdx-ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.12); }
        .sdx-ks strong { font-size: 16px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .sdx-ks span { font-size: 10px; font-weight: 700; opacity: .75; }
        .sdx-c { background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 14px 12px; }
        .sdx-ch { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
        .sdx-ch h3 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); }
        .sdx-ch span { padding: 4px 10px; border-radius: 999px; background: var(--card2); font-size: 11.5px; font-weight: 700; color: var(--ink2); }
        .jx-chips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 0 0 10px; }
        .jx-chips span { display: flex; align-items: center; justify-content: space-between; gap: 6px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid; font-size: 11.5px; font-weight: 700; }
        .jx-chips span b { font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .jx-chips .passed { background: #e6f4ea; border-color: #a7f3d0; color: #166534; } .jx-chips .passed b { color: #15803d; }
        .jx-chips .failed { background: #fdecec; border-color: #f5c2c7; color: #991b1b; } .jx-chips .failed b { color: #b91c1c; }
        .jx-chips .remaining { background: #FDFCF6; border: 1px dashed #ECE3C4; color: #8F8257; } .jx-chips .remaining b { color: #A39361; }
        .jx-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .jx { border: 1.5px solid #cbd5e1; border-radius: 12px; overflow: hidden; background: #fff; }
        .jx-hd { background: var(--brand); color: #fff; font-size: 11.5px; font-weight: 800; text-align: center; padding: 3px 4px; }
        .jx-hs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; }
        .jx-hs.one { grid-template-columns: 1fr; }
        .jx-h { position: relative; min-width: 0; height: 62px; padding: 3px 2px; border-radius: 8px; border: 1.5px dashed #cbd5e1; background: #f8fafc; display: grid; grid-template-rows: 12px 19px 12px; align-content: start; justify-items: center; gap: 3px; padding-top: 5px; font-family: inherit; cursor: pointer; color: #334155; transition: transform .12s ease, box-shadow .15s; }
        .jx-h:active { transform: scale(.95); }
        .jx-h small { font-size: 10px; font-weight: 800; line-height: 12px; }
        .jx-h b { font-size: 16px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; color: #94a3b8; }
        .jx-h em { font-style: normal; display: flex; gap: 5px; font-size: 9.5px; line-height: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .jx-h em .e { color: #b91c1c; } .jx-h em .a { color: #d97706; } .jx-h em .x { color: var(--ink3); }
        .jx-h.remaining { background: #FDFCF6; border-color: #ECE3C4; } .jx-h.remaining small { color: #8F8257; } .jx-h.remaining b { color: #D3C69C; }
        .jx-h.passed { background: #e6f4ea; border: 1.5px solid #a7f3d0; } .jx-h.passed b { color: #15803d; }
        .jx-h.failed { background: #fdecec; border: 1.5px solid #f5c2c7; } .jx-h.failed b { color: #b91c1c; }
        .jx-h.extra { outline: 1.5px dashed color-mix(in srgb, var(--brand) 55%, transparent); outline-offset: 1px; }
        .jx-h.selected { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--brand); }
        .jx-lg { display: flex; align-items: center; justify-content: flex-start; gap: 10px; flex-wrap: wrap; margin-top: 8px; padding-inline: 2px; font-size: 10.5px; font-weight: 700; color: var(--ink3); }
        .jx-lg span { display: inline-flex; align-items: center; gap: 4px; }
        .jx-lg em { font-style: normal; font-size: 11px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .jx-lg .s { color: #15803d; } .jx-lg .e { color: #b91c1c; } .jx-lg .a { color: #d97706; } .jx-lg .x { color: var(--ink2); } .jx-lg .t { color: var(--ink2); font-weight: 800; }
        .jx-bg { position: fixed; inset: 0; z-index: 60; background: rgba(15, 23, 42, .28); animation: jxFade .2s ease both; }
        .jx-float { position: fixed; z-index: 61; inset-inline: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); margin: 0 auto; max-width: 520px; max-height: 75vh; overflow-y: auto; border-radius: 14px; background: var(--card); border: 1px solid var(--line); box-shadow: 0 18px 48px rgba(15, 23, 42, .28); animation: jxUp .32s cubic-bezier(.32,.72,0,1) both; }
        .jx-bg.out { animation: jxFadeOut .22s ease both; }
        .jx-float.out { animation: jxDown .22s cubic-bezier(.4,0,1,1) both; }
        .jx-float.passed { border: 1.5px solid #1E6B45; } .jx-float.failed { border: 1.5px solid #8E2A22; }
        .jf-h { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: #F6F8FA; border-bottom: 1px solid var(--line); }
        .jx-float.passed .jf-h { background: #F1F9F4; } .jx-float.failed .jf-h { background: #FDF3F3; }
        .jf-n { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; color: #fff; background: #94a3b8; flex-shrink: 0; }
        .jx-float.passed .jf-n { background: var(--ok); } .jx-float.failed .jf-n { background: var(--bad); }
        .jf-n b { font-size: 18px; font-weight: 900; }
        .jf-t { flex: 1; min-width: 0; } .jf-t h3 { margin: 0; font-size: 15.5px; font-weight: 800; color: var(--ink); } .jf-t span { font-size: 11px; font-weight: 700; color: var(--ink3); }
        .jf-st { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; font-style: normal; white-space: nowrap; }
        .jf-st::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
        .jf-st.passed { color: var(--ok); background: var(--ok-soft); } .jf-st.failed { color: var(--bad); background: var(--bad-soft); } .jf-st.open { color: var(--warn); background: var(--warn-soft); }
        .jf-x { width: 34px; height: 34px; display: grid; place-items: center; flex-shrink: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--ink3); cursor: pointer; }
        .jf-x svg { width: 17px; height: 17px; }
        .jf-a + .jf-a { border-top: 1px solid var(--line); }
        .jf-ah { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 8px 12px; border-bottom: 1px solid var(--line); font-size: 11px; color: var(--ink3); }
        .jf-ah b { font-size: 12.5px; color: var(--ink); } .jf-ah b.dt { font-weight: 700; color: var(--ink2); } .jf-ah .jf-st { margin-inline-start: auto; }
        .jf-m { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 8px 4px; }
        .jf-m > div { display: flex; flex-direction: column; align-items: center; gap: 2px; } .jf-m > div + div { border-inline-start: 1px solid var(--line); }
        .jf-m span { font-size: 10.5px; color: var(--ink3); } .jf-m b { font-size: 14px; font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; }
        .jf-m > div:first-child b { font-size: 16px; } .jf-m b.ok { color: var(--ok); } .jf-m b.bad { color: var(--bad); } .jf-m b.e { color: #C0261F; } .jf-m b.a { color: #C28A00; }
        @keyframes jxUp { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
        @keyframes jxFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes jxFadeOut { from { opacity: 1; } to { opacity: 0; } }
        @keyframes jxDown { from { transform: none; opacity: 1; } to { transform: translateY(28px); opacity: 0; } }
        .sdx-acts { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
        .sdx-acts > * { flex: 0 0 auto; }
        .jf-mk { margin: 0 10px 10px; border-radius: 10px; background: #F3EEDF; overflow: hidden; }
        .jf-mk summary { list-style: none; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; font-size: 12px; font-weight: 800; color: #5E4A1C; }
        .jf-mk summary::-webkit-details-marker { display: none; }
        .jf-mk summary i { font-style: normal; color: #9A7D3A; }
        .jf-mk summary svg { width: 15px; height: 15px; transition: transform .15s; } .jf-mk[open] summary svg { transform: rotate(180deg); }
        .jf-mk-l { display: grid; gap: 5px; padding: 0 8px 8px; }
        .jf-mk-l > * { position: relative; overflow: hidden; padding: 6px 12px 6px 8px; border-radius: 8px; background: #FDFAF2; border: 1px solid var(--line); font-size: 11.5px; font-weight: 700; }
        .jf-mk-l > *::before { content: ""; position: absolute; inset-block: 0; inset-inline-start: 0; width: 3px; background: currentColor; }
        .jf-mk-l .error { color: #B42318; } .jf-mk-l .alert { color: #A16207; }
        .jf-mk-l .w { display: block; margin-top: 6px; color: var(--ink); }
        .jf-mk-l .w > span[dir="rtl"] { font-size: 15px !important; line-height: 1.45 !important; padding: 0 !important; background: none !important; border: 0 !important; }
        .jf-mk { interpolate-size: allow-keywords; }
        .jf-mk::details-content { height: 0; overflow: hidden; transition: height .32s cubic-bezier(.32,.72,0,1), content-visibility .32s allow-discrete; }
        .jf-mk[open]::details-content { height: auto; }
        .jf-mk[open] .jf-mk-l { animation: jxMk .32s cubic-bezier(.32,.72,0,1) both; }
        @keyframes jxMk { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
`;
