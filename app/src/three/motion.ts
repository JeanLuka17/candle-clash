import * as THREE from "three";

export type Motion =
  | "idle" | "walk" | "jab" | "cross" | "kick" | "smash" | "dive" | "rising"
  | "block" | "dodge" | "hit" | "stagger" | "fall" | "counter" | "combo"
  | "special" | "ultimate" | "synergy" | "transform" | "win" | "lose";

// Author in model space (+Z forward), in degrees. Arms start pointing down;
// positive lift swings forward, and positive flare/aim point out on either side.
type Turn = [pitch: number, yaw: number, roll: number];
type Arm = [lift: number, bend: number, flare: number, aim: number];
type Ankle = [out: number, height: number, forward: number, pitch: number, toeOut: number];
type Pose = {
  hips: [height: number, ...Turn];
  chest: Turn;
  head: Turn;
  left: Arm;
  right: Arm;
  footL: Ankle;
  footR: Ankle;
};
type Beat = [percent: number, pose: Partial<Pose>];

// FighterStage IDs. The gorilla carries its weight low with hanging fists;
// the bird opens its elbows like wings, the cobra leads with a high hand, etc.
type Style = [height: number, lean: number, width: number, guard: number, flare: number, bob: number];
const styles: Style[] = [
  [.835,  9, .24, 32, 42, .035], // phoenix
  [.765, 20, .32, 24, 25, .021], // bull
  [.82,  13, .27, 39, 34, .025], // dragon
  [.795, 14, .23, 34, 17, .057], // dog
  [.71,  17, .34, 28, 43, .064], // frog
  [.84,   4, .25, 35, 13, .012], // NEXUS
  [.78,  19, .28, 38, 26, .034], // wolf
  [.75,  12, .32, 46, 38, .025], // scorpion
  [.79,  16, .29, 30, 33, .045], // tiger
  [.735, 23, .34, 12, 31, .02 ], // gorilla
  [.825,  6, .24, 51, 15, .031], // cobra
  [.81,  11, .23, 37, 23, .052], // fox
];

function guard([h, lean, width, lift, flare]: Style): Pose {
  return {
    hips: [h, lean * .45, -9, 0],
    chest: [lean, -16, -3],
    head: [4, 2, 1],
    left: [lift, 119, flare, -15],
    right: [lift - 6, 125, flare - 4, -8],
    footL: [width, .11, .17, 0, 6],
    footR: [width, .11, -.15, 0, 23],
  };
}

function walk(style: Style): Beat[] {
  const [h, lean, width, lift, flare, bob] = style;
  const w = width * .86;
  const steps: Beat[] = [];
  for (const side of [1, -1]) {
    // One planted foot travels back at a constant rate; the other clears the floor.
    const step = (t: number, rise: number, turn: number, swing: Ankle) => {
      const planted: Ankle = [w, .11, .24 - .48 * t / 50, 0, 8];
      const lead: Arm = [lift - turn * 12, 115, flare, -12];
      const rear: Arm = [lift + turn * 12, 115, flare, -12];
      steps.push([t + (side === 1 ? 0 : 50), {
        hips: [h - .03 + rise * (.032 + bob * .5), lean / 2, -12 * turn * side, -5 * rise * side],
        chest: [lean + 3 - rise * 4, 14 * turn * side, 4 * rise * side],
        head: [5 - rise * 3, -3 * turn * side, -2 * rise * side],
        left: side === 1 ? lead : rear, right: side === 1 ? rear : lead,
        footL: side === 1 ? planted : swing, footR: side === 1 ? swing : planted,
      }]);
    };
    step(0, 0, 1, [w, .11, -.24, 0, 8]);
    step(12, .42, .76, [w, .2, -.2, 19, 6]);
    step(25, 1, 0, [w, .25, -.015, 12, 4]);
    step(39, .54, -.75, [w, .18, .19, -12, 6]);
  }
  steps.push([100, steps[0][1]]);
  return steps;
}

