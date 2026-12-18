import { lazy, Suspense, type ReactNode } from "react";
import { Route, Routes } from "react-router";

import PolicyPage from "./pages/public/PolicyPage";
import Home from "./pages/public/Home";
import PublicBooking from "./pages/public/PublicBooking";
import Business from "./pages/public/Business";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";

import ProtectedRoute from "./routes/ProtectedRoute";
import DashboardLayout from "./components/layout/DashboardLayout";
import ScrollToTop from "./components/routing/ScrollToTop";
import CustomerReviewNotification from "./components/customer/CustomerReviewNotification";

const CustomerDashboard = lazy(() => import("./pages/customer/CustomerDashboard"));
const CustomerProfile = lazy(() => import("./pages/customer/CustomerProfile"));
const BookDelivery = lazy(() => import("./pages/customer/BookDelivery"));
const MyOrders = lazy(() => import("./pages/customer/MyOrders"));
const BookingDetails = lazy(() => import("./pages/customer/BookingDetails"));
const CustomerReviews = lazy(() => import("./pages/customer/CustomerReviews"));
const CustomerComplaints = lazy(() => import("./pages/customer/CustomerComplaints"));

const DriverDashboard = lazy(() => import("./pages/driver/DriverDashboard"));
const DriverProfile = lazy(() => import("./pages/driver/DriverProfile"));
const DriverOnboarding = lazy(() => import("./pages/driver/DriverOnboarding"));
const DriverVerification = lazy(() => import("./pages/driver/DriverVerification"));
const DriverJobs = lazy(() => import("./pages/driver/DriverJobs"));
const DriverVehicleDetails = lazy(() => import("./pages/driver/DriverVehicleDetails"));
const DriverDocuments = lazy(() => import("./pages/driver/DriverDocuments"));
const DriverReviews = lazy(() => import("./pages/driver/DriverReviews"));
const DriverCompleted = lazy(() => import("./pages/driver/DriverCompleted"));
const DriverEarning = lazy(() => import("./pages/driver/DriverEarning"));

