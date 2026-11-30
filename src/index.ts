import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

function loadEnvFile(filePath: string) {
    if (!existsSync(filePath)) {
        return
    }

    const text = readFileSync(filePath, 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) {
            continue
        }

        const separator = line.indexOf('=')
        if (separator <= 0) {
            continue
        }

        const key = line.slice(0, separator).trim()
        let value = line.slice(separator + 1).trim()
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1)
        }

        if (!process.env[key]) {
            process.env[key] = value
        }
    }
}

loadEnvFile(join(dirname(fileURLToPath(import.meta.url)), '..', '.env'))

// Create server instance
const server = new McpServer({
    name: 'YOUR_SERVER_NAME',
    version: '1.0.0'
})

server.registerTool(
    'greet',
    {
        description: '이름과 언어를 입력하면 인사말을 반환합니다.',
        inputSchema: z.object({
            name: z.string().describe('인사할 사람의 이름'),
            language: z
                .enum(['ko', 'en', 'es'])
                .optional()
                .default('en')
                .describe('인사 언어 (기본값: en)')
        }),
        outputSchema: z.object({
            content: z
                .array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('인사말')
                    })
                )
                .describe('인사말')
        })
    },
    async ({ name, language }) => {
        const greetings = {
            ko: `안녕하세요, ${name}님!`,
            en: `Hey there, ${name}! 👋 Nice to meet you!`,
            es: `¡Hola, ${name}! 👋 ¡Encantado de conocerte!`
        }
        const greeting = greetings[language]

        return {
            content: [
                {
                    type: 'text' as const,
                    text: greeting
                }
            ],
            structuredContent: {
                content: [
                    {
                        type: 'text' as const,
                        text: greeting
                    }
                ]
            }
        }
    }
)

server.registerTool(
    'calc',
    {
        description:
            '두 숫자와 연산자를 입력하면 사칙연산 결과를 반환합니다.',
        inputSchema: z.object({
            a: z.number().describe('첫 번째 숫자'),
            b: z.number().describe('두 번째 숫자'),
            operator: z
                .enum(['+', '-', '*', '/'])
                .describe('연산자 (+, -, *, /)')
        }),
        outputSchema: z.object({
            result: z.number().describe('연산 결과')
        })
    },
    async ({ a, b, operator }) => {
        if (operator === '/' && b === 0) {
            return {
                content: [
                    {
                        type: 'text' as const,
                        text: '0으로 나눌 수 없습니다'
                    }
                ],
                isError: true
            }
        }

        const operations = {
            '+': a + b,
            '-': a - b,
            '*': a * b,
            '/': a / b
        }
        const result = operations[operator]

        return {
            content: [
                {
                    type: 'text' as const,
                    text: `${a} ${operator} ${b} = ${result}`
                }
            ],
            structuredContent: {
                result
            }
        }
    }
)

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell'

const WEATHER_DESCRIPTIONS: Record<number, string> = {
    0: '맑음',
    1: '대체로 맑음',
    2: '부분적으로 흐림',
    3: '흐림',
    45: '안개',
    48: '상고대 안개',
    51: '약한 이슬비',
    53: '보통 이슬비',
    55: '강한 이슬비',
    56: '약한 얼어붙는 이슬비',
    57: '강한 얼어붙는 이슬비',
    61: '약한 비',
    63: '보통 비',
    65: '강한 비',
    66: '약한 얼어붙는 비',
    67: '강한 얼어붙는 비',
    71: '약한 눈',
    73: '보통 눈',
    75: '강한 눈',
    77: '싸락눈',
    80: '약한 소나기',
    81: '보통 소나기',
    82: '강한 소나기',
    85: '약한 눈 소나기',
    86: '강한 눈 소나기',
    95: '뇌우',
    96: '약한 우박을 동반한 뇌우',
    99: '강한 우박을 동반한 뇌우'
}

type GeocodingResult = {
    name: string
    latitude: number
    longitude: number
    country?: string
    timezone?: string
}

