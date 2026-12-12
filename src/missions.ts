export type Point = [number, number, number];
export interface Block {
  center: Point;
  size: Point;
}
export interface Objective {
  kind: "beacon" | "nest" | "pod" | "relay" | "queen";
  at: Point;
  label: string;
  line: string;
  shock?: boolean;
}
export interface Mission {
  name: string;
  sector: string;
  intro: string;
  goal: string;
  exit: Point;
  memory: Point;
  recording: string;
  outro: string;
  targets: Objective[];
}

export const missions: Mission[] = [
  {
    name: "Cold open",
    sector: "Lazarus salvage yard",
    intro:
      "You scattered June’s ashes over this yard seven years ago. At 03:16 your sister called from inside a wreck. She knew the tune you whistled at her funeral. You were alone.",
    goal: "Fly close to all three recorders. Follow the cyan gate out.",
    memory: [-150, 49, 116],
    recording: "FUNERAL TAPE  /  After the last note, a child whistles harmony from inside the urn.",
    exit: [0, 22, -135],
    targets: [
      {
        kind: "beacon",
        at: [0, 4, 30],
        label: "Flight recorder",
        line: "JUNE  /  You still miss the high note. Try again.",
      },
      {
        kind: "beacon",
        at: [-110, -39, -49],
        label: "Tug recorder",
        line: "TUG 06  /  Something’s knocking on the outside of my teeth.",
        shock: true,
      },
      {
        kind: "beacon",
        at: [110, 45, -82],
        label: "Last transmission",
        line: "JUNE  /  I can see your ship. Why are there two of you in it?",
      },
    ],
    outro:
      "Each wreck recorded the same breath. Lined up end to end, the waveforms draw a map of the furnace where June was cremated.",
  },
  {
    name: "Ash Wednesday",
    sector: "The votive furnace",
    intro:
      "The factory still prints death certificates. Every six seconds, another one slides out with your name on it. Inside the cooling towers, three wet hearts keep the presses running.",
    goal: "Shoot the three furnace hearts. Use the cooling stacks for cover.",
    memory: [0, -55, -138],
    recording: "SHIFT LOG  /  We weighed the ashes. Every urn was exactly one infant tooth too heavy.",
    exit: [145, -34, 121],
    targets: [
      {
        kind: "nest",
        at: [-106, 38, 24],
        label: "Intake heart",
        line: "PRESS  /  Cause of death amended to birth.",
      },
      {
        kind: "nest",
        at: [4, -40, -82],
        label: "Bellows heart",
        line: "JUNE  /  Don’t read the dates. They change when you blink.",
        shock: true,
      },
      {
        kind: "nest",
        at: [125, 32, -61],
        label: "Kiln heart",
        line: "PRESS  /  Next of kin located in quarantine. Quantity: three.",
      },
    ],
    outro:
      "A strip of warm paper curls out of your own dashboard. Three names. Three pulse readings. All under the heading ‘Parts of June.’",
  },
  {
    name: "Visiting hours",
    sector: "Saint Agnes quarantine",
    intro:
      "The clinic separated June into the one who remembers, the one who dreams and the one who bites. Three lifepods are drifting inside. One of them has been chewing through the glass.",
    goal: "Recover all three pods. Watch your six when the lights cut out.",
    memory: [149, 52, -132],
    recording: "NURSE  /  At night the empty beds kneel together. We stopped asking what they pray to.",
    exit: [-143, 42, 105],
    targets: [
      {
        kind: "pod",
        at: [109, -43, 39],
        label: "Memory ward",
        line: "MEMORY  /  Our mother had blue hands from dyeing cloth. Tell me I got that right.",
      },
      {
        kind: "pod",
        at: [-20, 49, -55],
        label: "Sleep ward",
        line: "DREAM  /  Wake up. It’s learnt where your camera is.",
        shock: true,
      },
      {
        kind: "pod",
        at: [-117, -40, -96],
        label: "Isolation ward",
        line: "TEETH  /  I bit through my tongue so it couldn’t use me to call you. Who called you?",
      },
    ],
    outro:
      "The pods lock into place. Your mass drops by seventy kilos. In the canopy reflection, your pilot seat is empty.",
  },
  {
    name: "The fourth voice",
    sector: "Orpheus listening array",
    intro:
      "A fourth voice is broadcasting from the empty seat. Yours. Triangulate it before the swarm finds the evacuation frequency. Keep each dish in range until the lock seals.",
    goal: "Hold within 22 m of each dish for 8 seconds. Defend the link.",
    memory: [-149, -53, -132],
    recording:
      "LAST PILOT  /  If the station asks for a password, sing the wrong note. It can copy anything except a mistake.",
    exit: [0, -38, -140],
    targets: [
      {
        kind: "relay",
        at: [-116, 42, 46],
        label: "West dish",
        line: "YOU  /  Rescue flight 4,816. Please leave a message after the scream.",
      },
      {
        kind: "relay",
        at: [116, -38, 4],
        label: "East dish",
        line: "YOU  /  I buried June. June buried me. Both statements verified.",
        shock: true,
      },
      {
        kind: "relay",
        at: [0, 46, -94],
        label: "Crown dish",
        line: "JUNE  /  You’re the last ten seconds of my brother. I’ve been replaying you for seven years.",
      },
    ],
    outro:
      "You remember the crash. She survived it. The swarm built an entire rescue service out of her grief. The thing wearing your sister’s voice has started dialling Earth.",
  },
  {
    name: "Please hold",
    sector: "The switchboard",
    intro:
      "A billion phones are ringing on Earth. Each caller hears someone they lost. Sever the two cords and kill the operator before anyone picks up. Then decide what to do with the last recording of June.",
    goal: "Destroy both cords, then hunt the operator. Dodge its radial volleys.",
    memory: [151, -52, 125],
    recording:
      "JUNE  /  I saved the wrong note in five places. If you found them all, we can walk out of this song.",
    exit: [0, 0, -140],
    targets: [
      {
        kind: "nest",
        at: [-120, -42, -14],
        label: "Incoming cord",
        line: "EARTH  /  Dad? You missed my wedding. Dad, are you there?",
      },
      {
        kind: "nest",
        at: [120, 47, -14],
        label: "Outgoing cord",
        line: "OPERATOR  /  Your call is important to us. Your body has been recycled.",
        shock: true,
      },
      {
        kind: "queen",
        at: [0, 3, -84],
        label: "The operator",
        line: "JUNE  /  One line left. Just you and me.",
      },
    ],
    outro:
      "Earth goes quiet. One handset hangs in the dark. From it, June hums the first bar of your song and waits for you to finish.",
  },
];

