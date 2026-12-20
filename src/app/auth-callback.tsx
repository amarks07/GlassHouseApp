import { Redirect } from 'expo-router';

/**
 * Home Assistant's login page sends the user back to hausmarks://auth-callback (or /auth-callback
 * on the web). The sign-in code is read by expo-web-browser (src/ha/auth.ts); this route only
 * makes sure the link doesn't land on "page not found".
 */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
