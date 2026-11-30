import { useTranslation } from "react-i18next";
import { ignoreGraphFailure } from "./reporting";
import i18n from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getRouteApi, Link, Navigate, Outlet, useLocation, useNavigate, useRouterState, type NavigateOptions,
} from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookUser,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleUserRound,
  Menu,
  X,
  FileClock,
  FlaskConical,
  LayoutGrid,
  LockKeyhole,
  Plug,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import {
  exactAmount,
  type Account,
  type Balance,
  type Network,
  type Operation,
  type Page,
  type Pair,
} from "./api";
import { SessionNode } from "./data/session";
import { AgreementsGate } from "./AgreementsGate";
import { DataBoundary, Failure, failureText, Loading } from "./data/DataBoundary";
import { reread } from "./data/controls";
import {
  AccountBalances, AccountHistory, ClientAccount, ClientAccounts, CustomerVerification, NetworkCatalog, PairCatalog,
  WalletCapabilities,
} from "./data/wallet";
import { AccountHistoryPage, CombinedHistory } from "./data/history";
import "./App.css";
import "./auth.css";
import "./product.css";
import { LanguagePicker } from "./LanguagePicker";
import { WalletActions, OperationDetails } from "./WalletActions";
import { DisplayValuation, pricedAssets, useDisplayCurrency, useDisplayPrices } from "./DisplayValuation";
import { decimalUnits } from "../../shared/validation";
import { TransactionStatus, statusLabels, transactionType } from "./TransactionPresentation";
import { AccountPicker, allAccounts } from "./AccountPicker";
import { AccountWallets } from "./AccountWallets";
import { AssetIcon } from "./AssetIcon";
import { PriceChart } from "./PriceChart";
import { AccountIcon } from "./AccountIcon";
import { assetEvents } from "./assetEvents";
import { notifyError } from "./notifications";
import { VerificationStatus, type Verification } from "./VerificationStatus";
import { CreateAccountForm } from "./forms/CreateAccountForm";
import { SignInForm } from "./forms/SignInForm";
import { SignUpForm } from "./forms/SignUpForm";
import { VerifySignInForm } from "./forms/VerifySignInForm";
import {
  AccountsPortfolio, CryptoAssets, OverviewDashboard, PortfolioValuation, type AccountBalanceRow, type Valuation,
} from "./OverviewDashboard";
import { assetSections } from "./assetCatalog";
import { familyLabels, historyLink, historySearchSchema, stringifySearch, walletReturnPath } from "./walletNavigation";
import { AppliedHistoryFilters, type TransactionFilters } from "./HistoryFilters";
import { HistoryFiltersForm } from "./forms/HistoryFiltersForm";
import { Button } from "./ui/button";
import { Panel, panelClass } from "./ui/panel";
import { IconButton } from "./ui/icon-button";
import { Callout, CalloutAction } from "./ui/callout";
import { accountStatusTone, Badge } from "./ui/badge";
import { cn } from "./ui/cn";
// TanStack's <Navigate> navigates again whenever it renders with new props, and the current screen keeps rendering
// while the router loads the destination, which loops. A Redirect navigates once, with the props it first rendered.
export const Redirect = function Redirect(props: NavigateOptions): null {
  const navigate = useNavigate();
  const [options] = useState(props);
  const done = useRef(false);
  useLayoutEffect(() => {
    if (done.current) return;
    done.current = true;
    void navigate(options);
  }, [navigate, options]);
  return null;
} as typeof Navigate;
const navigation = [
  { to: "/", label: "Overview", shortLabel: "Overview", icon: LayoutGrid },
  { to: "/accounts", label: "My accounts", shortLabel: "Accounts", icon: Wallet },
  { to: "/history", label: "History", shortLabel: "History", icon: FileClock },
  { to: "/address-book", label: "Address book", shortLabel: "Recipients", icon: BookUser },
] as const;
// Links get the `active` class and aria-current="page" on their own pages; "/" only matches exactly.
const navActive = (to: string) => ({ exact: to === "/", includeSearch: false });
const molipagosWebsite = "https://www.molipagos.com/";

function Brand() {
  return (
    <>
      <span className="brand-mark"><Wallet size={21} strokeWidth={1.8} aria-hidden="true" /></span>
      <span className="brand-name">Moli<span>Pagos</span></span>
    </>
  );
}
/** The root route: the session decides between the public pages and the signed-in shell. */
export function Root() {
  return (
    <DataBoundary>
      <Layout />
    </DataBoundary>
  );
}

