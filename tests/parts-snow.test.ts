import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { snowTrack } from '../src/track/snowTrack';
import { compareParts } from './partsSim';

beforeAll(initPhysics);
it('Teile ändern die Fahrzeit und bleiben beherrschbar', () => compareParts(snowTrack), 60000);