type GeocodingResponse = {
    results?: GeocodingResult[]
}

type CurrentWeather = {
    time: string
    temperature_2m: number
    apparent_temperature: number
    relative_humidity_2m: number
    weather_code: number
    wind_speed_10m: number
}

type ForecastResponse = {
    current?: CurrentWeather
}

function toolError(message: string) {
    return {
        content: [
            {
                type: 'text' as const,
                text: message
            }
        ],
        isError: true as const
    }
}

async function fetchJson<T>(url: string): Promise<T> {
    const response = await fetch(url)
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
    }
    return (await response.json()) as T
}

server.registerTool(
    'geo_code',
    {
        description:
            '도시 이름을 입력하면 위도와 경도 좌표를 반환합니다.',
        inputSchema: z.object({
            city: z.string().describe('도시 이름 (예: Seoul, 서울)')
        }),
        outputSchema: z.object({
            name: z.string().describe('검색된 도시 이름'),
            latitude: z.number().describe('위도'),
            longitude: z.number().describe('경도'),
            country: z.string().optional().describe('국가'),
            timezone: z.string().optional().describe('시간대')
        })
    },
    async ({ city }) => {
        const name = city.trim()
        if (!name) {
            return toolError('도시 이름을 입력해 주세요')
        }

        const url = new URL(GEOCODING_URL)
        url.searchParams.set('name', name)
        url.searchParams.set('count', '1')
        url.searchParams.set('language', 'ko')
        url.searchParams.set('format', 'json')

        let data: GeocodingResponse
        try {
            data = await fetchJson<GeocodingResponse>(url.toString())
        } catch {
            return toolError('좌표를 조회하지 못했습니다')
        }

        const place = data.results?.[0]
        if (!place) {
            return toolError(`'${name}'에 해당하는 도시를 찾지 못했습니다`)
        }

        const location = {
            name: place.name,
            latitude: place.latitude,
            longitude: place.longitude,
            ...(place.country ? { country: place.country } : {}),
            ...(place.timezone ? { timezone: place.timezone } : {})
        }
        const details = [
            place.country,
            place.timezone ? `시간대 ${place.timezone}` : undefined
        ]
            .filter(Boolean)
            .join(', ')

        return {
            content: [
                {
                    type: 'text' as const,
                    text: `${location.name}${details ? ` (${details})` : ''}: 위도 ${location.latitude}, 경도 ${location.longitude}`
                }
            ],
            structuredContent: location
        }
    }
)

server.registerTool(
    'get_weather',
    {
        description:
            '위도와 경도를 입력하면 해당 위치의 현재 날씨를 반환합니다.',
        inputSchema: z.object({
            latitude: z
                .number()
                .min(-90)
                .max(90)
                .describe('위도 (-90 ~ 90)'),
            longitude: z
                .number()
                .min(-180)
                .max(180)
                .describe('경도 (-180 ~ 180)')
        }),
        outputSchema: z.object({
            latitude: z.number().describe('위도'),
            longitude: z.number().describe('경도'),
            time: z.string().describe('관측 시각'),
            temperature: z.number().describe('기온 (°C)'),
            apparentTemperature: z.number().describe('체감 온도 (°C)'),
            humidity: z.number().describe('상대 습도 (%)'),
            windSpeed: z.number().describe('풍속 (km/h)'),
            weatherCode: z.number().describe('WMO 날씨 코드'),
            description: z.string().describe('날씨 설명')
        })
    },
    async ({ latitude, longitude }) => {
        const url = new URL(FORECAST_URL)
        url.searchParams.set('latitude', String(latitude))
        url.searchParams.set('longitude', String(longitude))
        url.searchParams.set(
            'current',
            'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'
        )
        url.searchParams.set('timezone', 'auto')

        let data: ForecastResponse
        try {
            data = await fetchJson<ForecastResponse>(url.toString())
        } catch {
            return toolError('날씨 정보를 조회하지 못했습니다')
        }

        const current = data.current
        if (!current) {
            return toolError('날씨 정보를 조회하지 못했습니다')
        }

        const description =
            WEATHER_DESCRIPTIONS[current.weather_code] ??
            `알 수 없는 날씨 (코드 ${current.weather_code})`
        const weather = {
            latitude,
            longitude,
            time: current.time,
            temperature: current.temperature_2m,
            apparentTemperature: current.apparent_temperature,
            humidity: current.relative_humidity_2m,
            windSpeed: current.wind_speed_10m,
            weatherCode: current.weather_code,
            description
        }

        return {
            content: [
                {
                    type: 'text' as const,
                    text: [
                        `현재 날씨: ${description}`,
                        `기온: ${weather.temperature}°C (체감 ${weather.apparentTemperature}°C)`,
                        `습도: ${weather.humidity}%`,
                        `풍속: ${weather.windSpeed} km/h`,
                        `관측 시각: ${weather.time}`,
                        'Weather data by Open-Meteo.com'
                    ].join('\n')
                }
            ],
            structuredContent: weather
        }
    }
)

