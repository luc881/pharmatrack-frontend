import { CONFIG } from 'src/global-config';

import { StoreSettingsView } from 'src/sections/site/view';

// ----------------------------------------------------------------------

const metadata = { title: `Ajustes de la tienda | Dashboard - ${CONFIG.appName}` };

export default function Page() {
  return (<><title>{metadata.title}</title><StoreSettingsView /></>);
}
