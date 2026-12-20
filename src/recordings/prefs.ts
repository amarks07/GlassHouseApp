import type { Quality } from './reolink';
import type { SaveToFolderPrefs } from './toFolder';

/** Settings → Display & app → Recordings */
export interface RecordingsPrefs {
  /** media-browser folder holding recordings (a NAS share); null = only the cameras' own storage */
  folder: string | null;
  folderTitle?: string;
  /** where Home Assistant's media folder is on disk, for the recordings script */
  mediaRoot: string;
  /** camera storage: low resolution plays sooner, high has more detail */
  quality: Quality;
  /** save new clips into the folder through Home Assistant (default: on once a folder is chosen) */
  save?: Partial<SaveToFolderPrefs>;
}
export const DEFAULT_RECORDINGS: RecordingsPrefs = { folder: null, mediaRoot: '/media', quality: 'sub' };

/** shell_command Haus Marks calls to keep / unkeep / delete a recording file */
export const RECORDINGS_COMMAND = 'glass_house_recording';
