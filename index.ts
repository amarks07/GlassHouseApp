// Must stay first: swaps in timers that keep running on the car screen (Android phones).
import './src/car/timers';
// Background tasks must be defined before anything renders: when the OS wakes the
// app for a geofence event, no screens are mounted. Load them first, then the router.
import './src/automation/garage';
import './src/presence/task';
import 'expo-router/entry';
import { registerCar } from './src/car/register';

// Android Auto can also start the app with no screens mounted
registerCar();
