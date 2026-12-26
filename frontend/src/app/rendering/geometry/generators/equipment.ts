import { exchangerFrame, exchangerPlate } from './equipment-exchanger';
import { handwheel, pressureGauge } from './equipment-fittings';
import { electricMotor, pumpCasing } from './equipment-machines';
import { ballValveBody, pressureReliefValve } from './equipment-valves';
import { boxEnclosure, pressureVessel, roundCover } from './equipment-vessels';
import { GeneratorGroup } from './generator';

export const equipmentGenerators: GeneratorGroup = {
  'ball-valve-body@1': ballValveBody,
  'box-enclosure@1': boxEnclosure,
  'electric-motor@1': electricMotor,
  'exchanger-frame@1': exchangerFrame,
  'exchanger-plate@1': exchangerPlate,
  'handwheel@1': handwheel,
  'pressure-gauge@1': pressureGauge,
  'pressure-relief-valve@1': pressureReliefValve,
  'pressure-vessel@1': pressureVessel,
  'pump-casing@1': pumpCasing,
  'round-cover@1': roundCover,
};
