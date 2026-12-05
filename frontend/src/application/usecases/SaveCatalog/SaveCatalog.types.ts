import type { CatalogPackage } from '../../../domain/types/Pricing/Pricing';

export interface ISaveCatalogVariables {
  catalog: CatalogPackage[];
  etag: string;
}
