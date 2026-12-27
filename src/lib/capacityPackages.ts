export type CapacityPackageId = 'cap_10' | 'cap_20' | 'cap_50' | 'cap_100';

export interface CapacityPackageDefinition {
  id: CapacityPackageId;
  guests: number;
  defaultPrice: number;
  tierOrder: number;
  label: string;
}

export const CAPACITY_PACKAGES: readonly CapacityPackageDefinition[] = [
  { id: 'cap_10', guests: 10, defaultPrice: 80, tierOrder: 1, label: '+10 Guests' },
  { id: 'cap_20', guests: 20, defaultPrice: 150, tierOrder: 2, label: '+20 Guests' },
  { id: 'cap_50', guests: 50, defaultPrice: 300, tierOrder: 3, label: '+50 Guests' },
  { id: 'cap_100', guests: 100, defaultPrice: 500, tierOrder: 4, label: '+100 Guests' },
] as const;

export function formatPerGuestPrice(price: number, guests: number): string {
  if (!Number.isFinite(price) || !Number.isFinite(guests) || guests <= 0) return '₱0';
  const rate = price / guests;
  const rounded = Math.round(rate * 100) / 100;
  return Number.isInteger(rounded) ? `₱${rounded}` : `₱${rounded.toFixed(2)}`;
}

export const CAPACITY_PACKAGE_BY_ID: Record<CapacityPackageId, CapacityPackageDefinition> = {
  cap_10: CAPACITY_PACKAGES[0],
  cap_20: CAPACITY_PACKAGES[1],
  cap_50: CAPACITY_PACKAGES[2],
  cap_100: CAPACITY_PACKAGES[3],
};

export interface ActiveCapacityPackage {
  packageId: CapacityPackageId;
  guests: number;
  pricePaid: number;
  orderId: string;
  activatedAt: string;
  approvedBy: string;
  approvedByEmail?: string;
}

export interface PricedCapacityPackage extends CapacityPackageDefinition {
  price: number;
  upgradePrice: number;
  deltaGuests: number;
  isUpgrade: boolean;
  isCurrent: boolean;
  eligible: boolean;
  disabledReason: 'active_same' | 'downgrade_not_allowed' | 'pending_order_exists' | null;
}

export function isValidCapacityPackageId(value: unknown): value is CapacityPackageId {
  return (
    typeof value === 'string' &&
    (value === 'cap_10' || value === 'cap_20' || value === 'cap_50' || value === 'cap_100')
  );
}

/**
 * Resolves package prices strictly from trusted app_config fields with safe fallbacks
 * to the canonical baseline prices (80, 150, 300, 500 PHP).
 * Rejects negative, NaN, or non-monotonic config overrides so upgrade math can never go negative.
 */
export function resolvePackagePricesFromConfig(
  appConfig?: Record<string, any> | null
): Record<CapacityPackageId, number> {
  const safePrice = (raw: unknown, fallback: number): number => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || num > 1_000_000) return fallback;
    return Math.round(num);
  };

  const p10 = safePrice(appConfig?.price10Guests, CAPACITY_PACKAGE_BY_ID.cap_10.defaultPrice);
  const p20 = safePrice(appConfig?.price20Guests, CAPACITY_PACKAGE_BY_ID.cap_20.defaultPrice);
  const p50 = safePrice(appConfig?.price50Guests, CAPACITY_PACKAGE_BY_ID.cap_50.defaultPrice);
  const p100 = safePrice(appConfig?.price100Guests, CAPACITY_PACKAGE_BY_ID.cap_100.defaultPrice);

  // Enforce monotonic non-decreasing pricing across tiers so upgrades never yield negative fees.
  if (p10 <= p20 && p20 <= p50 && p50 <= p100) {
    return {
      cap_10: p10,
      cap_20: p20,
      cap_50: p50,
      cap_100: p100,
    };
  }

  return {
    cap_10: CAPACITY_PACKAGE_BY_ID.cap_10.defaultPrice,
    cap_20: CAPACITY_PACKAGE_BY_ID.cap_20.defaultPrice,
    cap_50: CAPACITY_PACKAGE_BY_ID.cap_50.defaultPrice,
    cap_100: CAPACITY_PACKAGE_BY_ID.cap_100.defaultPrice,
  };
}

export type QuoteFailureCode =
  | 'INVALID_PACKAGE'
  | 'SAME_PACKAGE'
  | 'DOWNGRADE_NOT_ALLOWED'
  | 'INVALID_UPGRADE_AMOUNT';

