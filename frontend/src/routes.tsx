import {
  createRootRoute, createRoute, createRouter, RouterProvider, useNavigate, useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import {
  AccountAssetDetail, AccountDetail, Accounts, Help, History, Login, NotFound, Overview, Redirect, Root,
} from "./App";
import { SessionNode } from "./data/session";
import { verificationCapabilities } from "./VerificationStatus";
import { Profile, ProfileSecurity, ProfileVerification } from "./Profile";
import { AddressBook } from "./WalletActions";
import { NotificationLayer } from "./notifications";
import {
  addressBookSearchSchema, historySearchSchema, parseSearch, returnLink, stringifySearch,
} from "./walletNavigation";

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface HistoryState {
    /** Wallet screen to resume after sign-in or from a profile subpage; checked with `walletReturnPath`. */
    returnTo?: string;
  }
  interface StaticDataRouteOption {
    /** Reachable while signed out. Every other route sends signed-out visitors to /login. */
    public?: boolean;
  }
}

// Sign-in state lives in the session node, so the guards render in the layouts and in SignIn rather than in
// `beforeLoad`: PublicLayout only shows `public` routes, and the signed-in shell sends /login and /register back.

const SignIn = observer(function SignIn({ registration = false }: { registration?: boolean }) {
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const returnTo = useRouterState({ select: (state) => state.location.state.returnTo });
  if (session.signedIn) {
    if (!returnTo && !session.result.session?.capabilities?.includes("accounts.read"))
      return <Redirect to="/profile" replace />;
    return <Redirect {...returnLink(returnTo)} replace />;
  }
  return <Login key={registration ? "register" : "login"} registration={registration} />;
});

// Only rendered inside the signed-in shell, which guarantees a session.
const ProfilePage = observer(function ProfilePage() {
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const navigate = useNavigate();
  return <Profile session={session.result.session!} onSignOut={async () => {
    await session.actions.signOut();
    void navigate({ to: "/login", replace: true });
  }} />;
});
const WithCsrf = observer(function WithCsrf({ children }: { children: (csrf: string) => ReactNode }) {
  return children(FrondReact.useNode(SessionNode, Frond.Args.none).csrfToken!);
});

const RequireCapability = observer(function RequireCapability({ name, children }: { name: string | readonly string[]; children: ReactNode }) {
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const accepted = typeof name === "string" ? [name] : name;
  return accepted.some(capability => session.result.session?.capabilities?.includes(capability)) ? children : <Redirect to="/profile" replace />;
});

const page = {
  overview: () => <RequireCapability name="accounts.read"><Overview /></RequireCapability>,
  accounts: () => <RequireCapability name="accounts.read"><Accounts /></RequireCapability>,
  account: () => <RequireCapability name="accounts.read"><AccountDetail /></RequireCapability>,
  accountAsset: () => <RequireCapability name="accounts.read"><AccountAssetDetail /></RequireCapability>,
  history: () => <RequireCapability name="accounts.read"><History /></RequireCapability>,
  addressBook: () => <RequireCapability name="accounts.read"><WithCsrf>{(csrf) => <AddressBook csrf={csrf} />}</WithCsrf></RequireCapability>,
  profile: () => <ProfilePage />,
  verification: () => <RequireCapability name={verificationCapabilities}><ProfileVerification /></RequireCapability>,
  security: () => <ProfileSecurity />,
  toProfile: () => <Redirect to="/profile" replace />,
  help: () => <Help />,
  login: () => <SignIn />,
  register: () => <SignIn registration />,
};

const rootRoute = createRootRoute({
  component: () => <Root />,
  notFoundComponent: () => <NotFound />,
});
// Each route is its own constant: routes created inline in `addChildren([...])` lose their typed paths.
const parent = { getParentRoute: () => rootRoute };
const publicRoute = { public: true };
const route = {
  home: createRoute({ ...parent, path: "/", component: page.overview }),
  accounts: createRoute({ ...parent, path: "/accounts", component: page.accounts }),
  account: createRoute({ ...parent, path: "/accounts/$id", component: page.account }),
  accountAsset: createRoute({ ...parent, path: "/accounts/$id/assets/$asset", component: page.accountAsset }),
  history: createRoute({ ...parent, path: "/history", validateSearch: historySearchSchema, component: page.history }),
  addressBook: createRoute({ ...parent, path: "/address-book", validateSearch: addressBookSearchSchema, component: page.addressBook }),
  profile: createRoute({ ...parent, path: "/profile", component: page.profile }),
  verification: createRoute({ ...parent, path: "/profile/verification", component: page.verification }),
  security: createRoute({ ...parent, path: "/profile/security", component: page.security }),
  connection: createRoute({ ...parent, path: "/profile/connection", component: page.toProfile }),
  settings: createRoute({ ...parent, path: "/settings", component: page.toProfile }),
  help: createRoute({ ...parent, path: "/help", staticData: publicRoute, component: page.help }),
  login: createRoute({ ...parent, path: "/login", staticData: publicRoute, component: page.login }),
  register: createRoute({ ...parent, path: "/register", staticData: publicRoute, component: page.register }),
};
const routeTree = rootRoute.addChildren(Object.values(route));

export const router = createRouter({
  routeTree,
  parseSearch,
  stringifySearch,
  // Scroll to the top on new pages and restore the position on back/forward; search-only updates opt out.
  scrollRestoration: true,
});

export function App() {
  return (
    <>
      <RouterProvider router={router} />
      <NotificationLayer />
    </>
  );
}
