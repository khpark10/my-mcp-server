import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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

const prompt = process.argv[2]
const fileName = process.argv[3] ?? 'image.jpg'
if (!prompt) {
    console.log(JSON.stringify({ ok: false, message: 'prompt required' }))
    process.exit(1)
}

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`
const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prompt, steps: 4 }),
    signal: AbortSignal.timeout(60_000)
})

const bytes = Buffer.from(await response.arrayBuffer())
const contentType = response.headers.get('content-type') ?? ''
let image

if (contentType.includes('json') || bytes[0] === 0x7b || bytes[0] === 0x5b) {
    const body = JSON.parse(bytes.toString('utf8'))
    if (!response.ok || body.success === false) {
        const message = Array.isArray(body.errors)
            ? body.errors.map((error) => error.message).filter(Boolean).join(', ')
            : ''
        console.log(JSON.stringify({ ok: false, http: response.status, message }))
        process.exit(1)
    }
    const raw =
        body.image ??
        (typeof body.result === 'string' ? body.result : body.result?.image)
    if (typeof raw !== 'string' || raw.length === 0) {
        console.log(JSON.stringify({ ok: false, message: 'no image in response' }))
        process.exit(1)
    }
    const marker = 'base64,'
    const markerIndex = raw.indexOf(marker)
    const base64 = (markerIndex >= 0 ? raw.slice(markerIndex + marker.length) : raw).replace(
        /\s/g,
        ''
    )
    image = Buffer.from(base64, 'base64')
} else if (!response.ok || bytes.length === 0) {
    console.log(JSON.stringify({ ok: false, http: response.status, bytes: bytes.length }))
    process.exit(1)
} else {
    image = bytes
}

const dir = join(root, 'generated')
mkdirSync(dir, { recursive: true })
const imagePath = join(dir, fileName)
writeFileSync(imagePath, image)
console.log(
    JSON.stringify({
        ok: true,
        bytes: image.length,
        jpeg: image[0] === 0xff && image[1] === 0xd8,
        path: imagePath
    })
)
