import type { TrackConfig } from '../config/track';
import { TrackPath } from './TrackPath';

const paths = new Map<string, TrackPath>();

/** The path of a track, worked out once. */
export function pathFor(config: TrackConfig): TrackPath {
  let path = paths.get(config.id);
  if (!path) paths.set(config.id, (path = new TrackPath(config)));
  return path;
}
