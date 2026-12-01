import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null;

/** Play the two-tone chime. Safe to call often; a chime in progress restarts. */
export function playChime(volume = 0.7) {
  try {
    player ??= createAudioPlayer(require('../../assets/sounds/chime.wav'));
    player.volume = Math.max(0, Math.min(1, volume));
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    // no audio output available (e.g. a browser that blocks autoplay until a tap)
  }
}