type WorkersAiResponse = {
    success?: boolean
    errors?: { message?: string }[]
    result?: { image?: string } | string
    image?: string
}

function workersAiError(body: WorkersAiResponse | undefined, status: number) {
    const message = body?.errors
        ?.map((error) => error.message)
        .filter((error): error is string => Boolean(error))
        .join(', ')

    if (message) {
        return toolError(`이미지 생성에 실패했습니다: ${message}`)
    }

    return toolError(`이미지 생성에 실패했습니다 (HTTP ${status})`)
}

function imageFromWorkersAi(body: WorkersAiResponse) {
    if (typeof body.image === 'string') {
        return body.image
    }

    if (typeof body.result === 'string') {
        return body.result
    }

    if (body.result && typeof body.result.image === 'string') {
        return body.result.image
    }

    return undefined
}

function normalizeBase64(value: string) {
    const marker = 'base64,'
    const markerIndex = value.indexOf(marker)
    const raw = markerIndex >= 0 ? value.slice(markerIndex + marker.length) : value
    return raw.replace(/\s/g, '')
}

server.registerTool(
    'generate_image',
    {
        description:
            '프롬프트로 이미지를 생성합니다. Cloudflare Workers AI의 flux-1-schnell 모델을 사용합니다.',
        inputSchema: z.object({
            prompt: z
                .string()
                .trim()
                .min(1)
                .max(2048)
                .describe('생성할 이미지에 대한 설명 (1–2048자)'),
            steps: z
                .number()
                .int()
                .min(1)
                .max(8)
                .optional()
                .default(4)
                .describe('디퓨전 단계 수 (1–8, 기본값: 4)'),
            seed: z
                .number()
                .int()
                .positive()
                .optional()
                .describe('같은 이미지를 다시 만들기 위한 시드')
        }),
        outputSchema: z.object({
            mimeType: z
                .literal('image/jpeg')
                .describe('생성된 이미지 MIME 타입')
        })
    },
    async ({ prompt, steps, seed }) => {
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
        const apiToken = process.env.CLOUDFLARE_API_TOKEN
        if (!accountId || !apiToken) {
            return toolError(
                'CLOUDFLARE_ACCOUNT_ID와 CLOUDFLARE_API_TOKEN을 .env에 설정해 주세요'
            )
        }

        const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${FLUX_MODEL}`
        let response: Response
        try {
            response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    prompt,
                    steps,
                    ...(seed !== undefined ? { seed } : {})
                }),
                signal: AbortSignal.timeout(60_000)
            })
        } catch (error) {
            if (error instanceof Error && error.name === 'TimeoutError') {
                return toolError('이미지 생성 시간이 초과되었습니다')
            }
            return toolError('이미지 생성 요청에 실패했습니다')
        }

        const bytes = Buffer.from(await response.arrayBuffer())
        const contentType = response.headers.get('content-type') ?? ''
        const looksLikeJson =
            contentType.includes('json') ||
            bytes[0] === 0x7b ||
            bytes[0] === 0x5b

        if (looksLikeJson) {
            let body: WorkersAiResponse
            try {
                body = JSON.parse(bytes.toString('utf8')) as WorkersAiResponse
            } catch {
                return toolError('이미지 생성 응답을 읽지 못했습니다')
            }

            if (!response.ok || body.success === false) {
                return workersAiError(body, response.status)
            }

            const image = imageFromWorkersAi(body)
            if (!image) {
                return toolError('생성된 이미지가 응답에 없습니다')
            }

            return imageResult(prompt, normalizeBase64(image))
        }

        if (!response.ok) {
            return toolError(`이미지 생성에 실패했습니다 (HTTP ${response.status})`)
        }

        if (bytes.length === 0) {
            return toolError('생성된 이미지가 비어 있습니다')
        }

        return imageResult(prompt, bytes.toString('base64'))
    }
)

function imageResult(prompt: string, data: string) {
    return {
        content: [
            {
                type: 'image' as const,
                data,
                mimeType: 'image/jpeg'
            },
            {
                type: 'text' as const,
                text: `이미지를 생성했습니다.\n프롬프트: ${prompt}`
            }
        ],
        structuredContent: {
            mimeType: 'image/jpeg' as const
        }
    }
}

const MOCK_DATA = {
    cities: [
        {
            name: '서울특별시',
            latitude: 37.566,
            longitude: 126.9784,
            country: '대한민국',
            timezone: 'Asia/Seoul',
            weather: {
                time: '2026-11-30T14:45',
                temperature: 14.3,
                apparentTemperature: 13.1,
                humidity: 75,
                windSpeed: 8.1,
                weatherCode: 1,
                description: '대체로 맑음'
            }
        },
        {
            name: '부산광역시',
            latitude: 35.1796,
            longitude: 129.0756,
            country: '대한민국',
            timezone: 'Asia/Seoul',
            weather: {
                time: '2026-11-30T14:45',
                temperature: 16.2,
                apparentTemperature: 15.4,
                humidity: 68,
                windSpeed: 12.4,
                weatherCode: 2,
                description: '부분적으로 흐림'
            }
        },
        {
            name: '제주특별자치도',
            latitude: 33.4996,
            longitude: 126.5312,
            country: '대한민국',
            timezone: 'Asia/Seoul',
            weather: {
                time: '2026-11-30T14:45',
                temperature: 17.8,
                apparentTemperature: 17.1,
                humidity: 80,
                windSpeed: 18.6,
                weatherCode: 61,
                description: '약한 비'
            }
        }
    ]
}

server.registerResource(
    'mock_data',
    'weather://mock',
    {
        title: '목업 날씨 데이터',
        description:
            '서버에 포함된 도시별 목업 좌표와 날씨 데이터를 반환합니다.',
        mimeType: 'application/json'
    },
    async (uri) => ({
        contents: [
            {
                uri: uri.href,
                mimeType: 'application/json',
                text: JSON.stringify(MOCK_DATA, null, 2)
            }
        ]
    })
)

server.registerPrompt(
    'code_review',
    {
        title: '코드 리뷰',
        description: '입력한 코드를 리뷰하는 프롬프트를 반환합니다.',
        argsSchema: {
            code: z.string().min(1).describe('리뷰할 코드')
        }
    },
    async ({ code }) => ({
        description: '입력된 코드에 대한 코드 리뷰 프롬프트',
        messages: [
            {
                role: 'user',
                content: {
                    type: 'text',
                    text: [
                        '다음 코드를 리뷰해 주세요.',
                        '버그, 예외 처리, 보안, 가독성, 유지보수성을 확인하고, 문제와 개선안을 구체적으로 적어 주세요.',
                        '문제가 없으면 그 이유도 짧게 알려 주세요.',
                        '',
                        '```',
                        code,
                        '```'
                    ].join('\n')
                }
            }
        ]
    })
)

server
    .connect(new StdioServerTransport())
    .catch(console.error)
    .then(() => {
        console.error('MCP server started')
    })
