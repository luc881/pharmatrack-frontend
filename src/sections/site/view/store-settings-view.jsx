import { useState, useEffect } from 'react';

import Card from '@mui/material/Card';
import Radio from '@mui/material/Radio';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import RadioGroup from '@mui/material/RadioGroup';
import Typography from '@mui/material/Typography';
import FormControlLabel from '@mui/material/FormControlLabel';

import { paths } from 'src/routes/paths';

import { mxToday } from 'src/utils/mx-day';

import { DashboardContent } from 'src/layouts/dashboard';
import { updateSiteSettings, useGetSiteSettings } from 'src/actions/site';

import { toast } from 'src/components/snackbar';
import { CustomBreadcrumbs } from 'src/components/custom-breadcrumbs';

// ----------------------------------------------------------------------
// Sitio web → Ajustes de la tienda: el ÚNICO lugar con los interruptores de
// la tienda en línea. Antes vivían regados (envíos en Pedidos, categorías en
// Especies y morphs) y no se encontraban.
// ----------------------------------------------------------------------

function Setting({ title, children, help }) {
  return (
    <Card sx={{ p: 3 }}>
      <Typography variant="subtitle1">{title}</Typography>
      {children}
      <Typography variant="body2" sx={{ mt: 1, color: 'text.secondary' }}>
        {help}
      </Typography>
    </Card>
  );
}

export function StoreSettingsView() {
  const { site, siteMutate } = useGetSiteSettings();
  const [saving, setSaving] = useState(false);

  const save = async (patch, message) => {
    setSaving(true);
    try {
      await siteMutate(await updateSiteSettings(patch), { revalidate: false });
      toast.success(message);
    } catch (error) {
      toast.error(error?.message || 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const disabled = !site || saving;
  const online = site?.checkout_mode === 'online';
  const shipping = site?.shipping_enabled ?? true;
  const browse = site?.show_category_browse ?? true;
  const promo = site?.promo_codes_enabled ?? false;
  const paused = site?.orders_paused ?? false;

  // Fecha y mensaje de la pausa: se escriben aquí y viajan con el interruptor
  // (o con su botón si la pausa ya está prendida)
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    setUntil(site?.orders_resume_on ?? '');
    setNote(site?.orders_pause_message ?? '');
  }, [site?.orders_resume_on, site?.orders_pause_message]);
  const pauseEdited = until !== (site?.orders_resume_on ?? '') || note !== (site?.orders_pause_message ?? '');
  const pastDate = paused && until && until <= mxToday();

  return (
    <DashboardContent>
      <CustomBreadcrumbs
        heading="Ajustes de la tienda"
        links={[{ name: 'Dashboard', href: paths.dashboard.root }, { name: 'Ajustes de la tienda' }]}
        sx={{ mb: 3 }}
      />

      <Stack spacing={3} sx={{ maxWidth: 720 }}>
        <Setting
          title="Pausa de pedidos"
          help={
            pastDate
              ? 'La fecha de regreso ya llegó: los pedidos ya se reciben aunque el interruptor siga prendido.'
              : paused
                ? `El sitio muestra el aviso y no acepta pedidos nuevos${until ? ' hasta esa fecha: ese día vuelven solos a las 00:00' : ' hasta que lo apagues'}. Los pedidos que ya tenías no se cancelan.`
                : 'Para vacaciones o fiestas: el sitio se sigue viendo, pero muestra un aviso y no acepta pedidos nuevos. Con fecha de regreso, ese día los pedidos vuelven solos.'
          }
        >
          <FormControlLabel
            disabled={disabled}
            control={
              <Switch
                checked={paused}
                onChange={(e) =>
                  save(
                    { orders_paused: e.target.checked, orders_resume_on: until, orders_pause_message: note.trim() },
                    e.target.checked ? 'Pedidos en pausa' : 'Pedidos reactivados'
                  )
                }
              />
            }
            label="Pausar pedidos"
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
            <TextField
              type="date"
              label="Volvemos el"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: mxToday() } }}
              helperText="Vacía: hasta que la apagues"
              sx={{ minWidth: 200 }}
            />
            <TextField
              fullWidth
              label="Mensaje"
              placeholder="Estamos de vacaciones de fin de año"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 120 } }}
              helperText="Sale en el aviso del sitio. Vacío: «Pedidos en pausa»"
            />
          </Stack>
          {paused && pauseEdited && (
            <Button
              variant="contained"
              disabled={disabled}
              onClick={() => save({ orders_resume_on: until, orders_pause_message: note.trim() }, 'Pausa actualizada')}
              sx={{ mt: 2 }}
            >
              Guardar fecha y mensaje
            </Button>
          )}
        </Setting>

        <Setting
          title="Cómo se cierran los pedidos"
          help={
            online
              ? 'La entrega en CDMX se paga en el sitio con Mercado Pago. El sitio muestra cuántos quedan y no deja pedir más de lo que hay.'
              : 'El sitio no cobra: el pedido se guarda y se abre WhatsApp con el resumen. Solo dice Disponible o Agotado, sin cantidades.'
          }
        >
          <RadioGroup
            row
            value={site?.checkout_mode ?? 'whatsapp'}
            onChange={(e) =>
              save(
                { checkout_mode: e.target.value },
                e.target.value === 'online' ? 'Pago en línea activado' : 'Pedidos por WhatsApp'
              )
            }
          >
            <FormControlLabel value="whatsapp" disabled={disabled} control={<Radio />} label="Solo WhatsApp" />
            <FormControlLabel value="online" disabled={disabled} control={<Radio />} label="Pago en línea" />
          </RadioGroup>
        </Setting>

        <Setting
          title="Envíos"
          help={
            shipping
              ? 'El sitio ofrece envío a domicilio y su rastreo; se cotiza y se cobra por WhatsApp.'
              : 'Solo entrega en persona en CDMX: el sitio no menciona envíos ni rastreo, y no acepta pedidos con envío.'
          }
        >
          <FormControlLabel
            disabled={disabled}
            control={
              <Switch
                checked={shipping}
                onChange={(e) =>
                  save({ shipping_enabled: e.target.checked }, e.target.checked ? 'Envíos activados' : 'Solo entrega en CDMX')
                }
              />
            }
            label="Envíos a domicilio"
          />
        </Setting>

        <Setting
          title="Página de inicio"
          help="La sección «Explora por grupo». Conviene apagarla mientras haya pocas categorías con animales."
        >
          <FormControlLabel
            disabled={disabled}
            control={
              <Switch
                checked={browse}
                onChange={(e) => save({ show_category_browse: e.target.checked }, 'Ajuste guardado')}
              />
            }
            label="Explorar por categorías"
          />
        </Setting>

        <Setting
          title="Carrito"
          help={
            promo
              ? 'El carrito muestra el campo «Código de promoción». Aún no hay códigos: a quien escriba uno le dice que no hay promociones activas.'
              : 'Sin el campo «Código de promoción». Mientras no haya códigos, un campo que nunca funciona manda a la gente a buscar uno que no existe.'
          }
        >
          <FormControlLabel
            disabled={disabled}
            control={
              <Switch
                checked={promo}
                onChange={(e) =>
                  save(
                    { promo_codes_enabled: e.target.checked },
                    e.target.checked ? 'Campo de código visible' : 'Campo de código oculto'
                  )
                }
              />
            }
            label="Códigos de promoción"
          />
        </Setting>
      </Stack>
    </DashboardContent>
  );
}
