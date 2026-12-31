import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { henTrack } from '../src/track/henTrack';
import { compareParts } from './partsSim';

beforeAll(initPhysics);
it('Teile ändern die Fahrzeit und bleiben beherrschbar', () => compareParts(henTrack), 60000);
