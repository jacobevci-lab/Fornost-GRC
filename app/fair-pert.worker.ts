import { simulate, type Scenario } from './fair-pert';
self.onmessage = (e: MessageEvent<Scenario[]>) => self.postMessage(simulate(e.data));
