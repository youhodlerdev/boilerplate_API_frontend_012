import { AmountField, ValidatedForm, ValidatedLabel, ValidatedPicker } from "./FormValidation";
import { ignoreGraphFailure } from "./reporting";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type FormEvent,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { observer } from "mobx-react-lite";
import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Repeat2,
  Check,
  Copy,
  RefreshCw,
  ReceiptText,
  ChevronDown,
  Plus,
  BookUser,
  Search,
  ArrowRight,
  ShieldCheck,
  Pencil,
  CirclePause,
  CirclePlay,
  Archive,
} from "lucide-react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { TransactionStatus, transactionType } from "./TransactionPresentation";
import { accountPath, historyLink, stringifySearch, type HistoryFamily } from "./walletNavigation";
import { exactAmount, type Account } from "./api";
import { VerificationStatus, type Verification } from "./VerificationStatus";
import { decimalUnits } from "../../shared/validation";
import { AccountPicker } from "./AccountPicker";
import { AssetIcon, assetOption } from "./AssetIcon";
import { SearchSelect } from "./SearchSelect";
import { AgreementsGate } from "./AgreementsGate";
import { OperationChallenge } from "./forms/VerifySignInForm/OperationChallenge";
import { AccountIcon, accountOption } from "./AccountIcon";
import { assetSection, type AssetKind } from "./assetCatalog";
import { CountryPicker } from "./CountryPicker";
import { ModalForm, useDialogAppearance, type DialogSize, type DialogTone } from "./ui/dialog";
import { IconButton } from "./ui/icon-button";
import { Actions } from "./ui/actions";
import { Badge } from "./ui/badge";
import { cn } from "./ui/cn";
import { SessionNode } from "./data/session";
import { accountAssets } from "./accountAssets";
import { DataBoundary, failureText } from "./data/DataBoundary";
import {
  AccountBalances, AccountHistory, ClientAccounts, CustomerVerification, NetworkCatalog, PairCatalog, WalletCapabilities,
} from "./data/wallet";
import {
  AccountAssetRoutes, CryptoDepositNetworks, CryptoWithdrawalNetworks, DepositAccess, DepositEndpointRequest,
  DepositInstructionRequest, FiatDepositInstructions, FiatPayoutMethods, FundingEndpoints, FundingReadiness,
  OperationRecord, PendingIntents, WithdrawalAssets, WithdrawalDestinations, WorkspaceBalances,
  cryptoDepositRoutes, depositRouteKey, groupCryptoRoutes, isVerificationRequired,
  type CryptoEndpoint, type Destination, type FiatDepositDetails, type FiatPayoutMethod, type Money,
  type OperationResult, type Preview, type Rail,
} from "./data/payments";
import "./wallet.css";
import type { Network, Pair } from "./api";
export type { Network, Pair, Preview };
import { Button } from "./ui/button";
import { Panel } from "./ui/panel";

type Controls = Pick<FrondReact.UseNodeControls, "refresh" | "ensureReady">;
type VerificationRead = ReturnType<typeof FrondReact.useNodeRead<typeof CustomerVerification>>;

/**
 * Reads a node again: a ready node refreshes in place, a failed or unread one is acquired. A failure
 * stays visible through the read itself (its error or `operationFailure`), so the promise only settles.
 */
function reread(ready: boolean, controls: Controls): Promise<unknown> {
  return ready ? controls.refresh() : controls.ensureReady().catch(ignoreGraphFailure);
}

/**
 * The verification status as the operation dialogs use it: null while it is (re)checked, and
 * `failed` when the read or its latest refresh failed. The dialogs refresh it when they open, so
 * each one decides on the current status rather than a cached one.
 */
function verificationOf(read: VerificationRead): { data: Verification | null; failed: boolean } {
  if (read._tag === "Error") return { data: null, failed: true };
  if (read._tag !== "Ready" || read.busy) return { data: null, failed: false };
  if (read.operationFailure?.kind === "refresh") return { data: null, failed: true };
  return { data: read.result, failed: false };
}

/** True while a node re-reads its result on request (a refresh), as opposed to an action or a poll. */
const refreshing = (state: { readonly operation: { readonly _tag: string; readonly kind?: string } }) =>
  state.operation._tag === "Running" && state.operation.kind === "refresh";

/** A fresh idempotency key for each route, kept for retries of that route's request. */
function useRouteKeys() {
  const keys = useRef(new Map<string, string>());
  return (route: string) => {
    let key = keys.current.get(route);
    // Lazy initialisation: the first render that asks for a route creates its key, later ones reuse it.
    if (!key) keys.current.set(route, key = crypto.randomUUID());
    return key;
  };
}

function DepositAssetList({
  title,
  assets,
  unavailable,
  showUnavailable = false,
}: {
  title: string;
  assets: string[];
  unavailable: string;
  showUnavailable?: boolean;
}) {
  const { t } = useTranslation();
  const currencies = [...new Set(assets)].sort();
  return (
    <section className="deposit-asset-list">
      <h4>{t(title)}</h4>
      {(showUnavailable || currencies.length === 0) && (
        <p className="wallet-muted">{t(unavailable)}</p>
      )}
      {currencies.length > 0 && (
        <ul>{currencies.map((asset) => (
          <li key={asset} className="wallet-asset-symbol"><AssetIcon asset={asset} size={16} />{asset}</li>
        ))}</ul>
      )}
    </section>
  );
}