export interface UpgradeQuoteSuccess {
  ok: true;
  targetPackage: CapacityPackageDefinition;
  targetFullPrice: number;
  previousPackageId: CapacityPackageId | null;
  previousGuests: number;
  previousPricePaid: number;
  amountDue: number;
  deltaGuests: number;
  isUpgrade: boolean;
}

export interface UpgradeQuoteFailure {
  ok: false;
  code: QuoteFailureCode;
  message: string;
}

/**
 * Pure authoritative pricing and eligibility calculator.
 * Enforces:
 * - Single active package per event
 * - No stacking or repeat purchases of the same package
 * - No downgrades while a package is active
 * - Upgrade pays strictly the difference between new and current package price
 */
export function calculateCapacityUpgradeQuote(params: {
  activePackage?: ActiveCapacityPackage | null;
  targetPackageId: unknown;
  prices: Record<CapacityPackageId, number>;
}): UpgradeQuoteSuccess | UpgradeQuoteFailure {
  const { activePackage, targetPackageId, prices } = params;

  if (!isValidCapacityPackageId(targetPackageId)) {
    return {
      ok: false,
      code: 'INVALID_PACKAGE',
      message: 'Invalid capacity package selected.',
    };
  }

  const targetPkg = CAPACITY_PACKAGE_BY_ID[targetPackageId];
  const targetFullPrice = prices[targetPkg.id];

  if (!activePackage || !isValidCapacityPackageId(activePackage.packageId)) {
    return {
      ok: true,
      targetPackage: targetPkg,
      targetFullPrice,
      previousPackageId: null,
      previousGuests: 0,
      previousPricePaid: 0,
      amountDue: targetFullPrice,
      deltaGuests: targetPkg.guests,
      isUpgrade: false,
    };
  }

  const currentPkg = CAPACITY_PACKAGE_BY_ID[activePackage.packageId];
  if (targetPkg.id === currentPkg.id) {
    return {
      ok: false,
      code: 'SAME_PACKAGE',
      message: `The ${targetPkg.label} package is already active for this event.`,
    };
  }

  if (targetPkg.tierOrder < currentPkg.tierOrder) {
    return {
      ok: false,
      code: 'DOWNGRADE_NOT_ALLOWED',
      message: `Downgrades are not allowed while ${currentPkg.label} is active on this event.`,
    };
  }

  // Upgrade credit uses the trusted current tier price (or recorded verified pricePaid if lower and non-negative)
  const currentTierPrice = prices[currentPkg.id];
  const recordedPaid =
    typeof activePackage.pricePaid === 'number' && Number.isFinite(activePackage.pricePaid) && activePackage.pricePaid >= 0
      ? Math.min(activePackage.pricePaid, currentTierPrice)
      : currentTierPrice;

  const amountDue = targetFullPrice - recordedPaid;
  if (!Number.isFinite(amountDue) || amountDue <= 0) {
    return {
      ok: false,
      code: 'INVALID_UPGRADE_AMOUNT',
      message: 'Upgrade price difference could not be calculated safely.',
    };
  }

  return {
    ok: true,
    targetPackage: targetPkg,
    targetFullPrice,
    previousPackageId: currentPkg.id,
    previousGuests: currentPkg.guests,
    previousPricePaid: recordedPaid,
    amountDue,
    deltaGuests: targetPkg.guests - currentPkg.guests,
    isUpgrade: true,
  };
}

export function buildPricedPackageOptions(params: {
  activePackage?: ActiveCapacityPackage | null;
  prices: Record<CapacityPackageId, number>;
  hasPendingOrder: boolean;
}): PricedCapacityPackage[] {
  const { activePackage, prices, hasPendingOrder } = params;
  const activeId = activePackage && isValidCapacityPackageId(activePackage.packageId)
    ? activePackage.packageId
    : null;

  return CAPACITY_PACKAGES.map((pkg) => {
    const quote = calculateCapacityUpgradeQuote({
      activePackage,
      targetPackageId: pkg.id,
      prices,
    });

    if (!quote.ok) {
      const failure = quote as UpgradeQuoteFailure;
      return {
        ...pkg,
        price: prices[pkg.id],
        upgradePrice: prices[pkg.id],
        deltaGuests: 0,
        isUpgrade: false,
        isCurrent: pkg.id === activeId,
        eligible: false,
        disabledReason:
          failure.code === 'SAME_PACKAGE' ? 'active_same' : 'downgrade_not_allowed',
      };
    }

    return {
      ...pkg,
      price: prices[pkg.id],
      upgradePrice: quote.amountDue,
      deltaGuests: quote.deltaGuests,
      isUpgrade: quote.isUpgrade,
      isCurrent: false,
      eligible: !hasPendingOrder,
      disabledReason: hasPendingOrder ? 'pending_order_exists' : null,
    };
  });
}
