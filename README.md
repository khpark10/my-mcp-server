# my-mcp-server

TypeScript로 만든 [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) 서버입니다. stdio로 동작하며, Cursor 같은 MCP 클라이언트에서 도구(tool), 리소스(resource), 프롬프트(prompt)를 호출할 수 있습니다.

## 제공하는 기능

### Tools

| 도구 | 설명 | 외부 서비스 |
| --- | --- | --- |
| `greet` | 이름과 언어(`ko`, `en`, `es`)로 인사말을 만듭니다. 기본 언어는 `en`입니다. | 없음 |
| `calc` | 두 숫자의 사칙연산(`+`, `-`, `*`, `/`) 결과를 반환합니다. 0으로 나누면 오류를 반환합니다. | 없음 |
| `geo_code` | 도시 이름으로 위도·경도, 국가, 시간대를 조회합니다. | [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) |
| `get_weather` | 위도·경도의 현재 기온, 체감 온도, 습도, 풍속, 날씨 설명을 반환합니다. | [Open-Meteo Forecast](https://open-meteo.com/en/docs) |
| `generate_image` | 프롬프트로 JPEG 이미지를 생성합니다. `steps`(1–8, 기본 4)와 `seed`를 받을 수 있습니다. | [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) `flux-1-schnell` |

날씨 설명은 WMO weather code를 한국어로 바꿉니다. 응답에는 `Weather data by Open-Meteo.com` 출처가 포함됩니다.

### Resource

| 이름 | URI | 설명 |
| --- | --- | --- |
| `mock_data` | `weather://mock` | 서울, 부산, 제주의 목업 좌표와 날씨 JSON |

### Prompt

| 이름 | 인자 | 설명 |
| --- | --- | --- |
| `code_review` | `code` | 버그, 예외 처리, 보안, 가독성, 유지보수 관점의 코드 리뷰 프롬프트 |

## 프로젝트 구조

```
my-mcp-server/
├── src/index.ts                 # MCP 서버 (도구, 리소스, 프롬프트)
├── scripts/
│   ├── save-starry-night.mjs    # Workers AI로 이미지를 파일로 저장
│   └── save-pelican-video.mjs   # 생성 이미지를 짧은 영상으로 저장
├── generated/                   # 생성 결과 예시 (이미지, HTML)
├── pelican-bicycle.svg          # 펠리컨 자전거 SVG
├── pelican-bicycle.mp4          # 생성 영상 예시
├── .cursor/mcp.json             # Cursor MCP 연결 예시
├── .env.example                 # 필요한 환경 변수 이름
├── package.json
└── tsconfig.json
```

`build/`와 `node_modules/`는 생성물이라 저장소에 포함하지 않습니다. `.env`도 커밋하지 않습니다.

## 시작하기

Node.js 20 이상이 필요합니다. 이 프로젝트는 ESM(`"type": "module"`)입니다.

```bash
npm install
npm run build
node build/index.js
```

`npm run build`는 TypeScript를 `build/`로 컴파일한 뒤, Unix에서 실행 권한을 주기 위해 `chmod`를 호출합니다. Windows에서 `chmod`를 찾을 수 없으면 컴파일만 실행하면 됩니다.

```powershell
npx tsc
node build/index.js
```

서버는 stdin/stdout으로 MCP 메시지를 주고받습니다. 터미널에 직접 입력하는 용도가 아니며, 준비되면 stderr에 `MCP server started`를 출력합니다.

## 환경 변수

`generate_image`와 `scripts/`의 생성 스크립트는 Cloudflare Workers AI 자격 증명이 필요합니다. 프로젝트 루트의 `.env`를 읽고, 이미 설정된 환경 변수는 덮어쓰지 않습니다.

```bash
cp .env.example .env
```

```
CLOUDFLARE_ACCOUNT_ID=your-account-id
CLOUDFLARE_API_TOKEN=your-api-token
```

API 토큰에는 해당 계정의 Workers AI 실행 권한이 있어야 합니다. `greet`, `calc`, `geo_code`, `get_weather`, `mock_data`, `code_review`는 이 값이 없어도 동작합니다.

## Cursor에 연결

프로젝트를 빌드한 뒤 `.cursor/mcp.json`의 `args`를 이 저장소를 클론한 경로의 `build/index.js` 절대 경로로 바꿉니다.

```json
{
    "mcpServers": {
        "typescript-mcp-server": {
            "command": "node",
            "args": ["C:/path/to/my-mcp-server/build/index.js"],
            "cwd": "C:/path/to/my-mcp-server"
        }
    }
}
```

Cursor를 다시 로드한 뒤 예를 들어 이렇게 물어볼 수 있습니다.

- "홍길동에게 한국어로 인사해 줘" → `greet`
- "12 곱하기 7은?" → `calc`
- "서울 좌표를 알려 줘" → `geo_code`
- "위도 37.57, 경도 126.98의 날씨는?" → `get_weather`
- "자전거 타는 펠리컨 그림을 만들어 줘" → `generate_image`
- `weather://mock` 리소스와 `code_review` 프롬프트도 클라이언트에서 선택할 수 있습니다.

`src/index.ts`의 서버 이름은 현재 `YOUR_SERVER_NAME`입니다. 클라이언트에 보이는 이름을 바꾸려면 이 값을 수정하고 다시 빌드하세요.

## 생성 스크립트

MCP 도구와 별도로, 결과를 디스크에 남기는 스크립트가 있습니다. 실행 전에 `.env`가 필요합니다.

이미지를 `generated/`에 저장합니다.

```bash
node scripts/save-starry-night.mjs "a starry night over a quiet harbor" starry-night.jpg
```

`generated/pelican-bicycle.jpg`를 입력으로 5초짜리 영상을 만들고 `generated/pelican-bicycle.mp4`에 저장합니다. 모델은 Cloudflare의 `pixverse/v5.6`입니다.

```bash
node scripts/save-pelican-video.mjs
```

저장소에 포함된 예시:

- `generated/starry-night.jpg`, `generated/cute-cat.jpg`, `generated/pelican-bicycle.jpg`
- 각 이미지를 보여주는 `generated/*.html`
- 루트의 `pelican-bicycle.svg`, `pelican-bicycle.mp4`

## 도구를 추가할 때

새 도구는 `src/index.ts`에서 `server.registerTool()`로 등록합니다. 입력은 Zod 스키마로 검증합니다.

```typescript
server.registerTool(
    'echo',
    {
        description: '입력한 문장을 그대로 반환합니다.',
        inputSchema: z.object({
            text: z.string().describe('돌려줄 문장')
        })
    },
    async ({ text }) => ({
        content: [{ type: 'text' as const, text }]
    })
)
```

리소스는 `server.registerResource()`, 프롬프트는 `server.registerPrompt()`로 같은 파일에 추가합니다. 수정 후에는 `npm run build`(또는 Windows에서는 `npx tsc`)를 다시 실행해야 클라이언트에 반영됩니다.

## 의존성

- `@modelcontextprotocol/sdk` — MCP 서버 SDK
- `zod` — 도구 입력 스키마
- `typescript`, `@types/node` — 개발 의존성

## 라이선스

ISC