const Layout = observer(function Layout() {
  const { t } = useTranslation();
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const [menu, setMenu] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });
  // Content scrolls inside main on wider screens: start each page at its top.
  const content = useRef<HTMLElement>(null);
  useEffect(() => { content.current?.scrollTo({ top: 0 }); }, [pathname]);
  const { status, notice } = session.result;
  const closeMenu = () => setMenu(false);
  if (!session.signedIn)
    return <PublicLayout />;
  const signOut = () => session.actions.signOut().catch(error => notifyError(failureText(error)));
  const canReadAccounts = session.result.session?.capabilities?.includes("accounts.read");
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">{t("Skip to content")}</a>
      <aside id="wallet-sidebar" className={cn("sidebar", menu && "is-open")}>
        <Link className="brand" to="/" onClick={closeMenu} aria-label={t("MoliPagos — Wallet home")}>
          <Brand />
        </Link>
        {menu && <button type="button" className="sidebar-close" aria-label={t("Close menu")} onClick={closeMenu}>
          <X size={20} aria-hidden="true" />
        </button>}
        {canReadAccounts && <nav aria-label={t("Main navigation")}>
          {navigation.map(({ to, label, shortLabel, icon: Icon }) => (
            <Link key={to} to={to} activeOptions={navActive(to)} onClick={closeMenu}>
              <Icon size={19} aria-hidden="true" />
              <span className="nav-label-full">{t(label)}</span>
              <span className="nav-label-short">{t(shortLabel)}</span>
            </Link>
          ))}
        </nav>}
        <div className="sidebar-bottom">
          <nav aria-label={t("More navigation")}>
            <Link to="/help" onClick={closeMenu}><CircleHelp size={19} />{t("Help")}</Link>
            <a href={molipagosWebsite} target="_blank" rel="noopener noreferrer">
              <ArrowUpRight size={19} aria-hidden="true" />{t("MoliPagos website")}
            </a>
          </nav>
        </div>
      </aside>
      {menu && <button type="button" className="menu-backdrop" tabIndex={-1} aria-hidden="true" onClick={closeMenu} />}
      <div className="main-shell">
        <header className={status.localSimulation ? "topbar topbar-sandbox" : "topbar"}>
          <div className="topbar-left">
            <strong className="portal-workspace">{t("MoliPagos wallet")}</strong>
            <button type="button" className="icon-button mobile-menu" onClick={() => setMenu(true)}
              aria-label={t("Open menu")} aria-expanded={menu} aria-controls="wallet-sidebar">
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
          {status.localSimulation && (
            <p className="sandbox-banner">
              <FlaskConical size={16} aria-hidden="true" />
              {t("Local sandbox · test funds and payment details")}
            </p>
          )}
          <div className="topbar-actions">
            <IconButton asChild size="xl" showTooltip={false} label={t("Help")}>
              <Link to="/help" activeOptions={navActive("/help")}>
                <CircleHelp size={20} />
              </Link>
            </IconButton>
            <LanguagePicker />
            <Link className="profile-link" to="/profile" activeOptions={navActive("/profile")} aria-label={t("My profile")}>
              <CircleUserRound size={17} aria-hidden="true" />
              <span>{t("My profile")}</span>
            </Link>
          </div>
        </header>
        <main id="main" tabIndex={-1} ref={content}>
          {notice && (
            <Callout tone="notice" role="status">
              {t(notice)}
            </Callout>
          )}
          {/* Wallet data waits until a new sign-in has cleared the previous session's cache. */}
          {session.settled ? (
            <DataBoundary key={session.result.generation} failure={(props) => (
              <><Failure {...props} /><Button className="mt-4" type="button" variant="secondary" onClick={() => void signOut()}>{t("Sign out")}</Button></>
            )}>
              <AgreementsGate scope="wallet" onExit={signOut}>
                <DataBoundary><Outlet /></DataBoundary>
              </AgreementsGate>
            </DataBoundary>
          ) : <Loading />}
        </main>
      </div>
    </div>
  );
});
export function NotFound() {
  const { t } = useTranslation();
  return (
    <section className="panel empty not-found">
      <span className="not-found-code" aria-hidden="true">404</span>
      <h1>{t("Page not found")}</h1>
      <p>{t("This page doesn’t exist or has moved. Check the address or return to the overview.")}</p>
      <Link className="button" to="/">
        {t("Back to home")}
      </Link>
    </section>
  );
}
const PublicLayout = observer(function PublicLayout() {
  const { t } = useTranslation();
  const { notice } = FrondReact.useNode(SessionNode, Frond.Args.none).result;
  const location = useLocation();
  const isPublic = useRouterState({ select: (state) => state.matches.at(-1)?.staticData.public === true });
  return (
    <div className="auth-shell">
      <a className="skip-link" href="#main">
        {t("Skip to content")}
      </a>
      <header className="auth-header">
        <Link className="brand" to="/login" aria-label={t("MoliPagos — Wallet home")}>
          <Brand />
        </Link>
        <div className="auth-header-tools">
          <a className="brand-site-link" href={molipagosWebsite} target="_blank" rel="noopener noreferrer">
            <span>{t("MoliPagos website")}</span><ArrowUpRight size={16} aria-hidden="true" />
          </a>
          <LanguagePicker />
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {notice && (
          <div className="notice" role="status">
            {t(notice)}
          </div>
        )}
        {isPublic ? <Outlet /> : <Redirect to="/login" replace state={{ returnTo: walletReturnPath(location.href) }} />}
      </main>
    </div>
  );
});
function Heading({
  title,
  text,
  action,
}: {
  title: ReactNode;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {action}
    </div>
  );
}
const Banner = observer(function Banner() {
  const { t } = useTranslation();
  const { status } = FrondReact.useNode(SessionNode, Frond.Args.none).result;
  if (status.integration === "configured" && status.sessions) return null;
  return (
    <div className="connection-banner">
      <span className="banner-icon">
        <Plug size={19} />
      </span>
      <div>
        <strong>{t("Connection is not configured yet")}</strong>
        <span>
          {t("Accounts and transactions will be available once the service is connected.")}
        </span>
      </div>
      <Link to="/help">
        {t("Learn more")}
        <ArrowUpRight size={17} />
      </Link>
    </div>
  );
});
const Restricted = observer(function Restricted() {
  const { t } = useTranslation();
  const { status } = FrondReact.useNode(SessionNode, Frond.Args.none).result;
  const ready = status.integration === "configured" && status.sessions;
  return (
    <div className="empty">
      <span className="empty-icon">
        <LockKeyhole size={25} />
      </span>
      <h3>
        {ready
          ? t("Sign in to view your data")
          : t("Your data will appear here")}
      </h3>
      <p>
        {ready
          ? t("Sign in to access your accounts and transaction history.")
          : t(
              "Once connected and signed in, you will see your actual accounts, balances and transactions.",
            )}
      </p>
      <Button asChild variant="secondary" size="sm"><Link
        to={ready ? "/login" : "/help"}
      >
        {ready ? t("Sign in") : t("Help")}
        <ArrowRight size={15} />
      </Link></Button>
    </div>
  );
});
/** The balance node of every account, keyed by account ID, for reading them as one unit. */
const balanceNodes = (accounts: readonly Account[]) =>
  Object.fromEntries(accounts.map(({ id }) => [id, [AccountBalances, { accountId: id }] as const]));
const accountKey = (accounts: readonly Account[]) => accounts.map(({ id }) => id).join();

export function Overview() {
  const { t } = useTranslation();
  return (
    <div className="overview">
      <Heading
        title={t("Overview")}
        action={
          <DataBoundary fallback={<VerificationLink loading />} failure={() => <VerificationLink loading={false} />}>
            <OverviewVerificationLink />
          </DataBoundary>
        }
      />
      <Banner />
      <DataBoundary fallback={null} failure={() => null}>
        <OverviewVerificationCallout />
      </DataBoundary>
      <DataBoundary fallback={<OverviewContent loading />}
        failure={({ error, retry }) => <OverviewContent accountsFailure={{ error, retry }} />}>
        <OverviewAccounts />
      </DataBoundary>
    </div>
  );
}
// The callout replaces the header status badge while verification still needs attention.
function showsCallout(verification?: Verification) {
  return Boolean(verification && verification.status !== "verified" && !verification.localPreview);
}
function VerificationLink({ loading, status }: { loading: boolean; status?: Verification["status"] }) {
  const { t } = useTranslation();
  return (
    <Link className="overview-verification" to="/profile/verification" state={{ returnTo: "/" }} aria-label={t("View verification status")}
      aria-describedby="overview-status" title={t("View verification status")}>
      <ShieldCheck size={17} aria-hidden="true" />
      <VerificationStatus id="overview-status" loading={loading} status={status} />
      <ChevronRight size={15} aria-hidden="true" />
    </Link>
  );
}
const OverviewVerificationLink = observer(function OverviewVerificationLink() {
  const verification = FrondReact.useNode(CustomerVerification, Frond.Args.none).result;
  return showsCallout(verification) ? null : <VerificationLink loading={false} status={verification.status} />;
});
const OverviewVerificationCallout = observer(function OverviewVerificationCallout() {
  const verification = FrondReact.useNode(CustomerVerification, Frond.Args.none).result;
  return showsCallout(verification) ? <VerificationCallout verification={verification} /> : null;
});
const OverviewAccounts = observer(function OverviewAccounts() {
  const accounts = FrondReact.useNode(ClientAccounts, Frond.Args.none).accounts;
  if (!accounts.length) return <OverviewContent accounts={accounts} rows={[]} />;
  // Keyed by the account IDs, so the balance set read below keeps one key set while mounted.
  return (
    <DataBoundary key={accountKey(accounts)} fallback={<OverviewContent accounts={accounts} loading />}
      failure={({ retry }) => <OverviewContent accounts={accounts} balancesFailure={retry} />}>
      <OverviewBalances accounts={accounts} />
    </DataBoundary>
  );
});
/** Every account's balances as one unit: the portfolio and the account list show them together. */
const OverviewBalances = observer(function OverviewBalances({ accounts }: { accounts: Account[] }) {
  const balances = FrondReact.useNodes(balanceNodes(accounts));
  const controls = FrondReact.useNodesControls(balanceNodes(accounts));
  const rows = accounts.map(({ id }) => ({ id, items: balances[id].result.items }));
  return <OverviewContent accounts={accounts} rows={rows}
    onReloadBalances={() => Object.values(controls).forEach((control) => void reread(control))} />;
});
/**
 * The portfolio and the account list. `accounts` and `rows` are undefined while they load;
 * after a failed balance read every row reads its own balances and shows its own error.
 */
