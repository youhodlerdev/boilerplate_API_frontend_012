import { useEffect, useId, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useTranslation } from "react-i18next";
import type { AgreementDocument } from "../../shared/challenges";
import { Actions } from "./ui/actions";
import { Button } from "./ui/button";

export default function AgreementReview({ document, requireScroll, busy, accept, onExit, exitLabel }: {
  document: AgreementDocument;
  requireScroll: boolean;
  busy: boolean;
  accept: () => Promise<void>;
  onExit: () => void | Promise<void>;
  exitLabel: string;
}) {
  const { t } = useTranslation();
  const title = useId();
  const viewport = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(!requireScroll);
  // Read-to-end depends on the rendered scroll area, including short documents and phone sizes.
  useEffect(() => {
    const region = viewport.current;
    if (!requireScroll || !region || !content.current) return;
    const measure = () => {
      if (region.scrollTop + region.clientHeight >= region.scrollHeight - 2) setRead(true);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(region);
    resize.observe(content.current);
    region.addEventListener("scroll", measure, { passive: true });
    return () => { resize.disconnect(); region.removeEventListener("scroll", measure); };
  }, [requireScroll]);
  return (
    <>
      <h2 id={title} className="mb-2 text-[16px] font-semibold">{document.title}</h2>
      <p className="mb-3 text-muted">{t("Version {{version}}", { version: document.version })}</p>
      <section ref={viewport} aria-labelledby={title} tabIndex={0} lang={document.locale}
        className="max-h-[45dvh] overflow-auto overscroll-contain rounded-control border border-line p-4 [overflow-wrap:anywhere]">
        <div ref={content} className="space-y-3 [&_ol]:list-decimal [&_ul]:list-disc [&_li]:ml-5 [&_a]:underline">
          <ReactMarkdown components={{
            a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
            img: ({ alt }) => alt || null,
          }}>{document.content}</ReactMarkdown>
        </div>
      </section>
      {!read && <p className="mt-3 text-muted">{t("Scroll to the end to continue.")}</p>}
      <Actions className="mt-4">
        <Button type="button" variant="secondary" disabled={busy} onClick={() => void onExit()}>{t(exitLabel)}</Button>
        <Button type="button" disabled={!read || busy} onClick={() => void accept()}>
          {t(busy ? "Recording agreement…" : "Accept agreement")}
        </Button>
      </Actions>
    </>
  );
}