// Percentages are the director's clock. Strike keys are shared with the flurry;
// the hips and shoulders wind in opposition before committing the striking side.
// +Z reach from the pivot, including .16 beyond Hand or .11 beyond Foot:
// jab 1.12, cross/counter/special 1.23, kick .92, smash 1.07, dive 1.29,
// rising 1.08, combo 1.12/1.23/1.20, ultimate 1.14, synergy 1.00, transform 1.03.
function score(name: Motion, id: number): Beat[] {
  const style = styles[id];
  const [h, lean, width, lift, flare, bob] = style;
  const heavy = id === 1 || id === 5 || id === 9;
  const release = heavy ? 25 : bob > .04 ? 31 : 28;
  const start: Beat = [0, {}], ready: Beat = [100, {}];
  const load: Partial<Pose> = {
    hips: [h - .09, 9, -25, 2], chest: [lean + 6, -42, 9], head: [8, -4, -6],
    left: [48, 96, flare, -17], right: [-16, 119, flare, -18],
  };
  const jab: Partial<Pose> = {
    hips: [.82, 12, -17, 0], chest: [18, -27, 6], head: [1, 2, -3],
    left: [93, 5, 5, -17], right: [33, 128, 17, -15],
  };
  const cross: Partial<Pose> = {
    hips: [.8, 19, 19, -2], chest: [26, 36, -8], head: [0, -3, 3],
    left: [24, 129, 22, -6], right: [96, 5, 5, -14],
  };
  const cover: Partial<Pose> = {
    hips: [h - .065, 6, -6, 0], chest: [lean + 3, -6, 1], head: [14, 0, 0],
    left: [52, 99, 8, -23], right: [47, 102, 9, -19],
  };
  const coil: Partial<Pose> = {
    hips: [h - .17, 14, 0, 0], chest: [34, 0, 0], head: [18, 0, 0],
    left: [22, 126, flare, -34], right: [28, 118, flare, -34],
  };
  const land: Partial<Pose> = {
    hips: [h - .19, 22, -8, -3], chest: [44, -15, -6], head: [21, 0, 3],
    left: [15, 42, 36, -12], right: [-32, 46, flare, 8],
  };
  const recoil: Partial<Pose> = {
    hips: [h, -7, 8, 2], chest: [-23, 21, 10], head: [-43, 32, 16],
    left: [37, 74, 42, 9], right: [3, 88, 49, 14],
  };
  switch (name) {
    case "idle":
      return [start,
        [22, { hips: [h + bob * .6, 2, -6, 2], chest: [lean - 4, -10, -1], head: [1, -3, -2],
          left: [lift - 5, 122, flare + 5, -11], right: [lift + 1, 126, flare, -14] }],
        [51, { hips: [h - bob, 8, -13, -3], chest: [lean + 3, -21, -6], head: [7, 3, 3],
          left: [lift + 9, 104, flare - 5, -17], right: [lift - 9, 133, flare, -9] }],
        [77, { hips: [h + bob * .22, 5, -11, -1], chest: [lean - 1, -18, -4], head: [3, 5, 0],
          left: [lift + 2, 121, flare, -16], right: [lift - 4, 130, flare - 6, -12] }],
        ready];
    case "walk":
      return walk(style);
    case "jab":
      return [start,
        [11, { hips: [h + bob * .4, 6, -13, -2], chest: [lean + 2, -19, -5], left: [lift + 7, 104, flare, -15] }],
        [release, { hips: [h - .045, 3, 3, 1], chest: [lean - 4, 9, -6], left: [15, 131, flare, -12] }],
        [40, jab], [46, { ...jab, left: [87, 21, 9, -17] }],
        [65, { hips: [h - .035, 6, -13, 1], chest: [lean + 3, -21, 2], left: [33, 121, 14, -21] }],
        ready];
    case "cross":
      return [start, [19, load],
        [release, { ...load, hips: [h - .055, 15, -4, -2], chest: [lean + 8, -31, 5], right: [-8, 110, flare, -12] }],
        [40, cross], [48, { ...cross, chest: [26, 33, -11], right: [76, 36, 22, -21] }],
        [69, { hips: [h - .05, 10, 1, 0], chest: [lean + 6, 5, -4], right: [13, 124, flare, -11] }],
        ready];
    case "kick": {
      const chamber: Partial<Pose> = {
        hips: [.81, -4, 6, -7], chest: [-8, -15, 11], head: [6, 0, 0],
        left: [46, 95, 23, -8], right: [-14, 78, flare, 10], footR: [.14, .62, .28, 25, 3],
      };
      return [start, [11, { hips: [h - .085, 5, -14, -4], chest: [16, -29, 8] }], [27, chamber],
        [40, { hips: [.83, -8, 27, -9], chest: [-19, 9, 12], head: [6, -3, 0],
          left: [48, 97, 20, -17], right: [-33, 27, flare + 9, 9], footR: [.09, 1.12, .814, -96, 0] }],
        [57, chamber], [79, { hips: [h - .075, 8, -3, 0], chest: [lean + 4, 7, -6] }], ready];
    }
    case "smash":
      return [start, [10, coil],
        [release, { hips: [.846, -8, -7, 0], chest: [-17, -8, 3], head: [-15, 0, 0],
          left: [162, 44, 5, -12], right: [165, 41, 5, -12] }],
        [40, { hips: [.766, 18, 0, 0], chest: [32, 0, 0], head: [9, 0, 0],
          left: [83, 8, 0, -18], right: [83, 8, 0, -18] }],
        [52, { ...land, left: [39, 16, 6, -17], right: [42, 12, 6, -17] }],
        [70, { ...coil, chest: [27, 0, 0], head: [6, 0, 0] }], ready];
    case "dive":
      return [start, [11, land],
        [27, { hips: [1.29, 9, 13, 5], chest: [20, 26, -8], head: [22, -2, 0],
          left: [-22, 75, 64, 12], right: [-30, 49, 73, 14],
          footL: [.25, .76, -.32, 45, 15], footR: [.22, .91, -.15, 54, 12] }],
        [40, { hips: [1.03, 36, -22, 1], chest: [43, -26, 8], head: [8, 0, 0],
          left: [76, 6, 2, -17], right: [-39, 23, 45, 8],
          footL: [.21, .49, -.36, 42, 9], footR: [.2, .63, -.62, 56, 7] }],
        [56, land], [72, { ...land, hips: [h - .08, 13, -12, 0], chest: [28, -23, -3], head: [4, 3, 0] }], ready];
    case "rising":
      return [start, [18, { ...load, hips: [h - .18, 15, -19, 4], right: [-12, 52, 25, -6] }],
        [32, { hips: [.74, 9, 1, 0], chest: [14, 4, 5], right: [35, 48, 17, -16] }],
        [40, { hips: [.886, 11, 15, 0], chest: [16, 31, -7], head: [-8, -4, 2],
          right: [92, 20, 9, -16], footL: [width, .154, .14, 5, 6], footR: [width, .2, -.1, 12, 10] }],
        [54, { hips: [1.13, -4, 23, -5], chest: [-9, 37, -17], head: [-21, 3, 4],
          left: [-12, 85, flare, 6], right: [142, 18, -9, -13],
          footL: [.24, .45, -.18, 29, 9], footR: [.17, .74, .1, 23, 7] }],
        [76, { ...coil, head: [4, 0, 0] }], ready];
    case "block":
      return [start, [17, cover],
        [40, { ...cover, hips: [h - .115, -6, -9, 0], chest: [-6, -11, -3], head: [6, 2, 2] }],
        [64, { ...cover, chest: [lean + 6, -4, 2] }], [100, cover]];
    case "dodge":
      return [start,
        [19, { hips: [h - .075, 3, 9, -6], chest: [-12, 16, -17], head: [4, -5, -11] }],
        [40, { hips: [h - .21, 4, 19, -19], chest: [7, 35, -47], head: [9, -12, -26],
          left: [2, 92, 43, 18], right: [55, 96, 21, -24] }],
        [64, { ...coil, chest: [38, 8, -18], head: [6, -5, -8] }], [83, cover], ready];
    case "hit":
      return [[0, { chest: [3, 0, 4], head: [-10, 14, 7] }], [9, recoil],
        [24, { ...recoil, hips: [h - .075, -9, 12, 4], head: [-14, 22, 12] }],
        [52, { ...cover, chest: [lean + 10, 3, 5], head: [17, -4, -4] }], ready];
    case "stagger":
      return [[0, { chest: [-5, 3, 6], head: [-16, 17, 8] }], [8, recoil],
        [24, { ...recoil, hips: [.84, -22, 17, 8], chest: [-43, 32, 16], head: [-39, 31, 22],
          left: [15, 49, 61, 12], right: [-14, 38, 69, 7], footL: [width, .36, .29, -24, 17] }],
        [48, { hips: [h - .13, -4, 21, 5], chest: [-6, 16, 17], head: [11, -9, 15],
          left: [16, 36, 46, 11], right: [12, 37, 31, 6], footR: [width, .11, -.4, 0, 29] }],
        [68, { ...land, hips: [h - .12, 17, -6, -3], chest: [32, -16, 8], head: [31, -13, 9] }],
        [100, { hips: [h - .04, 7, -9, 0], chest: [lean + 6, -14, 2], head: [9, -1, 2] }]];
    case "fall": {
      // Buckle, catch the floor, then collapse forward. Landing on the back
      // would put the rigid tails and wing assemblies under the stage.
      const down: Partial<Pose> = {
        hips: [[4, 5, 9].includes(id) ? .247 : .224, 85, 0, 0], chest: [85, 0, 0],
        head: [[1, 7, 10].includes(id) ? 75 : 85, -60, 0],
        left: [79, 5, 5, 72], right: [80, 4, 4, 49],
        footL: [.28, .294, -.776, 91, 12], footR: [.25, .294, -.781, 90, 8],
      };
      return [[0, { chest: [-7, 4, 4], head: [-18, 14, 7] }], [7, recoil],
        [19, { hips: [.8, -16, 13, 6], chest: [-35, 26, 14], head: [-31, 17, 9],
          left: [25, 51, 53, 19], right: [1, 39, 67, 21], footL: [.27, .23, .28, -16, 11] }],
        [36, { hips: [.67, 18, -7, -6], chest: [31, -14, -8], head: [18, -8, -9],
          left: [4, 38, 34, 18], right: [-26, 31, 48, 15],
          footL: [width, .14, .17, 0, 6], footR: [.26, .29, -.38, 39, 16] }],
        [51, { hips: [.538, 48, 0, 0], chest: [68, -4, 0], head: [42, -24, 1],
          left: [26, 38, 16, 17], right: [21, 39, 12, 7],
          footL: [.25, .33, -.62, 58, 9], footR: [.22, .45, -.64, 69, 8] }],
        [61, { hips: [.288, 76, 0, 0], chest: [77, 0, 0], head: [63, -53, 0],
          left: [65, 32, 12, 46], right: [62, 37, 9, 31],
          footL: [.26, .442, -.688, 109, 11], footR: [.24, .41, -.72, 104, 8] }],
        [69, down],
        [77, { ...down, hips: [.267, 83, 0, 0], chest: [82, 0, 0], head: [70, -57, 0],
          footL: [.28, .36, -.757, 102, 12], footR: [.25, .32, -.771, 96, 8] }],
        [89, down], [100, down]];
    }
    case "counter":
      return [start, [12, cover],
        [24, { ...load, chest: [-12, -37, 24], head: [5, 5, 12], left: [64, 65, 45, 16] }],
        [40, { ...cross, right: [91, 11, 15, -14], left: [15, 84, 42, 17] }],
        [52, { ...cross, right: [76, 47, 19, -27] }], [73, cover], ready];
    case "combo":
      return [start, [15, cover], [28, { ...load, chest: [16, 13, -7], left: [20, 124, 23, -8] }],
        [40, jab], [49, { ...load, left: [27, 124, 19, -11] }], [57, cross],
        [66, { hips: [h - .13, 12, 27, -6], chest: [25, 42, -9], head: [9, 3, 1],
          left: [7, 77, 49, 9], right: [39, 115, 12, -13] }],
        [74, { hips: [.79, 18, -23, 0], chest: [26, -36, 7], head: [2, 3, -2],
          left: [92, 15, 27, -15], right: [17, 114, 33, 2] }],
        [85, { ...coil, chest: [24, -29, 3], left: [57, 61, 47, -24] }], ready];
    case "special": {
      // Heavy rigs brace the cannon. The winged fighters fan out, while
      // Venom and Nyx coil a high striking hand behind the lead forearm.
      const charge: Partial<Pose> = heavy
        ? { ...load, hips: [h - .13, 18, -21, 3], chest: [29, -39, 5], left: [39, 99, 17, -26] }
        : id === 7 || id === 10
          ? { ...load, chest: [-9, -37, -13], left: [65, 76, 15, -8], right: [121, 63, -23, 9] }
          : { hips: [h + bob * .6, -7, -19, 1], chest: [-15, -41, 7], head: [-11, 3, -3],
            left: [lift + 27, 49, flare, 12], right: [-27, 96, flare + 17, 9] };
      return [start, [13, coil], [release, charge],
        [40, { ...cross, right: [92, 6, 8, -16], left: heavy ? [52, 45, 12, -9] : [-26, 28, flare + 22, 12] }],
        [55, { ...cross, hips: [h - .08, 9, 14, -3], right: [86, 17, 14, -17], left: [-19, 45, flare, 9] }],
        [73, cover], ready];
    }
    case "ultimate":
      return [start, [12, coil],
        [26, { hips: [1.211, -12, 0, 0], chest: [-24, 0, 0], head: [-27, 0, 0],
          left: [155, 16, -28, 9], right: [155, 16, -28, 9],
          footL: [.25, .68, -.24, 37, 9], footR: [.24, .55, -.3, 36, 7] }],
        [40, { hips: [.974, 26, 0, 0], chest: [37, 0, 0], head: [7, 0, 0],
          left: [79, 7, 8, -14], right: [79, 7, 8, -14],
          footL: [.24, .31, -.14, 24, 12], footR: [.26, .38, -.28, 27, 8] }],
        [54, { ...land, left: [39, 21, 20, -12], right: [39, 21, 20, -12] }],
        [71, { ...land, head: [1, 0, 0], left: [11, 32, 47, 14], right: [11, 32, 47, 14] }], ready];
    case "synergy": {
      const join: Partial<Pose> = {
        hips: [.79, 15, 0, 0], chest: [22, 0, 0], head: [1, 0, 0],
        left: [91, 5, 2, -19], right: [91, 5, 2, -19],
      };
      return [start, [19, { hips: [h - .07, -4, 0, 0], chest: [-12, 0, 0], head: [-9, 0, 0],
        left: [26, 26, 78, 23], right: [26, 26, 78, 23] }],
        [30, { hips: [h - .1, 9, 0, 0], chest: [6, 0, 0], head: [6, 0, 0],
          left: [27, 77, 45, -16], right: [27, 77, 45, -16] }],
        [40, join], [62, { ...join, hips: [.75, 10, 0, 0], chest: [17, 0, 0] }], [81, cover], ready];
    }
    case "transform":
      return [start, [27, coil],
        [40, { hips: [.96, 17, 0, 0], chest: [24, 0, 0], head: [0, 0, 0],
          left: [84, 6, 3, -15], right: [84, 6, 3, -15],
          footL: [.24, .27, 0, 22, 9], footR: [.24, .27, -.14, 22, 11] }],
        [53, { hips: [1.13, -5, 0, 0], chest: [-16, 0, 0], head: [-32, 0, 0],
          left: [-6, 8, 84, 3], right: [-6, 8, 84, 3],
          footL: [.25, .456, -.18, 34, 16], footR: [.25, .456, -.18, 34, 16] }],
        [64, { hips: [1.04, 0, 0, 0], chest: [-6, 0, 0], head: [-7, 0, 0],
          left: [4, 21, 54, 4], right: [4, 21, 54, 4],
          footL: [.24, .326, -.12, 19, 13], footR: [.24, .326, -.12, 19, 13] }],
        [81, coil], [100, { hips: [.834, 1, 0, 0], chest: [0, 0, 0], head: [-5, 0, 0],
          left: [6, 32, flare, 4], right: [6, 32, flare, 4] }]];
    case "win": {
      const salute: Partial<Pose> = {
        hips: [.84, -2, 8, -2], chest: [-9, 12, -10], head: [-16, 5, -5],
        left: [4, 55, flare, -7], right: [161, 11, -13, 6],
      };
      return [start, [21, load], [43, { ...salute, right: [172, 5, -8, 4], head: [-31, 8, -3] }],
        [63, { ...salute, right: [121, 51, -19, 13] }], [82, salute], [100, { ...salute, head: [-7, 0, 0] }]];
    }
    case "lose": {
      const kneel: Partial<Pose> = {
        hips: [.493, 11, -9, 0], chest: [29, -8, -4], head: [52, -4, -6],
        left: [17, 32, 9, -16], right: [2, 16, 21, 6],
        footL: [.26, .11, .46, 0, 5], footR: [.24, .293, -.16, 47, 15],
      };
      return [start, [25, { ...cover, head: [23, 3, 3] }],
        [48, { ...kneel, chest: [42, -9, -7], head: [37, 0, 0] }],
        [67, { ...kneel, chest: [19, -9, -4], head: [20, 6, 0] }], [100, kneel]];
    }
  }
}

