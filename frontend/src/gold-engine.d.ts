declare module '*gold-engine.mjs' {
  import type { TGoldRowReason } from './domain/constants/Gold.constants.types';
  import type {
    IGoldData,
    TGoldCurrency,
  } from './domain/types/Topup/Topup.types';

  export const goldCurrencies: readonly TGoldCurrency[];

  export const isValidGoldTarget: (value: string | number) => boolean;

  export const isValidVisaPercent: (value: string) => boolean;

  export const normalizeGoldResponse: (payload: unknown) => IGoldData;

  export type TGoldPart = {
    packageVnd: number;
    rate: Record<TGoldCurrency, number>;
    count: number;
  };

  export type TGoldCard = {
    price: number;
    gold: number;
    bonus: number;
    monthly: boolean;
  };

  export type TGoldRow = {
    currency: TGoldCurrency;
    goldInBudget: number | null;
    requiredGold: number | null;
    fxStatus: 'fresh' | 'stale' | 'unavailable' | 'not-required';
    vndPerUnit: number | null;
    fxLastUpdatedAt: string | null;
    fxEvidence: { selectedProvider: string | null } | null;
    card: (TGoldCard & { parts: TGoldPart[] }) | null;
    goldTotal: number | null;
    surplusGold: number | null;
    rankable: boolean;
    reason: TGoldRowReason | null;
    beforeFeeVnd: number | null;
    feeVnd: number | null;
    totalVnd: number | null;
    rank: number | null;
    savingsVnd?: number | null;
  };

  export type TGoldRanking = {
    budgetVnd: number;
    basket: TGoldPart[];
    sourceGold: number;
    remainingGold: number;
    rows: TGoldRow[];
  };

  export const rankGoldOffers: (
    data: IGoldData,
    currency: string,
    target: number,
    visaPercent: number,
    includeMonthly?: boolean,
  ) => TGoldRanking;
}