const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminDriverApprovals = lazy(() => import("./pages/admin/AdminDriverApprovals"));
const AdminDriverActivity = lazy(() => import("./pages/admin/AdminDriverActivity"));
const AdminDrivers = lazy(() => import("./pages/admin/AdminDrivers"));
const AdminBookings = lazy(() => import("./pages/admin/AdminBookings"));
const AdminCustomers = lazy(() => import("./pages/admin/AdminCustomers"));
const AdminVehicles = lazy(() => import("./pages/admin/AdminVehicles"));
const AdminPricing = lazy(() => import("./pages/admin/AdminPricing"));
const AdminComplaints = lazy(() => import("./pages/admin/AdminComplaints"));
const AdminReviews = lazy(() => import("./pages/admin/AdminReviews"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminEnterpriseEnquiries = lazy(() => import("./pages/admin/AdminEnterpriseEnquiries"));

type WorkspaceRole = "customer" | "driver" | "admin";

function WorkspaceRoute({
  role,
  children,
}: {
  role: WorkspaceRole;
  children: ReactNode;
}) {
  return (
    <ProtectedRoute allowedRoles={[role]}>
      <DashboardLayout role={role}>
        <Suspense fallback={<p role="status" className="p-5">Loading workspace…</p>}>
          {children}
        </Suspense>
      </DashboardLayout>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <>
      <ScrollToTop />
      <CustomerReviewNotification />
      <Routes>
      {/* Public routes */}
      <Route path="/" element={<Home />} />
      <Route path="/disclaimer" element={<PolicyPage policy="disclaimer" />} />
      <Route path="/privacy-policy" element={<PolicyPage policy="privacy" />} />
      <Route path="/terms-and-conditions" element={<PolicyPage policy="terms" />} />
      <Route path="/book" element={<PublicBooking />} />
      <Route path="/business" element={<Business />} />

      {/* Authentication routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Customer workspace */}
      <Route
        path="/customer"
        element={<WorkspaceRoute role="customer"><CustomerDashboard /></WorkspaceRoute>}
      />
      <Route
        path="/customer/profile"
        element={<WorkspaceRoute role="customer"><CustomerProfile /></WorkspaceRoute>}
      />
      <Route
        path="/customer/book"
        element={<WorkspaceRoute role="customer"><BookDelivery /></WorkspaceRoute>}
      />
      <Route
        path="/customer/orders"
        element={<WorkspaceRoute role="customer"><MyOrders /></WorkspaceRoute>}
      />
      <Route
        path="/customer/orders/:id"
        element={<WorkspaceRoute role="customer"><BookingDetails /></WorkspaceRoute>}
      />
      <Route
        path="/customer/reviews"
        element={<WorkspaceRoute role="customer"><CustomerReviews /></WorkspaceRoute>}
      />
      <Route
        path="/customer/complaints"
        element={<WorkspaceRoute role="customer"><CustomerComplaints /></WorkspaceRoute>}
      />

      {/* Driver workspace */}
      <Route
        path="/driver"
        element={<WorkspaceRoute role="driver"><DriverDashboard /></WorkspaceRoute>}
      />
      <Route
        path="/driver/jobs"
        element={<WorkspaceRoute role="driver"><DriverJobs /></WorkspaceRoute>}
      />
      <Route
        path="/driver/onboarding"
        element={<WorkspaceRoute role="driver"><DriverOnboarding /></WorkspaceRoute>}
      />
      <Route
        path="/driver/profile"
        element={<WorkspaceRoute role="driver"><DriverProfile /></WorkspaceRoute>}
      />
      <Route
        path="/driver/verification"
        element={<WorkspaceRoute role="driver"><DriverVerification /></WorkspaceRoute>}
      />
      <Route
        path="/driver/reviews"
        element={<WorkspaceRoute role="driver"><DriverReviews /></WorkspaceRoute>}
      />
      <Route
        path="/driver/completed"
        element={<WorkspaceRoute role="driver"><DriverCompleted /></WorkspaceRoute>}
      />
      <Route
        path="/driver/earnings"
        element={<WorkspaceRoute role="driver"><DriverEarning /></WorkspaceRoute>}
      />
      <Route
        path="/driver/vehicles"
        element={<WorkspaceRoute role="driver"><DriverVehicleDetails /></WorkspaceRoute>}
      />
      <Route
        path="/driver/documents"
        element={<WorkspaceRoute role="driver"><DriverDocuments /></WorkspaceRoute>}
      />

      {/* Admin workspace */}
      <Route
        path="/admin"
        element={<WorkspaceRoute role="admin"><AdminDashboard /></WorkspaceRoute>}
      />
      <Route
        path="/admin/bookings"
        element={<WorkspaceRoute role="admin"><AdminBookings /></WorkspaceRoute>}
      />
      <Route
        path="/admin/customers"
        element={<WorkspaceRoute role="admin"><AdminCustomers /></WorkspaceRoute>}
      />
      <Route
        path="/admin/drivers"
        element={<WorkspaceRoute role="admin"><AdminDrivers /></WorkspaceRoute>}
      />
      <Route
        path="/admin/driver-approvals"
        element={<WorkspaceRoute role="admin"><AdminDriverApprovals /></WorkspaceRoute>}
      />
      <Route
        path="/admin/driver-activity"
        element={<WorkspaceRoute role="admin"><AdminDriverActivity /></WorkspaceRoute>}
      />
      <Route
        path="/admin/vehicles"
        element={<WorkspaceRoute role="admin"><AdminVehicles /></WorkspaceRoute>}
      />
      <Route
        path="/admin/pricing"
        element={<WorkspaceRoute role="admin"><AdminPricing /></WorkspaceRoute>}
      />
      <Route
        path="/admin/complaints"
        element={<WorkspaceRoute role="admin"><AdminComplaints /></WorkspaceRoute>}
      />
      <Route
        path="/admin/reviews"
        element={<WorkspaceRoute role="admin"><AdminReviews /></WorkspaceRoute>}
      />
      <Route
        path="/admin/settings"
        element={<WorkspaceRoute role="admin"><AdminSettings /></WorkspaceRoute>}
      />
      <Route
        path="/admin/payments"
        element={<WorkspaceRoute role="admin"><AdminPayments /></WorkspaceRoute>}
      />
      <Route
        path="/admin/enterprise-enquiries"
        element={<WorkspaceRoute role="admin"><AdminEnterpriseEnquiries /></WorkspaceRoute>}
      />

      {/* Fallback */}
      <Route path="*" element={<Home />} />
      </Routes>
    </>
  );
}

export default App;