/** A deposit asset list whose data is still loading or failed to load keeps its heading. */
function DepositAssetSection({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const frame = (body: ReactNode) => <section className="deposit-asset-list"><h4>{t(title)}</h4>{body}</section>;
  return (
    <DataBoundary
      fallback={frame(<p className="wallet-muted" role="status">{t("Loading data…")}</p>)}
      failure={({ error, retry }) => frame(
        <div>
          <ErrorMessage text={failureText(error)} />
          <Button variant="text" type="button" onClick={retry}>{t("Refresh")}</Button>
        </div>,
      )}
    >
      {children}
    </DataBoundary>
  );
}

const SupportedCryptoAssets = observer(function SupportedCryptoAssets({ accountId }: { accountId: string }) {
  const eligible = FrondReact.useNode(CryptoDepositNetworks, { accountId, view: "eligible" });
  return (
    <DepositAssetList
      title="Supported crypto assets"
      assets={cryptoDepositRoutes(eligible.result.items).map((route) => route.asset)}
      unavailable="No supported crypto assets are listed for this account."
    />
  );
});

function ErrorMessage({ text }: { text: string }) {
  const { t } = useTranslation();
  return text ? (
    <p className="wallet-error" role="alert">
      {t(text)}
    </p>
  ) : null;
}
function MoneyText({ money }: { money: Money }) {
  return (
    <>
      {exactAmount(money.value)} {money.currency}
    </>
  );
}
/** A wallet dialog that is open while mounted: the parent renders it and `onClose` unmounts it. */
export function WalletDialog({
  title,
  icon,
  children,
  onClose,
  tone,
  size,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  onClose: () => void;
  tone?: DialogTone;
  size?: DialogSize;
}) {
  return (
    <ModalForm open onOpenChange={(open) => { if (!open) onClose(); }} title={title} icon={icon} tone={tone} size={size}>
      {children}
    </ModalForm>
  );
}
function ConfirmChange({ title, actionLabel, icon, children, onClose, onConfirm }: {
  title: string;
  actionLabel: string;
  icon: ReactNode;
  children: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <WalletDialog title={title} icon={icon} onClose={onClose}>
      <div className="confirmation-context">{children}</div>
      <Actions>
        <Button variant="secondary" type="button" onClick={onClose}>{t("Go back")}</Button>
        <Button type="button" onClick={onConfirm}>{actionLabel}</Button>
      </Actions>
    </WalletDialog>
  );
}


type RouteChoices = {
  choices: Map<string, AssetKind>;
  error: string;
  reload: () => void;
};
const noRoutes: RouteChoices = { choices: new Map(), error: "", reload: () => undefined };

/**
 * Reading the crypto endpoints on the account card is what issues missing deposit addresses on a
 * visit (FundingEndpoints asks the BFF before it lists them) and keeps them ready for the deposit
 * dialog. Nothing renders here. Inline read: this background work never suspends or fails the card.
 */
const CryptoAddressIssuance = observer(function CryptoAddressIssuance({ accountId }: { accountId: string }) {
  FrondReact.useNodeRead(FundingEndpoints, { accountId, rail: "crypto" });
  return null;
});

/** The asset choices of an active account, handed to the caller's children. */
const ActiveRoutes = observer(function ActiveRoutes({ accountId, payouts, issueAddresses, children }: {
  accountId: string;
  payouts: boolean;
  issueAddresses: boolean;
  children: (routes: RouteChoices) => ReactNode;
}) {
  // Inline read: the caller's children (balances, asset table) render while routes load, and a
  // failed read reaches them as `routes.error` with `routes.reload`, as before.
  const read = FrondReact.useNodeRead(AccountAssetRoutes, { accountId, payouts });
  const controls = FrondReact.useNodeControls(AccountAssetRoutes, { accountId, payouts });
  const routes: RouteChoices = {
    choices: read._tag === "Ready" ? read.node.choices : new Map(),
    error: read._tag === "Error" ? failureText(read.error) : "",
    reload: () => {
      void (read._tag === "Ready" ? read.node.actions.reload() : controls.ensureReady()).catch(ignoreGraphFailure);
    },
  };
  return (
    <>
      {issueAddresses && <CryptoAddressIssuance accountId={accountId} />}
      {children(routes)}
    </>
  );
});

export const WalletActions = observer(function WalletActions({
  account,
  workspaceAccounts,
  onChanged,
  identity,
  initialAsset = "",
  compact = false,
  children,
}: {
  account: Account;
  /** No longer used: actions read the session's token themselves. */
  csrf?: string;
  onChanged: () => void;
  workspaceAccounts?: Account[];
  identity: ReactNode;
  initialAsset?: string;
  /** Account lists show every operation as an icon button with a tooltip. */
  compact?: boolean;
  children: (assetActions: (asset: string) => ReactNode, catalog: {
    choices: Map<string, AssetKind>;
    error: string;
    reload: () => void;
  }) => ReactNode;
}) {
  const { t } = useTranslation();
  // Withdraw, exchange and transfer may start from another account in the workspace.
  const [source, setSource] = useState<Account | null>(null);
  const [action, setAction] = useState<string | null>(null),
    [resume, setResume] = useState<Preview | null>(null),
    [asset, setAsset] = useState("");
  // Inline reads: the toolbar and the caller's children render while these load. Capabilities
  // show a failure inline as before; unconfirmed operations simply appear once known.
  const caps = FrondReact.useNodeRead(WalletCapabilities, Frond.Args.none);
  const pending = FrondReact.useNodeRead(PendingIntents, { accountId: account.id });
  const pendingControls = FrondReact.useNodeControls(PendingIntents, { accountId: account.id });
  const verificationControls = FrondReact.useNodeControls(CustomerVerification, Frond.Args.none);
  const networkControls = FrondReact.useNodeControls(CryptoDepositNetworks, { accountId: account.id, view: "available" });
  const endpointControls = FrondReact.useNodeControls(FundingEndpoints, { accountId: account.id, rail: "crypto" });
  const fiatEndpointControls = FrondReact.useNodeControls(FundingEndpoints, { accountId: account.id, rail: "fiat" });
  const instructionControls = FrondReact.useNodeControls(FiatDepositInstructions, { accountId: account.id });
  const readinessControls = FrondReact.useNodeControls(FundingReadiness, { accountId: account.id });
  const can = (capability: string) => caps._tag === "Ready" && caps.node.can(capability);
  const active = account.status === "active";
  const canReadDeposits = can("funding_endpoints.read");
  const canProvision = can("funding_endpoints.provision");
  const canReadInstructions = can("deposit_instructions.read");
  const canCreateInstructions = can("deposit_instructions.create");
  const options = [
    {
      id: "deposit",
      label: "Deposit",
      icon: ArrowDownLeft,
      cap: "funding_endpoints.read",
    },
    {
      id: "withdraw",
      label: "Withdraw",
      icon: ArrowUpRight,
      cap: "withdrawals.create",
    },
    {
      id: "convert",
      label: "Exchange",
      icon: Repeat2,
      cap: "conversions.create",
    },
    {
      id: "transfer",
      label: "Between accounts",
      icon: ArrowLeftRight,
      cap: "internal_transfers.create",
    },
  ];
  const hasDestination = active && workspaceAccounts?.some(other => other.id !== account.id && other.status === "active");
  const availableOptions = options.filter(option => option.id !== "transfer" || hasDestination);
  const currentAction = (resume ? options : availableOptions).find((option) => option.id === action);
  // Each dialog decides on the current verification status, so opening one re-checks it.
  // A refresh only applies to a ready status; an unread or failed one is read again instead.
  function checkVerification() {
    void verificationControls.refresh()
      .then((outcome) => outcome._tag === "Failure" ? verificationControls.ensureReady() : undefined)
      .catch(ignoreGraphFailure);
  }
  function openAction(kind: string, selectedAsset = initialAsset) {
    setAsset(selectedAsset);
    setResume(null);
    setSource(null);
    checkVerification();
    // The deposit dialog shows routes and details as they are now; reads not loaded yet stay unread.
    if (kind === "deposit") {
      void networkControls.refresh();
      void endpointControls.refresh();
      void fiatEndpointControls.refresh();
      void instructionControls.refresh();
      void readinessControls.refresh();
    }
    setAction(kind);
  }
  function assetActions(selectedAsset: string) {
    const availableActions = availableOptions.filter(({ id, cap }) => id === "deposit"
      ? canReadDeposits || canReadInstructions
      : can(cap));
    if (!active || !availableActions.length) return null;
    return (
      <div className="wallet-asset-actions">
        {availableActions.map(({ id, icon: Icon, label }) => {
          const name = t("{{action}} · {{asset}}", { action: t(label), asset: selectedAsset });
          return (
            <IconButton key={id} variant="secondary" label={name} onClick={() => openAction(id, selectedAsset)}
              className="size-8 max-[680px]:size-[38px]">
              <Icon size={16} aria-hidden="true" />
            </IconButton>
          );
        })}
      </div>
    );
  }
  function closeAction() {
    setAction(null);
    setSource(null);
    void pendingControls.refresh();
  }
  return (
    <>
      <div className="account-toolbar">
        {identity}
        <div className={compact ? "wallet-action-bar wallet-action-icons" : "wallet-action-bar"}>
          {availableOptions.map((o, index) => {
            const disabled = !active || (o.id === "deposit" && !canReadDeposits && !canReadInstructions);
            return compact ? (
              <IconButton key={o.id} variant={o.id === "deposit" ? "primary" : "outline"} size="md"
                label={t(o.label)} disabled={disabled} onClick={() => openAction(o.id)}
                tooltipAlign={index === availableOptions.length - 1 ? "end" : undefined}>
                <o.icon size={17} aria-hidden="true" />
              </IconButton>
            ) : (
              <Button key={o.id} type="button" size="sm" variant={o.id === "deposit" ? "primary" : "secondary"}
                className="max-[680px]:min-h-10" disabled={disabled} onClick={() => openAction(o.id)}>
                <o.icon size={16} aria-hidden="true" />
                {t(o.label)}
              </Button>
            );
          })}
        </div>
      </div>
      <ErrorMessage text={caps._tag === "Error" ? failureText(caps.error) : ""} />
      {pending._tag === "Ready" && pending.result.items.map((p) => (
        <div className="wallet-note" key={p.id}>
          {t("An operation has an unconfirmed outcome.")}{" "}
          <Button variant="text"
            onClick={() => {
              setAsset("");
              setResume(p);
              checkVerification();
              setAction(p.command.kind);
            }}
          >
            {t("Check again")}
          </Button>
        </div>
      ))}
      {action === "deposit" && (
        <DepositDialog
          account={account}
          canProvision={canProvision}
          canReadDeposits={canReadDeposits}
          canReadInstructions={canReadInstructions}
          canCreateInstructions={canCreateInstructions}
          initialAsset={asset}
          onClose={closeAction}
        />
      )}
      {currentAction && currentAction.id !== "deposit" && (
        <WalletDialog
          icon={<currentAction.icon size={21} />}
          title={t(currentAction.label)}
          onClose={closeAction}
        >
          <DataBoundary key={(source ?? account).id}>
            <FinancialForm
              kind={currentAction.id}
              account={source ?? account}
              onSourceChange={resume ? undefined : setSource}
              canSubmit={can(currentAction.cap)}
              initial={resume}
              initialAsset={asset}
              actionLabel={currentAction.label}
              onClose={closeAction}
              onChanged={() => {
                onChanged();
                // The confirmation rereads the source account's unconfirmed operations; this card shows its own.
                if (source && source.id !== account.id) void pendingControls.refresh();
              }}
            />
          </DataBoundary>
        </WalletDialog>
      )}
      {active ? (
        <ActiveRoutes accountId={account.id} payouts={can("withdrawals.create")} issueAddresses={canReadDeposits}>
          {(routes) => children(assetActions, routes)}
        </ActiveRoutes>
      ) : children(assetActions, noRoutes)}
    </>
  );
});


type FormProps = {
  kind: string;
  account: Account;
  canSubmit: boolean;
  onChanged: () => void;
  initial?: Preview | null;
  initialAsset: string;
  actionLabel: string;
  onClose: () => void;
  /** Switches the operation to another workspace account; the form restarts for it. */
  onSourceChange?: (account: Account) => void;
};
/** What each kind of operation offers; every list is read before the form shows. */
type OperationCatalog = {
  pairs: Pair[];
  cryptoAssets: string[];
  fiatAssets: string[];
  /** Withdrawals: the rail shown, its saved recipients and how to switch it. */
  rail: Rail;
  recipients: Destination[];
  onRailChange?: (rail: Rail) => void;
};

/** Reads what the operation needs, then shows its form. */
function FinancialForm(props: FormProps) {
  return props.kind === "withdraw" ? <WithdrawCatalog {...props} />
    : props.kind === "convert" ? <ConvertCatalog {...props} />
      : <TransferCatalog {...props} />;
}

const ConvertCatalog = observer(function ConvertCatalog(props: FormProps) {
  const pairs = FrondReact.useNode(PairCatalog, Frond.Args.none);
  return <OperationForm {...props}
    catalog={{ pairs: pairs.active, cryptoAssets: [], fiatAssets: [], rail: "crypto", recipients: [] }} />;
});

const TransferCatalog = observer(function TransferCatalog(props: FormProps) {
  const { pairs, cryptoAssets, fiatAssets } = FrondReact.useNodes({
    pairs: [PairCatalog, Frond.Args.none],
    cryptoAssets: [WithdrawalAssets, { accountId: props.account.id, rail: "crypto" }],
    fiatAssets: [WithdrawalAssets, { accountId: props.account.id, rail: "fiat" }],
  });
  return <OperationForm {...props} catalog={{
    pairs: pairs.active, cryptoAssets: cryptoAssets.result.items, fiatAssets: fiatAssets.result.items,
    rail: "crypto", recipients: [],
  }} />;
});

const WithdrawCatalog = observer(function WithdrawCatalog(props: FormProps) {
  const { account, initialAsset } = props;
  const { cryptoAssets, fiatAssets } = FrondReact.useNodes({
    cryptoAssets: [WithdrawalAssets, { accountId: account.id, rail: "crypto" }],
    fiatAssets: [WithdrawalAssets, { accountId: account.id, rail: "fiat" }],
  });
  const [chosenRail, setRail] = useState<Rail | "">("");
  const chooseFiat = initialAsset && fiatAssets.result.items.includes(initialAsset) &&
    !cryptoAssets.result.items.includes(initialAsset);
  const rail: Rail = chosenRail || (chooseFiat ? "fiat" : "crypto");
  const recipients = FrondReact.useNode(WithdrawalDestinations, { accountId: account.id, rail });
  return <OperationForm {...props} catalog={{
    pairs: [], cryptoAssets: cryptoAssets.result.items, fiatAssets: fiatAssets.result.items,
    rail, recipients: recipients.active, onRailChange: setRail,
  }} />;
});

/** Crypto networks a withdrawal can use; a local preview has no per-account list and uses the catalog. */
function WithdrawalNetworks({ accountId, localPreview, children }: {
  accountId: string;
  localPreview: boolean;
  children: (networks: Network[]) => ReactNode;
}) {
  return localPreview
    ? <CatalogNetworks>{children}</CatalogNetworks>
    : <AccountWithdrawalNetworks accountId={accountId}>{children}</AccountWithdrawalNetworks>;
}
const CatalogNetworks = observer(function CatalogNetworks({ children }: { children: (networks: Network[]) => ReactNode }) {
  return children(FrondReact.useNode(NetworkCatalog, Frond.Args.none).result.items);
});
const AccountWithdrawalNetworks = observer(function AccountWithdrawalNetworks({ accountId, children }: {
  accountId: string;
  children: (networks: Network[]) => ReactNode;
}) {
  return children(FrondReact.useNode(CryptoWithdrawalNetworks, { accountId }).result.items);
});

const OperationForm = observer(function OperationForm({
  kind,
  account,
  canSubmit,
  onChanged,
  initial,
  initialAsset,
  actionLabel,
  onClose,
  onSourceChange,
  catalog,
}: FormProps & { catalog: OperationCatalog }) {
  const { t } = useTranslation();
  // Inline read: the form stays usable while the status is checked, and a failed check shows
  // "Verification status unavailable" with Try again in place of the submit button, as before.
  const verificationRead = FrondReact.useNodeRead(CustomerVerification, Frond.Args.none);
  const verificationControls = FrondReact.useNodeControls(CustomerVerification, Frond.Args.none);
  const { data: verification, failed: verificationFailed } = verificationOf(verificationRead);
  const balances = FrondReact.useNode(AccountBalances, { accountId: account.id });
  const accounts = FrondReact.useNode(ClientAccounts, Frond.Args.none);
  const intents = FrondReact.useNode(PendingIntents, { accountId: account.id });
  const balanceControls = FrondReact.useNodeControls(AccountBalances, { accountId: account.id });
  const historyFamily: HistoryFamily = kind === "transfer" ? "internal-transfers" : kind === "convert" ? "conversions" : "withdrawals";
  const historyControls = FrondReact.useNodeControls(AccountHistory, { accountId: account.id, family: historyFamily });
  const [, startTransition] = useTransition();
  const [currency, setCurrency] = useState(initialAsset),
    [amount, setAmount] = useState(""),
    [target, setTarget] = useState(""),
    [to, setTo] = useState(""),
    [destination, setDestination] = useState(""),
    [addressBookOpen, setAddressBookOpen] = useState(false),
    [network, setNetwork] = useState(""),
    [address, setAddress] = useState(""),
    [memo, setMemo] = useState(""),
    [memoOpen, setMemoOpen] = useState(false),
    [preview, setPreview] = useState<Preview | null>(initial || null),
    [result, setResult] = useState<OperationResult | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [verificationDenied, setVerificationDenied] = useState(false),
    [attempted, setAttempted] = useState(Boolean(initial));
  const stepHeading = useRef<HTMLHeadingElement>(null);
  // Render-scoped: each step moves focus to its own heading.
  useEffect(() => { stepHeading.current?.focus(); }, [preview?.id, result?.id]);
  const addressBookId = useId();
  const addressBookButton = useRef<HTMLButtonElement>(null);
  const rail = catalog.rail;
  const activePairs = catalog.pairs;
  const activeRecipients = catalog.recipients;
  const availableByAsset = new Map(balances.result.items.map(({ asset, available }) => [asset, available]));
  // Withdrawals offer only the assets this account keeps (added on the account page or holding funds).
  const principalId = FrondReact.useNode(SessionNode, Frond.Args.none).result.session?.principal?.id;
  const keptAssets = kind === "withdraw" ? accountAssets(principalId, account.id, balances.result.items) : undefined;
  const catalogAssets = kind === "withdraw"
    ? [
        ...(rail === "crypto" ? catalog.cryptoAssets : catalog.fiatAssets),
        ...activeRecipients.flatMap((recipient) => {
          const asset = recipient.crypto_routing?.asset ?? recipient.fiat_routing?.currency;
          return asset ? [asset] : [];
        }),
      ].filter((asset) => keptAssets!.has(asset) || asset === initialAsset)
    : kind === "transfer"
      ? [
          ...availableByAsset.keys(),
          ...catalog.cryptoAssets,
          ...catalog.fiatAssets,
          ...activePairs.flatMap((pair) => [pair.source_currency, pair.target_currency]),
        ]
      : activePairs.map((pair) => pair.source_currency);
  const hasFunds = (asset: string) => (decimalUnits(availableByAsset.get(asset) ?? "0") ?? 0n) > 0n;
  const sourceAssets = [...new Set(catalogAssets)].sort(
    (a, b) => Number(hasFunds(b)) - Number(hasFunds(a)) || a.localeCompare(b),
  );
  const selected = sourceAssets.includes(currency) ? currency : currency ? "" : sourceAssets[0] ?? "";
  const available = selected ? availableByAsset.get(selected) ?? "0" : undefined;
  const targetOptions = useMemo(() => accounts.active.filter((other) => other.id !== account.id),
    [accounts.active, account.id]);
  const activeAccounts = accounts.active;
  const canChooseSource = Boolean(onSourceChange) && activeAccounts.length > 1;
  // Inline read: the account pickers stay usable and show "—" until every account's figure is known.
  const workspace = FrondReact.useNodeRead(WorkspaceBalances, {
    accountIds: kind === "transfer" || canChooseSource ? activeAccounts.map(({ id }) => id) : [],
  });
  const pairOptions = activePairs.filter((pair) => pair.source_currency === selected);
  const destinationOptions = activeRecipients.filter(
    (d) => (d.crypto_routing?.asset ?? d.fiat_routing?.currency) === selected,
  );
  const selectedTarget = target || targetOptions[0]?.id || "",
    selectedTo = pairOptions.find((pair) => pair.target_currency === to)?.target_currency ||
      pairOptions[0]?.target_currency || "";
  const pair = kind === "convert" ? pairOptions.find(option => option.target_currency === selectedTo) : undefined;
  const balanceDetail = (quantity: string, asset: string) => t("{{amount}} {{asset}} available", { amount: exactAmount(quantity), asset });
  const accountDetail = (accountId: string) => {
    const held = workspace._tag === "Ready" ? workspace.node.available(accountId, selected) : undefined;
    return selected && held !== undefined ? balanceDetail(held, selected) : "—";
  };
  // One option shape for every asset picker in the form: icon, code and the available balance.
  const balanceOption = (asset: string) => ({
    ...assetOption(asset),
    detail: balanceDetail(availableByAsset.get(asset) ?? "0", asset),
  });
  const selectedRecipient = destinationOptions.find((item) => item.id === destination);
  const savedCrypto = selectedRecipient?.crypto_routing;
  const savedFiat = selectedRecipient?.fiat_routing;
  const usesInlineAddress = rail === "crypto" && !selectedRecipient;
  const networkUsable = (item: Network) => !item.available_assets || item.available_assets.includes(selected);
  // Every eligible network is listed; ones preview would reject stay visible but cannot be chosen.
  const networkOptions = (networks: Network[]) => networks.filter(
    (item) => item.active && item.assets.includes(selected),
  ).sort((a, b) => Number(networkUsable(b)) - Number(networkUsable(a)));
  // The picker offers only usable networks, and changing the asset or rail clears the choice.
  const selectedNetwork = network || undefined;
  const unusableNetworkDetail = t(verification?.status === "verified"
    ? "Temporarily unavailable" : "Available after verification");
  const withNetworks = (render: (networks: Network[]) => ReactNode, fallback: ReactNode) => verification ? (
    <DataBoundary fallback={fallback} failure={({ error }) => <>{fallback}<ErrorMessage text={failureText(error)} /></>}>
      <WithdrawalNetworks accountId={account.id} localPreview={Boolean(verification.localPreview)}>{render}</WithdrawalNetworks>
    </DataBoundary>
  ) : fallback;
  function resetAddress() {
    setNetwork("");
    setAddress("");
    setMemo("");
    setMemoOpen(false);
  }
  const needsVerification = verificationDenied ||
    (verification !== null && verification.status !== "verified");
  const maySubmit = verification?.status === "verified" && !needsVerification &&
    (canSubmit || Boolean(initial));
  const canPreview = Boolean(maySubmit && selected &&
    (kind !== "transfer" || selectedTarget) &&
    (kind !== "convert" || selectedTo) &&
    (kind !== "withdraw" || (usesInlineAddress ? selectedNetwork && address.trim() : selectedRecipient)));
  function handleActionError(e: unknown) {
    if (isVerificationRequired(e)) {
      setVerificationDenied(true);
      return;
    }
    setError(failureText(e));
  }
  const submissionNotice = needsVerification ? (
    <Button asChild><Link to="/profile/verification"
      state={{ returnTo: accountPath(account.id, initialAsset) }}>{t("Verification required")}</Link></Button>
  ) : verificationFailed ? (
    <>
      <span className="wallet-muted" role="status">{t("Verification status unavailable")}</span>
      <Button variant="secondary" type="button"
        onClick={() => void reread(verificationRead._tag === "Ready", verificationControls)}>{t("Try again")}</Button>
    </>
  ) : !verification ? (
    <span className="wallet-muted" role="status">{t("Checking verification status…")}</span>
  ) : !maySubmit ? (
    <span className="wallet-muted" role="status">{t("You don’t have permission to submit this operation.")}</span>
  ) : null;
  async function calculate(e: FormEvent) {
    e.preventDefault();
    if (!canPreview || busy) return;
    setBusy(true);
    setError("");
    try {
      setPreview(await intents.actions.preview({
        kind,
        amount: {
          value: amount.trim().replace(",", "."),
          currency: selected,
        },
        ...(kind === "transfer"
          ? { target: selectedTarget }
          : kind === "convert"
            ? { to: selectedTo }
            : usesInlineAddress
              ? {
                  rail: "crypto",
                  inline_destination: { network: selectedNetwork, address: address.trim(), memo: memo.trim() || null },
                }
              : { rail, destination: selectedRecipient?.id }),
      }));
    } catch (e) {
      handleActionError(e);
    } finally {
      setBusy(false);
    }
  }
  /** An operation changes the account's balances and history: read both again where shown. */
  function refreshAccount() {
    void balanceControls.refresh();
    void historyControls.refresh();
    onChanged();
  }
  async function confirm() {
    if (!maySubmit || busy) return;
    setBusy(true);
    setError("");
    try {
      const operation = await intents.actions.confirm({ intentId: preview!.id });
      if (operation) {
        setResult(operation);
        refreshAccount();
      }
    } catch (e) {
      setAttempted(true);
      handleActionError(e);
    } finally {
      setBusy(false);
    }
  }
  if (initialAsset && !preview && !result) {
    if (needsVerification) {
      return <OperationVerification
        accountId={account.id}
        asset={initialAsset}
        actionLabel={actionLabel}
        status={verificationDenied ? "not_verified" : verification?.status}
        canStart={verification?.canStart}
        linkAvailable={verification?.linkAvailable}
        onClose={onClose}
      />;
    }
    if (!verification && !verificationFailed) {
      return <p className="wallet-muted" role="status">{t("Checking verification status…")}</p>;
    }
  }
  if (result)
    return <OperationResultView accountId={account.id} family={historyFamily} initial={result}
      heading={stepHeading} onChanged={refreshAccount} />;
  const challenge = intents.result.challenge;
  if (preview && challenge?.intentId === preview.id)
    return (
      <OperationChallenge
        onCancel={() => void intents.actions.cancelChallenge({ intentId: challenge.intentId })}
        submit={async ({ code }) => {
          setResult(await intents.actions.solveChallenge({ intentId: challenge.intentId, code }));
          refreshAccount();
        }} />
    );
  const inline = preview?.command.inline_destination;
  const cryptoRecipient = inline
    ? { network: inline.network, destination: inline }
    : preview?.preview.recipient?.crypto_routing;
  if (preview)
    return (
      <div className="wallet-review">
        <OperationAccount account={account} label={kind === "deposit" ? "To account" : kind === "convert" ? "Account" : "From account"} />
        <h3 ref={stepHeading} tabIndex={-1}>{t("Review operation")}</h3>
        <dl>
          <dt>{t("Amount")}</dt>
          <dd>
            <MoneyText money={preview.command.amount} />
          </dd>
          <dt>{t("Estimated fee")}</dt>
          <dd>
            <MoneyText money={preview.preview.fee_summary.total} />
          </dd>
          {preview.preview.to_amount && (
            <>
              <dt>{t("Estimated amount received")}</dt>
              <dd>
                <MoneyText money={preview.preview.to_amount} />
              </dd>
            </>
          )}
          {kind === "transfer" && (
            <>
              <dt>{t("To account")}</dt>
              <dd>
                {
                  targetOptions.find((a) => a.id === preview.command.target)
                    ?.display_name
                }
              </dd>
            </>
          )}
          {kind === "withdraw" && (
            <>
              <dt>{t("Recipient")}</dt>
              <dd>{inline ? t("One-time address") : destinationLabel(preview.preview.recipient)}</dd>
            </>
          )}
        </dl>
        {cryptoRecipient && (
          <div className="recipient-review">
            <p>{cryptoRecipient.network}</p>
            <CopyValue value={cryptoRecipient.destination.address} />
            {cryptoRecipient.destination.memo && (
              <CopyValue value={cryptoRecipient.destination.memo} />
            )}
          </div>
        )}
        {preview.preview.recipient?.fiat_routing && (
          <DetailValues
            data={preview.preview.recipient.fiat_routing.bank_coordinates}
          />
        )}
        <p className="wallet-note">
          {t(
            "This is an estimate. The rate and fee may change at execution.",
          )}
        </p>
        {attempted && error && (
          <p className="wallet-note">
            {t(
              "The outcome is unconfirmed. Checking again retries the same operation.",
            )}
          </p>
        )}
        <ErrorMessage text={error} />
        <Actions>
          {!attempted && (
            <Button variant="secondary"
              disabled={busy}
              onClick={() => setPreview(null)}
            >
              {t("Previous")}
            </Button>
          )}
          {submissionNotice ?? (
            <Button disabled={busy} onClick={() => void confirm()}>
              {t(busy ? "Checking…" : attempted ? "Check again" : "Confirm operation")}
            </Button>
          )}
        </Actions>
      </div>
    );
  const addressBookToggle = (className?: string) => (
    <button type="button" className={cn("wallet-inline-link", className)} ref={addressBookButton}
      aria-controls={addressBookId} aria-expanded={addressBookOpen}
      onClick={() => setAddressBookOpen(!addressBookOpen)}>
      <BookUser size={16} aria-hidden="true" />
      {t("Address book")}
    </button>
  );
  const networkPicker = (networks: Network[], placeholder?: string) => {
    const options = networkOptions(networks);
    return (
      <ValidatedPicker
        label={t("Network")}
        name="network"
        value={selectedNetwork ?? ""}
        options={options.map((item) => ({
          value: item.code, label: item.display_name, keywords: item.code,
          ...(networkUsable(item) ? {} : { disabled: true, detail: unusableNetworkDetail }),
        }))}
        placeholder={t(placeholder ?? (options.length ? "Select a network" : "No networks available"))}
        onSelect={(value) => {
          if (value !== selectedNetwork) {
            setAddress("");
            setMemo("");
            setMemoOpen(false);
          }
          setNetwork(value);
        }}
        required
      />
    );
  };
  const savedNetworkField = (label: string) => (
    <ValidatedLabel>
      {t("Network")}
      <input readOnly value={label} />
    </ValidatedLabel>
  );
  return (
    <ValidatedForm className="wallet-form" onSubmit={(e) => void calculate(e)}>
      {canChooseSource ? (
        <ValidatedPicker
          label={t(kind === "convert" ? "Account" : "From account")}
          name="source"
          value={account.id}
          options={activeAccounts.map((other) => ({ ...accountOption(other), detail: accountDetail(other.id) }))}
          placeholder={t("Select an account")}
          onSelect={(id) => {
            const next = activeAccounts.find((other) => other.id === id);
            if (next && next.id !== account.id) onSourceChange?.(next);
          }}
          required
        />
      ) : (
        <OperationAccount account={account} label={kind === "convert" ? "Account" : "From account"} />
      )}
      {kind === "transfer" && targetOptions.length === 0 && (
        <p className="wallet-note" role="status">{t("You need another active account in your client workspace to transfer funds between accounts.")}</p>
      )}
      {kind === "withdraw" && rail === "fiat" && selected && destinationOptions.length === 0 && (
        <p className="wallet-note" role="status">{t("Add an active recipient for this asset in your address book.")}</p>
      )}
      {kind === "withdraw" && (
        <RailSwitch
          value={rail}
          onChange={(value) => {
            if (value === rail) return;
            // A transition keeps this form (and focus on the switch) while the other rail's recipients load.
            startTransition(() => {
              catalog.onRailChange?.(value as Rail);
              setAmount("");
              setCurrency("");
              setDestination("");
              setAddressBookOpen(false);
              resetAddress();
            });
          }}
        />
      )}
      {/* Between accounts: the destination account comes before the asset, like From → To. */}
      {kind === "transfer" && (
        <ValidatedPicker
          label={t("To account")}
          name="target"
          value={selectedTarget}
          options={targetOptions.map(other => ({ ...accountOption(other), detail: accountDetail(other.id) }))}
          placeholder={t("No accounts available")}
          onSelect={setTarget}
          disabled={!targetOptions.length}
          required
        />
      )}
      <ValidatedPicker
        label={t(kind === "convert" ? "From" : "Asset")}
        name="asset"
        value={selected}
        options={sourceAssets.map(balanceOption)}
        placeholder={t(sourceAssets.length ? "Select an asset" : "No assets available")}
        onSelect={(asset) => {
          if (asset === selected) return;
          // Keep the rail the form opened on once the customer picks an asset themselves.
          if (kind === "withdraw") catalog.onRailChange?.(rail);
          setCurrency(asset);
          setAmount("");
          setTo("");
          setDestination("");
          setAddressBookOpen(false);
          resetAddress();
        }}
        disabled={!sourceAssets.length}
        required
      />
      {currency && !selected && (
        <p className="wallet-note" role="status">
          {t("{{asset}} is unavailable for this operation.", { asset: currency })}
        </p>
      )}
      {kind === "convert" && (
        <ValidatedPicker
          label={t("To")}
          name="to"
          value={selectedTo}
          options={[...new Set(pairOptions.map((pair) => pair.target_currency))].map(balanceOption)}
          placeholder={t("No routes available")}
          onSelect={setTo}
          disabled={!pairOptions.length}
          required
        />
      )}
      {kind === "withdraw" && (
        <>
          {selectedRecipient && (
            <ValidatedLabel>
              {t("Recipient")}
              <input readOnly value={destinationLabel(selectedRecipient)} />
            </ValidatedLabel>
          )}
          {savedCrypto && (
            <>
              {withNetworks((networks) => savedNetworkField(
                networks.find((item) => item.code === savedCrypto.network)?.display_name ?? savedCrypto.network,
              ), savedNetworkField(savedCrypto.network))}
              <ValidatedLabel>
                {t("Address")}
                <input readOnly value={savedCrypto.destination.address} />
              </ValidatedLabel>
              {savedCrypto.destination.memo && (
                <ValidatedLabel>
                  {t("Memo / Tag")}
                  <input readOnly value={savedCrypto.destination.memo} />
                </ValidatedLabel>
              )}
            </>
          )}
          {savedFiat && (
            <DetailValues data={savedFiat.bank_coordinates} />
          )}
          {usesInlineAddress && (
            <>
              {withNetworks((networks) => networkPicker(networks), networkPicker([], "Loading data…"))}
              {/* The address book sits on the label row, so a long address keeps the full field width. */}
              <div className="relative min-w-0">
                <ValidatedLabel>
                  {t("Address")}
                  <input name="address" value={address} onChange={(e) => setAddress(e.target.value)}
                    autoComplete="off" spellCheck={false} data-validate="address" maxLength={256} required />
                </ValidatedLabel>
                {addressBookToggle("absolute end-0 top-0 py-0")}
              </div>
              {selectedNetwork && (memoOpen ? (
                <ValidatedLabel>
                  {t("Memo / Tag")}
                  <input name="memo" value={memo} onChange={(e) => setMemo(e.target.value)}
                    autoComplete="off" spellCheck={false} maxLength={256} />
                </ValidatedLabel>
              ) : (
                <Button variant="text" className="recipient-memo-button" type="button" onClick={() => setMemoOpen(true)}>
                  <Plus size={16} aria-hidden="true" />{t("Add memo or tag")}
                </Button>
              ))}
            </>
          )}
          <div className="withdraw-address-book" hidden={usesInlineAddress && !addressBookOpen}>
            {!usesInlineAddress && addressBookToggle()}
            {savedCrypto && (
              <button type="button" className="wallet-inline-link" onClick={() => {
                setDestination("");
                setAddressBookOpen(false);
                addressBookButton.current?.focus({ preventScroll: true });
              }}>
                {t("Use one-time address")}
              </button>
            )}
            <div id={addressBookId} hidden={!addressBookOpen}>
              {destinationOptions.length > 0 ? (
                <ul className="withdraw-recipient-list" aria-label={t("Saved recipients")}>
                  {destinationOptions.map((recipient) => (
                    <li key={recipient.id}>
                      <button type="button" aria-pressed={recipient.id === destination} onClick={() => {
                        setDestination(recipient.id);
                        setAddressBookOpen(false);
                        addressBookButton.current?.focus({ preventScroll: true });
                      }}>
                        {destinationLabel(recipient)}
                        {recipient.id === destination && <Check size={16} aria-hidden="true" />}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="wallet-muted" role="status">{t("No recipients for this asset")}</p>
              )}
            </div>
          </div>
        </>
      )}
      {/* The amount comes last: where the money goes is chosen first. */}
      <AmountField value={amount} onChange={setAmount} available={available}
        minimum={pair?.min_source_amount} maximum={pair?.max_source_amount} />
      <ErrorMessage text={error} />
      <Actions>
        {submissionNotice ?? (
          <Button
            type="submit"
            disabled={busy || !canPreview}
          >
            {t(busy ? "Checking…" : "Preview")}
          </Button>
        )}
      </Actions>
    </ValidatedForm>
  );
});

/**
 * The confirmed operation. It shows the confirmation's answer until the customer refreshes it;
 * then it shows the operation as read now. Controls, not a read, so showing the confirmation sends
 * no request of its own.
 */
const OperationResultView = observer(function OperationResultView({ accountId, family, initial, heading, onChanged }: {
  accountId: string;
  family: HistoryFamily;
  initial: OperationResult;
  heading: RefObject<HTMLHeadingElement | null>;
  onChanged: () => void;
}) {
  const args = { accountId, family, id: initial.id };
  const controls = FrondReact.useNodeControls(OperationRecord, args);
  const [checked, setChecked] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      if (checked) {
        const outcome = await controls.refresh();
        if (outcome._tag === "Failure") throw outcome.error;
      } else await controls.ensureReady();
      setChecked(true);
      onChanged();
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  }
  const view = (result: OperationResult) => (
    <OperationResultBody accountId={accountId} family={family} result={result} heading={heading}
      error={error} busy={busy} onRefresh={() => void refresh()} />
  );
  return checked ? <CheckedOperation args={args}>{view}</CheckedOperation> : view(initial);
});
const CheckedOperation = observer(function CheckedOperation({ args, children }: {
  args: { accountId: string; family: string; id: string };
  children: (result: OperationResult) => ReactNode;
}) {
  return children(FrondReact.useNode(OperationRecord, args).result);
});
function OperationResultBody({ accountId, family, result, heading, error, busy, onRefresh }: {
  accountId: string;
  family: HistoryFamily;
  result: OperationResult;
  heading: RefObject<HTMLHeadingElement | null>;
  error: string;
  busy: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="wallet-result">
      <span className="soft-icon">
        <Check size={24} />
      </span>
      <h3 ref={heading} tabIndex={-1}>{t("Operation created")}</h3>
      <p>
        {t("Operation status")}: <strong>{t(result.status)}</strong>
      </p>
      <p>
        <MoneyText money={result.principal_amount} />
      </p>
      {result.failure_reason && (
        <p>
          {t("Operation failed")}: {result.failure_reason}
        </p>
      )}
      {result.approval_ref && (
        <p>{t("Awaiting approval by an authorized reviewer.")}</p>
      )}
      <code>{result.id}</code>
      <ErrorMessage text={error} />
      <Actions align="stretch">
        <Button variant="secondary"
          disabled={busy}
          onClick={onRefresh}
        >
          <RefreshCw size={16} />
          {t("Refresh")}
        </Button>
        <Button asChild><Link {...historyLink(accountId, { family })}>
          {t("View history")}
        </Link></Button>
      </Actions>
    </div>
  );
}

function RailSwitch({
  value,
  onChange,
}: {
  value: string;
  onChange: (s: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="wallet-rail-switch"
      role="group"
      aria-label={t("Asset type")}
    >
      {[
        ["crypto", "Crypto"],
        ["fiat", "Fiat"],
      ].map(([v, label]) => (
        <button
          type="button"
          key={v}
          className={v === value ? "selected" : ""}
          aria-pressed={v === value}
          onClick={() => onChange(v)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
}
/** Network and rail codes read as words: "bitcoin" → "Bitcoin", "local_bank_transfer" → "Local bank transfer". */
function routeName(code: string) {
  if (/^[a-z]{2,5}$/.test(code) && ["sepa", "swift", "ach", "fps", "pix", "spei"].includes(code)) return code.toUpperCase();
  const words = code.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

const shortValue = (value: string) => value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;

/** One saved recipient: identity, a short address, its status and icon actions; details expand below. */
function RecipientRow({ destination: d, busy, onEdit, onChange }: {
  destination: Destination;
  busy: boolean;
  onEdit: () => void;
  onChange: (action: "enable" | "disable" | "retire") => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const crypto = d.crypto_routing;
  const fiat = d.fiat_routing;
  const asset = crypto?.asset ?? fiat?.currency ?? "";
  const name = crypto?.label || crypto?.destination.address || fiat?.beneficiary_name || "";
  const route = crypto ? `${crypto.asset} · ${routeName(crypto.network)}`
    : [fiat?.currency, fiat?.fiat_rail && routeName(fiat.fiat_rail)].filter(Boolean).join(" · ");
  const firstCoordinate = fiat && Object.values(fiat.bank_coordinates).find((value) => typeof value === "string") as string | undefined;
  const address = crypto?.destination.address ?? firstCoordinate;
  return (
    <li className={`recipient-row recipient-${d.status}`}>
      <div className="recipient-summary">
        <span className="recipient-avatar" aria-hidden="true"><AssetIcon asset={asset} size={30} /></span>
        <h3 className="recipient-identity" aria-label={destinationLabel(d)}>
          <span>{name}</span>
          <small>{route}</small>
        </h3>
        {address && <code className="recipient-address" dir="ltr" title={address}>{shortValue(address)}</code>}
        <Badge tone={d.status === "active" ? "success" : "neutral"}>{t(d.status)}</Badge>
        <div className="wallet-row-tools recipient-tools">
          <IconButton size="xs" className="max-[680px]:size-[38px]" tooltipAlign="end" label={t("Payment details")}
            aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen(!open)}>
            <ChevronDown size={16} aria-hidden="true" className="recipient-chevron" />
          </IconButton>
          {d.status !== "retired" && (
            <IconButton size="xs" className="max-[680px]:size-[38px]" tooltipAlign="end" label={t("Edit")} disabled={busy || d.status !== "disabled"}
              tooltip={t(d.status === "active" ? "Disable the recipient before editing their details." : "Edit")}
              onClick={onEdit}>
              <Pencil size={15} aria-hidden="true" />
            </IconButton>
          )}
          {d.status === "active" && (
            <IconButton size="xs" className="max-[680px]:size-[38px]" tooltipAlign="end" label={t("Disable")}
              disabled={busy} onClick={() => onChange("disable")}>
              <CirclePause size={16} aria-hidden="true" />
            </IconButton>
          )}
          {d.status === "disabled" && (
            <IconButton size="xs" className="max-[680px]:size-[38px]" tooltipAlign="end" label={t("Enable")}
              disabled={busy} onClick={() => onChange("enable")}>
              <CirclePlay size={16} aria-hidden="true" />
            </IconButton>
          )}
          {["active", "disabled"].includes(d.status) && (
            <IconButton size="xs" className="max-[680px]:size-[38px]" tooltipAlign="end" label={t("Archive")}
              disabled={busy} onClick={() => onChange("retire")}>
              <Archive size={16} aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>
      <div className="recipient-details" id={detailsId} hidden={!open}>
        {crypto ? (
          <dl className="bank-details">
            <div><dt>{t("Address")}</dt><dd><CopyValue value={crypto.destination.address} /></dd></div>
            {crypto.destination.memo && <div><dt>{t("Memo / Tag")}</dt><dd><CopyValue value={crypto.destination.memo} /></dd></div>}
          </dl>
        ) : <DetailValues data={fiat?.bank_coordinates || {}} />}
      </div>
    </li>
  );
}

function destinationLabel(d?: Destination) {
  return d?.crypto_routing
    ? `${d.crypto_routing.label || d.crypto_routing.destination.address} · ${d.crypto_routing.asset} / ${d.crypto_routing.network}`
    : d?.fiat_routing
      ? `${d.fiat_routing.beneficiary_name} · ${d.fiat_routing.currency}`
      : "";
}
function CopyValue({ value }: { value: string }) {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState<{ value: string; message: string }>();
  const message = feedback?.value === value ? feedback.message : "";
  // Render-scoped: the copy feedback clears itself after a few seconds.
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(undefined), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ value, message: "Copied" });
    } catch {
      setFeedback({ value, message: "Copy manually" });
    }
  }
  return (
    <div className="copy-value">
      <code dir="ltr">{value}</code>
      <IconButton size="lg" label={t("Copy")} onClick={copy}>
        {message === "Copied" ? <Check size={16} /> : <Copy size={16} />}
      </IconButton>
      <span className="copy-feedback" role="status">{message && t(message)}</span>
    </div>
  );
}
/** The account an operation works on: a compact card with its name and a short ID. */
/** The account an operation uses when there is nothing to choose: shaped like the account picker, without a list. */
function OperationAccount({ account, label }: { account: Account; label: string }) {
  const { t } = useTranslation();
  const labelId = useId();
  const name = account.display_name || t("Client account");
  return (
    <div className="validated-picker operation-account">
      <span id={labelId}>{t(label)}</span>
      <div className="search-select-trigger" role="group" aria-labelledby={labelId}>
        <AccountIcon accountId={account.id} />
        <span>{name}</span>
        <small className="select-detail" dir="ltr" title={account.id}>
          <span aria-hidden="true">{account.id.slice(0, 8)}</span>
          <span className="visually-hidden">{t("Client account ID")}: {account.id}</span>
        </small>
      </div>
    </div>
  );
}

function CryptoDepositAddress({ details }: {
  details: NonNullable<CryptoEndpoint["crypto_routing"]["endpoint"]>;
}) {
  const { t } = useTranslation();
  const [qr, setQr] = useState("");
  // Render-scoped: draws the shown address as a QR image locally (no request); not wallet data.
  useEffect(() => {
    let cancelled = false;
    import("qrcode")
      .then(({ default: qr }) => qr.toDataURL(details.address, { width: 256, margin: 4, errorCorrectionLevel: "M" }))
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => { if (!cancelled) setQr(""); });
    return () => { cancelled = true; };
  }, [details.address]);
  return (
    <div className="crypto-deposit-details">
      {qr && <img className="crypto-deposit-qr" src={qr} width={160} height={160} alt={t("Deposit address QR code")} />}
      <div className="crypto-deposit-address">
        <p>{t("Deposit address")}</p>
        <CopyValue value={details.address} />
        {details.memo && (
          <>
            <p>{t("Memo / Tag")}</p>
            <CopyValue value={details.memo} />
            {qr && <p className="wallet-muted">{t("The QR code contains the address only. Enter the memo or tag separately.")}</p>}
          </>
        )}
        <p className="wallet-muted">{t("Use only the specified asset and network.")}</p>
      </div>
    </div>
  );
}


type DepositProps = {
  account: Account;
  canProvision: boolean;
  canReadDeposits: boolean;
  canReadInstructions: boolean;
  canCreateInstructions: boolean;
  initialAsset: string;
};

const DepositDialog = observer(function DepositDialog({ onClose, ...deposit }: DepositProps & { onClose: () => void }) {
  const { t } = useTranslation();
  const accountId = deposit.account.id;
  // Inline reads: the dialog shell (title, icon) depends on them, outside the body's boundary.
  // The status shows "Checking…" while it is re-checked and "unavailable" when the check fails.
  const verificationRead = FrondReact.useNodeRead(CustomerVerification, Frond.Args.none);
  const access = FrondReact.useNodeRead(DepositAccess, { accountId });
  const verificationControls = FrondReact.useNodeControls(CustomerVerification, Frond.Args.none);
  const networkControls = FrondReact.useNodeControls(CryptoDepositNetworks, { accountId, view: "available" });
  const endpointControls = FrondReact.useNodeControls(FundingEndpoints, { accountId, rail: "crypto" });
  const readinessControls = FrondReact.useNodeControls(FundingReadiness, { accountId });
  const verification = verificationOf(verificationRead);
  const status: Verification["status"] | "unavailable" | null = verification.failed ? "unavailable"
    : verification.data?.status ?? null;
  const denied = access._tag === "Ready" && access.result.refused;

  function resetAccess() {
    if (access._tag === "Ready") void access.node.actions.reset();
  }
  function refreshStatus() {
    resetAccess();
    void reread(verificationRead._tag === "Ready", verificationControls);
    void networkControls.refresh();
    void endpointControls.refresh();
    void readinessControls.refresh();
  }
  function close() {
    resetAccess();
    onClose();
  }

  const customerStatus = status === "unavailable" ? null : status;
  const needsVerification = denied || (customerStatus !== null && customerStatus !== "verified");
  const displayedStatus = denied && (!customerStatus || customerStatus === "verified")
    ? "not_verified"
    : customerStatus ?? undefined;
  return (
    <WalletDialog icon={needsVerification ? <ShieldCheck size={21} /> : <ArrowDownLeft size={21} />} title={t(needsVerification ? "Verification required" : "Deposit")} onClose={close}>
      {needsVerification ? (
        <OperationVerification
          accountId={accountId}
          asset={deposit.initialAsset}
          actionLabel="Deposit"
          verificationMessage="Complete verification to get deposit details."
          status={displayedStatus}
          canStart={verification.data?.canStart === true}
          linkAvailable={verification.data?.linkAvailable === true}
          onClose={close}
          onRefresh={refreshStatus}
        />
      ) : status === null ? (
        <p className="wallet-muted" role="status">{t("Checking verification status…")}</p>
      ) : (
        <>
          {status === "unavailable" && <ErrorMessage text="Verification status unavailable" />}
          <DataBoundary>
            <Deposit {...deposit} onClose={close} />
          </DataBoundary>
        </>
      )}
    </WalletDialog>
  );
});

const Deposit = observer(function Deposit(props: DepositProps & { onClose: () => void }) {
  const [chosenRail, setRail] = useState("");
  const { account, initialAsset } = props;
  const networks = FrondReact.useNode(CryptoDepositNetworks, { accountId: account.id, view: "available" });
  // Inline read: readiness only helps pick the initial rail; the fiat form reads it for itself.
  const readiness = FrondReact.useNodeRead(FundingReadiness, { accountId: account.id });
  const prefersFiat = initialAsset &&
    (assetSection(initialAsset) === "fiat" || (readiness._tag === "Ready" &&
      readiness.node.fiatRoutes.some(({ asset, eligible }) => asset === initialAsset && eligible))) &&
    !cryptoDepositRoutes(networks.result.items).some(({ asset }) => asset === initialAsset);
  const rail = chosenRail || (prefersFiat ? "fiat" : "crypto");
  return (
    <div className="wallet-form">
      <OperationAccount account={account} label="To account" />
      <RailSwitch value={rail} onChange={setRail} />
      <DataBoundary>
        {rail === "crypto" ? <CryptoDeposit {...props} /> : <FiatDeposit {...props} />}
      </DataBoundary>
    </div>
  );
});

/** How an automatic deposit-details request is going: preparing, or failed with Try again. */
function RequestProgress({ pending, error, preparing, onRetry }: {
  pending: boolean;
  error: unknown;
  preparing: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  if (pending) return <p className="wallet-muted" role="status">{t(preparing)}</p>;
  if (error === undefined) return null;
  return (
    <>
      <ErrorMessage text={failureText(error)} />
      <Actions>
        <Button variant="text" type="button" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          {t("Try again")}
        </Button>
      </Actions>
    </>
  );
}

type EndpointRequestArgs = { accountId: string; rail: Rail; asset: string; channel: string; key: string };
/**
 * Requests deposit details for the chosen route by reading its request node (see
 * DepositEndpointRequest). Inline read: the form stays as it is while details are prepared, and a
 * failure shows below it with Try again, which retries with the same key. A refusal pending
 * verification switches the dialog to verification through DepositAccess.
 */
const EndpointRequest = observer(function EndpointRequest({ args, preparing }: {
  args: EndpointRequestArgs;
  preparing: string;
}) {
  const read = FrondReact.useNodeRead(DepositEndpointRequest, args);
  const controls = FrondReact.useNodeControls(DepositEndpointRequest, args);
  return <RequestProgress pending={read._tag !== "Ready" && read._tag !== "Error"}
    error={read._tag === "Error" ? read.error : undefined} preparing={preparing}
    onRetry={() => void controls.ensureReady().catch(ignoreGraphFailure)} />;
});

type InstructionRequestArgs = { accountId: string; asset: string; fiatRail: string; key: string };
/** Like EndpointRequest, for a route that issues pooled-account payment instructions. */
const InstructionRequest = observer(function InstructionRequest({ args }: { args: InstructionRequestArgs }) {
  const read = FrondReact.useNodeRead(DepositInstructionRequest, args);
  const controls = FrondReact.useNodeControls(DepositInstructionRequest, args);
  return <RequestProgress pending={read._tag !== "Ready" && read._tag !== "Error"}
    error={read._tag === "Error" ? read.error : undefined} preparing="Preparing deposit details…"
    onRetry={() => void controls.ensureReady().catch(ignoreGraphFailure)} />;
});

const CryptoDeposit = observer(function CryptoDeposit({
  account, canReadDeposits, canProvision, initialAsset,
}: DepositProps) {
  const { t } = useTranslation();
  const networks = FrondReact.useNode(CryptoDepositNetworks, { accountId: account.id, view: "available" });
  const endpointState = FrondReact.useNodeState(FundingEndpoints, { accountId: account.id, rail: "crypto" });
  const endpoints = endpointState.node;
  const networkControls = FrondReact.useNodeControls(CryptoDepositNetworks, { accountId: account.id, view: "available" });
  const endpointControls = FrondReact.useNodeControls(FundingEndpoints, { accountId: account.id, rail: "crypto" });
  const keyFor = useRouteKeys();
  const [asset, setAsset] = useState(initialAsset);
  const [network, setNetwork] = useState("");
  const groups = networks.groups;
  const selectedAsset = asset || groups.keys().next().value || "";
  const routes = groups.get(selectedAsset) ?? [];
  const selected = network
    ? routes.find(({ channel }) => channel === network)
    : routes.length === 1 ? routes[0] : undefined;
  const endpoint: CryptoEndpoint | undefined = selected && endpoints.cryptoEndpoint(selected.key);
  const details = endpoint?.status === "active" ? endpoint.crypto_routing.endpoint : null;
  const failure = selected && !endpoint && endpoints.result.items.find(({ crypto_routing, failure }) =>
    failure && crypto_routing?.asset === selected.asset && crypto_routing.network === selected.channel,
  )?.failure?.code;
  // Details load as soon as a route is chosen (or is the only one): reading the route's request
  // node asks for an address once; Try again retries it. The endpoint list polls a provisioning
  // address. While the list is re-read (dialog opened, status rechecked) nothing is requested yet.
  const reloading = refreshing(endpointState);
  const requested = canProvision && canReadDeposits && selected && !endpoint && !reloading ? selected : undefined;
  const provisioning = endpoint?.status === "provisioning";
  const cryptoUnavailable = groups.size === 0;

  return (
    <ValidatedForm className="wallet-form" onSubmit={(e) => e.preventDefault()}>
      <ValidatedPicker
        label={t("Asset")}
        name="asset"
        value={selectedAsset}
        options={[...groups.keys()].map((asset) => assetOption(asset))}
        placeholder={t(groups.size ? "Select an asset" : "No assets available")}
        onSelect={(value) => {
          if (value === selectedAsset) return;
          setAsset(value);
          setNetwork("");
        }}
        required
      />
      {routes.length > 0 && <ValidatedPicker
        label={t("Network")}
        name="network"
        value={selected?.channel ?? ""}
        options={routes.map(({ channel, networkLabel }) => ({ value: channel, label: networkLabel, keywords: channel }))}
        placeholder={t("Select a network")}
        onSelect={setNetwork}
        required
      />}
      {cryptoUnavailable && (
        <>
          <p className="wallet-note">{t("Crypto deposit routes are not currently available for this account.")}</p>
          <DepositAssetSection title="Supported crypto assets">
            <SupportedCryptoAssets accountId={account.id} />
          </DepositAssetSection>
        </>
      )}
      {!cryptoUnavailable && asset && !groups.has(asset) && (
        <p className="wallet-note" role="status">
          {t("{{asset}} is unavailable for this operation.", { asset })}
        </p>
      )}
      {canReadDeposits && selected && reloading && (
        <p className="wallet-muted" role="status">{t("Loading data…")}</p>
      )}
      {requested && (
        <EndpointRequest preparing="Preparing the deposit address…" args={{
          accountId: account.id, rail: "crypto", asset: requested.asset, channel: requested.channel,
          key: keyFor(requested.key),
        }} />
      )}
      {provisioning && (
        <p className="wallet-muted" role="status">{t("Preparing the deposit address…")}</p>
      )}
      {endpoint && !provisioning && !details?.address && (
        <p className="wallet-note" role="status">{t("Deposit address unavailable")}</p>
      )}
      {selected && details?.address && (
        <CryptoDepositAddress key={`${selected.key}|${details.address}|${details.memo ?? ""}`} details={details} />
      )}
      <ErrorMessage text={failure || ""} />
      {/* Details load and refresh on their own; a retry is offered only after a failure. */}
      {failure && (
        <Actions>
          <Button variant="text" type="button" onClick={() => {
            void networkControls.refresh();
            void endpointControls.refresh();
          }}>
            <RefreshCw size={15} aria-hidden="true" />
            {t("Try again")}
          </Button>
        </Actions>
      )}
    </ValidatedForm>
  );
});

const FiatDeposit = observer(function FiatDeposit({
  account,
  canProvision,
  canReadInstructions,
  canCreateInstructions,
  initialAsset,
  onClose,
}: DepositProps & { onClose: () => void }) {
  const { t } = useTranslation();
  const readiness = FrondReact.useNode(FundingReadiness, { accountId: account.id });
  const endpointState = FrondReact.useNodeState(FundingEndpoints, { accountId: account.id, rail: "fiat" });
  const instructionState = FrondReact.useNodeState(FiatDepositInstructions, { accountId: account.id });
  const endpoints = endpointState.node, instructions = instructionState.node;
  const keyFor = useRouteKeys();
  const [route, setRoute] = useState("");
  const availableFiatRoutes = readiness.fiatRoutes.filter(({ available, mode }) =>
    available && (mode === "virtual_account" || mode === "payment_reference"),
  );
  const fiatInstructions = instructions.current();
  const pooledRoutes = new Set(availableFiatRoutes
    .filter(({ mode }) => mode === "payment_reference").map(({ key }) => key));
  const hasFiatInstructions = new Set(fiatInstructions
    .map(({ fiat_routing }) => depositRouteKey(fiat_routing.asset, fiat_routing.fiat_rail)));
  const displayedEndpoints = endpoints.result.items.filter(({ fiat_routing }) =>
    !fiat_routing || !pooledRoutes.has(depositRouteKey(fiat_routing.asset, fiat_routing.fiat_rail)),
  );
  const hasFiatEndpoint = new Set(displayedEndpoints
    .filter(({ status }) => status === "active" || status === "provisioning")
    .flatMap(({ fiat_routing }) => fiat_routing ? [depositRouteKey(fiat_routing.asset, fiat_routing.fiat_rail)] : []));
  const routes = availableFiatRoutes.filter(({ key, mode }) =>
    mode === "payment_reference" ? !hasFiatInstructions.has(key) : !hasFiatEndpoint.has(key),
  );
  // Only an explicit choice (or the asset the dialog was opened for) requests details: opening
  // the dialog never creates deposit details for a route nobody asked for.
  const selected = route
    ? routes.find((candidate) => candidate.key === route)
    : initialAsset ? routes.find(({ asset }) => asset === initialAsset) : undefined;
  const isInstruction = selected?.mode === "payment_reference";
  const canSubmit = isInstruction ? canCreateInstructions && canReadInstructions : canProvision;
  // Reading the selected route's request node asks for its details once; Try again retries it.
  // While the details are re-read (dialog opened) nothing is requested yet.
  const requested = canSubmit && !refreshing(isInstruction ? instructionState : endpointState) ? selected : undefined;
  const requiresCvu = requested?.mode === "virtual_account" && requested.asset === "ARS" && requested.channel === "local_bank_transfer";
  const fiatEndpoint = requested && !isInstruction && <EndpointRequest preparing="Preparing deposit details…" args={{
    accountId: account.id, rail: "fiat", asset: requested.asset, channel: requested.channel,
    key: keyFor(requested.key),
  }} />;
  return (
    <>
      {displayedEndpoints.map((e, index) => (
        <details
          className="deposit-details"
          key={e.id}
          open={initialAsset ? e.fiat_routing?.asset === initialAsset : index === 0}
        >
          <summary>
            <strong>{e.fiat_routing?.asset} · {e.fiat_routing?.fiat_rail.replaceAll("_", " ")}</strong>
            <span className="wallet-muted">{t(e.status)}</span>
          </summary>
          {e.status === "active" && e.fiat_routing && (
            <FiatDepositValues details={e.fiat_routing} />
          )}
          {e.failure && <p>{e.failure.code}</p>}
        </details>
      ))}
      {fiatInstructions.map(({ id, fiat_routing }) => (
        <details className="deposit-details" key={id} open>
          <summary>
            <strong>{fiat_routing.asset} · {fiat_routing.fiat_rail.replaceAll("_", " ")}</strong>
          </summary>
          <FiatDepositValues details={fiat_routing} />
        </details>
      ))}
      <ValidatedForm className="wallet-form" onSubmit={(e) => e.preventDefault()}>
        {(routes.length > 0 || availableFiatRoutes.length === 0) && (
          <ValidatedPicker
            label={t("Deposit details")}
            name="route"
            value={selected?.key ?? ""}
            options={routes.map(({ asset, key, label }) => assetOption(asset, key, label))}
            placeholder={t(routes.length ? "Choose a deposit route" : "No routes available")}
            onSelect={setRoute}
            disabled={!routes.length}
            required
          />
        )}
        {requested && (isInstruction ? (
          <InstructionRequest args={{
            accountId: account.id, asset: requested.asset, fiatRail: requested.channel, key: keyFor(requested.key),
          }} />
        ) : requiresCvu ? (
          <DataBoundary>
            <AgreementsGate scope="cvu" onExit={onClose}>{fiatEndpoint}</AgreementsGate>
          </DataBoundary>
        ) : fiatEndpoint)}
        {availableFiatRoutes.length === 0 && (
          <DepositAssetList
            title="Fiat deposit assets"
            assets={readiness.fiatRoutes.filter(({ eligible }) => eligible).map(({ asset }) => asset)}
            unavailable="Bank deposits are not yet available for this account."
            showUnavailable={!readiness.fiatRoutes.some(({ available, mode }) => available && mode)}
          />
        )}
      </ValidatedForm>
    </>
  );
});

function OperationVerification({
  accountId, asset, actionLabel, status, canStart, linkAvailable, onClose, onRefresh,
  verificationMessage = "Complete verification to continue.",
}: {
  accountId: string;
  asset: string;
  actionLabel: string;
  status?: Verification["status"];
  canStart?: boolean;
  linkAvailable?: boolean;
  onClose: () => void;
  onRefresh?: () => void;
  verificationMessage?: string;
}) {
  const { t } = useTranslation();
  const pendingReview = status === "submitted" || status === "in_review";
  const message = pendingReview
    ? "You can continue once your verification is complete."
    : linkAvailable || canStart
      ? verificationMessage
      : "Ask your administrator for a verification link.";
  useDialogAppearance({ tone: "brand", size: "narrow" });
  return (
    <>
      <div className="operation-verification">
        <div className="operation-verification-heading">
          <h3>{asset ? t("{{action}} · {{asset}}", { action: t(actionLabel), asset }) : t(actionLabel)}</h3>
          <VerificationStatus loading={false} status={status} />
        </div>
        <p>{t(message)}</p>
      </div>
      <div className="verification-dialog-actions">
        <Button asChild className="w-full"><Link to="/profile/verification" state={{ returnTo: accountPath(accountId, asset) }} onClick={onClose}>
          {t(pendingReview || (!linkAvailable && !canStart)
            ? "View verification status"
            : linkAvailable ? "Continue verification" : "Start verification")}
          <ArrowRight size={16} aria-hidden="true" />
        </Link></Button>
        {onRefresh && <Button variant="text" type="button" className="min-h-10" onClick={onRefresh}>
          <RefreshCw size={15} aria-hidden="true" />{t("Refresh status")}
        </Button>}
      </div>
    </>
  );
}

function FiatDepositValues({ details }: { details: FiatDepositDetails }) {
  const { t } = useTranslation();
  return (
    <>
      {details.beneficiary_name && <p>{t("Recipient")}: {details.beneficiary_name}</p>}
      {details.bank_details && <DetailValues data={details.bank_details} />}
      {details.reference && (
        <>
          <p>{t("Payment reference")}</p>
          <CopyValue value={details.reference} />
        </>
      )}
    </>
  );
}
const bankLabels: Record<string, string> = {
  provider_payment_reference: "Payment reference",
  account_holder_address: "Account holder address",
  correspondent_bank: "Correspondent bank",
  name: "Name",
  address: "Address",
  required: "Required",
  account_holder_name: "Account holder",
  bank_name: "Bank",
  country: "Bank country (ISO)",
  bic: "BIC / SWIFT",
  iban: "IBAN",
  account_number: "Account number",
  routing_codes: "Routing codes",
  type: "Routing code type",
  value: "Routing code",
  bank_address: "Bank address",
  lines: "Address",
  city: "City",
  region: "Region",
  postal_code: "Postal code",
  account_type: "Account type",
  scheme: "Bank details format",
  reference: "Payment reference",
};
function DetailValues({ data }: { data: Record<string, unknown> }) {
  const { t } = useTranslation();
  return (
    <dl className="bank-details">
      {Object.entries(data)
        .filter(([, v]) => v !== null && v !== undefined)
        .map(([k, v]) => (
          <div key={k}>
            <dt>
              {t(
                bankLabels[k] ||
                  (/^\d+$/.test(k) ? "Routing code" : k.replaceAll("_", " ")),
              )}
            </dt>
            <dd>
              {typeof v === "string" ? (
                <CopyValue
                  value={
                    k === "scheme"
                      ? v === "iban"
                        ? "IBAN"
                        : t("Account number")
                      : v
                  }
                />
              ) : Array.isArray(v) ? (
                v.every((item) => typeof item === "string") ? (
                  <CopyValue value={v.join(", ")} />
                ) : (
                  v.map((item, index) => (
                    <DetailValues
                      key={index}
                      data={item as Record<string, unknown>}
                    />
                  ))
                )
              ) : typeof v === "object" ? (
                <DetailValues data={v as Record<string, unknown>} />
              ) : typeof v === "boolean" ? (
                t(v ? "Yes" : "No")
              ) : (
                String(v)
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}

const addressBookRoute = getRouteApi("/address-book");
function BookHeading({ action }: { action?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="page-heading">
      <div>
        <h1>{t("Address book")}</h1>
      </div>
      {action}
    </div>
  );
}
export function AddressBook(_props: { /** No longer used: actions read the session's token themselves. */ csrf?: string }) {
  const { t } = useTranslation();
  return (
    <DataBoundary
      fallback={<><BookHeading /><p className="book-message" role="status">{t("Loading…")}</p></>}
      failure={({ error, retry }) => (
        <>
          <BookHeading />
          <ErrorMessage text={failureText(error)} />
          <Button variant="secondary" className="book-retry" onClick={retry}>{t("Try again")}</Button>
        </>
      )}
    >
      <AddressBookAccounts />
    </DataBoundary>
  );
}
const AddressBookAccounts = observer(function AddressBookAccounts() {
  const accounts = FrondReact.useNode(ClientAccounts, Frond.Args.none);
  const scope = addressBookRoute.useSearch();
  const rail: Rail = scope.rail ?? "crypto";
  const selected = (scope.account ? accounts.accounts.find((item) => item.id === scope.account) : accounts.accounts[0])?.id ?? "";
  return selected
    ? <AccountRecipients accounts={accounts.accounts} accountId={selected} rail={rail} />
    : <RecipientDirectory accounts={accounts.accounts} selected="" rail={rail} recipients={null} />;
});
const AccountRecipients = observer(function AccountRecipients({ accounts, accountId, rail }: {
  accounts: Account[];
  accountId: string;
  rail: Rail;
}) {
  // Inline read: the page keeps its toolbar while one account's recipients load or fail, and
  // shows "Loading…" or Try again in the list, as before.
  const read = FrondReact.useNodeRead(WithdrawalDestinations, { accountId, rail });
  const controls = FrondReact.useNodeControls(WithdrawalDestinations, { accountId, rail });
  return <RecipientDirectory accounts={accounts} selected={accountId} rail={rail} recipients={{
    destinations: read._tag === "Ready" ? read.node : undefined,
    error: read._tag === "Error" ? failureText(read.error) : "",
    retry: () => void controls.ensureReady().catch(ignoreGraphFailure),
  }} />;
});
const RecipientDirectory = observer(function RecipientDirectory({ accounts, selected, rail, recipients }: {
  accounts: Account[];
  selected: string;
  rail: Rail;
  /** Null without an account; `destinations` stays undefined while they load or after a failure. */
  recipients: {
    destinations: InstanceType<typeof WithdrawalDestinations> | undefined;
    error: string;
    retry: () => void;
  } | null;
}) {
  const { t } = useTranslation();
  const scope = addressBookRoute.useSearch();
  const navigate = addressBookRoute.useNavigate();
  const assetFilter = scope.asset ?? "";
  const assetLabelId = useId();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<Destination | null>(null),
    [pendingChange, setPendingChange] = useState<{
      destination: Destination; action: "enable" | "disable" | "retire";
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  // Another account or rail starts with a clean list: reset local state while rendering, not in an effect.
  const scopeKey = `${selected}|${rail}`;
  const [shownScope, setShownScope] = useState(scopeKey);
  if (shownScope !== scopeKey) {
    setShownScope(scopeKey);
    setSearch("");
    setAdding(false);
    setEditing(null);
    setPendingChange(null);
    setError("");
  }
  const destinations = recipients?.destinations;
  const loading = recipients !== null && !destinations && !recipients.error;
  const loadError = recipients?.error ?? "";
  function changeScope(key: "account" | "rail" | "asset", value: string) {
    const next = { ...scope, [key]: value || undefined } as typeof scope;
    // Another account or rail has its own assets: start from all of them.
    if (key !== "asset") next.asset = undefined;
    if (stringifySearch(next) !== stringifySearch(scope)) void navigate({ search: next, resetScroll: false });
  }
  async function change() {
    if (!pendingChange || busy || !destinations) return;
    const { destination, action } = pendingChange;
    setPendingChange(null);
    setBusy(true);
    setError("");
    try {
      await destinations.actions.change({ id: destination.id, action, key: crypto.randomUUID() });
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  }
  const entries = destinations?.result.items ?? [];
  const term = search.trim().toLocaleLowerCase();
  const entryAsset = (d: Destination) => d.crypto_routing?.asset ?? d.fiat_routing?.currency ?? "";
  const assetOptions = [
    { value: "", label: t("All assets") },
    ...[...new Set([...entries.map(entryAsset), assetFilter])].filter(Boolean).sort().map((code) => assetOption(code)),
  ];
  const matches = entries.filter((d) => (!assetFilter || entryAsset(d) === assetFilter) &&
    [destinationLabel(d), d.crypto_routing?.destination.address, d.fiat_routing?.fiat_rail]
      .some((field) => field?.toLocaleLowerCase().includes(term)));
  const addRecipient = (size?: "page") => (
    <Button size={size} type="button" disabled={!selected} onClick={() => { setEditing(null); setAdding(true); }}>
      <Plus size={17} aria-hidden="true" />{t("Add recipient")}
    </Button>
  );
  return (
    <>
      <BookHeading action={entries.length > 0 && addRecipient("page")} />
      <Panel asChild className="recipient-directory"><section aria-label={t("Recipients")}>
      <div className="wallet-book-toolbar">
        {/* Crypto recipients belong to the customer and are the same for every account; bank recipients
            belong to one account. The account is chosen only for bank recipients, and only among several. */}
        {rail === "fiat" && accounts.length > 1 && <AccountPicker
          addressBook
          accounts={accounts}
          selected={selected}
          loading={false}
          onSelect={(id) => changeScope("account", id)}
        />}
        <div className="address-asset-filter">
          <span id={assetLabelId}>{t("Asset")}</span>
          <SearchSelect label={t("Asset")} labelledBy={assetLabelId} includeValueInLabel
            options={assetOptions} value={assetFilter} placeholder={t("All assets")}
            onSelect={(value) => changeScope("asset", value)} disabled={!entries.length}
            searchLabel={t("Search assets")} searchPlaceholder={t("Search assets")} />
        </div>
        <RailSwitch value={rail} onChange={(value) => changeScope("rail", value)} />
      </div>
      <ErrorMessage text={error || loadError} />
      {loading ? (
        <p className="book-message" role="status">{t("Loading…")}</p>
      ) : loadError ? (
        <Button variant="secondary" className="book-retry" onClick={recipients?.retry}>{t("Try again")}</Button>
      ) : !entries.length ? (
        <div className="wallet-book-empty">
          <span className="book-empty-icon" aria-hidden="true"><BookUser size={30} strokeWidth={1.5} /></span>
          <h2>{t(selected ? "No recipients yet" : accounts.length ? "Select an available account" : "No accounts yet")}</h2>
          {selected && <><p>{t("Save recipient details to use them for withdrawals.")}</p>{addRecipient()}</>}
        </div>
      ) : (
        <>
        <div className="book-list-heading">
          <h2>{t("Recipients")} <span>{entries.length}</span></h2>
          <div className="search-field">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label={t("Search recipients")} placeholder={t("Search recipients")}
              value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </div>
        {!matches.length && <p className="book-message" role="status">{t("No matching recipients")}</p>}
        {matches.length > 0 && (
          <ul className="recipient-list">
            {matches.map((d) => (
              <RecipientRow key={d.id} destination={d} busy={busy}
                onEdit={() => { setEditing(d); setAdding(true); }}
                onChange={(action) => setPendingChange({ destination: d, action })} />
            ))}
          </ul>
        )}
        </>
      )}
      </section></Panel>
      {pendingChange && (
        <ConfirmChange title={t({ enable: "Enable recipient?", disable: "Disable recipient?", retire: "Archive recipient?" }[pendingChange.action])}
          icon={<BookUser size={21} />}
          actionLabel={t({ enable: "Enable", disable: "Disable", retire: "Archive" }[pendingChange.action])}
          onClose={() => setPendingChange(null)} onConfirm={() => void change()}>
          <strong>{destinationLabel(pendingChange.destination)}</strong>
        </ConfirmChange>
      )}
      {adding && selected && (
        <WalletDialog
          icon={<BookUser size={21} />}
          title={t(editing ? "Edit recipient" : "Add recipient")}
          onClose={() => setAdding(false)}
        >
          <DataBoundary>
            {rail === "crypto" ? (
              <CryptoDestinationForm initial={editing} account={selected} onSaved={() => setAdding(false)} />
            ) : (
              <FiatDestinationForm initial={editing} account={selected} onSaved={() => setAdding(false)} />
            )}
          </DataBoundary>
        </WalletDialog>
      )}
    </>
  );
});

type DestinationFormProps = {
  account: string;
  onSaved: () => void;
  initial?: Destination | null;
};
/** A crypto recipient picks from the network catalog. */
const CryptoDestinationForm = observer(function CryptoDestinationForm(props: DestinationFormProps) {
  const networks = FrondReact.useNode(NetworkCatalog, Frond.Args.none);
  return <DestinationForm {...props} rail="crypto" networks={networks.result.items} payoutMethods={[]} />;
});
/** A fiat recipient picks from the account's payout methods. */
const FiatDestinationForm = observer(function FiatDestinationForm(props: DestinationFormProps) {
  const methods = FrondReact.useNode(FiatPayoutMethods, { accountId: props.account });
  return <DestinationForm {...props} rail="fiat" networks={[]} payoutMethods={methods.result.items} />;
});

const DestinationForm = observer(function DestinationForm({
  account,
  rail,
  onSaved,
  initial,
  networks,
  payoutMethods,
}: DestinationFormProps & {
  rail: Rail;
  networks: Network[];
  payoutMethods: FiatPayoutMethod[];
}) {
  const { t } = useTranslation();
  const destinations = FrondReact.useNode(WithdrawalDestinations, { accountId: account, rail });
  const [f, setF] = useState<Record<string, string>>(
      (): Record<string, string> => {
        const c = initial?.crypto_routing,
          b = initial?.fiat_routing;
        return c
          ? {
              asset: c.asset,
              network: c.network,
              address: c.destination.address,
              memo: c.destination.memo || "",
              label: c.label || "",
            }
          : b
            ? {
                scheme: String(b.bank_coordinates.scheme),
                currency: b.currency,
                fiat_rail: b.fiat_rail,
                name: b.beneficiary_name,
                reference: b.reference_hint || "",
                country: String(b.bank_coordinates.country ?? ""),
                bank: String(b.bank_coordinates.bank_name || ""),
                bic: String(b.bank_coordinates.bic || ""),
                iban: String(b.bank_coordinates.iban || ""),
                number: String(b.bank_coordinates.account_number || ""),
                routingType: String(
                  (
                    b.bank_coordinates.routing_codes as
                      { type: string }[] | undefined
                  )?.[0]?.type || "",
                ),
                routingValue: String(
                  (
                    b.bank_coordinates.routing_codes as
                      { value: string }[] | undefined
                  )?.[0]?.value || "",
                ),
                accountType: String(b.bank_coordinates.account_type || ""),
              }
            : {};
      },
    ),
    [memoOpen, setMemoOpen] = useState(Boolean(initial?.crypto_routing?.destination.memo)),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    key = useRef(crypto.randomUUID());
  const savedCrypto = initial?.crypto_routing;
  const networkGroups = groupCryptoRoutes(networks);
  const assetOptions = [...new Set([
    ...networkGroups.keys(),
    ...(savedCrypto ? [savedCrypto.asset] : []),
  ])].sort();
  const networkOptions = (networkGroups.get(f.asset) ?? []).map(({ channel, networkLabel }) => (
    { value: channel, label: networkLabel, keywords: channel }
  ));
  if (savedCrypto && savedCrypto.asset === f.asset && !networkOptions.some(({ value }) => value === savedCrypto.network)) {
    networkOptions.push({ value: savedCrypto.network, label: savedCrypto.network, keywords: savedCrypto.network });
  }
  const selectedNetwork = networkOptions.find(({ value }) => value === f.network);
  const savedFiat = initial?.fiat_routing;
  const fiatCurrencies = [...new Set([
    ...payoutMethods.flatMap((method) => method.currencies),
    ...(savedFiat ? [savedFiat.currency] : []),
  ])].sort();
  const fiatRails = new Map(
    payoutMethods.filter((method) => method.currencies.includes(f.currency))
      .map((method) => [method.rail, method.display_name]),
  );
  if (savedFiat && savedFiat.currency === f.currency && !fiatRails.has(savedFiat.fiat_rail)) {
    fiatRails.set(savedFiat.fiat_rail, savedFiat.fiat_rail.replaceAll("_", " "));
  }
  const selectedFiatRail = f.fiat_rail || (fiatRails.size === 1 ? fiatRails.keys().next().value : "") || "";
  const savedFiatRoute = savedFiat && savedFiat.currency === f.currency && savedFiat.fiat_rail === selectedFiatRail
    ? savedFiat : undefined;
  const isArgentineTransfer = f.currency === "ARS" && selectedFiatRail === "local_bank_transfer";
  const localScheme = selectedFiatRail === "faster_payments" || selectedFiatRail === "fedwire" || isArgentineTransfer;
  const schemes = selectedFiatRail === "sepa_credit_transfer" ? ["iban"]
    : localScheme ? ["local_account"] : ["iban", "local_account"];
  const savedScheme = savedFiatRoute?.bank_coordinates.scheme;
  if (typeof savedScheme === "string" && !schemes.includes(savedScheme)) schemes.push(savedScheme);
  const scheme = f.scheme || (schemes.length === 1 ? schemes[0] : "");
  const routingRule = selectedFiatRail === "faster_payments" ? { type: "sort_code", label: "Sort code" }
    : selectedFiatRail === "fedwire" ? { type: "aba", label: "ABA routing number" } : undefined;
  const savedRouting = savedFiatRoute?.bank_coordinates.routing_codes as { type: string; value: string }[] | undefined;
  const useArgentineAccountId = isArgentineTransfer && (
    !savedFiatRoute || (["cbu", "cvu"].includes(savedRouting?.[0]?.type ?? "") &&
      savedRouting?.[0]?.value === savedFiatRoute.bank_coordinates.account_number)
  );
  const isIban = scheme === "iban";
  const showAccountType = selectedFiatRail === "fedwire" || (!routingRule && !isArgentineTransfer) ||
    Boolean(savedFiatRoute?.bank_coordinates.account_type);
  const showBic = isIban || selectedFiatRail === "swift" || Boolean(savedFiatRoute?.bank_coordinates.bic);
  const routingValue = useArgentineAccountId ? f.number : f.routingValue;
  const routingType = routingRule && (!savedFiatRoute || !savedRouting?.length)
    ? routingRule.type : f.routingType;
  const set = (name: string, value: string) => {
    setF((v) => ({ ...v, [name]: value }));
    key.current = crypto.randomUUID();
  };
  function selectCryptoRoute(asset: string, network: string) {
    if (asset === f.asset && network === f.network) return;
    setF((value) => ({ ...value, asset, network, memo: "", address: value.network ? "" : value.address ?? "" }));
    setMemoOpen(false);
    key.current = crypto.randomUUID();
  }
  function selectFiatRoute(currency: string, fiat_rail: string) {
    if (currency === f.currency && fiat_rail === selectedFiatRail) return;
    setF(({ name, reference, country }) => ({ name, reference, country, currency, fiat_rail }));
    key.current = crypto.randomUUID();
  }
  const field = (name: string, label: string, required = true) => (
    <ValidatedLabel>
      {t(label)}
      <input
        name={name}
        data-validate={
          (
            {
              iban: "iban",
              bic: "bic",
              address: "address",
              routingValue: routingRule && routingType === routingRule.type ? "" : "routing",
            } as Record<string, string>
          )[name]
        }
        value={f[name] || ""}
        required={required}
        maxLength={
          (
            {
              label: 120,
              name: 140,
              reference: 140,
              bank: 140,
              bic: 11,
              iban: 42,
              number: 64,
              routingType: 32,
              routingValue: 64,
            } as Record<string, number>
          )[name] || 256
        }
        onChange={(e) => set(name, e.target.value)}
      />
    </ValidatedLabel>
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || (rail === "crypto"
      ? !selectedNetwork
      : !fiatRails.has(selectedFiatRail) || !schemes.includes(scheme) || !f.country)) return;
    setBusy(true);
    setError("");
    try {
      const body =
        rail === "crypto"
          ? {
              rail_class: "crypto",
              crypto_routing: {
                asset: f.asset,
                network: f.network,
                destination: {
                  address: f.address.trim(),
                  memo: memoOpen ? f.memo?.trim() || null : null,
                },
                label: f.label || null,
              },
            }
          : {
              rail_class: "fiat",
              fiat_routing: {
                fiat_rail: selectedFiatRail,
                method: "bank_transfer",
                currency: f.currency,
                beneficiary_name: f.name,
                reference_hint: f.reference || null,
                bank_coordinates: {
                  ...(savedFiatRoute?.bank_coordinates.bank_address
                    ? {
                        bank_address:
                          savedFiatRoute.bank_coordinates.bank_address,
                      }
                    : {}),
                  scheme,
                  account_holder_name: f.name,
                  bank_name: f.bank || null,
                  bic: showBic ? f.bic?.trim().toUpperCase() || null : null,
                  country: f.country,
                  ...(isIban
                    ? { iban: f.iban.replace(/\s/g, "").toUpperCase() }
                    : {
                        account_number: f.number,
                        account_type: f.accountType || null,
                        routing_codes: [
                          ...(routingValue ? [{ type: routingType, value: routingValue.trim() }] : []),
                          ...(savedRouting?.slice(1) ?? []),
                        ],
                      }),
                },
              },
            };
      await destinations.actions.save({ body, key: key.current, id: initial?.id });
      onSaved();
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ValidatedForm className="wallet-form" onSubmit={(e) => void submit(e)}>
      {rail === "crypto" ? (
        <>
          {field("label", "Name", false)}
          <ValidatedPicker
            label={t("Asset")}
            name="asset"
            value={f.asset ?? ""}
            options={assetOptions.map((asset) => assetOption(asset))}
            placeholder={t(assetOptions.length ? "Select an asset" : "No assets available")}
            onSelect={(asset) => {
              if (asset !== f.asset) selectCryptoRoute(asset, "");
            }}
            required
          />
          <ValidatedPicker
            label={t("Network")}
            name="network"
            value={f.network || ""}
            options={networkOptions}
            placeholder={t(f.asset ? "Select a network" : "Select an asset first")}
            onSelect={(network) => selectCryptoRoute(f.asset, network)}
            disabled={!f.asset}
            required
          />
          {field("address", "Address")}
          {selectedNetwork && (
            memoOpen ? field("memo", "Memo / Tag", false) : (
              <Button variant="text" className="recipient-memo-button" type="button" onClick={() => setMemoOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                {t("Add memo or tag")}
              </Button>
            )
          )}
          <p className="wallet-note">
            {t(
              "Check the address and network. A transfer to the wrong address cannot be reversed.",
            )}
          </p>
        </>
      ) : (
        <>
          {field("name", "Recipient")}
          <div className="wallet-fields-row">
            <ValidatedPicker
              label={t("Currency")}
              name="currency"
              value={f.currency || ""}
              options={fiatCurrencies.map((currency) => assetOption(currency))}
              placeholder={t(fiatCurrencies.length ? "Select a currency" : "No currencies available")}
              onSelect={(currency) => {
                if (currency !== f.currency) selectFiatRoute(currency, "");
              }}
              required
            />
            <CountryPicker label={t("Bank country")} value={f.country || ""} onSelect={(country) => set("country", country)} />
          </div>
          {f.currency && <ValidatedPicker
            label={t("Payment rail")}
            name="fiat_rail"
            value={selectedFiatRail}
            options={[...fiatRails].map(([value, label]) => ({ value, label, keywords: value }))}
            placeholder={t("Select a payment rail")}
            onSelect={(value) => selectFiatRoute(f.currency, value)}
            required
          />}
          {selectedFiatRail && schemes.length > 1 && <ValidatedPicker
            label={t("Bank details format")}
            name="scheme"
            value={scheme}
            options={schemes.map((value) => ({ value, label: t(value === "iban" ? "IBAN" : "Account number") }))}
            placeholder={t("Bank details format")}
            onSelect={(value) => set("scheme", value)}
            required
          />}
          {selectedFiatRail && scheme && <>
            {isIban ? field("iban", "IBAN") : (
            <>
              {useArgentineAccountId && <ValidatedPicker
                label={t("Routing code type")}
                name="argentineRoutingType"
                value={f.routingType || ""}
                options={[{ value: "cbu", label: "CBU" }, { value: "cvu", label: "CVU" }]}
                placeholder={t("Select CBU or CVU")}
                onSelect={(value) => set("routingType", value)}
                required
              />}
              {field("number", useArgentineAccountId ? routingType?.toUpperCase() || "CBU / CVU" : "Account number")}
              {showAccountType && <ValidatedPicker
                label={t("Account type")}
                name="accountType"
                value={f.accountType || ""}
                options={[
                  { value: "", label: "—" },
                  { value: "checking", label: t("Checking") },
                  { value: "savings", label: t("Savings") },
                ]}
                placeholder="—"
                onSelect={(value) => set("accountType", value)}
              />}
              {!useArgentineAccountId && (routingRule && routingType === routingRule.type
                ? field("routingValue", routingRule.label, !savedFiatRoute)
                : <>
                  {field("routingType", "Routing code type", false)}
                  {field("routingValue", "Routing code", false)}
                </>)}
            </>
            )}
            {field("bank", "Bank", false)}
            {showBic && field("bic", "BIC / SWIFT", false)}
          </>}
          {field("reference", "Payment reference", false)}
        </>
      )}
      <ErrorMessage text={error} />
      <Actions>
        <Button disabled={busy || (rail === "crypto" ? !assetOptions.length : !fiatCurrencies.length)}>
          {busy ? t("Checking…") : t("Save")}
        </Button>
      </Actions>
    </ValidatedForm>
  );
});


export const OperationDetails = observer(function OperationDetails({
  account,
  family,
  id,
  onClose,
  onChanged,
}: {
  account: string;
  family: string;
  id: string;
  /** No longer used: actions read the session's token themselves. */
  csrf?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const args = { accountId: account, family, id };
  const controls = FrondReact.useNodeControls(OperationRecord, args);
  const { Icon, label } = transactionType(family);
  function close() {
    onClose();
    // Each opening shows the operation as it is then: let the next one read it again.
    void controls.releaseResources("operation details closed");
  }
  const refreshButton = (disabled: boolean, onClick?: () => void) => (
    <Button variant="secondary" disabled={disabled} onClick={onClick}>
      <RefreshCw size={16} />
      {t("Refresh")}
    </Button>
  );
  return (
    <WalletDialog icon={<Icon size={21} />} title={t(label)} onClose={close}>
      <DataBoundary
        fallback={(
          <div className="wallet-review">
            <p className="receipt-loading" role="status">{t("Loading…")}</p>
            <Actions>{refreshButton(true)}</Actions>
          </div>
        )}
        failure={({ error, retry }) => (
          <div className="wallet-review">
            <ErrorMessage text={failureText(error)} />
            <Actions>{refreshButton(false, retry)}</Actions>
          </div>
        )}
      >
        <OperationReceipt args={args} onChanged={onChanged} refreshButton={refreshButton} />
      </DataBoundary>
    </WalletDialog>
  );
});

const OperationReceipt = observer(function OperationReceipt({ args, onChanged, refreshButton }: {
  args: { accountId: string; family: string; id: string };
  onChanged: () => void;
  refreshButton: (disabled: boolean, onClick?: () => void) => ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const operation = FrondReact.useNode(OperationRecord, args);
  const balanceControls = FrondReact.useNodeControls(AccountBalances, { accountId: args.accountId });
  const historyControls = FrondReact.useNodeControls(AccountHistory, { accountId: args.accountId, family: args.family });
  const op = operation.result;
  const [busy, setBusy] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [error, setError] = useState("");
  const cancelKey = useRef(crypto.randomUUID());
  const [confirmCancel, setConfirmCancel] = useState(false);
  async function cancel() {
    if (busy || !confirmCancel) return;
    setConfirmCancel(false);
    setBusy(true);
    setError("");
    try {
      await operation.actions.cancel({ key: cancelKey.current });
      // A cancellation releases held funds and changes the history row: read both again where shown.
      void balanceControls.refresh();
      void historyControls.refresh();
      onChanged();
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      await operation.actions.reload();
    } catch (e) {
      setError(failureText(e));
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <>
      {confirmCancel && (
        <ConfirmChange title={t("Cancel this operation?")} actionLabel={t("Cancel operation")}
          icon={<ReceiptText size={21} />} onClose={() => setConfirmCancel(false)} onConfirm={() => void cancel()}>
          <strong><MoneyText money={op.principal_amount} /></strong>
          <p className="wallet-muted">{args.id}</p>
        </ConfirmChange>
      )}
      <div className="wallet-review">
        {refreshing ? (
          <p className="receipt-loading" role="status">{t("Loading…")}</p>
        ) : (
          <>
            <div className="receipt-summary">
              <span>{t("Amount")}</span>
              <strong><MoneyText money={op.principal_amount} /></strong>
              <TransactionStatus status={op.status} />
            </div>
            <dl className="receipt-details">
              {op.created_at && Number.isFinite(Date.parse(op.created_at)) && <>
                <dt>{t("Date")}</dt>
                <dd><time dateTime={op.created_at}>{new Date(op.created_at).toLocaleString(i18n.language,
                  { dateStyle: "medium", timeStyle: "short" })}</time></dd>
              </>}
              {op.fee_summary && (
                <>
                  <dt>{t("Fee")}</dt>
                  <dd>
                    <MoneyText money={op.fee_summary.total} />
                  </dd>
                </>
              )}
              {op.target_amount && (
                <>
                  <dt>{t("Receive")}</dt>
                  <dd>
                    <MoneyText money={op.target_amount} />
                  </dd>
                </>
              )}
              <dt className="receipt-id-label">{t("Transaction ID")}</dt>
              <dd className="receipt-id"><CopyValue value={args.id} /></dd>
            </dl>
            {op.failure_reason && (
              <p className="wallet-error">
                {t("Operation failed")}: {op.failure_reason}
              </p>
            )}
            {op.approval_ref && (
              <p className="wallet-note">
                {t("Awaiting approval by an authorized reviewer.")}
              </p>
            )}
          </>
        )}
        <ErrorMessage text={error} />
        <Actions>
          {operation.cancellable && (
            <Button variant="secondary"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
            >
              {t("Cancel operation")}
            </Button>
          )}
          {refreshButton(refreshing, () => void refresh())}
        </Actions>
      </div>
    </>
  );
});
