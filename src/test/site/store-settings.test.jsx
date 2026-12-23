import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { it, vi, expect, describe } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

import { createTheme, ThemeProvider } from '@mui/material/styles';

import { StoreSettingsView } from 'src/sections/site/view/store-settings-view';

import { server } from '../mocks/server';
import { createWrapper } from '../utils';

// ----------------------------------------------------------------------
// Sitio web → Ajustes de la tienda: el único lugar con los interruptores de
// la tienda en línea (cierre de pedidos, envíos, explorar por categorías).
// ----------------------------------------------------------------------

vi.mock('src/layouts/dashboard', () => ({ DashboardContent: ({ children }) => children }));

const SITE_URL = 'https://api.opuntiaden.com/api/v1/settings/site';

function setup(site) {
  let current = { show_category_browse: true, shipping_enabled: true, checkout_mode: 'whatsapp', ...site };
  const sent = [];
  server.use(
    http.get(SITE_URL, () => HttpResponse.json(current)),
    http.put(SITE_URL, async ({ request }) => {
      const body = await request.json();
      sent.push(body);
      current = { ...current, ...body };
      return HttpResponse.json(current);
    })
  );
  const Wrapper = createWrapper();
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <Wrapper>
        <MemoryRouter>
          <StoreSettingsView />
        </MemoryRouter>
      </Wrapper>
    </ThemeProvider>
  );
  return sent;
}

describe('Ajustes de la tienda', () => {
  it('de inicio los pedidos se cierran por WhatsApp y se cambia a pago en línea', async () => {
    const sent = setup();
    const whatsapp = await screen.findByRole('radio', { name: /Solo WhatsApp/ });
    await waitFor(() => expect(whatsapp).toBeChecked());

    fireEvent.click(screen.getByRole('radio', { name: /Pago en línea/ }));
    await waitFor(() => expect(sent).toEqual([{ checkout_mode: 'online' }]));
  });

  it('envíos y explorar por categorías se prenden y apagan aquí', async () => {
    const sent = setup({ shipping_enabled: false });
    const shipping = await screen.findByRole('switch', { name: /Envíos a domicilio/ });
    await waitFor(() => expect(shipping).not.toBeChecked());

    fireEvent.click(shipping);
    await waitFor(() => expect(sent).toContainEqual({ shipping_enabled: true }));

    fireEvent.click(screen.getByRole('switch', { name: /Explorar por categorías/ }));
    await waitFor(() => expect(sent).toContainEqual({ show_category_browse: false }));
  });

  it('el código de promoción del carrito viene apagado y se prende aquí', async () => {
    const sent = setup({ promo_codes_enabled: false });
    const promo = await screen.findByRole('switch', { name: /Códigos de promoción/ });
    await waitFor(() => expect(promo).not.toBeChecked());

    fireEvent.click(promo);
    await waitFor(() => expect(sent).toEqual([{ promo_codes_enabled: true }]));
  });

  it('pausa de pedidos: se prende con la fecha de regreso y el mensaje', async () => {
    const sent = setup({ orders_paused: false, orders_resume_on: '', orders_pause_message: '' });
    const pause = await screen.findByRole('switch', { name: /Pausar pedidos/ });
    await waitFor(() => expect(pause).not.toBeChecked());

    fireEvent.change(screen.getByLabelText(/Volvemos el/), { target: { value: '2027-01-11' } });
    fireEvent.change(screen.getByLabelText(/Mensaje/), { target: { value: 'Estamos de vacaciones de fin de año' } });
    fireEvent.click(pause);
    await waitFor(() =>
      expect(sent).toEqual([
        { orders_paused: true, orders_resume_on: '2027-01-11', orders_pause_message: 'Estamos de vacaciones de fin de año' },
      ])
    );
  });

  it('con la pausa prendida, cambiar la fecha se guarda con su botón', async () => {
    const sent = setup({ orders_paused: true, orders_resume_on: '2027-01-11', orders_pause_message: 'Vacaciones' });
    const date = await screen.findByLabelText(/Volvemos el/);
    await waitFor(() => expect(date).toHaveValue('2027-01-11'));

    fireEvent.change(date, { target: { value: '2027-01-12' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar fecha y mensaje/ }));
    await waitFor(() =>
      expect(sent).toEqual([{ orders_resume_on: '2027-01-12', orders_pause_message: 'Vacaciones' }])
    );
  });
});
