import { useCallback, useMemo, useState } from 'react';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { navigate, useRouteBase } from '../../navigation/router';

/**
 * useServerRecords: the state a master-data screen needs to list its records page by page from the server
 * (DynamicListView / UniversalDataView server mode, see common/useServerList.js).
 *
 *   const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords({
 *     model: 'country',            backend table (POST /records/{model}/search)
 *     service: countryService,     getById(id) loads the full record for the form
 *     fields, mapRecord, sortFields, domain   passed on to the `server` object (keep them module constants)
 *   });
 *
 * - data / setData: the rows on screen (pass setData as onRowsChange), used for the form's previous / next.
 * - refresh(): reload the list (after a save or a delete).
 * - fetchRecord(record): the full record (all form fields); null (after telling the user and going back to
 *   the list) when a record opened by its URL no longer exists.
 * - lookup(id): for useRecordRoute, so a URL can open a record that is not on the page loaded.
 */
export default function useServerRecords({ model, service, fields, mapRecord, sortFields, domain }) {
  const { activeCompanyId } = useCompany();
  const notify = useNotify();
  const base = useRouteBase();
  const [data, setData] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  const server = useMemo(() => ({
    model,
    domain,
    fields,
    mapRecord,
    sortFields,
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [model, domain, fields, mapRecord, sortFields, reloadKey, activeCompanyId]);

  const fetchRecord = useCallback(async (record) => {
    if (!record?.id || !service?.getById) return record;
    try {
      return (await service.getById(record.id)) || record;
    } catch {
      // A row of the list: open what we have. Only an id (a link): the record is gone or not visible.
      if (Object.keys(record).length > 1) return record;
      notify.error('This record does not exist or is no longer available.');
      navigate(base, { replace: true });
      return null;
    }
  }, [service, notify, base]);

  const lookup = useCallback(
    (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
    [data],
  );

  return { data, setData, server, refresh, fetchRecord, lookup };
}
