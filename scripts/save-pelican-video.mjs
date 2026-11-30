import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function loadEnv(filePath) {
    const env = {}
    for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) continue
        const separator = line.indexOf('=')
        if (separator <= 0) continue
        const key = line.slice(0, separator).trim()
        let value = line.slice(separator + 1).trim()
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1)
        }
        env[key] = value
    }
    return env
}

const env = loadEnv(join(root, '.env'))
const accountId = env.CLOUDFLARE_ACCOUNT_ID
const apiToken = env.CLOUDFLARE_API_TOKEN
if (!accountId || !apiToken) {
    console.log(JSON.stringify({ ok: false, message: 'missing credentials' }))
    process.exit(1)
}

const image = readFileSync(join(root, 'generated', 'pelican-bicycle.jpg'))
const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run`
const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({
        model: 'pixverse/v5.6',
        input: {
            prompt:
                'The California brown pelican pedals the bicycle and rides forward. Its feet push the pedals, the wheels turn, and the bicycle moves ahead. Side view, continuous riding motion, no text.',
            negative_prompt: 'static pose, standing still, feet resting on the frame, blurry',
            image_input: `data:image/jpeg;base64,${image.toString('base64')}`,
            duration: 5,
            aspect_ratio: '1:1',
            quality: '360p',
            generate_audio: false,
            motion_mode: 'normal'
        }
    }),
    signal: AbortSignal.timeout(180_000)
})

const bodyText = await response.text()
let body
try {
    body = JSON.parse(bodyText)
} catch {
    console.log(
        JSON.stringify({
            ok: false,
            http: response.status,
            message: 'non-json response',
            length: bodyText.length
        })
    )
    process.exit(1)
}

const result = body.result ?? body
const videoUrl = result.video ?? result.result?.video
const errors = Array.isArray(body.errors)
    ? body.errors.map((error) => error.message).filter(Boolean)
    : []

if (!response.ok || body.success === false || !videoUrl) {
    console.log(
        JSON.stringify({
            ok: false,
            http: response.status,
            state: result.state ?? body.state ?? null,
            errors,
            keys: Object.keys(body)
        })
    )
    process.exit(1)
}

const videoResponse = await fetch(videoUrl, { signal: AbortSignal.timeout(120_000) })
if (!videoResponse.ok) {
    console.log(JSON.stringify({ ok: false, message: 'video download failed', http: videoResponse.status }))
    process.exit(1)
}

const video = Buffer.from(await videoResponse.arrayBuffer())
const output = join(root, 'generated', 'pelican-bicycle.mp4')
writeFileSync(output, video)
console.log(
    JSON.stringify({
        ok: true,
        state: result.state ?? body.state ?? null,
        bytes: video.length,
        path: output
    })
)
