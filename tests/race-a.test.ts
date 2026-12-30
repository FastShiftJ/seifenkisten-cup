import { beforeAll, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { runRaces } from './raceSim';

beforeAll(initPhysics);
it('Hühnerhof-Hang: alle sechs kommen ins Ziel (a)', () => runRaces('Rennen', 0, 3), 60000);
