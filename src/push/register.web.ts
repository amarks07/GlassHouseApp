/** In a browser there's no push: alerts go to the Android app. */
export const pushSupported = false;
export const deviceLabel = () => 'Browser';
export async function ensureChannel() {}
export async function getPushToken(_ask = true): Promise<string> {
  throw new Error('Push alerts arrive in the Haus Marks app on your phone or tablet.');
}
