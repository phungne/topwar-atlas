import type { IVersionedCatalog } from '../../../../domain/types/Topup/Topup.types';

export interface ICatalogEditorProps {
  catalog: IVersionedCatalog;
  onReload: () => void;
  onSaved: (saved: boolean) => void;
}
