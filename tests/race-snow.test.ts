import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { snowTrack } from '../src/track/snowTrack';
import { runRaces } from './raceSim';

beforeAll(initPhysics);
it(`${snowTrack.name}: alle sechs kommen ins Ziel`, () => runRaces(snowTrack, 2, 3), 60000);
