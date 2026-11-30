// Background tasks must be defined before anything renders: when the OS wakes the
// app for a geofence event, no screens are mounted. Load them first, then the router.
import './src/automation/garage';
import 'expo-router/entry';
