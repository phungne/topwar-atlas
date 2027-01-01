import type { IVersionedCatalog } from '../../../../domain/types/Topup/Topup.types';

export interface ICatalogEditorProps {
  catalog: IVersionedCatalog;
  onReload: (() => void) | undefined;
  onSaved: (saved: boolean) => void;
}