export function layout(level: number): Block[] {
  const blocks: Block[] = [];
  function box(x: number, y: number, z: number, w: number, h: number, d: number) {
    blocks.push({ center: [x, y, z], size: [w, h, d] });
  }
  for (const side of [-1, 1]) {
    if (level === 0) {
      // Broken docking arches and a split-level freight trench.
      box(side * 47, -19, 41, 19, 122, 28);
      box(side * 47, 48, 41, 46, 12, 34);
      box(side * 76, -9, -63, 15, 106, 117);
      box(side * 124, 1, -22, 75, 11, 73);
      box(side * 138, 18, 76, 27, 124, 24);
      box(side * 25, 24, -86, 23, 112, 25);
      box(side * 125, -60, -110, 78, 24, 23);
    } else if (level === 1) {
      for (const z of [80, 0, -84]) {
        box(side * 56, 0, z, 28, 160, 35);
        box(side * 56, 28, z, 46, 9, 51);
        box(side * 56, -28, z, 46, 9, 51);
      }
      box(side * 115, 4, -29, 94, 10, 110);
      box(side * 126, 0, 72, 24, 91, 25);
      box(side * 157, 18, -88, 13, 117, 61);
    } else if (level === 2) {
      for (const x of [55, 140]) {
        box(side * x, 0, 0, 11, 116, 180);
        box(side * x, 8, -109, 30, 77, 23);
      }
      box(side * 98, 0, 2, 77, 10, 184);
      box(side * 99, -48, -28, 76, 65, 9);
      box(side * 98, 39, 60, 75, 56, 9);
      box(side * 21, -14, -28, 35, 44, 82);
    } else if (level === 3) {
      for (const z of [43, -91]) {
        box(side * 65, -8, z, 13, 146, 13);
        for (const y of [-45, 0, 47]) box(side * 65, y, z, 60, 6, 52);
      }
      box(side * 117, 0, -51, 112, 16, 18);
      box(side * 135, 0, 96, 26, 99, 27);
    } else {
      box(side * 64, 0, -36, 23, 160, 32);
      box(side * 67, 0, 48, 118, 15, 20);
      box(side * 130, 0, -47, 94, 14, 91);
      box(side * 110, -8, -119, 22, 138, 26);
      box(side * 38, 0, -100, 12, 80, 58);
      box(side * 145, 29, 89, 30, 102, 24);
    }
  }
  if (level === 0) box(0, 28, -15, 76, 25, 26);
  if (level === 1) box(0, 20, -30, 88, 105, 13);
  if (level === 2) box(0, -25, 28, 82, 80, 12);
  if (level === 3) box(0, 0, -26, 33, 118, 36);
  return blocks;
}
