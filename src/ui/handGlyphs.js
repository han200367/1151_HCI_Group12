// 以 canvas 繪製水墨風手型圖示。座標以 96×96 為單位，(48, 48) 約為中指根部，
// 對應游標錨點 MediaPipe landmark 9。
const UNIT = 96;
const RESOLUTION = 2;
const HAND_MODEL_FILL_COLOR = 'rgba(58, 54, 50, 0.45)';
const HAND_MODEL_STROKE_COLOR = 'rgba(92, 87, 81, 0.38)';
const HAND_MODEL_OUTLINE_COLOR = 'rgba(205, 200, 192, 0.32)';
const HAND_MODEL_ACCENT_COLOR = 'rgba(160, 76, 62, 0.38)';
const HAND_MODEL_OPACITY = 1;
const HAND_MODEL_SHADOW_COLOR = 'transparent';
const HAND_MODEL_SHADOW_BLUR = 0;
const FINGER_WIDTH = 7.5;
const THUMB_WIDTH = 8;
const OUTLINE = 3;

const FINGER_BASES = {
  index: { x: 37.5, y: 47 },
  middle: { x: 45, y: 46 },
  ring: { x: 52.5, y: 47 },
  pinky: { x: 59.5, y: 49 },
};

const fingerTip = (base, angleDeg, length) => {
  const angle = angleDeg * Math.PI / 180;
  return { x: base.x + Math.sin(angle) * length, y: base.y - Math.cos(angle) * length };
};

function stroke(context, points, width, { outlined = false } = {}) {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  const path = () => {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  };
  if (outlined) {
    // 先畫紙色描邊，讓疊在掌心上的手指／拇指仍分得出輪廓。
    context.save();
    context.shadowColor = HAND_MODEL_SHADOW_COLOR;
    context.strokeStyle = HAND_MODEL_OUTLINE_COLOR;
    context.lineWidth = width + OUTLINE;
    path();
    context.stroke();
    context.restore();
  }
  context.strokeStyle = HAND_MODEL_STROKE_COLOR;
  context.lineWidth = width;
  path();
  context.stroke();
}

function palm(context, { top = 44, bottom = 72, radius = 10 } = {}) {
  context.fillStyle = HAND_MODEL_FILL_COLOR;
  context.beginPath();
  context.roundRect(33, top, 30, bottom - top, radius);
  context.fill();
  context.beginPath();
  context.roundRect(38.5, bottom - 4, 19, 12, 4);
  context.fill();
}

function extendedFinger(context, name, angleDeg, length) {
  const base = FINGER_BASES[name];
  stroke(context, [base, fingerTip(base, angleDeg, length)], FINGER_WIDTH);
}

function curledFingers(context, names) {
  for (const name of names) {
    const { x } = FINGER_BASES[name];
    stroke(context, [{ x, y: 44 }, { x, y: 51 }], FINGER_WIDTH + 0.5, { outlined: true });
  }
}

const drawers = {
  open(context) {
    palm(context);
    extendedFinger(context, 'index', -9, 24);
    extendedFinger(context, 'middle', -2, 27);
    extendedFinger(context, 'ring', 5, 25);
    extendedFinger(context, 'pinky', 13, 19);
    stroke(context, [{ x: 35, y: 66 }, { x: 26, y: 56 }, { x: 20, y: 46 }], THUMB_WIDTH);
  },
  point(context) {
    palm(context);
    extendedFinger(context, 'index', -3, 28);
    curledFingers(context, ['middle', 'ring', 'pinky']);
    stroke(context, [{ x: 35, y: 64 }, { x: 47, y: 58 }], THUMB_WIDTH, { outlined: true });
  },
  pinch(context) {
    palm(context);
    extendedFinger(context, 'middle', -1, 26);
    extendedFinger(context, 'ring', 6, 24);
    extendedFinger(context, 'pinky', 14, 19);
    stroke(context, [FINGER_BASES.index, { x: 33, y: 36 }, { x: 27, y: 31 }], FINGER_WIDTH);
    stroke(context, [{ x: 35, y: 66 }, { x: 25, y: 53 }, { x: 26, y: 34 }], THUMB_WIDTH);
    context.save();
    context.shadowColor = HAND_MODEL_SHADOW_COLOR;
    context.fillStyle = HAND_MODEL_ACCENT_COLOR;
    context.beginPath();
    context.arc(26.5, 32, 3.2, 0, Math.PI * 2);
    context.fill();
    context.restore();
  },
  seven(context) {
    // 「7」：跟「食指」同一個圖示，只是拇指也伸出來。
    palm(context);
    extendedFinger(context, 'index', -3, 28);
    curledFingers(context, ['middle', 'ring', 'pinky']);
    stroke(context, [{ x: 35, y: 66 }, { x: 26, y: 56 }, { x: 20, y: 46 }], THUMB_WIDTH);
  },
  fist(context) {
    palm(context, { top: 46, bottom: 72, radius: 11 });
    curledFingers(context, ['index', 'middle', 'ring', 'pinky']);
    stroke(context, [{ x: 34, y: 62 }, { x: 53, y: 57 }], THUMB_WIDTH, { outlined: true });
  },
};

export function createHandGlyphSprites() {
  const sprites = {};
  for (const [pose, draw] of Object.entries(drawers)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = UNIT * RESOLUTION;
    const context = canvas.getContext('2d');
    context.scale(RESOLUTION, RESOLUTION);
    context.globalAlpha = HAND_MODEL_OPACITY;
    context.shadowColor = HAND_MODEL_SHADOW_COLOR;
    context.shadowBlur = HAND_MODEL_SHADOW_BLUR;
    draw(context);
    sprites[pose] = canvas;
  }
  return sprites;
}
