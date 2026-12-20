/// <reference types="jest" />
/// <reference types="node" />
import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import path from 'node:path';

jest.setTimeout(60000);
const APP = path.join(__dirname, '../../src/app');

test('onboarding offers connect and the demo house', async () => {
  await renderRouter(APP);
  expect(await screen.findByText('Explore the demo house instead')).toBeTruthy();
  expect(screen.getByLabelText('Home Assistant address')).toBeTruthy();
});

test('demo house opens the dashboard', async () => {
  await renderRouter(APP);
  fireEvent.press(await screen.findByText('Explore the demo house instead'));
  expect(await screen.findByRole('tab', { name: 'Home' })).toBeTruthy();
  for (const tab of ['Rooms', 'Cameras', 'Calendar', 'Security', 'Apps', 'Settings']) {
    fireEvent.press(screen.getByRole('tab', { name: tab }));
  }
});
