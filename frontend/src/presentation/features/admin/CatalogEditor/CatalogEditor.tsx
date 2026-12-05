import { useState, type FormEvent } from 'react';
import { saveCatalogMutationOptions } from '../../../../application/usecases/SaveCatalog/SaveCatalog';
import {
  createDraft,
  validateDraft,
  validRate,
  type DraftRate,
} from '../../../../domain/types/Catalog/Catalog';
import { RequestError } from '../../../../domain/types/Request/Request';
import { Alert } from '../../../components/atoms/Alert/Alert';
import { Button } from '../../../components/atoms/Button/Button';
import { VirtualTable } from '../../../components/organisms/VirtualTable/VirtualTable';
import { useLocale } from '../../../locales/UseLocale/useLocale';
import { requestError } from '../../../utils/RequestError/RequestError';
import { useGateway } from '../../../hooks/UseGateway/useGateway';
import type { ICatalogEditorProps } from './CatalogEditor.types';

export const CatalogEditor = ({ catalog, onReload }: ICatalogEditorProps) => {
  const { t, money } = useLocale();
  const queryClient = useQueryClient();
  const save = useMutation(
    saveCatalogMutationOptions(useGateway(), queryClient),
  );
  const [draft, setDraft] = useState(() => createDraft(catalog.packages));
  const [selected, setSelected] = useState<number>(
    catalog.packages[0]?.package ?? 0,
  );
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState(false);
  const [field, setField] = useState<string>();
  const pack = draft.find((entry) => entry.denomination === selected);
  const conflict =
    save.error instanceof RequestError &&
    (save.error.status === 409 || save.error.status === 428);

  const updateRates = (update: (rates: DraftRate[]) => DraftRate[]) => {
    setSaved(false);
    setInvalid(false);
    setDraft((previous) =>
      previous.map((entry) =>
        entry.denomination === selected
          ? { ...entry, rates: update(entry.rates) }
          : entry,
      ),
    );
  };

  const changeRate = (id: number, key: 'code' | 'amount', value: string) => {
    updateRates((rates) =>
      rates.map((rate) =>
        rate.id === id
          ? { ...rate, [key]: key === 'code' ? value.toUpperCase() : value }
          : rate,
      ),
    );
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const packages = validateDraft(draft);
    setInvalid(!packages);
    setSaved(false);
    if (!packages) return;
    save.mutate(
      { catalog: packages, etag: catalog.etag },
      {
        onSuccess: () => {
          setSaved(true);
          setField(undefined);
          onReload();
        },
        onError: (error) => {
          if (error instanceof RequestError) setField(error.field);
        },
      },
    );
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      {save.error && (
        <Alert
          variant="error"
          action={
            conflict && (
              <Button variant="secondary" onClick={onReload}>
                {t('reloadCatalog')}
              </Button>
            )
          }
        >
          {requestError(save.error)} {field && <code>{field}</code>}
        </Alert>
      )}
      {invalid && <Alert variant="error">{t('invalidCatalog')}</Alert>}
      {saved && <Alert variant="success">{t('saved')}</Alert>}
      {pack && (
        <>
          <label className="field max-w-xs">
            {t('selectPackage')}
            <select
              value={selected}
              disabled={save.isPending}
              onChange={(event) => setSelected(Number(event.target.value))}
            >
              {draft.map((entry) => (
                <option key={entry.denomination} value={entry.denomination}>
                  {money.format(entry.denomination)}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-slate-600">{t('editNote')}</p>
          <VirtualTable
            label={t('adminTitle')}
            headers={[t('code'), t('price'), t('actions')]}
            rows={pack.rates}
            getRowKey={(rate) => rate.id}
            renderRow={(rate) => (
              <>
                <td className="table-cell">
                  <input
                    className="table-input"
                    aria-label={`${t('code')} ${rate.id + 1}`}
                    maxLength={3}
                    value={rate.code}
                    disabled={save.isPending || rate.code === 'VND'}
                    onChange={(event) =>
                      changeRate(rate.id, 'code', event.target.value)
                    }
                    required
                  />
                </td>
                <td className="table-cell">
                  <input
                    className="table-input"
                    type="number"
                    aria-label={`${t('price')} ${rate.code || rate.id + 1}`}
                    step="any"
                    value={rate.amount}
                    disabled={save.isPending || rate.code === 'VND'}
                    aria-invalid={invalid && !validRate(rate)}
                    onChange={(event) =>
                      changeRate(rate.id, 'amount', event.target.value)
                    }
                    required
                  />
                </td>
                <td className="table-cell">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={save.isPending || rate.code === 'VND'}
                    aria-label={`${t('remove')} ${rate.code || rate.id + 1}`}
                    onClick={() =>
                      updateRates((rates) =>
                        rates.filter((item) => item.id !== rate.id),
                      )
                    }
                  >
                    {t('remove')}
                  </Button>
                </td>
              </>
            )}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={save.isPending}
              onClick={() =>
                updateRates((rates) => [
                  ...rates,
                  {
                    id: Math.max(-1, ...rates.map((row) => row.id)) + 1,
                    code: '',
                    amount: '',
                  },
                ])
              }
            >
              {t('addCurrency')}
            </Button>
            <Button type="submit" disabled={save.isPending || conflict}>
              {save.isPending ? t('saving') : t('save')}
            </Button>
          </div>
        </>
      )}
    </form>
  );
};
import { useMutation, useQueryClient } from '@tanstack/react-query';
