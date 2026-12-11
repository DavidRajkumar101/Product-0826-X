import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell, AuthGate } from "./components/AppShell";
import { AuthProvider } from "./lib/auth";
import { CartProvider } from "./lib/cart";
import { LocationProvider } from "./lib/location";
import Home from "./pages/Home";
import ShopPage from "./pages/Shop";
import CartPage from "./pages/Cart";
import { BidDetail, BidsList, NewBid } from "./pages/Bids";
import { OrderDetailPage, OrdersList } from "./pages/Orders";
import Merchant from "./pages/Merchant";
import Rider from "./pages/Rider";
import Admin from "./pages/Admin";
import { Account, Login } from "./pages/Auth";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <CartProvider>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route
                path="*"
                element={
                  <AppShell>
                    <RoutedPages />
                  </AppShell>
                }
              />
            </Routes>
          </CartProvider>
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
        <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/shops/:id" element={<ShopPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route
          path="/bids"
          element={
            <AuthGate role="CUSTOMER">
              <BidsList />
            </AuthGate>
          }
        />
        <Route
          path="/bids/new"
          element={
            <AuthGate role="CUSTOMER">
              <NewBid />
            </AuthGate>
          }
        />
        <Route
          path="/bids/:id"
          element={
            <AuthGate role="CUSTOMER">
              <BidDetail />
            </AuthGate>
          }
        />
        <Route
          path="/orders"
          element={
            <AuthGate role="CUSTOMER">
              <OrdersList />
            </AuthGate>
          }
        />
        <Route
          path="/orders/:id"
          element={
            <AuthGate role="CUSTOMER">
              <OrderDetailPage />
            </AuthGate>
          }
        />
        <Route
          path="/merchant"
          element={
            <AuthGate role="MERCHANT">
              <Merchant />
            </AuthGate>
          }
        />
        <Route
          path="/rider"
          element={
            <AuthGate role="RIDER">
              <Rider />
            </AuthGate>
          }
        />
        <Route
          path="/admin"
          element={
            <AuthGate role="ADMIN">
              <Admin />
            </AuthGate>
          }
        />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}
