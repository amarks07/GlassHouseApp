/**
 * Use this TextInput everywhere instead of the one from 'react-native'.
 *
 * The app's pages sit inside gesture-handler detectors (the tab pager, sheets, swipe rows). On
 * Android a plain TextInput there can lose the native "finger up", so the field only gets focus
 * from JavaScript and the cursor lands at the end of the text instead of where you tapped.
 * Gesture handler's wrapper hands every touch straight to the native text field, so a tap puts
 * the cursor under your finger and a long press still selects.
 */
export { TextInput } from 'react-native-gesture-handler';
