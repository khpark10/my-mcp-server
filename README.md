# my-mcp-server

TypeScript로 만든 [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) 서버입니다. Next.js App Router에서 Streamable HTTP로 동작하며, Cursor 같은 MCP 클라이언트에서 도구(tool), 리소스(resource), 프롬프트(prompt)를 호출할 수 있습니다. Vercel에 배포할 수 있습니다.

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
├── app/
│   ├── api/mcp/route.ts         # Streamable HTTP 엔드포인트 (/api/mcp)
│   ├── layout.tsx
│   └── page.tsx                 # 엔드포인트 안내
├── src/server.ts                # MCP 서버 (도구, 리소스, 프롬프트)
├── scripts/
│   ├── save-starry-night.mjs    # Workers AI로 이미지를 파일로 저장
│   └── save-pelican-video.mjs   # 생성 이미지를 짧은 영상으로 저장
├── generated/                   # 생성 결과 예시 (이미지, HTML)
├── pelican-bicycle.svg          # 펠리컨 자전거 SVG
├── pelican-bicycle.mp4          # 생성 영상 예시
├── .env.example                 # 필요한 환경 변수 이름
├── next.config.ts
├── package.json
└── tsconfig.json
```

`node_modules/`, `.next/`, `.vercel/`는 생성물이라 저장소에 포함하지 않습니다. `.env`와 로컬 Cursor 설정 `.cursor/mcp.json`도 커밋하지 않습니다.

## 시작하기

Node.js 22 이상이 필요합니다. 이 프로젝트는 ESM(`"type": "module"`)입니다.

```bash
npm install
npm run dev
```

개발 서버는 `http://localhost:3000`입니다. MCP 클라이언트는 `http://localhost:3000/api/mcp`로 연결합니다. 루트 페이지에도 이 주소가 안내됩니다.

프로덕션 빌드와 실행은 다음입니다.

```bash
npm run build
npm start
```

서버는 요청마다 새 MCP 인스턴스를 만듭니다. 세션을 유지하지 않으며, `GET /api/mcp`는 `405`를 반환합니다. 도구 호출은 `POST /api/mcp`로 보냅니다.

## 환경 변수

`generate_image`는 요청 헤더 `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`을 먼저 읽고, 없으면 같은 이름의 환경 변수를 사용합니다. 로컬 Next.js 서버는 프로젝트 루트의 `.env`를 환경 변수로 읽습니다. Vercel에 배포할 때는 같은 이름을 프로젝트 환경 변수로 넣습니다. `scripts/`의 생성 스크립트는 `.env`만 읽습니다.

```bash
cp .env.example .env
```

```
CLOUDFLARE_ACCOUNT_ID=your-account-id
CLOUDFLARE_API_TOKEN=your-api-token
```

API 토큰에는 해당 계정의 Workers AI 실행 권한이 있어야 합니다. `greet`, `calc`, `geo_code`, `get_weather`, `mock_data`, `code_review`는 이 값이 없어도 동작합니다.

## Cursor에 연결

`npm run dev`로 서버를 띄운 뒤, 로컬 `.cursor/mcp.json`에 Streamable HTTP 주소를 적습니다. 이 파일은 기기 경로가 들어갈 수 있어 git에 포함하지 않습니다.

```json
{
    "mcpServers": {
        "typescript-mcp-server": {
            "url": "http://localhost:3000/api/mcp",
            "headers": {
                "CLOUDFLARE_ACCOUNT_ID": "${env:CLOUDFLARE_ACCOUNT_ID}",
                "CLOUDFLARE_API_TOKEN": "${env:CLOUDFLARE_API_TOKEN}"
            }
        }
    }
}
```

헤더 값은 비밀 문자열이 아니라 `${env:변수이름}`입니다. Cursor가 자기 프로세스 환경 변수에서 그 이름을 찾아 요청에 넣습니다. 원격 HTTP 서버에는 `envFile`이 없으므로, 프로젝트 `.env`만 있다고 Cursor가 헤더를 채우지는 않습니다. 같은 이름을 사용자 환경 변수로 두고 Cursor를 다시 실행해야 합니다. 헤더가 비어 있으면 서버는 `.env` 또는 Vercel 환경 변수로 동작합니다. 다른 자격 증명이 필요하면 헤더 항목만 같은 형식으로 추가합니다.

배포 후에는 URL을 `https://<deployment>/api/mcp`로 바꿉니다.

Cursor를 다시 로드한 뒤 예를 들어 이렇게 물어볼 수 있습니다.

- "홍길동에게 한국어로 인사해 줘" → `greet`
- "12 곱하기 7은?" → `calc`
- "서울 좌표를 알려 줘" → `geo_code`
- "위도 37.57, 경도 126.98의 날씨는?" → `get_weather`
- "자전거 타는 펠리컨 그림을 만들어 줘" → `generate_image`
- `weather://mock` 리소스와 `code_review` 프롬프트도 클라이언트에서 선택할 수 있습니다.

클라이언트에 보이는 서버 이름은 `app/api/mcp/route.ts`의 `serverInfo.name`입니다. 현재 값은 `typescript-mcp-server`입니다.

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

새 도구는 `src/server.ts`의 `configureServer()`에서 `server.registerTool()`로 등록합니다. 입력은 Zod 스키마로 검증합니다.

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

리소스는 `server.registerResource()`, 프롬프트는 `server.registerPrompt()`로 같은 파일에 추가합니다. 개발 서버가 켜져 있으면 저장 후 다음 요청부터 반영됩니다.

## Vercel에 배포

프로젝트를 Vercel에 연결한 뒤 배포합니다.

```bash
npx vercel
```

Vercel 프로젝트 환경 변수에 `CLOUDFLARE_ACCOUNT_ID`와 `CLOUDFLARE_API_TOKEN`을 넣습니다. 이 값이 없어도 `generate_image`를 제외한 기능은 동작합니다. 배포가 끝나면 MCP 클라이언트에는 `https://<deployment>/api/mcp`를 등록합니다.

엔드포인트는 인증 없이 공개됩니다. 주소를 아는 클라이언트는 `generate_image`를 호출할 수 있습니다.

## 의존성

- `mcp-handler` — Vercel/Next.js용 Streamable HTTP 어댑터
- `@modelcontextprotocol/server` — MCP 서버 SDK
- `next`, `react`, `react-dom` — HTTP 서버
- `zod` — 도구 입력 스키마
- `typescript`, `@types/node` — 개발 의존성

## 라이선스

ISC