const OverviewContent = observer(function OverviewContent({
  accounts, rows, loading = false, accountsFailure, balancesFailure, onReloadBalances,
}: {
  accounts?: Account[];
  rows?: AccountBalanceRow[];
  loading?: boolean;
  accountsFailure?: { error: unknown; retry: () => void };
  /** Retries the failed balance read. */
  balancesFailure?: () => void;
  onReloadBalances?: () => void;
}) {
  const { t } = useTranslation();
  const principalId = FrondReact.useNode(SessionNode, Frond.Args.none).result.session?.principal?.id;
  const accountList = FrondReact.useNodeControls(ClientAccounts, Frond.Args.none);
  const verification = FrondReact.useNodeControls(CustomerVerification, Frond.Args.none);
  const byAccount = new Map(rows?.map((row) => [row.id, row]));
  // With nothing funded yet, asset columns only repeat empty cells, so the list collapses to names and a status line.
  const allEmpty = Boolean(rows && accounts?.length) && accounts!.every((account) => byAccount.get(account.id)?.items.length === 0);
  function refresh() {
    if (accountsFailure) accountsFailure.retry();
    else void reread(accountList);
    balancesFailure?.();
    onReloadBalances?.();
    void reread(verification);
  }
  return (
    <PortfolioValuation rows={rows} principalId={principalId}>
      {(valuation) => (
        <>
          <OverviewDashboard rows={rows} valuation={valuation} loading={loading} failed={Boolean(balancesFailure)}
            onRefresh={refresh} />
          <div className="overview-section-head">
            <h2 id="overview-accounts-heading">{t("My accounts")}</h2>
            <Link to="/accounts">
              {t("All accounts")}
              <ArrowRight size={16} />
            </Link>
          </div>
          {accountsFailure ? (
            <Failure error={accountsFailure.error} retry={accountsFailure.retry} />
          ) : !accounts ? (
            <Loading />
          ) : accounts.length ? (
            <Panel className={`overview-account-panel${allEmpty ? " overview-account-panel-empty" : ""}`}>
              {!allEmpty && <div className="overview-account-columns" aria-hidden="true">
                <span>{t("Account")}</span>
                {assetSections.filter(({ kind }) => kind !== "other").map(({ label }) => <span key={label}>{t(label)}</span>)}
                <span>{t("Estimated value")}</span>
              </div>}
              <ul className="overview-account-list" aria-labelledby="overview-accounts-heading">
                {accounts.slice(0, 4).map((account) => balancesFailure ? (
                  // After a failed balance read each row shows its own balances or its own error.
                  <DataBoundary key={account.id} fallback={<AccountSummary account={account} loading valuation={valuation} />}
                    failure={(failure) => <AccountSummary account={account} failure={failure} loading={false} valuation={valuation} />}>
                    <AccountSummaryBalances account={account} valuation={valuation} />
                  </DataBoundary>
                ) : (
                  <AccountSummary key={account.id} account={account} balances={byAccount.get(account.id)}
                    loading={loading} valuation={valuation} />
                ))}
              </ul>
            </Panel>
          ) : (
            <Panel asChild className="overview-no-accounts"><div>
              <Wallet size={24} />
              <h3>{t("No accounts yet")}</h3>
            </div></Panel>
          )}
        </>
      )}
    </PortfolioValuation>
  );
});
function VerificationCallout({ verification }: { verification: Verification }) {
  const { t } = useTranslation();
  const { status } = verification;
  const reviewing = status === "submitted" || status === "in_review";
  const resumable = status === "in_progress" || status === "resubmission_required";
  const actionable = verification.linkAvailable || verification.canStart;
  const title = reviewing
    ? "Your verification is under review"
    : status === "resubmission_required"
      ? "Sumsub needs updated information"
      : "Verify your identity to unlock funding";
  const text = reviewing
    ? "Deposits and other financial operations unlock once the review is complete."
    : actionable
      ? "Deposits, withdrawals and exchanges become available after customer verification."
      : "Ask your administrator for a verification link to unlock deposits and other operations.";
  const action = reviewing || !actionable ? "Check status" : resumable ? "Continue verification" : "Start verification";
  return (
    <section className={`overview-callout${reviewing ? " overview-callout-review" : ""}`} aria-labelledby="overview-callout-title">
      <span className="overview-callout-icon" aria-hidden="true"><ShieldCheck size={22} /></span>
      <div>
        <h2 id="overview-callout-title">{t(title)}</h2>
        <p>{t(text)}</p>
      </div>
      <Button asChild size="sm" variant={reviewing || !actionable ? "secondary" : "primary"}><Link to="/profile/verification" state={{ returnTo: "/" }}>
        {t(action)}
        <ArrowRight size={15} aria-hidden="true" />
      </Link></Button>
    </section>
  );
}
const AccountSummaryBalances = observer(function AccountSummaryBalances({ account, valuation }: {
  account: Account; valuation: Valuation;
}) {
  const { items } = FrondReact.useNode(AccountBalances, { accountId: account.id }).result;
  return <AccountSummary account={account} balances={{ id: account.id, items }} loading={false} valuation={valuation} />;
});
function AccountSummary({ account, balances, failure, loading, valuation }: {
  account: Account;
  balances?: AccountBalanceRow;
  failure?: { error: unknown; retry: () => void };
  loading: boolean;
  valuation: Valuation;
}) {
  const { t } = useTranslation();
  const { currency, display, sectionFor, grouping } = valuation;
  const items = (balances?.items ?? []).map((balance) => ({ accountId: account.id, balance }));
  return (
    <li className="account-summary">
      <div className="summary-identity">
        <AccountIcon accountId={account.id} size={36} />
        <div>
          <h3>
            <Link to="/accounts/$id" params={{ id: account.id }} className="summary-link">
              {account.display_name || t("Client account")}
            </Link>
          </h3>
          <Badge variant="text" tone={accountStatusTone(account.status)}>
            {t({ active: "Active", suspended: "Suspended", closed: "Closed" }[account.status])}
          </Badge>
        </div>
      </div>
      {loading || failure ? (
        <div className="summary-account-message">
          {loading ? <p>{t("Loading…")}</p> : <Failure error={failure!.error} retry={failure!.retry} />}
        </div>
      ) : !items.length ? <>
        <div className="summary-account-message summary-account-empty">
          <p>{t("No balances yet.")}</p>
        </div>
        <div className="summary-balance summary-account-total summary-account-none" aria-hidden="true">—</div>
      </> : <>
        {assetSections.filter(({ kind }) => kind !== "other").map(({ kind, label }) => (
          <div className="summary-balance" key={kind}>
            <h4>{t(label)}</h4>
            <DisplayValuation balances={items.filter(({ balance }) => sectionFor(balance.asset) === kind)}
              currency={currency} {...display} loading={grouping} />
          </div>
        ))}
        <div className="summary-balance summary-account-total">
          <h4>{t("Estimated value")}</h4>
          <DisplayValuation balances={items} currency={currency} {...display} />
        </div>
      </>}
    </li>
  );
}
function Pagination({
  back,
  next,
  page,
  onBack,
  onNext,
}: {
  back: boolean;
  next?: string | null;
  page?: number;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  if (!back && !next) return null;
  return (
    <div className="pagination">
      <Button variant="secondary" size="sm"
        disabled={!back}
        onClick={onBack}
      >
        <ChevronLeft size={16} />
        {t("Previous")}
      </Button>
      {page !== undefined && <span className="pagination-current" aria-live="polite">{t("Page {{number}}", { number: page })}</span>}
      <Button variant="secondary" size="sm"
        disabled={!next}
        onClick={onNext}
      >
        {t("Next")}
        <ChevronRight size={16} />
      </Button>
    </div>
  );
}
function NoAccounts({ canCreate }: { canCreate: boolean }) {
  const { t } = useTranslation();
  return (
    <Panel asChild className="empty"><div>
      <Wallet size={30} />
      <h3>{t("No accounts yet")}</h3>
      <p>{t(canCreate ? "Create your first account to get started." : "Contact your administrator to open a client account.")}</p>
    </div></Panel>
  );
}
const CapableNoAccounts = observer(function CapableNoAccounts() {
  return <NoAccounts canCreate={FrondReact.useNode(WalletCapabilities, Frond.Args.none).can("accounts.create")} />;
});
const CreateAccountButton = observer(function CreateAccountButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  if (!FrondReact.useNode(WalletCapabilities, Frond.Args.none).can("accounts.create")) return null;
  return (
    <Button size="page" className="create-account-button" type="button" onClick={onClick}>
      <Plus size={17} aria-hidden="true" />
      {t("Create account")}
    </Button>
  );
});
const AccountContent = observer(function AccountContent() {
  const { t } = useTranslation();
  const principalId = FrondReact.useNode(SessionNode, Frond.Args.none).result.session?.principal?.id;
  const accounts = FrondReact.useNode(ClientAccounts, Frond.Args.none).accounts;
  const accountList = FrondReact.useNodeControls(ClientAccounts, Frond.Args.none);
  const [selection, setSelection] = useState(allAccounts);
  const [page, setPage] = useState(0);
  const selected = accounts.find(account => account.id === selection);
  const multiple = accounts.length > 1;
  if (!accounts.length) return (
    // Only the wording depends on whether the customer may create accounts.
    <DataBoundary fallback={<NoAccounts canCreate={false} />} failure={() => <NoAccounts canCreate={false} />}>
      <CapableNoAccounts />
    </DataBoundary>
  );
  const pageSize = 20;
  const lastPage = Math.ceil(accounts.length / pageSize) - 1;
  const currentPage = Math.min(page, lastPage);
  const visible = selected ? [selected] : accounts.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  return (
    <>
      {/* With one account there is nothing to filter, and its card has its own Refresh. */}
      {multiple && <div className="list-toolbar">
        <AccountPicker accounts={accounts} selected={selected?.id ?? allAccounts} loading={false} includeAll
          onSelect={id => { setSelection(id); setPage(0); }} />
        {visible.length > 1 && <Button variant="text" onClick={() => void reread(accountList)}>
          <RefreshCw size={15} />{t("Refresh")}
        </Button>}
      </div>}
      {multiple && !selected && (
        // Keyed by the account IDs, so the balance set read inside keeps one key set while mounted.
        <DataBoundary key={accountKey(accounts)} fallback={<AccountsPortfolio loading principalId={principalId} />}
          failure={() => <AccountsPortfolio loading={false} failed principalId={principalId} />}>
          <LoadedAccountsPortfolio accounts={accounts} principalId={principalId} />
        </DataBoundary>
      )}
      <div className={multiple && !selected ? cn(panelClass, "account-list account-list-rows overflow-visible") : "account-list"}>
        {visible.map(account => (
          <AccountCard key={account.id} account={account} workspaceAccounts={accounts} compact={multiple && !selected} />
        ))}
      </div>
      {!selected && <Pagination page={currentPage + 1} back={currentPage > 0} next={currentPage < lastPage ? "more" : null}
        onBack={() => setPage(currentPage - 1)} onNext={() => setPage(currentPage + 1)} />}
    </>
  );
});
const LoadedAccountsPortfolio = observer(function LoadedAccountsPortfolio({ accounts, principalId }: {
  accounts: Account[]; principalId?: string;
}) {
  const balances = FrondReact.useNodes(balanceNodes(accounts));
  const rows = accounts.map(({ id }) => ({ id, items: balances[id].result.items }));
  return <AccountsPortfolio rows={rows} loading={false} principalId={principalId} />;
});
type AssetRoutes = Parameters<Parameters<typeof WalletActions>[0]["children"]>[1];
const AccountCard = observer(function AccountCard({ account, workspaceAccounts, detail = false, compact = false }: {
  account: Account; workspaceAccounts?: Account[]; detail?: boolean; compact?: boolean;
}) {
  const { t } = useTranslation();
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const principalId = session.result.session?.principal?.id;
  const balances = FrondReact.useNodeControls(AccountBalances, { accountId: account.id });
  const deposits = FrondReact.useNodeControls(AccountHistory, { accountId: account.id, family: "deposits" });
  const SectionHeading = detail ? "h2" : "h3";
  const status = { active: "Active", suspended: "Suspended", closed: "Closed" }[account.status];
  return (
    <article className={compact ? "real-account account-row" : cn(panelClass, "real-account")} id={account.id}>
      <WalletActions
        account={account}
        workspaceAccounts={workspaceAccounts}
        csrf={session.csrfToken!}
        onChanged={() => void reread(balances)}
        compact={compact}
        identity={compact ? (
          <DataBoundary fallback={<AccountRowSummary account={account} error={false} principalId={principalId} />}
            failure={() => <AccountRowSummary account={account} error principalId={principalId} />}>
            <AccountRowBalances account={account} principalId={principalId} />
          </DataBoundary>
        ) : (
          <div className="account-identity">
            <div className="account-name">
              {!detail && (
                <h2>
                  <Link to="/accounts/$id" params={{ id: account.id }}>
                    {account.display_name || t("Client account")}
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                </h2>
              )}
              <Badge tone={account.status === "active" ? "success" : "neutral"}>{t(status)}</Badge>
            </div>
            {/* Name and ID without visible labels, like every other account summary; the label stays for screen readers. */}
            <p className="account-id" dir="ltr"><span className="visually-hidden">{t("Client account ID")}: </span>{account.id}</p>
          </div>
        )}
      >
        {(assetActions, routes) => compact ? null : <>
          <div>
            <AccountWalletsRegion account={account} principalId={principalId} heading={SectionHeading}
              assetActions={assetActions} routes={routes}
              onRefresh={() => {
                void reread(balances);
                void reread(deposits);
                routes.reload();
              }} />
          </div>
        </>}
      </WalletActions>
    </article>
  );
});
type WalletsProps = {
  account: Account;
  principalId?: string;
  heading: "h2" | "h3";
  assetActions: (asset: string) => ReactNode;
  routes: AssetRoutes;
  onRefresh: () => void;
};
/** The account's asset list: waits for its balances, while deposits and categories only enrich it. */
function AccountWalletsRegion(props: WalletsProps) {
  const { account, principalId, heading, assetActions, routes, onRefresh } = props;
  const common = {
    accountId: account.id, principalId, active: account.status === "active", heading, choices: routes.choices,
    assetActions, cryptoAssets: new Set<string>(), choicesError: routes.error || undefined,
  };
  return (
    <DataBoundary fallback={<AccountWallets {...common} loading onRefresh={onRefresh} />}
      failure={({ error, retry }) => <AccountWallets {...common} loading={false} error={failureText(error)} onRefresh={() => {
        retry();
        onRefresh();
      }} />}>
      <LoadedAccountWallets {...props} />
    </DataBoundary>
  );
}
const LoadedAccountWallets = observer(function LoadedAccountWallets({
  account, principalId, heading, assetActions, routes, onRefresh,
}: WalletsProps) {
  const balances = FrondReact.useNode(AccountBalances, { accountId: account.id }).result.items;
  // useNodeRead: deposits only add assets to the choices. The list shows their loading and failure
  // in its own notice, as it does for routes, instead of waiting for them or failing with them.
  const deposits = FrondReact.useNodeRead(AccountHistory, { accountId: account.id, family: "deposits" });
  return (
    <CryptoAssets needed={balances.length > 0}>
      {(catalog) => (
        <AccountWallets
          accountId={account.id}
          principalId={principalId}
          active={account.status === "active"}
          heading={heading}
          balances={balances}
          deposits={deposits._tag === "Ready" ? deposits.node.result.items : undefined}
          choices={routes.choices}
          cryptoAssets={catalog.assets ?? new Set()}
          assetActions={assetActions}
          loading={false}
          choicesError={routes.error || (deposits._tag === "Error" ? failureText(deposits.error) : undefined)}
          onRefresh={onRefresh}
        />
      )}
    </CryptoAssets>
  );
});
const AccountRowBalances = observer(function AccountRowBalances({ account, principalId }: { account: Account; principalId?: string }) {
  const { items } = FrondReact.useNode(AccountBalances, { accountId: account.id }).result;
  return <AccountRowSummary account={account} balances={items} error={false} principalId={principalId} />;
});
// One line per account in a list: name and funded assets on the left, value on the right; details live on the account page.
const AccountRowSummary = observer(function AccountRowSummary({ account, balances, error, principalId }: {
  account: Account; balances?: Balance[]; error: boolean; principalId?: string;
}) {
  const { t } = useTranslation();
  const [currency] = useDisplayCurrency(principalId);
  const display = useDisplayPrices(balances ? [{ id: account.id, assets: pricedAssets(balances) }] : [], currency);
  const funded = (balances ?? []).filter(({ total }) => (decimalUnits(total) ?? 0n) > 0n)
    .sort((a, b) => a.asset.localeCompare(b.asset));
  const shown = funded.slice(0, 4);
  const assetNames = funded.map(({ asset }) => asset).join(", ");
  const status = { active: "Active", suspended: "Suspended", closed: "Closed" }[account.status];
  const name = account.display_name || t("Client account");
  return (
    <div className="account-row-main">
      <AccountIcon accountId={account.id} size={38} />
      <div className="account-row-identity">
        <h2>
          <Link to="/accounts/$id" params={{ id: account.id }} className="account-row-link">{name}</Link>
        </h2>
        <p className="account-row-meta">
          <Badge variant="text" tone={accountStatusTone(account.status)}>{t(status)}</Badge>
          {balances && (funded.length ? (
            <span className="account-row-assets" title={assetNames} role="img"
              aria-label={t("Assets: {{assets}}", { assets: assetNames })}>
              {shown.map(({ asset }) => <AssetIcon key={asset} asset={asset} size={20} />)}
              {funded.length > shown.length && <span className="account-row-more">+{funded.length - shown.length}</span>}
            </span>
          ) : <span>{t("No funds yet")}</span>)}
        </p>
      </div>
      <div className="account-row-value">
        {error ? <span className="account-row-unavailable">{t("Balances unavailable")}</span> : (
          <DisplayValuation balances={funded.map((balance) => ({ accountId: account.id, balance }))}
            currency={currency} {...display} loading={!balances} />
        )}
      </div>
    </div>
  );
});
export const Accounts = observer(function Accounts() {
  const { t } = useTranslation();
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const hash = useLocation({ select: (location) => location.hash });
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  if (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(hash))
    return <Redirect to="/accounts/$id" params={{ id: hash }} replace />;
  return (
    <>
      <Heading
        title={t("My accounts")}
        action={
          <DataBoundary fallback={null} failure={() => null}>
            <CreateAccountButton onClick={() => setCreating(true)} />
          </DataBoundary>
        }
      />
      <Banner />
      {creating && (
        <CreateAccountForm
          csrf={session.csrfToken!}
          onClose={() => setCreating(false)}
          onCreated={(account) => {
            // ClientAccounts.create has already re-read the account list.
            setCreating(false);
            void navigate({ to: "/accounts/$id", params: { id: account.id } });
          }}
        />
      )}
      {session.signedIn ? (
        <DataBoundary>
          <AccountContent />
        </DataBoundary>
      ) : (
        <Panel asChild><section>
          <Restricted />
        </section></Panel>
      )}
    </>
  );
});

