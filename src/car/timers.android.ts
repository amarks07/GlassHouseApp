/**
 * React Native pauses timers while the phone is locked, which would stop the car screen from
 * reconnecting. The car library's timers keep running while a car is connected. Phones only:
 * tablets never run Android Auto, so wall hubs keep the standard ones. Must be the app's first
 * import, before anything holds on to the originals.
 */
import { Dimensions } from 'react-native';

const { width, height } = Dimensions.get('screen');
// conditional, so it can't be an import
// eslint-disable-next-line @typescript-eslint/no-require-imports
if (Math.min(width, height) < 600) require('@iternio/react-native-auto-play/installTimers');
