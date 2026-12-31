import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { canyonTrack } from '../src/track/canyonTrack';
import { compareParts } from './partsSim';

beforeAll(initPhysics);
it('Teile ändern die Fahrzeit und bleiben beherrschbar', () => compareParts(canyonTrack), 60000);
