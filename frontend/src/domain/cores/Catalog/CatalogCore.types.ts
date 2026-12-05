import type {
  ICatalogPackage,
  IDraftPackage,
  IDraftRate,
} from '../../types/Catalog/Catalog.types';

export interface ICatalogCore {
  createDraft: (catalog: ICatalogPackage[]) => IDraftPackage[];
  validateDraft: (draft: IDraftPackage[]) => ICatalogPackage[] | null;
  validRate: (row: IDraftRate) => boolean;
}
