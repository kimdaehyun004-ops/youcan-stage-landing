# LED 패턴
- `patterns.js` 루프 패턴 엔진, `index.html` 재생 콘솔, `render.js` MP4 출력, `check.js` 이음새·밝기 검사
- `setlist.js`(곡 목록)는 공개하지 않으므로 저장소에 없습니다. 형식: `LED.SONGS = [{ i, team, title, artist, key, bpm, ok, L, name, desc, tip }]` (`key`는 `LED.patterns` 중 하나, `L`은 루프 박자 수)
- `vj3d/` 2432×896 3D 라이트 루프: `vj.cpp` 렌더러, `shapes.py` 입자 모양, `plan.py` 색·장면 배정, `render.py` 출력, `check3d.py` 검사 (`g++ -O3 -march=native -ffast-math vj.cpp -o vj`)
- `vj3d/sync.py` 음원에 맞춘 곡 전체 길이 영상용 타임라인 생성: `python3 sync.py cue.json 음원.wav 출력접두사` → `vj TL 출력.txt 출력.eq shapes c1 c2 c3 bg 시작 끝 2432 896` (큐시트·음원은 저장소에 올리지 않음)
- `cine/` 1920×1080 60p 실사풍 곡 전체 길이 렌더러: `feat.py`로 음원 특징 추출 → `cine <세계 1~4> <접두사> W H 시작:끝` (`g++ -O3 -march=native -ffast-math scenes.cpp -o cine`)
- `cine/scenes2.cpp`: 세계 5~7(오로라·구름바다, 사막·금박, 강변 도시), 사용법은 `cine`과 같음