/**
 * Renders `children` with the customer's accounts, for operations that may start from another
 * account; undefined while the list loads or after it failed.
 */
const WorkspaceAccounts = observer(function WorkspaceAccounts({ children }: { children: (accounts?: Account[]) => ReactNode }) {
  // useNodeRead: other accounts only widen where an operation may start. The account's own card
  // never waits for the list or fails with it.
  const read = FrondReact.useNodeRead(ClientAccounts, Frond.Args.none);
  return children(read._tag === "Ready" ? read.node.accounts : undefined);
});

const accountRoute = getRouteApi("/accounts/$id");
const accountAssetRoute = getRouteApi("/accounts/$id/assets/$asset");
const historyRoute = getRouteApi("/history");
export function AccountDetail() {
  const { t } = useTranslation();
  const { id } = accountRoute.useParams();
  return (
    <>
      <Link className="profile-back" to="/accounts">
        <ChevronLeft size={16} aria-hidden="true" />
        {t("My accounts")}
      </Link>
      <DataBoundary key={id} fallback={<><Heading title={t("Client account")} /><Loading /></>}
        failure={(failure) => <><Heading title={t("Client account")} /><Failure {...failure} /></>}>
        <AccountDetailContent accountId={id} />
      </DataBoundary>
    </>
  );
}
const AccountDetailContent = observer(function AccountDetailContent({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const account = FrondReact.useNode(ClientAccount, { accountId }).result;
  const selected = account.id === accountId ? account : undefined;
  return (
    <>
      <Heading title={selected?.display_name || t("Client account")} action={selected && (
        <Button asChild variant="text"><Link to="/address-book" search={{ account: selected.id }}>
          <BookUser size={16} aria-hidden="true" />{t("Address book")}
        </Link></Button>
      )} />
      {selected && (selected.status === "active" ? (
        <WorkspaceAccounts>
          {(workspace) => <AccountCard key={selected.id} account={selected} workspaceAccounts={workspace} detail />}
        </WorkspaceAccounts>
      ) : <AccountCard key={selected.id} account={selected} detail />)}
    </>
  );
});
export function AccountAssetDetail() {
  const { id, asset } = accountAssetRoute.useParams();
  const valid = /^[A-Z0-9]{1,16}$/.test(asset);
  if (!valid) return <Redirect to="/accounts/$id" params={{ id }} replace />;
  return <AccountAssetContent key={`${id}/${asset}`} accountId={id} asset={asset} />;
}

function AccountAssetContent({ accountId, asset }: { accountId: string; asset: string }) {
  return (
    <div className="asset-detail">
      <DataBoundary fallback={<AssetDetailShell accountId={accountId} asset={asset}><Loading /></AssetDetailShell>}
        failure={(failure) => <AssetDetailShell accountId={accountId} asset={asset}><Failure {...failure} /></AssetDetailShell>}>
        <AssetDetailContent accountId={accountId} asset={asset} />
      </DataBoundary>
    </div>
  );
}
/** The back link and heading of an asset page; Refresh is available once the account is read. */
function AssetDetailShell({ accountId, asset, account, onRefresh, children }: {
  accountId: string; asset: string; account?: Account; onRefresh?: () => void; children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Link className="account-history-link" to="/accounts/$id" params={{ id: accountId }}>
        <ArrowLeft size={16} aria-hidden="true" />{account?.display_name || t("My accounts")}
      </Link>
      <Heading title={<span className="wallet-asset-symbol"><AssetIcon asset={asset} size={32} />{asset}</span>} action={
        <Button variant="text" type="button" disabled={!account} onClick={onRefresh}>
          <RefreshCw size={16} aria-hidden="true" />{t("Refresh")}
        </Button>
      } />
      {children}
    </>
  );
}
const historyFamilies = (accountId: string) => ({
  deposits: [AccountHistory, { accountId, family: "deposits" }],
  withdrawals: [AccountHistory, { accountId, family: "withdrawals" }],
  conversions: [AccountHistory, { accountId, family: "conversions" }],
  "internal-transfers": [AccountHistory, { accountId, family: "internal-transfers" }],
} as const);
const AssetDetailContent = observer(function AssetDetailContent({ accountId, asset }: { accountId: string; asset: string }) {
  const { t } = useTranslation();
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const principalId = session.result.session?.principal?.id;
  const account = FrondReact.useNode(ClientAccount, { accountId }).result;
  const workspace = FrondReact.useNodeControls(ClientAccounts, Frond.Args.none);
  const balances = FrondReact.useNodeControls(AccountBalances, { accountId });
  const histories = FrondReact.useNodesControls(historyFamilies(accountId));
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<{ family: string; id: string } | null>(null);
  const [currency] = useDisplayCurrency(principalId);
  const display = useDisplayPrices([{ id: accountId, assets: [asset] }], currency);
  const market = display.prices?.get(accountId)?.get(asset);
  const marketPrice = market && decimalUnits(market.price);
  function refresh() {
    if (account.status === "active") void reread(workspace);
    void reread(balances);
    for (const history of Object.values(histories)) void reread(history);
    setPage(0);
  }
  const actions = (workspaceAccounts?: Account[]) => (
    <WalletActions
      account={account}
      workspaceAccounts={workspaceAccounts}
      csrf={session.csrfToken!}
      onChanged={refresh}
      initialAsset={asset}
      identity={<div className="asset-primary-total">
        <span>{t("Total")}</span>
        <strong>
          <DataBoundary fallback="—" failure={() => "—"}>
            <AssetTotal accountId={accountId} asset={asset} />
          </DataBoundary>
        </strong>
      </div>}
    >
      {() => (
        <DataBoundary fallback={<AssetBalances accountId={accountId} asset={asset} currency={currency} display={display} />}
          failure={(failure) => <Failure {...failure} />}>
          <LoadedAssetBalances accountId={accountId} asset={asset} currency={currency} display={display} />
        </DataBoundary>
      )}
    </WalletActions>
  );

  return (
    <AssetDetailShell accountId={accountId} asset={asset} account={account} onRefresh={refresh}>
      <Panel asChild className="asset-detail-balance"><section>
        {account.status === "active" ? <WorkspaceAccounts>{actions}</WorkspaceAccounts> : actions()}
      </section></Panel>
      {asset !== currency && (
        <PriceChart asset={asset} currency={currency}
          currentPrice={marketPrice ? Number(market!.price) : null} />
      )}
      <Panel asChild className="asset-history"><section aria-labelledby="asset-history-heading">
        <div className="asset-history-heading">
          <h2 id="asset-history-heading">{t("Asset transactions")}</h2>
          <Link className="account-history-link" {...historyLink(accountId, { asset })}>
            {t("View history")}<ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <DataBoundary>
          <AssetTransactions accountId={accountId} asset={asset} page={page} onPage={setPage} onDetail={setDetail} />
        </DataBoundary>
      </section></Panel>
      {detail && <OperationDetails account={accountId} family={detail.family} id={detail.id}
        csrf={session.csrfToken!} onClose={() => setDetail(null)} onChanged={refresh} />}
    </AssetDetailShell>
  );
});
const AssetTotal = observer(function AssetTotal({ accountId, asset }: { accountId: string; asset: string }) {
  const balance = FrondReact.useNode(AccountBalances, { accountId }).balance(asset);
  return `${exactAmount(balance?.total ?? "0")} ${asset}`;
});
type AssetBalancesProps = {
  accountId: string;
  asset: string;
  currency: ReturnType<typeof useDisplayCurrency>[0];
  display: ReturnType<typeof useDisplayPrices>;
};
const LoadedAssetBalances = observer(function LoadedAssetBalances(props: AssetBalancesProps) {
  const balance = FrondReact.useNode(AccountBalances, { accountId: props.accountId }).balance(props.asset);
  return <AssetBalances {...props} loaded balance={balance} />;
});
/** Available, held and estimated value of one asset; dashes until the balances are read. */
function AssetBalances({ accountId, asset, currency, display, loaded = false, balance }: AssetBalancesProps & {
  loaded?: boolean; balance?: Balance;
}) {
  const { t } = useTranslation();
  return (
    <dl>
      {(["available", "held"] as const).map((key) => (
        <div key={key}>
          <dt>{t({ available: "Available", held: "Held" }[key])}</dt>
          <dd>{loaded ? `${exactAmount(balance?.[key] ?? "0")} ${asset}` : "—"}</dd>
        </div>
      ))}
      {balance && asset !== currency && (
        <div>
          <dt>{t("Estimated value")}</dt>
          <dd><DisplayValuation balances={[{ accountId, balance }]} currency={currency} {...display} /></dd>
        </div>
      )}
    </dl>
  );
}
/** Every transaction of the account that moved this asset, newest first, twenty per page. */
const AssetTransactions = observer(function AssetTransactions({ accountId, asset, page, onPage, onDetail }: {
  accountId: string;
  asset: string;
  page: number;
  onPage: (page: number) => void;
  onDetail: (detail: { family: string; id: string }) => void;
}) {
  const { t, i18n } = useTranslation();
  const histories = FrondReact.useNodes(historyFamilies(accountId));
  const events = Object.entries(histories).flatMap(([family, history]) =>
    assetEvents(history.result.items, family, asset, accountId),
  ).sort((a, b) => Date.parse(b.operation.created_at) - Date.parse(a.operation.created_at) ||
    b.operation.id.localeCompare(a.operation.id));
  if (!events.length) return <p className="overview-breakdown-empty">{t("No transactions for this asset yet.")}</p>;
  return (
    <div className="operations-wrap">
      <table>
        <thead><tr>{["Transaction", "Date", "Amount", "Status"].map((label) =>
          <th key={label} scope="col">{t(label)}</th>)}</tr></thead>
        <tbody>
          {events.slice(page * 20, page * 20 + 20).map(({ operation, family, received, sent }) => (
            <tr key={`${family}/${operation.id}`}>
              <td><Button variant="text" type="button" onClick={() => onDetail({ family, id: operation.id })}>
                {t(transactionType(family).label)}
              </Button></td>
              <td>{new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" })
                .format(new Date(operation.created_at))}</td>
              <td className={received ? "asset-inflow" : undefined}>
                {received ? `+${exactAmount(received)} ${asset}` : sent ? `−${exactAmount(sent)} ${asset}` : "—"}
              </td>
              <td><TransactionStatus status={operation.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pagination back={page > 0} next={(page + 1) * 20 < events.length ? "more" : null}
        onBack={() => onPage(page - 1)} onNext={() => onPage(page + 1)} />
    </div>
  );
});

export const History = observer(function History() {
  const { t } = useTranslation();
  const { signedIn } = FrondReact.useNode(SessionNode, Frond.Args.none);
  return (
    <>
      <Heading title={t("Transaction history")} />
      <Banner />
      {signedIn ? (
        <DataBoundary fallback={<HistoryPanel />}
          failure={({ error, retry }) => <HistoryPanel accounts={[]} accountsFailure={{ error, retry }} />}>
          <HistoryAccounts />
        </DataBoundary>
      ) : (
        <Panel asChild><section>
          <div className="history-toolbar">
            <span>
              <FileClock size={17} />
              {t("All transactions")}
            </span>
            <span className="muted">{t("Available after sign-in")}</span>
          </div>
          <div className="history-table-head">
            <span>{t("Transaction")}</span>
            <span>{t("Date")}</span>
            <span>{t("Amount")}</span>
            <span>{t("Status")}</span>
          </div>
          <Restricted />
        </section></Panel>
      )}
    </>
  );
});
const HistoryAccounts = observer(function HistoryAccounts() {
  return <HistoryPanel accounts={FrondReact.useNode(ClientAccounts, Frond.Args.none).accounts} />;
});
type HistoryRow = Operation & { accountId?: string; family?: string };
type HistoryView = {
  accounts: Account[];
  account: string;
  family: string;
  showAll: boolean;
  filtered: boolean;
  onDetail: (detail: { id: string; accountId: string; family: string }) => void;
};
/**
 * The history page below the heading. `accounts` is undefined while the account list loads; after
 * it failed (`accountsFailure`) the page shows the error above an empty history.
 */
const HistoryPanel = observer(function HistoryPanel({ accounts, accountsFailure }: {
  accounts?: Account[];
  accountsFailure?: { error: unknown; retry: () => void };
}) {
  const { t } = useTranslation();
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const search = historyRoute.useSearch();
  const navigate = historyRoute.useNavigate();
  const selected = search.account || allAccounts;
  const family = search.family ?? "all";
  const filters = useMemo((): TransactionFilters => ({
    asset: search.asset ?? "", status: search.status ?? "", operationId: search.operationId ?? "",
    start: search.start ?? "", end: search.end ?? "",
  }), [search]);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detail, setDetail] = useState<{ id: string; accountId: string; family: string } | null>(null);
  const [cursors, setCursors] = useState<string[]>([]);
  const [combinedPage, setCombinedPage] = useState(0);
  const scopeKey = stringifySearch(search);
  const [previousScope, setPreviousScope] = useState(scopeKey);
  if (previousScope !== scopeKey) {
    setPreviousScope(scopeKey);
    setCursors([]);
    setCombinedPage(0);
    setDetail(null);
  }
  function updateScope(values: Record<string, string>) {
    const next = historySearchSchema.parse({ ...search, ...values });
    if (stringifySearch(next) !== scopeKey) void navigate({ search: next, resetScroll: false });
  }
  const items = accounts ?? [];
  const showAll = selected === allAccounts;
  const filterCount = [filters.asset, filters.status, filters.operationId, filters.start || filters.end].filter(Boolean).length;
  const filtered = filterCount > 0;
  const streaming = showAll || filtered || family === "all";
  const account = (showAll ? items[0] : items.find((item) => item.id === selected))?.id || "";
  const combinedArgs = {
    accountIds: showAll ? items.map(({ id }) => id) : account ? [account] : [],
    family,
    filters: filtered ? filters : null,
  };
  const pageArgs = { accountId: account, family, cursor: cursors.at(-1) ?? null };
  const combinedHistory = FrondReact.useNodeControls(CombinedHistory, combinedArgs);
  const historyPage = FrondReact.useNodeControls(AccountHistoryPage, pageArgs);
  function refreshHistory() {
    if (streaming) {
      setCombinedPage(0);
      void reread(combinedHistory);
    } else void reread(historyPage);
  }
  const view: HistoryView = { accounts: items, account, family, showAll, filtered, onDetail: setDetail };
  const pagination = (next?: string | null) => (
    <Pagination back={cursors.length > 0} next={next} page={cursors.length + 1}
      onBack={() => setCursors((x) => x.slice(0, -1))} onNext={() => next && setCursors((x) => [...x, next])} />
  );
  const filterForm = { applied: filters, onApply: updateScope };
  return (
    <Panel asChild className="history-panel overflow-visible"><section>
      <div className="history-toolbar">
        {/* With one account there is nothing to choose. */}
        {items.length > 1 && <AccountPicker
          accounts={items}
          selected={showAll ? allAccounts : account}
          loading={!accounts}
          includeAll
          onSelect={(id) => updateScope({ account: id === allAccounts ? "" : id })}
        />}
        <div className="history-tools ms-auto">
          <Button variant="secondary" size="sm" type="button" ref={filterTrigger} aria-expanded={filtersOpen}
            className="aria-expanded:bg-[#e9f1e6] aria-expanded:text-brand"
            aria-controls="history-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            {filterCount ? t("Filters ({{count}})", { count: filterCount }) : t("Filters")}
          </Button>
          <IconButton disabled={!account} label={t("Refresh")} onClick={refreshHistory}>
            <RefreshCw size={17} aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      {accountsFailure && (
        <Callout>
          <span>{t(failureText(accountsFailure.error))}</span>
          <CalloutAction onClick={accountsFailure.retry}>{t("Try again")}</CalloutAction>
        </Callout>
      )}
      {detail && (
        <OperationDetails
          account={detail.accountId}
          family={detail.family}
          id={detail.id}
          csrf={session.csrfToken!}
          onClose={() => setDetail(null)}
          onChanged={refreshHistory}
        />
      )}
      <div className="family-tabs" role="group" aria-label={t("Transaction type")}>
        {Object.entries({ all: "All types", ...familyLabels }).map(([value, label]) => (
          <button
            key={value}
            className={family === value ? "active" : ""}
            aria-pressed={family === value}
            onClick={() => updateScope({ family: value === "all" ? "" : value })}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {filtered && !filtersOpen && <AppliedHistoryFilters filters={filters} statuses={statusLabels} onRemove={(values) => {
        updateScope(values);
        filterTrigger.current?.focus({ preventScroll: true });
      }} />}
      <div id="history-filter-panel" hidden={!filtersOpen}>
        {!account ? <CatalogHistoryFilters {...filterForm} />
          : streaming ? <CombinedHistoryFilters {...filterForm} accountId={account} args={combinedArgs} page={combinedPage} />
            : <PageHistoryFilters {...filterForm} accountId={account} args={pageArgs} />}
      </div>
      {!accounts ? (
        <Loading />
      ) : streaming ? (
        <DataBoundary key={JSON.stringify(combinedArgs)}>
          <CombinedHistoryList args={combinedArgs} page={combinedPage} onPage={setCombinedPage} onRestart={refreshHistory}
            view={view} />
        </DataBoundary>
      ) : (
        <DataBoundary key={JSON.stringify(pageArgs)} fallback={<><Loading />{pagination(null)}</>}
          failure={(failure) => <><Failure {...failure} />{pagination(null)}</>}>
          <AccountHistoryList args={pageArgs} view={view} pagination={pagination} />
        </DataBoundary>
      )}
    </section></Panel>
  );
});
/** One merged page across accounts or types; later pages load when Next asks for them. */
const CombinedHistoryList = observer(function CombinedHistoryList({ args, page, onPage, onRestart, view }: {
  args: { accountIds: string[]; family: string; filters: TransactionFilters | null };
  page: number;
  onPage: (page: number) => void;
  onRestart: () => void;
  view: HistoryView;
}) {
  const history = FrondReact.useNodeState(CombinedHistory, args);
  const data = history.node.page(page);
  return (
    <>
      {data ? <HistoryResults data={data} {...view} />
        : !history.busy && history.operationFailure ? <Failure error={history.operationFailure.error} retry={onRestart} />
          : <Loading />}
      <Pagination
        back={page > 0}
        next={data?.next_page_token}
        page={page + 1}
        onBack={() => onPage(page - 1)}
        onNext={() => {
          onPage(page + 1);
          // A failed page shows through the node's operation failure above, with Try again.
          void history.node.actions.loadPage(page + 1).catch(ignoreGraphFailure);
        }}
      />
    </>
  );
});
/** One page of one account's transactions of one type, as the service pages them. */
const AccountHistoryList = observer(function AccountHistoryList({ args, view, pagination }: {
  args: { accountId: string; family: string; cursor: string | null };
  view: HistoryView;
  pagination: (next?: string | null) => ReactNode;
}) {
  const data = FrondReact.useNode(AccountHistoryPage, args).result;
  return (
    <>
      <HistoryResults data={data} {...view} />
      {pagination(data.next_page_token)}
    </>
  );
});
function HistoryResults({ data, accounts, account, family, showAll, filtered, onDetail }: HistoryView & {
  data: Page<HistoryRow>;
}) {
  const { t } = useTranslation();
  if (!data.items.length) return (
    <div className="empty">
      <span className="empty-icon">
        <FileClock size={27} />
      </span>
      <h3>
        {filtered && account ? t("No matching transactions on this page") : account
          ? t(family === "all" ? "No transactions yet" : "No transactions of this type yet")
          : t("Select an available account")}
      </h3>
      <p>{t(filtered
        ? data.next_page_token ? "Continue to the next page to search older transactions." : "Try changing or clearing the filters."
        : showAll ? "Transactions from all your accounts will appear here." : "The selected account’s history will appear here.")}</p>
    </div>
  );
  return (
    <div className="operations-wrap">
      <table>
        <thead>
          <tr>
            <th>{t("Transaction")}</th>
            {showAll && <th>{t("Account")}</th>}
            <th>{t("Date")}</th>
            <th className="amount-heading">{t("Amount")}</th>
            <th>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((op) => {
            const type = op.family ?? family;
            const { Icon, label } = transactionType(type);
            return (
              <tr key={`${type}/${op.id}`}>
                <td>
                  <div className="operation-title">
                    <span className={`soft-icon transaction-icon ${type}`} aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <div>
                      <Button variant="text" className="max-[680px]:min-h-10"
                        onClick={() => onDetail({ id: op.id, accountId: op.accountId ?? account, family: type })}
                      >
                        {t(label)}
                        <ChevronRight size={14} aria-hidden="true" />
                      </Button>
                      <small title={op.id}>{op.id}</small>
                    </div>
                  </div>
                </td>
                {showAll && <td className="transaction-account">{op.accountId && (
                  <Button asChild variant="text" className="max-[680px]:min-h-[30px] max-[680px]:text-[12px] max-[680px]:text-muted"><Link to="/accounts/$id" params={{ id: op.accountId }}>
                    {accounts.find(({ id }) => id === op.accountId)?.display_name || op.accountId}
                  </Link></Button>
                )}</td>}
                <td className="transaction-date">
                  {new Date(op.created_at).toLocaleString(i18n.language, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </td>
                <td className="money">
                  {exactAmount(op.principal_amount.value)}{" "}
                  {op.principal_amount.currency}
                </td>
                <td className="transaction-status">
                  <TransactionStatus status={op.status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
// The filter form suggests assets from the catalogs, the account's balances and the rows on screen.
// useNodeRead throughout: suggestions never block the form, and a failed source only suggests less.
type FilterFormProps = { applied: TransactionFilters; onApply: (values: Record<string, string>) => void };
function suggestedAssets(networks: Network[] = [], pairs: Pair[] = [], balances: Balance[] = []) {
  return [
    ...networks.flatMap(({ assets }) => assets),
    ...pairs.flatMap(({ source_currency, target_currency }) => [source_currency, target_currency]),
    ...balances.map(({ asset }) => asset),
  ];
}
const CatalogHistoryFilters = observer(function CatalogHistoryFilters({ applied, onApply }: FilterFormProps) {
  const networks = FrondReact.useNodeRead(NetworkCatalog, Frond.Args.none);
  const pairs = FrondReact.useNodeRead(PairCatalog, Frond.Args.none);
  return <HistoryFiltersForm applied={applied} statuses={statusLabels} onApply={onApply} assets={suggestedAssets(
    networks._tag === "Ready" ? networks.node.result.items : undefined,
    pairs._tag === "Ready" ? pairs.node.result.items : undefined,
  )} />;
});
const CombinedHistoryFilters = observer(function CombinedHistoryFilters({ applied, onApply, accountId, args, page }: FilterFormProps & {
  accountId: string;
  args: { accountIds: string[]; family: string; filters: TransactionFilters | null };
  page: number;
}) {
  const networks = FrondReact.useNodeRead(NetworkCatalog, Frond.Args.none);
  const pairs = FrondReact.useNodeRead(PairCatalog, Frond.Args.none);
  const balances = FrondReact.useNodeRead(AccountBalances, { accountId });
  const history = FrondReact.useNodeRead(CombinedHistory, args);
  return <HistoryFiltersForm applied={applied} statuses={statusLabels} onApply={onApply} assets={suggestedAssets(
    networks._tag === "Ready" ? networks.node.result.items : undefined,
    pairs._tag === "Ready" ? pairs.node.result.items : undefined,
    balances._tag === "Ready" ? balances.node.result.items : undefined,
  )} operations={history._tag === "Ready" ? history.node.page(page)?.items : undefined} />;
});
const PageHistoryFilters = observer(function PageHistoryFilters({ applied, onApply, accountId, args }: FilterFormProps & {
  accountId: string;
  args: { accountId: string; family: string; cursor: string | null };
}) {
  const networks = FrondReact.useNodeRead(NetworkCatalog, Frond.Args.none);
  const pairs = FrondReact.useNodeRead(PairCatalog, Frond.Args.none);
  const balances = FrondReact.useNodeRead(AccountBalances, { accountId });
  const history = FrondReact.useNodeRead(AccountHistoryPage, args);
  return <HistoryFiltersForm applied={applied} statuses={statusLabels} onApply={onApply} assets={suggestedAssets(
    networks._tag === "Ready" ? networks.node.result.items : undefined,
    pairs._tag === "Ready" ? pairs.node.result.items : undefined,
    balances._tag === "Ready" ? balances.node.result.items : undefined,
  )} operations={history._tag === "Ready" ? history.node.result.items : undefined} />;
});
export const Help = observer(function Help() {
  const { t } = useTranslation();
  const signedIn = FrondReact.useNode(SessionNode, Frond.Args.none).signedIn;
  return (
    <>
      <Heading title={t("Help")} />
      <Panel asChild className="faq"><section>
        {[
          [
            t("How do I get started?"),
            signedIn ? t("Open My accounts to view your balances and payment options.") : t("Use your organization’s account."),
          ],
          [
            t("Why can’t I see my balance?"),
            t(
              "Balances are available after connecting B2B2X and signing in with a client account. If no accounts appear, ask your administrator to check your user mapping and permissions.",
            ),
          ],
          [
            t("What are available and held funds?"),
            t(
              "Available funds appear under Available. Held funds are shown separately. B2B2X provides these values for each asset and account.",
            ),
          ],
          [
            t("How do I find a transaction?"),
            t(
              "History shows transactions across your accounts. Choose an account or transaction type to narrow the list.",
            ),
          ],
          [
            t("Does accepted mean completed?"),
            t(
              "No. A transaction has separate review, execution and settlement statuses. Refer to the current status reported by the service.",
            ),
          ],
          [
            t("Who can help if I can’t sign in?"),
            t(
              "Contact your organization’s administrator to check user activation, client mapping and MFA. Do not share passwords or verification codes.",
            ),
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <ChevronDown size={19} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </section></Panel>
      <div className="help-bottom">
        <ShieldCheck size={22} />
        <div>
          <strong>{t("Keep your access private")}</strong>
          <p>{t("Never share your password or one-time codes.")}</p>
        </div>
        <Link to={signedIn ? "/profile/security" : "/login"}>
          {signedIn ? t("Two-step verification") : t("Sign in")}
          <ArrowRight size={16} />
        </Link>
      </div>
    </>
  );
});
export const Login = observer(function Login({ registration = false }: { registration?: boolean }) {
  const { t } = useTranslation();
  const auth = FrondReact.useNode(SessionNode, Frond.Args.none);
  const returnTo = useRouterState({ select: (state) => state.location.state.returnTo });
  const { status } = auth.result;
  const mfa = auth.result.challenge !== null;
  const ready = Boolean(status.integration === "configured" && status.sessions && (!registration || status.signup));
  if (auth.signedIn)
    return (
      <>
        <Heading
          title={t("You’re signed in")}
          text={t("Your workspace is ready.")}
        />
        <Button asChild><Link to="/accounts">
          {t("Go to accounts")}
          <ArrowRight size={16} />
        </Link></Button>
      </>
    );
  return (
    <>
      <Banner />
      <div className="login-layout">
        <div className="login-story">
          <h2>
            <span>{t("Your money,")}</span>{" "}
            <span>{t("in one place.")}</span>
          </h2>
          <p>{t("View balances, exchange currencies and manage your recipients in your MoliPagos wallet.")}</p>
          <div className="login-wallet-art" aria-hidden="true">
            <div className="login-wallet-art-card login-wallet-art-card-back" />
            <div className="login-wallet-art-card">
              <span className="login-wallet-art-symbol"><Wallet size={25} strokeWidth={1.6} /></span>
              <span className="login-wallet-art-brand">MoliPagos</span>
              <span className="login-wallet-art-contactless" />
            </div>
          </div>
        </div>
        <section className="login-card" aria-labelledby="login-title">
          <header className="login-heading">
            <p className="login-environment"><FlaskConical size={13} aria-hidden="true" />{t("Sandbox")}</p>
            <h1 id="login-title">
              {mfa
                ? t("Verify your sign-in")
                : registration
                  ? t("Create your wallet")
                  : t("Sign in to your wallet")}
            </h1>
            <p className="login-description">
              {mfa
                ? t("Enter the code from your authenticator app.")
                : registration
                  ? t("Create a profile to sign in to your enterprise’s wallet.")
                  : t("Welcome back. Use your email address to continue.")}
            </p>
          </header>
          {mfa ? <VerifySignInForm key="mfa" ready={ready} submit={(input) => auth.actions.verifyMfa(input)} />
            : registration ? <SignUpForm key="signup" ready={ready} submit={(input) => auth.actions.signUp(input)} />
              : <SignInForm key="signin" ready={ready} submit={(input) => auth.actions.signIn(input)} />}
          <footer className="login-links">
            {!mfa && (
              <Link className="login-switch" state={{ returnTo }} to={registration ? "/login" : "/register"}>
                {registration ? t("Already have an account? Sign in") : t("New here? Create an account")}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
            <Link className="login-help" to="/help">
              <CircleHelp size={15} aria-hidden="true" />
              {t("Need help signing in?")}
            </Link>
          </footer>
        </section>
      </div>
    </>
  );
});