const rad = Math.PI / 180;
const down = new THREE.Vector3(0, -1, 0);

function rotation(pitch: number, yaw = 0, roll = 0, order: THREE.EulerOrder = "ZXY") {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * rad, yaw * rad, roll * rad, order));
}

function relative(parent: THREE.Quaternion, child: THREE.Quaternion) {
  return parent.clone().invert().multiply(child);
}

// Solve the two-link legs while baking, so a shoulder turn or a deep compression
// doesn't drag planted feet. The animator never writes root or horizontal translation.
function solve(p: Pose) {
  const [height, pitch, yaw, roll] = p.hips;
  const hips = rotation(pitch, yaw, roll), chest = rotation(...p.chest);
  const bones: Record<string, THREE.Quaternion> = {
    Hips: hips, Chest: relative(hips, chest), Head: relative(chest, rotation(...p.head)),
  };
  for (const side of ["L", "R"] as const) {
    const sign = side === "L" ? 1 : -1;
    const [lift, bend, flare, aim] = side === "L" ? p.left : p.right;
    bones["Arm" + side] = relative(chest, rotation(-lift, sign * aim, sign * flare, "YZX"));
    bones["Fore" + side] = rotation(-bend);
    bones["Hand" + side] = rotation(bend * .08);

    const [x, y, z, tilt, toe] = side === "L" ? p.footL : p.footR;
    const socket = new THREE.Vector3(sign * .19, -.02, 0).applyQuaternion(hips);
    const direction = new THREE.Vector3(sign * x, y - height, z).sub(socket);
    const a = .4, b = .37;
    const d = THREE.MathUtils.clamp(direction.length(), a - b, a + b);
    const acos = (v: number) => Math.acos(THREE.MathUtils.clamp(v, -1, 1)) / rad;
    const flex = acos((a * a + d * d - b * b) / (2 * a * d));
    const bendKnee = acos((d * d - a * a - b * b) / (2 * a * b));
    const thigh = new THREE.Quaternion().setFromUnitVectors(down, direction.normalize())
      .multiply(rotation(-flex, sign * toe, 0, "YXZ"));
    const shin = rotation(bendKnee);
    bones["Thigh" + side] = relative(hips, thigh);
    bones["Shin" + side] = shin;
    bones["Foot" + side] = relative(thigh.multiply(shin), rotation(tilt, sign * toe, 0, "YXZ"));
  }
  return bones;
}

