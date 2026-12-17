import { CheckCircle2, Clock3, Truck, XCircle } from "lucide-react";
import "./CustomerOrderStatus.css";

export function customerOrderState(status: string) {
  if (status === "delivered") return "completed";
  if (status === "cancelled") return "cancelled";
  if (status === "pending") return "pending";
  return "active";
}

export function isActiveCustomerOrder(status: string) {
  const state = customerOrderState(status);
  return state === "active" || state === "pending";
}

export default function CustomerOrderStatus({ status }: { status: string }) {
  const state = customerOrderState(status);
  const Icon = state === "completed" ? CheckCircle2 : state === "cancelled" ? XCircle : state === "pending" ? Clock3 : Truck;
  const label = status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  return (
    <span className={`safar-order-status safar-order-status--${state}`}>
      <Icon size={14} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function CustomerOrderActivity({ status }: { status: string }) {
  if (!isActiveCustomerOrder(status)) return null;
  return (
    <span className="safar-order-activity">
      <span aria-hidden="true" />
      {status === "pending" ? "Awaiting assignment" : "In progress"}
    </span>
  );
}
