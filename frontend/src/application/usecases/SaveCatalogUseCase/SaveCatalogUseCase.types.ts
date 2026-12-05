import type { ICatalogPackage } from '../../../domain/types/Catalog/Catalog.types';

export interface ISaveCatalogParams {
  catalog: ICatalogPackage[];
  etag: string;
}
