import { Platform } from 'react-native';

import { embeddedPanelUrl, externalAuthScript, panelUrl } from '@/sheets/PanelSheet';

const HA = 'http://homeassistant.local:8123';

/** Runs the script the way the WebView does, with a stand-in for the page's window. */
function run(token = 'tok') {
  const win: Record<string, any> = {};
  new Function('window', externalAuthScript(token))(win);
  return win;
}

describe('opening Home Assistant panels', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("answers config/get, which Home Assistant's frontend waits for before it connects", () => {
    const win = run();
    win.externalBus = jest.fn();
    win.externalApp.externalBus(JSON.stringify({ id: 7, type: 'config/get' }));
    jest.runAllTimers();
    expect(win.externalBus).toHaveBeenCalledWith(expect.objectContaining({ id: 7, type: 'result', success: true, result: expect.any(Object) }));
  });

  it("doesn't answer messages that expect no reply", () => {
    const win = run();
    win.externalBus = jest.fn();
    win.externalApp.externalBus(JSON.stringify({ id: 8, type: 'theme-update' }));
    jest.runAllTimers();
    expect(win.externalBus).not.toHaveBeenCalled();
  });

  it('hands over the access token', () => {
    const win = run('abc');
    win.externalAuthSetToken = jest.fn();
    win.externalApp.getExternalAuth(JSON.stringify({ callback: 'externalAuthSetToken' }));
    jest.runAllTimers();
    expect(win.externalAuthSetToken).toHaveBeenCalledWith(true, expect.objectContaining({ access_token: 'abc' }));
  });

  it('uses external_auth only inside the native app', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    expect(embeddedPanelUrl(HA, 'a0d7b954_mealie')).toBe(`${HA}/a0d7b954_mealie?external_auth=1`);
    expect(embeddedPanelUrl(HA, '/map?x=1')).toBe(`${HA}/map?x=1&external_auth=1`);
    expect(embeddedPanelUrl(HA, 'https://example.com/a')).toBe('https://example.com/a');
    expect(panelUrl(HA, '/a0d7b954_mealie')).toBe(`${HA}/a0d7b954_mealie`);
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(embeddedPanelUrl(HA, '/a0d7b954_mealie')).toBe(`${HA}/a0d7b954_mealie`);
  });
});
