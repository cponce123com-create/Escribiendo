"""Monta el recorrido de la portada a partir de lo que grabó `record.ts`.

    python3 scripts/home-demo/compose.py /tmp/demo apps/web/public/videos/recorrido
    python3 scripts/home-demo/compose.py /tmp/demo-movil apps/web/public/videos/recorrido-movil

Dibuja el puntero, mueve la cámara y escribe el vídeo y su imagen fija. Al lado
de las capturas deja `scenes.json`, con el segundo en que empieza cada escena.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
FPS, SCALE = 30, 2  # Capturas a doble densidad.
H, W = (side // SCALE for side in cv2.imread(str(SRC / "0000.png")).shape[:2])
PHONE = W < 600
OW, OH = (W * 2, H * 2) if PHONE else (W, H)
steps = json.loads((SRC / "steps.json").read_text())


def ease(t):
    return t * t * (3 - 2 * t)


# --- Guion: una lista de instantes con su imagen, puntero y encuadre ------------
timeline, scenes = [], []
cursor = (W * 0.76, H * 0.8)
focus = (W / 2, H / 2, 1.0)
current, blend_from, blend_left, blend_total = None, None, 0, 1
click_age = None


def emit(count, path=None):
    """Añade `count` fotogramas; con `path`, el puntero lo recorre."""
    global cursor, blend_left, click_age
    for i in range(count):
        if path:
            (x0, y0), (x1, y1) = path
            k = ease((i + 1) / count)
            # Un arco leve: nadie mueve el ratón en línea recta.
            bend = math.sin(k * math.pi) * min(26, math.hypot(x1 - x0, y1 - y0) * 0.06)
            cursor = (x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - bend)
        mix = blend_left / blend_total if blend_left > 0 else 0
        blend_left = max(0, blend_left - 1)
        timeline.append((current, blend_from, mix, cursor, focus, click_age, fresh))
        if click_age is not None:
            click_age = click_age + 1 if click_age < 14 else None


first = next(s["file"] for s in steps if s["kind"] == "frame")
current = first
fresh = True
for step in steps:
    kind = step["kind"]
    if kind == "scene":
        scenes.append({"id": step["id"], "start": round(len(timeline) / FPS, 2)})
        fresh = True
    elif kind == "focus":
        focus = (step["x"], step["y"], step["zoom"])
    elif kind == "move":
        goal = (step["x"], step["y"])
        far = math.hypot(goal[0] - cursor[0], goal[1] - cursor[1])
        emit(round(FPS * min(0.85, 0.32 + far / 1500)), (cursor, goal))
        emit(3)
    elif kind == "click":
        click_age = 0
        emit(5)
    elif kind == "frame":
        if step["file"] != current:
            span = 11 if fresh else 5
            if not step.get("cut"):
                blend_from, blend_left, blend_total = current, span, span + 1
            current = step["file"]
        fresh = False
        emit(max(1, round(step["ms"] * FPS / 1000)))
emit(12)
total = len(timeline) / FPS
print(f"{total:.1f} s, {len(scenes)} escenas", scenes)


# --- Puntero, dibujado grande y reducido para que el borde sea limpio -----------
def pointer(size):
    big = size * 8
    shape = np.array([[0, 0], [0, 17], [4.6, 13.2], [7.6, 20], [10.6, 18.7], [7.7, 12], [13.4, 12]])
    pts = ((shape + 2) / 25 * big).astype(np.int32)
    alpha, ink = np.zeros((big, big), np.uint8), np.zeros((big, big), np.uint8)
    cv2.fillPoly(alpha, [pts], 255)
    cv2.polylines(alpha, [pts], True, 255, big // 14, cv2.LINE_AA)
    cv2.fillPoly(ink, [pts], 255)
    fit = lambda a: cv2.resize(a, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return fit(alpha), fit(ink), round(2 / 25 * size)


cache, order = {}, []


def load(name):
    if name not in cache:
        cache[name] = cv2.imread(str(SRC / name))
        order.append(name)
        if len(order) > 6:
            cache.pop(order.pop(0))
    return cache[name]


def render(target):
    encoder = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
         "-s", f"{OW}x{OH}", "-r", str(FPS), "-i", "-", "-an", "-c:v", "libx264",
         "-preset", "veryslow", "-crf", "31", "-g", "90",
         "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
         "-movflags", "+faststart", str(target)],
        stdin=subprocess.PIPE)
    alpha, ink, tip = pointer(72 if PHONE else 46)
    size = alpha.shape[0]
    camera = None
    for name, before, mix, (cx, cy), view_at, age, cut in timeline:
        goal = np.array(view_at, float)
        # Al cambiar de escena la cámara ya está en su sitio: solo se funde la imagen.
        camera = goal if camera is None or cut else camera + (goal - camera) * 0.11
        if np.abs(camera - goal).max() < 0.002:
            camera = goal
        z = camera[2]
        vh = H / z
        vw = vh * OW / OH
        x = min(max(camera[0] - vw / 2, 0), W - vw)
        y = min(max(camera[1] - vh / 2, 0), H - vh)
        k = OW / vw
        matrix = np.float32([[k / SCALE, 0, -x * k], [0, k / SCALE, -y * k]])

        def view(image):
            # Al reducir hace falta promediar; al ampliar basta interpolar.
            if k / SCALE < 0.75:
                a, b = int(x * SCALE), int(y * SCALE)
                part = image[b : b + int(vh * SCALE), a : a + int(vw * SCALE)]
                return cv2.resize(part, (OW, OH), interpolation=cv2.INTER_AREA)
            return cv2.warpAffine(image, matrix, (OW, OH), flags=cv2.INTER_LINEAR,
                                  borderMode=cv2.BORDER_REPLICATE)

        frame = view(load(name))
        if mix > 0 and before:
            frame = cv2.addWeighted(frame, 1 - mix, view(load(before)), mix, 0)
        frame = np.ascontiguousarray(frame)
        px, py = (cx - x) * k, (cy - y) * k
        if age is not None:
            t = age / 14
            layer = frame.copy()
            cv2.circle(layer, (round(px), round(py)), round(10 + 26 * ease(t)), (99, 107, 7), -1, cv2.LINE_AA)
            frame = cv2.addWeighted(layer, 0.34 * (1 - t), frame, 1 - 0.34 * (1 - t), 0)
        a, b = round(px) - tip, round(py) - tip
        l, t_, r, d = max(a, 0), max(b, 0), min(a + size, OW), min(b + size, OH)
        if l < r and t_ < d:
            sub = np.s_[t_ - b : d - b, l - a : r - a]
            m, n = alpha[sub][..., None], ink[sub][..., None]
            paint = n * np.array([54, 41, 22], np.float32) + (1 - n) * 255
            area = frame[t_:d, l:r]
            frame[t_:d, l:r] = (area * (1 - m) + paint * m).astype(np.uint8)
        encoder.stdin.write(frame.tobytes())
    encoder.stdin.close()
    assert encoder.wait() == 0
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "4", "-i", str(target), "-frames:v", "1",
                    "-c:v", "libwebp", "-quality", "80", str(target.with_suffix(".webp"))], check=True)
    print(target, target.stat().st_size)


OUT.parent.mkdir(parents=True, exist_ok=True)
render(OUT.with_suffix(".mp4"))
(SRC / "scenes.json").write_text(json.dumps({"duration": round(total, 2), "scenes": scenes}, indent=2))
