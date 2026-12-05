import type { CatalogPackage } from '../../../domain/Pricing/Pricing';

export interface ISaveCatalogVariables {
  catalog: CatalogPackage[];
  etag: string;
}
