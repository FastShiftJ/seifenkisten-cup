import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { canyonTrack } from '../src/track/canyonTrack';
import { runRaces } from './raceSim';

beforeAll(initPhysics);
it(`${canyonTrack.name}: alle sechs kommen ins Ziel`, () => runRaces(canyonTrack, 1, 3), 60000);
