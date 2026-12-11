'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import StudentsReport from '@/components/StudentsReport';
import { useBackClose } from '@/lib/useBackClose';

export default function CommitteeReportButton({ id, name, label, sub, supId }: { id: number; name: string; label?: string; sub?: string; supId?: number }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const close = () => { if (closing) return; setClosing(true); setTimeout(() => { setOpen(false); setClosing(false); }, 240); };
  useBackClose(open && !closing, close);

  useEffect(() => {
    if (!open) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => { document.documentElement.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <>
      <button type="button" className="ah-cl" onClick={() => setOpen(true)}>{label || name}{sub ? <i>{sub}</i> : null}</button>
      {open && createPortal(
        <div className={closing ? "sr-modal out" : "sr-modal"} role="dialog" aria-modal="true" aria-label={`تقرير ${name}`} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <style dangerouslySetInnerHTML={{ __html: `
            .sr-modal { position: fixed; inset: 0; z-index: 200; background: rgba(8, 24, 38, .45); display: flex; align-items: flex-end; justify-content: center; animation: srFade .2s ease; }
            .sr-modal-body { width: 100%; max-width: 760px; height: 92dvh; overflow-y: auto; overscroll-behavior: contain; background: var(--bg); border-radius: 20px 20px 0 0; padding: 14px 12px 28px; animation: srUp .26s cubic-bezier(.2,.8,.2,1); }
            .sr-modal-body .u-page { padding: 0; margin: 0; max-width: none; }
            @media (min-width: 768px) { .sr-modal { align-items: center; } .sr-modal-body { height: 88vh; border-radius: 20px; } }
            .sr-modal.out { animation: srFadeOut .24s ease forwards; }
            .sr-modal.out .sr-modal-body { animation: srDown .24s cubic-bezier(.4,0,1,1) forwards; }
            @keyframes srFadeOut { to { opacity: 0; } }
            @keyframes srDown { to { transform: translateY(70px); opacity: 0; } }
            @keyframes srFade { from { opacity: 0; } }
            @keyframes srUp { from { transform: translateY(40px); opacity: .4; } }
          ` }} />
          <div className="sr-modal-body">
            <StudentsReport committeeId={id} title={name} onClose={close} supervisor={{ id: supId || 0, committeeId: id, name: sub || '' }} />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
