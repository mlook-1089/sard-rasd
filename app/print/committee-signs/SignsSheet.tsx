'use client';
import { useEffect, useState } from 'react';

type Sign = { id: number; name: string; supervisor: string };

const AR = '٠١٢٣٤٥٦٧٨٩';
const ar = (n: number) => String(n).replace(/\d/g, (d) => AR[Number(d)]);
const HIJRI_YEAR = '١٤٤٨ هـ';

export default function SignsSheet({ signs }: { signs: Sign[] }) {
  // على الجوال تصغر اللوحة لين تجي على عرض الشاشة
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const calc = () => setZoom(Math.min(1, (window.innerWidth - 20) / ((297 * 96) / 25.4)));
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, []);
  return (
    <div className="sg-root" dir="rtl">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;800&family=Amiri:wght@700&display=swap" rel="stylesheet" />
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <header className="sg-bar no-print">
        <a href="/admin/committees" className="sg-back">→ اللجان</a>
        <div className="sg-name">
          <b>لوحات اللجان</b>
          <span>{ar(signs.length)} لوحة · بالعرض · اضغط على أي نص لتعديله</span>
        </div>
        <div style={{ flex: 1 }} />
        <a href="/print/committees" className="sg-btn">كشوف الطلاب</a>
        <button type="button" className="sg-btn primary" onClick={() => window.print()}>طباعة / PDF</button>
      </header>

      {signs.length === 0 && <p className="sg-empty no-print">لا توجد لجان بعد.</p>}

      <main className="sg-doc" style={{ zoom } as React.CSSProperties}>
        {signs.map((c, i) => (
          <section key={c.id} className="sg-page">
            <div className="sg-head">
              <img className="logo-r" src="/print/logo-right.png" alt="" />
              <div className="title-wrap">
                <div className="title-crop"><img src="/print/sard-title-only.png" alt="برنامج السرد" /></div>
                <div className="title-year"><i /><span contentEditable suppressContentEditableWarning>{HIJRI_YEAR}</span><i /></div>
              </div>
              <img className="logo-l" src="/print/logo-left.png" alt="" />
            </div>
            <div className="sg-body">
            <h1 className="sg-title" contentEditable suppressContentEditableWarning>اللجنة رقم</h1>
            <div className="sg-num">
              <span className="pr">(</span>
              <b contentEditable suppressContentEditableWarning>{ar(i + 1)}</b>
              <span className="pr">)</span>
            </div>
            </div>
            <div className="sg-sup" contentEditable suppressContentEditableWarning>{c.supervisor || ' '}</div>
          </section>
        ))}
      </main>
    </div>
  );
}

const CSS = `
.sg-root { min-height: 100vh; background: #E9EDF2; font-family: 'Cairo', sans-serif; color: #0F1B2D; }
.sg-bar { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 16px; background: #fff; border-bottom: 1px solid #DCE2E9; }
.sg-back { font: 700 13px 'Cairo'; color: #0B3B5C; text-decoration: none; border: 1px solid #D3D9E1; border-radius: 8px; padding: 6px 10px; }
.sg-name { display: flex; flex-direction: column; line-height: 1.3; }
.sg-name b { font-size: 15px; }
.sg-name span { font-size: 12px; color: #64748B; }
.sg-btn { font: 700 13px 'Cairo'; border: 1px solid #D3D9E1; background: #fff; color: #0B3B5C; border-radius: 9px; padding: 8px 14px; cursor: pointer; text-decoration: none; }
.sg-btn.primary { background: #0B3B5C; color: #fff; border-color: #0B3B5C; }
.sg-empty { text-align: center; padding: 40px; }
.sg-doc { display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 18px 10px 40px; }

/* ورقة A4 بالعرض */
.sg-page { width: 297mm; height: 210mm; background: #fff; box-shadow: 0 6px 24px rgba(15,27,45,.12); display: flex; flex-direction: column; align-items: center; padding: 9mm 14mm 12mm; box-sizing: border-box; overflow: hidden; }
.sg-head { width: 100%; display: flex; align-items: center; justify-content: space-between; }
.sg-head .logo-r { width: 46mm; height: auto; }
.sg-head .logo-l { width: 50mm; height: auto; }
.sg-head .title-wrap { width: 92mm; display: flex; flex-direction: column; align-items: center; }
.sg-head .title-crop { width: 100%; aspect-ratio: 2641 / 618; overflow: hidden; }
.sg-head .title-crop img { width: 100%; display: block; }
.sg-head .title-year { display: flex; align-items: center; gap: 4mm; margin-top: 2.5mm; color: #062A4A; font: 700 13pt/1 'Cairo'; }
.sg-head .title-year i { display: block; width: 16mm; border-top: .35mm solid #062A4A; }
.sg-body { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding-bottom: 4mm; }
.sg-title { margin: 0; font: 700 120pt/1.1 'Sakkal Majalla', 'Amiri', serif; color: #12263F; outline: none; }
.sg-num { display: flex; align-items: center; gap: 16mm; margin-top: 4mm; font: 700 120pt/1 'Sakkal Majalla', 'Amiri', serif; color: #12263F; }
.sg-num .pr { font: 400 150pt/.8 'Cairo', sans-serif; color: #A9D3EA; }
.sg-num b { outline: none; font-weight: 800; }
.sg-sup { margin-bottom: 4mm; min-width: 40mm; padding: 1.5mm 5mm; border: .35mm solid #12263F; border-radius: 1.5mm; font: 700 17pt/1.5 'Amiri', 'Cairo', serif; color: #12263F; text-align: center; outline: none; }
.sg-root [contenteditable]:hover { box-shadow: inset 0 0 0 1px rgba(11,59,92,.25); }

@media print {
  @page { size: A4 landscape; margin: 0; }
  .no-print { display: none !important; }
  .sg-root { background: #fff; }
  .sg-doc { padding: 0; gap: 0; zoom: 1 !important; }
  .sg-page { box-shadow: none; break-after: page; }
  .sg-page:last-child { break-after: auto; }
  .sg-root [contenteditable]:hover { box-shadow: none; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
