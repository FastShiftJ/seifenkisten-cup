import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { henTrack } from '../src/track/henTrack';
import { runRaces } from './raceSim';

beforeAll(initPhysics);
it(`${henTrack.name}: alle sechs kommen ins Ziel`, () => runRaces(henTrack, 0, 3), 60000);
