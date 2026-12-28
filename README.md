![판매자 차단 동작](docs/assets/animation.gif)

# 딸깍컷 / SlopCut

보기 싫은 판매자, 딸깍 한 번으로 컷.

판매자 이름 옆 **차단**을 누르면 그 판매자의 상품이 사라집니다.
검색 목록에 빈자리가 생기면 다음 상품을 불러옵니다. Fab은 한 묶음씩 불러옵니다.

현재 지원: **Unity Asset Store · BOOTH · CGTrader · Fab · TurboSquid**<br>
지원 사이트는 확장 중…

브라우저 표시 언어에 따라 한국어, 日本語, English를 지원합니다. [日本語の使い方](docs/README.ja.md) · [English](docs/README.en.md)

### 차단 목록 관리

확장 아이콘을 누르면 열립니다. 차단 해제, 목록 검색, 백업, 테마 변경은 여기서 합니다.

<img src="docs/store/screenshots/03-management-light.png" width="560" alt="차단 목록 관리 화면">

### 설치

[Microsoft Edge 스토어에서 설치](https://microsoftedge.microsoft.com/addons/detail/bggbknekgpfjabnipaogajdlemaijdoj)

빈자리 채우기는 BOOTH에서 1.7.0부터, 나머지 네 사이트에서 1.8.0부터 지원합니다. 다음 장이 없거나 사이트가 판매자 조회를 제한하면 일부 자리가 남을 수 있습니다.

#### Chrome과 Edge에 직접 설치하기

1. [소스 ZIP](https://github.com/Obsihill/slopcut-extension/archive/refs/heads/main.zip)을 받아 압축을 풉니다.
2. Chrome은 `chrome://extensions`, Edge는 `edge://extensions`에서 **개발자 모드**를 켭니다.
3. **압축 풀린 파일 로드**를 누르고 `extension` 폴더를 선택합니다.
4. 열려 있던 스토어 탭을 새로고침합니다.

설치한 폴더는 그대로 두세요. 다른 설치로 옮길 때는 관리 화면에서 차단 목록을 백업하면 됩니다.

차단 목록은 내 브라우저에 저장됩니다. AI 생성물을 자동으로 판별하는 기능은 없습니다.
사이트가 바뀌면 일부 화면에서 동작하지 않을 수 있습니다.

[버그 제보 · 사이트 요청](https://github.com/Obsihill/slopcut-extension/issues) · [개인정보처리방침](docs/privacy.md) · [개발 안내](CONTRIBUTING.md)

[MIT](LICENSE) · SlopCut
