import { type FormEvent, useState } from 'react';

import { saveCatalogUseCase } from '../../../../application/usecases/SaveCatalogUseCase/SaveCatalogUseCase';
import { catalogCore } from '../../../../domain/cores/Catalog/CatalogCore';
import type { IDraftRate } from '../../../../domain/types/Catalog/Catalog.types';
import { RequestError } from '../../../../domain/types/Request/Request';
import { Alert } from '../../../components/atoms/Alert/Alert';
import { Button } from '../../../components/atoms/Button/Button';
import { VirtualTable } from '../../../components/organisms/VirtualTable/VirtualTable';
import { useGateway } from '../../../hooks/UseGateway/useGateway';
import { useLocale } from '../../../hooks/UseLocale/useLocale';
import { requestError } from '../../../utils/RequestError/RequestError';
import type { ICatalogEditorProps } from './CatalogEditor.types';

export const CatalogEditor = ({ catalog, onReload }: ICatalogEditorProps) => {
  const { t, money } = useLocale();
  const queryClient = useQueryClient();
  const save = useMutation(saveCatalogUseCase(useGateway(), queryClient));
  const [draft, setDraft] = useState(() =>
    catalogCore.createDraft(catalog.packages),
  );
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

  const updateRates = (update: (rates: IDraftRate[]) => IDraftRate[]) => {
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
    const packages = catalogCore.validateDraft(draft);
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
          action={
            conflict && (
              <Button variant="secondary" onClick={onReload}>
                {t('reloadCatalog')}
              </Button>
            )
          }
          variant="error"
        >
          {requestError(save.error)} {field && <code>{field}</code>}
        </Alert>
      )}
      {invalid && <Alert variant="error">{t('invalidCatalog')}</Alert>}
      {saved && <Alert variant="success">{t('saved')}</Alert>}
      {pack && (
        <>
          <DropDown
            className="max-w-xs"
            disabled={save.isPending}
            label={t('selectPackage')}
            value={selected}
            onValueChange={(value) => setSelected(Number(value))}
          >
            {draft.map((entry) => (
              <option key={entry.denomination} value={entry.denomination}>
                {money.format(entry.denomination)}
              </option>
            ))}
          </DropDown>
          <p className="text-sm text-slate-600">{t('editNote')}</p>
          <VirtualTable
            getRowKey={(rate) => rate.id}
            headers={[t('code'), t('price'), t('actions')]}
            label={t('adminTitle')}
            renderRow={(rate) => (
              <>
                <td className="table-cell">
                  <TextField
                    required
                    accessibleLabel={`${t('code')} ${rate.id + 1}`}
                    className="w-full"
                    disabled={save.isPending || rate.code === 'VND'}
                    maxLength={3}
                    value={rate.code}
                    onChange={(event) =>
                      changeRate(rate.id, 'code', event.target.value)
                    }
                  />
                </td>
                <td className="table-cell">
                  <TextField
                    required
                    accessibleLabel={`${t('price')} ${rate.code || rate.id + 1}`}
                    className="w-full"
                    disabled={save.isPending || rate.code === 'VND'}
                    error={invalid && !catalogCore.validRate(rate)}
                    step="any"
                    type="number"
                    value={rate.amount}
                    onChange={(event) =>
                      changeRate(rate.id, 'amount', event.target.value)
                    }
                  />
                </td>
                <td className="table-cell">
                  <Button
                    aria-label={`${t('remove')} ${rate.code || rate.id + 1}`}
                    disabled={save.isPending || rate.code === 'VND'}
                    type="button"
                    variant="secondary"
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
            rows={pack.rates}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={save.isPending}
              type="button"
              variant="secondary"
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
            <Button disabled={save.isPending || conflict} type="submit">
              {save.isPending ? t('saving') : t('save')}
            </Button>
          </div>
        </>
      )}
    </form>
  );
};

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { DropDown } from '../../../components/atoms/DropDown/DropDown';
import { TextField } from '../../../components/atoms/TextField/TextField';
