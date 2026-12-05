import type { IVersionedCatalog } from '../../../../application/Topup/Topup';

export interface ICatalogEditorProps {
  catalog: IVersionedCatalog;
  onReload: () => void;
}
