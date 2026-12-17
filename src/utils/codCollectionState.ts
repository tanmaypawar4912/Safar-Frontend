type Reference = string | { _id?: string; name?: string; email?: string } | null;

export type CodCollectionCorrection = {
  requestedAt?: string | null;
  requestedBy?: Reference;
  assignedDriver?: Reference;
  previousCollector?: Reference;
  previousPaidAt?: string | null;
  reason?: string;
  reconfirmedAt?: string | null;
  reconfirmedBy?: Reference;
};

export type CodBookingStateInput = {
  status: string;
  paymentMethod?: string;
  paymentStatus?: string;
  driver?: Reference;
  financialSnapshot?: { calculationStatus?: string } | null;
  payment?: {
    cashCollectedBy?: Reference;
    cashCollectedAt?: string | null;
    cashCollectionVerifiedAt?: string | null;
    cashCollectionCorrection?: CodCollectionCorrection | null;
  } | null;
};

function id(value?: Reference): string {
  return typeof value === "string" ? value : value?._id || "";
}

function validTimestamp(value?: string | null): boolean {
  return Boolean(value) && Number.isFinite(new Date(value!).getTime());
}

/** Mirrors the backend eligibility rules for display only. The server enforces all actions. */
export function getCodCollectionView(booking: CodBookingStateInput, actorId?: string) {
  const payment = booking.payment ?? {};
  const correction = payment.cashCollectionCorrection ?? {};
  const assignedDriverId = id(booking.driver);
  const collectorId = id(payment.cashCollectedBy);
  const deliveredCod = booking.status === "delivered" && booking.paymentMethod === "cash_on_delivery";
  const paid = deliveredCod && booking.paymentStatus === "paid";
  const verified = paid && validTimestamp(payment.cashCollectionVerifiedAt);
  const sameReporter = Boolean(assignedDriverId) && collectorId === assignedDriverId;
  const timestamp = validTimestamp(payment.cashCollectedAt);
  const isAssignedDriver = Boolean(assignedDriverId) && assignedDriverId === actorId;
  const hasRequest = validTimestamp(correction.requestedAt);
  const pendingRequest = hasRequest && !validTimestamp(correction.reconfirmedAt);
  const legacyEligible = !booking.financialSnapshot?.calculationStatus || booking.financialSnapshot.calculationStatus === "legacy";
  const correctionEligible = paid && Boolean(assignedDriverId) && !verified &&
    payment.cashCollectedAt == null && !sameReporter && legacyEligible;
  const canDriverCorrect = correctionEligible && isAssignedDriver && pendingRequest &&
    id(correction.assignedDriver) === assignedDriverId &&
    id(correction.previousCollector) === collectorId && Boolean(id(correction.requestedBy));
  const needsReconfirmation = paid && sameReporter && payment.cashCollectedAt == null && !verified && !pendingRequest;
  return {
    verified,
    sameReporter,
    pendingRequest,
    needsReconfirmation,
    canAdminVerify: paid && sameReporter && timestamp && !verified && !pendingRequest,
    canRequestCorrection: correctionEligible && !hasRequest,
    canDriverReconfirm: (needsReconfirmation && isAssignedDriver) || canDriverCorrect,
    canMarkCollected: deliveredCod && isAssignedDriver &&
      ["unpaid", "pending", "failed"].includes(booking.paymentStatus || "") &&
      !validTimestamp(payment.cashCollectionVerifiedAt) && !payment.cashCollectedBy &&
      payment.cashCollectedAt == null,
  };
}
