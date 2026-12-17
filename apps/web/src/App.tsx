import { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell, AuthGate } from "./components/AppShell";
import { AmbientBackground } from "./components/AmbientBackground";
import { AuthProvider } from "./lib/auth";
import { CartProvider } from "./lib/cart";
import { LocationProvider } from "./lib/location";
import { I18nProvider } from "./lib/i18n";
const Home = lazy(() => import("./pages/Home"));
const ShopPage = lazy(() => import("./pages/Shop"));
const CartPage = lazy(() => import("./pages/Cart"));
const Merchant = lazy(() => import("./pages/Merchant"));
const Rider = lazy(() => import("./pages/Rider"));
const Admin = lazy(() => import("./pages/Admin"));
const BidsList = lazy(() => import("./pages/Bids").then((module) => ({ default: module.BidsList })));
const NewBid = lazy(() => import("./pages/Bids").then((module) => ({ default: module.NewBid })));
const BidDetail = lazy(() => import("./pages/Bids").then((module) => ({ default: module.BidDetail })));
const OrdersList = lazy(() => import("./pages/Orders").then((module) => ({ default: module.OrdersList })));
const OrderDetailPage = lazy(() => import("./pages/Orders").then((module) => ({ default: module.OrderDetailPage })));
const Login = lazy(() => import("./pages/Auth").then((module) => ({ default: module.Login })));
const Account = lazy(() => import("./pages/Auth").then((module) => ({ default: module.Account })));
const SearchPage = lazy(() => import("./pages/Search"));
const Help = lazy(() => import("./pages/Help"));

function RouteLoader({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div className={`route-loader ${fullScreen ? "full-screen" : ""}`} role="status">
      <span className="loading-spinner" />
      <span>Preparing your experience…</span>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AmbientBackground />
      <AuthProvider>
        <LocationProvider>
          <I18nProvider>
            <CartProvider>
            <Suspense fallback={<RouteLoader fullScreen />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="*" element={<AppShell><RoutedPages /></AppShell>} />
              </Routes>
            </Suspense>
            </CartProvider>
          </I18nProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

function RoutedPages() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.2 }}
      >
        <Suspense fallback={<RouteLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/help" element={<AuthGate><Help /></AuthGate>} />
            <Route path="/shops/:id" element={<ShopPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/bids" element={<AuthGate role="CUSTOMER"><BidsList /></AuthGate>} />
            <Route path="/bids/new" element={<AuthGate role="CUSTOMER"><NewBid /></AuthGate>} />
            <Route path="/bids/:id" element={<AuthGate role="CUSTOMER"><BidDetail /></AuthGate>} />
            <Route path="/orders" element={<AuthGate role="CUSTOMER"><OrdersList /></AuthGate>} />
            <Route path="/orders/:id" element={<AuthGate role="CUSTOMER"><OrderDetailPage /></AuthGate>} />
            <Route path="/merchant" element={<AuthGate role="MERCHANT"><Merchant /></AuthGate>} />
            <Route path="/rider" element={<AuthGate role="RIDER"><Rider /></AuthGate>} />
            <Route path="/admin" element={<AuthGate role="ADMIN"><Admin /></AuthGate>} />
            <Route path="/account" element={<Account />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}