function loops(name: Motion) {
  return name === "idle" || name === "walk";
}

// Monotone cubic slopes keep the wind-up fluid but never overshoot a contact,
// a planted ankle or the floor. Pad loops with their actual adjacent beats.
function slope(a: number, b: number) {
  return a * b > 0 ? 2 * a * b / (a + b) : 0;
}

function bake(name: Motion, id: number) {
  const style = styles[id];
  const base = guard(style);
  const keys = score(name, id).map(([t, pose]) => ({ t, p: { ...base, ...pose } }));
  const last = keys.length - 1;
  const prev = loops(name) ? keys[last - 1] : keys[0];
  const next = loops(name) ? keys[1] : keys[last];
  keys.unshift({ t: prev.t - 100, p: prev.p });
  keys.push({ t: next.t + 100, p: next.p });

  const pose = guard(style);
  const channels = Object.keys(pose) as (keyof Pose)[];
  const times: number[] = [], heights: number[] = [];
  const values: Record<string, number[]> = {};
  for (let i = 1; i <= last; i++) {
    const a = keys[i - 1], b = keys[i], c = keys[i + 1], d = keys[i + 2];
    const span = c.t - b.t, count = Math.ceil(span * .72);
    // Include each authored instant exactly, even for the short combo intervals.
    for (let j = i === 1 ? 0 : 1; j <= count; j++) {
      const u = j / count, ease = u * u * (3 - 2 * u);
      for (const k of channels) {
        for (let n = 0; n < pose[k].length; n++) {
          const x = b.p[k][n], y = c.p[k][n], rate = (y - x) / span;
          const enter = slope((x - a.p[k][n]) / (b.t - a.t), rate);
          const exit = slope(rate, (d.p[k][n] - y) / (d.t - c.t));
          pose[k][n] = x + (y - x) * ease + span * u * (1 - u) * ((1 - u) * enter - u * exit);
        }
      }
      times.push((b.t + span * u) / 100);
      heights.push(pose.hips[0]);
      for (const [bone, q] of Object.entries(solve(pose))) {
        (values[bone] ??= []).push(q.x, q.y, q.z, q.w);
      }
    }
  }
  return new THREE.AnimationClip(name, 1, [
    new THREE.NumberKeyframeTrack("Hips.position[y]", times, heights),
    ...Object.entries(values).map(([bone, data]) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, data)),
  ]);
}

