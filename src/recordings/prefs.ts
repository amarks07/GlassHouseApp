import type { Quality } from './reolink';

/** Settings → Display & app → Recordings */
export interface RecordingsPrefs {
  /** media-browser folder holding recordings (a NAS share); null = only the cameras' own storage */
  folder: string | null;
  folderTitle?: string;
  /** where Home Assistant's media folder is on disk, for the recordings script */
  mediaRoot: string;
  /** camera storage: low resolution plays sooner, high has more detail */
  quality: Quality;
}
export const DEFAULT_RECORDINGS: RecordingsPrefs = { folder: null, mediaRoot: '/media', quality: 'sub' };

/** shell_command Glass House calls to keep / unkeep / delete a recording file */
export const RECORDINGS_COMMAND = 'glass_house_recording';
