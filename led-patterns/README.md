# LED 패턴
- `patterns.js` 루프 패턴 엔진, `index.html` 재생 콘솔, `render.js` MP4 출력, `check.js` 이음새·밝기 검사
- `setlist.js`(곡 목록)는 공개하지 않으므로 저장소에 없습니다. 형식: `LED.SONGS = [{ i, team, title, artist, key, bpm, ok, L, name, desc, tip }]` (`key`는 `LED.patterns` 중 하나, `L`은 루프 박자 수)
- `vj3d/` 2432×896 3D 라이트 루프: `vj.cpp` 렌더러, `shapes.py` 입자 모양, `plan.py` 색·장면 배정, `render.py` 출력, `check3d.py` 검사 (`g++ -O3 -march=native -ffast-math vj.cpp -o vj`)
