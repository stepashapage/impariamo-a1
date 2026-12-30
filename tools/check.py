# -*- coding: utf-8 -*-
"""Проверка целостности статического сайта «Impariamo!».

Запуск из корня репозитория (папки italiano/):
    python tools/check.py

Скрипт использует только стандартную библиотеку Python 3 и проверяет:
  * наличие обязательных файлов и ссылок из index.html;
  * данные уроков: 12 уроков, 365 слов, 46 упражнений, 120 вопросов мини-тестов;
  * итоговый тест: 30 вопросов;
  * карточки: у каждого слова есть мнемоника, все иллюстрации существуют;
  * озвучку: все клипы из манифеста лежат в audio/, лишних файлов нет;
  * шрифты: в fonts/ лежат 6 файлов WOFF2, встроенных в css/base.css;
  * Firebase: локальные сборки SDK, публичный конфиг без секретов, правила Firestore;
  * общий размер сайта (для deed.page — не больше 25 МБ и 5000 файлов).
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8")

errors = []
warnings = []


def fail(msg):
    errors.append(msg)
    print("  ✗ " + msg)


def ok(msg):
    print("  ✓ " + msg)


def read(rel):
    path = os.path.join(ROOT, rel)
    with open(path, encoding="utf-8") as f:
        return f.read()


def section(title):
    print("\n" + title)


# ---------------------------------------------------------------- files
section("1. Обязательные файлы")
REQUIRED = [
    "index.html", "favicon.svg", "README.md",
    "css/base.css", "css/app.css",
    "js/app.js", "js/audio-data.js", "js/cards-media.js", "js/final-test.js",
    "js/firebase-config.js", "js/cloud.js", "firestore.rules",
    "js/vendor/firebase/firebase-app-compat.js",
    "js/vendor/firebase/firebase-auth-compat.js",
    "js/vendor/firebase/firebase-firestore-compat.js",
] + ["js/lessons/lesson%02d.js" % i for i in range(1, 13)] + [
    "fonts/onest-normal-cyrillic.woff2", "fonts/onest-normal-latin.woff2",
    "fonts/lora-normal-cyrillic.woff2", "fonts/lora-normal-latin.woff2",
    "fonts/lora-italic-cyrillic.woff2", "fonts/lora-italic-latin.woff2",
    "img/icons/sole.svg",
]
for rel in REQUIRED:
    if os.path.isfile(os.path.join(ROOT, rel)):
        ok(rel)
    else:
        fail("нет файла " + rel)

# ---------------------------------------------------------------- index.html refs
section("2. Ссылки из index.html")
html = read("index.html")
refs = re.findall(r'(?:href|src)="([^"]+)"', html)
local_refs = [r for r in refs if not re.match(r"^(#|https?:|data:|mailto:)", r)]
for r in sorted(set(local_refs)):
    target = r.split("#")[0].split("?")[0]
    if not target:
        continue
    if os.path.isfile(os.path.join(ROOT, target)):
        ok("index.html → " + target)
    else:
        fail("index.html ссылается на несуществующий файл " + target)

# ---------------------------------------------------------------- audio
section("3. Озвучка")
audio_js = read("js/audio-data.js")
m = re.search(r"window\.ITALIANO_AUDIO\s*=\s*(\{.*\})\s*;?\s*$", audio_js, re.S)
if not m:
    fail("не удалось разобрать js/audio-data.js")
    clips = {}
else:
    try:
        audio = json.loads(m.group(1))
        clips = audio.get("clips", {})
    except ValueError as e:
        fail("js/audio-data.js — некорректный JSON: %s" % e)
        clips = {}
    declared = audio.get("count")
    if declared == len(clips):
        ok("манифест: count=%d совпадает с числом фраз" % declared)
    else:
        fail("count=%r, а фраз в clips: %d" % (declared, len(clips)))
    base = audio.get("base", "audio/")
    if base != "audio/":
        fail("неожиданный base в манифесте: %r" % base)
    audio_dir = os.path.join(ROOT, "audio")
    referenced = set(clips.values())
    missing = [f for f in referenced if not os.path.isfile(os.path.join(audio_dir, f))]
    if missing:
        fail("нет %d аудиофайлов из манифеста, например: %s" % (len(missing), ", ".join(sorted(missing)[:5])))
    else:
        ok("все %d аудиофайлов из манифеста на месте" % len(referenced))
    on_disk = set(f for f in os.listdir(audio_dir) if f.lower().endswith(".mp3"))
    orphan = on_disk - referenced
    if orphan:
        warnings.append("в audio/ есть %d файлов, не указанных в манифесте: %s" % (len(orphan), ", ".join(sorted(orphan)[:5])))
        print("  ! " + warnings[-1])
    else:
        ok("лишних файлов в audio/ нет")

# ---------------------------------------------------------------- lessons
section("4. Данные уроков (статические проверки)")
lesson_files = ["js/lessons/lesson%02d.js" % i for i in range(1, 13)]
vocab_total = 0
exercises_total = 0
tests_total = 0
lesson_ids = []
for rel in lesson_files:
    src = read(rel)
    id_m = re.search(r"id:\s*(\d+)", src)
    lid = int(id_m.group(1)) if id_m else None
    lesson_ids.append(lid)
    # vocab: [ ... ] до следующего ключа exercises/test на верхнем уровне
    v_m = re.search(r"\bvocab:\s*\[(.*?)\n\s*\],\s*\n\s*exercises:", src, re.S)
    if not v_m:
        fail("%s: не найден блок vocab" % rel)
        continue
    vocab_block = v_m.group(1)
    v_count = len(re.findall(r"\{\s*it:", vocab_block))
    vocab_total += v_count
    # exercises: число type: "fill|choice|translate" до блока test
    e_m = re.search(r"\bexercises:\s*\[(.*?)\n\s*\],\s*\n\s*test:", src, re.S)
    e_count = len(re.findall(r"type:\s*\"(?:fill|choice|translate)\"", e_m.group(1))) if e_m else 0
    exercises_total += e_count
    # test: число вопросов { q: ... } в конце файла
    t_m = re.search(r"\btest:\s*\[(.*)\]\s*\}\s*\)\s*;?\s*$", src, re.S)
    t_count = len(re.findall(r"\{\s*q:", t_m.group(1))) if t_m else 0
    tests_total += t_count
    if v_count and e_count and t_count:
        ok("%s: урок %s — слов %d, упражнений %d, вопросов теста %d" % (rel, lid, v_count, e_count, t_count))
    else:
        fail("%s: не удалось посчитать данные (слова %d, упражнения %d, тест %d)" % (rel, v_count, e_count, t_count))

if lesson_ids == list(range(1, 13)):
    ok("уроки идут по порядку 1–12")
else:
    fail("идентификаторы уроков: %r" % lesson_ids)
if vocab_total == 365:
    ok("всего слов: 365")
else:
    fail("слов должно быть 365, найдено %d" % vocab_total)
if exercises_total == 46:
    ok("всего упражнений: 46")
else:
    warnings.append("упражнений найдено %d (ожидалось 46)" % exercises_total)
    print("  ! " + warnings[-1])
if tests_total == 120:
    ok("всего вопросов мини-тестов: 120")
else:
    fail("вопросов мини-тестов должно быть 120, найдено %d" % tests_total)

# ---------------------------------------------------------------- final test
section("5. Итоговый тест")
ft = read("js/final-test.js")
ft_q = len(re.findall(r"\{\s*lesson:\s*\d+,\s*q:", ft))
if ft_q == 30:
    ok("итоговый тест: 30 вопросов")
else:
    fail("в итоговом тесте должно быть 30 вопросов, найдено %d" % ft_q)

# ---------------------------------------------------------------- cards media
section("6. Карточки: мнемоники и иллюстрации")
cm = read("js/cards-media.js")
entries = re.findall(r'"(\d+-\d+)":\s*\{(.*?)\n?\}', cm, re.S)
media = {}
for cid, body in entries:
    mm = re.search(r'"m":\s*("(?:[^"\\]|\\.)*")', body, re.S)
    im = re.search(r'"img":\s*"([^"]+)"', body)
    if mm:
        try:
            text = json.loads(mm.group(1))
        except ValueError:
            text = ""
        media[cid] = {"m": text, "img": im.group(1) if im else None}

all_ids = []
for lid in range(1, 13):
    src = read("js/lessons/lesson%02d.js" % lid)
    v_m = re.search(r"\bvocab:\s*\[(.*?)\n\s*\],\s*\n\s*exercises:", src, re.S)
    cnt = len(re.findall(r"\{\s*it:", v_m.group(1)))
    all_ids += ["%d-%d" % (lid, i) for i in range(cnt)]

no_mnem = [cid for cid in all_ids if not media.get(cid, {}).get("m", "").strip()]
if no_mnem:
    fail("без мнемоники: %d слов (%s)" % (len(no_mnem), ", ".join(no_mnem[:8])))
else:
    ok("мнемоники есть у всех %d слов" % len(all_ids))
short_mnem = [cid for cid in all_ids if 0 < len(media.get(cid, {}).get("m", "").strip()) < 30]
if short_mnem:
    warnings.append("слишком короткие мнемоники: %s" % ", ".join(short_mnem[:8]))
    print("  ! " + warnings[-1])

with_img = [cid for cid in all_ids if media.get(cid, {}).get("img")]
missing_img = [media[cid]["img"] for cid in with_img if not os.path.isfile(os.path.join(ROOT, media[cid]["img"]))]
if missing_img:
    fail("нет файлов иллюстраций: %s" % ", ".join(sorted(set(missing_img))[:8]))
else:
    ok("иллюстрации: %d слов, все %d файлов на месте" % (len(with_img), len(set(media[cid]["img"] for cid in with_img))))
extra = set(media) - set(all_ids)
if extra:
    fail("в cards-media.js есть лишние id: %s" % ", ".join(sorted(extra)[:8]))
else:
    ok("лишних записей в cards-media.js нет")

# ---------------------------------------------------------------- fonts
section("7. Шрифты")
css = read("css/base.css")
inline_fonts = len(re.findall(r"url\(data:font/woff2;base64,", css))
if inline_fonts == 6:
    ok("в css/base.css встроено 6 шрифтов (data:URI)")
else:
    fail("в css/base.css встроено %d шрифтов вместо 6" % inline_fonts)
if re.search(r"url\('\.\./fonts/", css):
    fail("в css/base.css остались внешние ссылки на fonts/ — по file:// они блокируются CORS")
else:
    ok("внешних ссылок на fonts/ в css/base.css нет")

# ---------------------------------------------------------------- firebase
section("8. Firebase: SDK, конфиг, правила")
fb_cfg = read("js/firebase-config.js")
if "projectId: 'impariamo-a1'" in fb_cfg and "apiKey: 'AIza" in fb_cfg and "appId: '1:" in fb_cfg:
    ok("js/firebase-config.js: публичный конфиг проекта impariamo-a1 на месте")
else:
    fail("js/firebase-config.js: не найден ожидаемый публичный конфиг impariamo-a1")
if "authDomain: 'impariamo-a1.vercel.app'" in fb_cfg:
    ok("js/firebase-config.js: authDomain — собственный домен сайта (вход через Google без сторонних iframe)")
else:
    fail("js/firebase-config.js: authDomain должен совпадать с доменом сайта impariamo-a1.vercel.app")
vercel_cfg = read("vercel.json")
if '"/__/auth/:path*"' in vercel_cfg and "https://impariamo-a1.firebaseapp.com/__/auth/:path*" in vercel_cfg:
    ok("vercel.json: /__/auth/* проксируется на Firebase (Google-вход работает при разделении хранилища)")
else:
    fail("vercel.json: нет проксирования /__/auth/* на impariamo-a1.firebaseapp.com")
SECRET_MARKERS = ["private_key", "BEGIN PRIVATE KEY", "serviceAccount", "client_secret", "refresh_token"]
leaked = [m for m in SECRET_MARKERS if m in fb_cfg]
if leaked:
    fail("js/firebase-config.js: похоже на секреты (%s) — серверные ключи нельзя хранить в репозитории" % ", ".join(leaked))
else:
    ok("js/firebase-config.js: секретов нет (только публичные ключи веб-клиента)")

# SDK должен подключаться только из js/cloud.js (лениво) и лежать локально.
app_js = read("js/app.js")
vendored = {
    "js/vendor/firebase/firebase-app-compat.js": 30000,
    "js/vendor/firebase/firebase-auth-compat.js": 140000,
    "js/vendor/firebase/firebase-firestore-compat.js": 500000,
}
for rel, min_size in vendored.items():
    path = os.path.join(ROOT, rel)
    size = os.path.getsize(path) if os.path.isfile(path) else 0
    if size >= min_size:
        ok("%s: %d КБ" % (rel, size // 1024))
    else:
        fail("%s: файл отсутствует или повреждён (%d байт)" % (rel, size))
if re.search(r"gstatic\.com|firebasejs/\d", html) or re.search(r"https?://[^\"']*firebase", html):
    fail("index.html подключает Firebase из сети — SDK должен лежать локально и грузиться лениво")
else:
    ok("index.html: нет внешних скриптов Firebase (SDK грузится лениво из js/vendor/firebase/)")
cloud_js = read("js/cloud.js")
if "firebase-app-compat.js" in cloud_js and "firebase-auth-compat.js" in cloud_js and "firebase-firestore-compat.js" in cloud_js:
    ok("js/cloud.js: перечислены локальные файлы SDK")
else:
    fail("js/cloud.js: не найдены ссылки на локальные файлы SDK")
if "addScope('email')" in cloud_js:
    ok("js/cloud.js: Google-провайдер запрашивает почту (scope email)")
else:
    fail("js/cloud.js: Google-провайдер не запрашивает scope email — у Google-аккаунтов не будет почты")

rules = read("firestore.rules")
rules_compact = re.sub(r"\s+", " ", re.sub(r"//[^\n]*", "", rules))
rule_checks = [
    ("rules_version = '2'" in rules, "rules_version = '2'"),
    ("service cloud.firestore" in rules, "service cloud.firestore"),
    ("match /users/{userId}" in rules, "match /users/{userId}"),
    ("request.auth != null && request.auth.uid == userId" in rules_compact, "доступ только владельцу (request.auth.uid == userId)"),
    ("match /{document=**}" in rules_compact and "allow read, write: if false" in rules_compact, "закрывающее правило для остальных документов"),
]
for cond, label in rule_checks:
    if cond:
        ok("firestore.rules: " + label)
    else:
        fail("firestore.rules: нет проверки «%s»" % label)
if re.search(r"allow\s+read\s*,\s*write\s*:\s*if\s+true", rules_compact) or re.search(r"allow\s+write\s*:\s*if\s+request\.auth\s*!=\s*null\s*;", rules_compact):
    fail("firestore.rules: найдено слишком широкое правило доступа")
else:
    ok("firestore.rules: широких правил доступа нет")

# ---------------------------------------------------------------- size
section("9. Размер сайта")
total = 0
count = 0
by_dir = {}
SKIP_DIRS = {".git", ".vercel", "__pycache__"}
for dirpath, dirnames, filenames in os.walk(ROOT):
    dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
    rel_dir = os.path.relpath(dirpath, ROOT)
    top = rel_dir.split(os.sep)[0] if rel_dir != "." else "."
    for fn in filenames:
        if fn.endswith(".pyc"):
            continue
        size = os.path.getsize(os.path.join(dirpath, fn))
        total += size
        count += 1
        by_dir[top] = by_dir.get(top, 0) + size
for k in sorted(by_dir):
    print("    %-12s %8.1f КБ" % (k, by_dir[k] / 1024.0))
print("    %-12s %8.1f КБ, файлов: %d" % ("ИТОГО", total / 1024.0, count))
if total > 25 * 1024 * 1024:
    fail("сайт больше 25 МБ — не поместится на бесплатный deed.page")
elif count > 5000:
    fail("файлов больше 5000 — не поместится на бесплатный deed.page")
else:
    ok("сайт укладывается в лимиты deed.page (25 МБ / 5000 файлов)")

# ---------------------------------------------------------------- total
print("\n" + "=" * 50)
if warnings:
    print("Предупреждений: %d" % len(warnings))
if errors:
    print("ОШИБОК: %d" % len(errors))
    for e in errors:
        print("  - " + e)
    sys.exit(1)
print("Проверка пройдена: ошибок нет.")
