import { GeneratorGroup } from './generator';
import { blindFlange, weldNeckFlange } from './pipework-flanges';
import { pipeElbow, pipeReducer, pipeTee, straightPipe } from './pipework-pipes';
import { pipeClamp, pipeSupport } from './pipework-supports';

export const pipeworkGenerators: GeneratorGroup = {
  'blind-flange@1': blindFlange,
  'flange@2': weldNeckFlange,
  'pipe-clamp@1': pipeClamp,
  'pipe-elbow@1': pipeElbow,
  'pipe-reducer@1': pipeReducer,
  'pipe-support@1': pipeSupport,
  'pipe-tee@1': pipeTee,
  'straight-pipe@1': straightPipe,
};