// Immutable, normalized clips can be shared by clones. Playback state stays per rig.
const library = new Map<string, THREE.AnimationClip>();

export function animator(root: THREE.Object3D, id: number) {
  if (!styles[id]) id = 0;
  const mixer = new THREE.AnimationMixer(root);
  const hips = root.getObjectByName("Hips")!;
  const height = new THREE.NumberKeyframeTrack("Hips.position[y]", [0], [0]);
  const joints = Object.keys(solve(guard(styles[id]))).map(name => ({
    bone: root.getObjectByName(name)!,
    track: new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0], [0, 0, 0, 1]),
  }));
  // Freeze the *visible* pose for the outgoing side of the fade. This also works
  // for a same-action restart or an interruption halfway through another blend.
  const snapshot = mixer.clipAction(new THREE.AnimationClip("from", 1, [height, ...joints.map(j => j.track)]));
  let from = snapshot, rise: THREE.AnimationAction | undefined;
  let current: THREE.AnimationAction | undefined;
  let elapsed = 0, fade = 0, proneTime = 0;

  function update(dtSeconds: number) {
    if (!current) return;
    if (elapsed < fade) {
      elapsed += dtSeconds;
      const t = elapsed / fade;
      // Retrace the brace and knee bend before blending upright. A direct
      // quaternion fade from prone would swing the feet through the floor.
      if (from === rise) from.time = THREE.MathUtils.lerp(proneTime, .34, THREE.MathUtils.smoothstep(t, 0, .88));
      const w = THREE.MathUtils.smoothstep(t, from === rise ? .54 : 0, 1);
      current.setEffectiveWeight(w);
      if (elapsed >= fade) from.stop();
      else from.setEffectiveWeight(1 - w);
    }
    mixer.update(dtSeconds);
  }

  function play(name: Motion, durationSeconds: number, fadeSeconds?: number) {
    const key = `${id}:${name}`;
    let clip = library.get(key);
    if (!clip) {
      clip = bake(name, id);
      library.set(key, clip);
    }
    const duration = Math.max(.001, durationSeconds);
    const impact = name === "hit" || name === "stagger" || name === "fall";
    // Recoil starts on the attacker's contact frame, with no anticipation.
    const limit = impact ? Math.min(.028, duration * .05) : duration * .3;
    const prone = current?.getClip().name === "fall" && current.time > .43 ? current : undefined;
    fade = current ? THREE.MathUtils.clamp(fadeSeconds ?? (prone ? .38 : .11), 0, limit) : 0;
    elapsed = 0;
    from = snapshot;
    if (fade > 0 && prone) {
      rise ??= mixer.clipAction(new THREE.AnimationClip("rise", 1, prone.getClip().tracks));
      from = rise;
      proneTime = prone.time >= .89 ? .69 : prone.time;
    } else if (fade > 0) {
      height.values[0] = hips.position.y;
      for (const { bone, track } of joints) bone.quaternion.toArray(track.values);
    }
    mixer.stopAllAction();
    if (fade > 0) {
      from.paused = true;
      from.setEffectiveWeight(1).play();
    }
    current = mixer.clipAction(clip).reset().setDuration(duration);
    current.setLoop(loops(name) ? THREE.LoopRepeat : THREE.LoopOnce, loops(name) ? Infinity : 1);
    current.clampWhenFinished = !loops(name);
    current.setEffectiveWeight(fade > 0 ? 0 : 1).play();
    update(0);
  }

  function dispose() {
    current = undefined;
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
  }

  return { play, update, dispose };
}
