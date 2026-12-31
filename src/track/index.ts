import { canyonTrack } from './canyonTrack';
import { henTrack } from './henTrack';
import { snowTrack } from './snowTrack';
import { testTrack } from './testTrack';
import type { TrackDef } from './track';

/** Reihenfolge = Reihenfolge im Cup. */
export const CUP_TRACKS: TrackDef[] = [henTrack, canyonTrack, snowTrack];
export const ALL_TRACKS: TrackDef[] = [...CUP_TRACKS, testTrack];
export const trackById = (id: string) => ALL_TRACKS.find((t) => t.id === id) ?? henTrack;
