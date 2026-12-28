import { exchangerFrame, exchangerPlate } from './equipment-exchanger';
import { fanRotor } from './equipment-fan';
import { handwheel, pressureGauge } from './equipment-fittings';
import { electricMotor, pumpCasing } from './equipment-machines';
import { cableTray, rackFrame, serverChassis } from './equipment-racks';
import { ballValveBody, pressureReliefValve } from './equipment-valves';
import { boxEnclosure, pressureVessel, roundCover } from './equipment-vessels';
import { GeneratorGroup } from './generator';

export const equipmentGenerators: GeneratorGroup = {
  'ball-valve-body@1': ballValveBody,
  'box-enclosure@1': boxEnclosure,
  'cable-tray@1': cableTray,
  'electric-motor@1': electricMotor,
  'exchanger-frame@1': exchangerFrame,
  'exchanger-plate@1': exchangerPlate,
  'fan-rotor@1': fanRotor,
  'handwheel@1': handwheel,
  'pressure-gauge@1': pressureGauge,
  'pressure-relief-valve@1': pressureReliefValve,
  'pressure-vessel@1': pressureVessel,
  'pump-casing@1': pumpCasing,
  'rack-frame@1': rackFrame,
  'round-cover@1': roundCover,
  'server-chassis@1': serverChassis,
};
