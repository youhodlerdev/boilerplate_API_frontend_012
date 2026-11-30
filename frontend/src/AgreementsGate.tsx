import * as FrondReact from "@frondruntime/react";
import { FileText } from "lucide-react";
import { observer } from "mobx-react-lite";
import { lazy, Suspense, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { failureText, Loading } from "./data/DataBoundary";
import { WalletAgreements, type AgreementScope } from "./data/challenges";
import { notifyError } from "./notifications";
import { Dialog, DialogBody, DialogContent, DialogHeader } from "./ui/dialog";

const AgreementReview = lazy(() => import("./AgreementReview"));

export const AgreementsGate = observer(function AgreementsGate({ scope, children, onExit }: {
  scope: AgreementScope;
  children: ReactNode;
  onExit: () => void | Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const { node, busy } = FrondReact.useNodeState(WalletAgreements, { scope, locale: i18n.resolvedLanguage ?? "en" });
  const challenge = node.result;
  if (challenge.type === "clear") return children;
  const { document, trigger } = challenge;
  async function accept() {
    try {
      await node.actions.accept({ document: { code: document.code, version: document.version }, locale: document.locale });
    } catch (error) {
      notifyError(failureText(error));
    }
  }
  return (
    <Dialog open>
      <DialogContent onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()}>
        <DialogHeader title={t("Review agreements")} icon={<FileText size={20} />} />
        <DialogBody>
          <Suspense fallback={<Loading />}>
            <AgreementReview key={`${document.code}:${document.version}:${document.locale}`} document={document}
              requireScroll={trigger !== "post_verification"} busy={busy} accept={accept} onExit={onExit}
              exitLabel={scope === "wallet" ? "Sign out" : "Cancel"} />
          </Suspense>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
});
